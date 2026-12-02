#!/usr/bin/env node
/**
 * MCP stdio server (PLAN §2, §6) — thin façade over the engine.
 *
 * This is the "suggestion" surface: an AI calls `get_contract` while generating
 * code. It MUST stay thin — all logic lives in `engine/`.
 *
 * Surface: 13 tools (typed output + behaviour annotations), read-only resources
 * for the contract / tokens / rules / components, and two prompts.
 *
 * Active theme: `--theme <dir>` on the server command, else `DSMCP_THEME`, else
 * `"theme"` in the working directory's theme-governance.config.json, else the
 * bundled default. It is re-read on every call, so token edits apply at once.
 */

import { pathToFileURL } from "node:url";

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

import {
  buildContract,
  listTokens,
  resolveTokenSafe,
  getComponentSpec,
  listComponentNames,
  scaffoldTheme,
  generateDemo,
  writeFiles,
  validateCode,
  validateProject,
  suggestFix,
  fixFiles,
  exportDtcg,
  importTheme,
  registerTheme,
  resolveTheme,
  packageVersion,
  COMPONENT_SPECS,
  RULE_DEFS,
  Stack,
  Finding,
  ThemeDefinition,
  ThemeSource,
} from "../engine/index.js";

const STACKS = ["css-vars", "tailwind", "vanilla", "flutter"] as const;

/** `--theme <dir>` from the server's own command line, if given. */
function themeDirArg(argv: string[] = process.argv.slice(2)): string | undefined {
  const i = argv.indexOf("--theme");
  return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[i + 1] : undefined;
}

/** The theme governing `projectDir` (defaults to the server's working directory). */
function source(projectDir?: string): ThemeSource {
  return resolveTheme({ themeDir: themeDirArg(), projectDir });
}

/** Drop `undefined` so the value is plain JSON (what structuredContent must be). */
const plain = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

/** Text (pretty JSON, for clients that only read text) + typed structured content. */
function result(value: unknown, structured?: Record<string, unknown>) {
  const json = plain(value);
  return {
    content: [{ type: "text" as const, text: JSON.stringify(json, null, 2) }],
    structuredContent: plain(structured ?? (json as Record<string, unknown>)),
  };
}

/** A failed call, reported to the model as a tool error with the reason. */
function failure(err: unknown) {
  return { isError: true, content: [{ type: "text" as const, text: `dsmcp: ${(err as Error).message ?? err}` }] };
}

/** Run a handler; theme-loading / config errors become tool errors, not crashes. */
async function guarded<T>(fn: () => T | Promise<T>) {
  try {
    return await fn();
  } catch (err) {
    return failure(err);
  }
}

const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } as const;
/** Writes generated files under a caller-chosen directory (overwrites its own outputs). */
const WRITES_FILES = { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false } as const;

const findingShape = z
  .object({
    ruleId: z.string(),
    severity: z.enum(["error", "warning"]),
    message: z.string(),
  })
  .passthrough();

const reportShape = {
  findings: z.array(findingShape),
  errors: z.number(),
  warnings: z.number(),
  score: z.number().describe("0–100: 100 − 10·errors − 3·warnings."),
  pass: z.boolean().describe("True when there are no error-severity findings."),
  scannedFiles: z.number().optional().describe("Files the code rules scanned (0 = nothing was checked)."),
};

const SERVER_INSTRUCTIONS =
  "dsmcp governs a project's design system. Before writing ANY UI code call get_contract for the " +
  "project's stack, build from get_component_spec blueprints and approved tokens only (list_tokens / " +
  "resolve_token), and before finishing run validate_code or validate_project and fix every error. " +
  "Never hardcode colors, spacing, radii, shadows or fonts when a token exists.";

export function createServer(): McpServer {
  const server = new McpServer(
    { name: "dsmcp", title: "dsmcp — Theme Governance", version: packageVersion() },
    { instructions: SERVER_INSTRUCTIONS }
  );

  // ----------------------------------------------------------------- tools

  server.registerTool(
    "get_contract",
    {
      title: "Get theme governance contract",
      description:
        "Return the design-system contract for a stack: approved tokens, the enforced rules, " +
        "a usage guide, and a paste-able instruction block. Call this FIRST before generating any UI code.",
      inputSchema: {
        stack: z.enum(STACKS).optional().describe("Target stack. Defaults to the project config's stack, else css-vars."),
      },
      annotations: READ_ONLY,
    },
    async ({ stack }) =>
      guarded(() => {
        const src = source();
        const contract = buildContract(src.theme, (stack ?? src.stack ?? "css-vars") as Stack);
        return {
          content: [
            { type: "text" as const, text: contract.instructions },
            { type: "text" as const, text: JSON.stringify(contract, null, 2) },
          ],
          structuredContent: plain(contract) as unknown as Record<string, unknown>,
        };
      })
  );

  server.registerTool(
    "list_tokens",
    {
      title: "List approved tokens",
      description:
        "List approved design tokens (optionally one category), with type, mode-variance flag, " +
        "and the resolved value for every declared mode.",
      inputSchema: {
        category: z.string().optional().describe("Top-level category filter, e.g. 'color', 'space', 'button'."),
      },
      outputSchema: {
        theme: z.string(),
        count: z.number(),
        tokens: z.array(z.object({ path: z.string(), modeVarying: z.boolean() }).passthrough()),
      },
      annotations: READ_ONLY,
    },
    async ({ category }) =>
      guarded(() => {
        const { theme } = source();
        const tokens = listTokens(theme, category);
        return result(tokens, { theme: theme.name, count: tokens.length, tokens });
      })
  );

  server.registerTool(
    "resolve_token",
    {
      title: "Resolve a token in a mode",
      description:
        "Resolve a single token path to its final literal value in a given mode (any declared mode). " +
        "`ok: false` with an `error` when the token or mode is invalid.",
      inputSchema: {
        name: z.string().describe("Token path, e.g. 'color.bg.default'."),
        mode: z.string().optional().describe("Declared mode name. Defaults to the theme's default mode."),
      },
      outputSchema: {
        ok: z.boolean(),
        path: z.string(),
        mode: z.string(),
        value: z.unknown().optional(),
        error: z.string().optional(),
      },
      annotations: READ_ONLY,
    },
    async ({ name, mode }) =>
      guarded(() => {
        const { theme } = source();
        return result(resolveTokenSafe(theme, name, mode ?? theme.defaultMode));
      })
  );

  server.registerTool(
    "get_component_spec",
    {
      title: "Get governed component blueprint",
      description:
        "Return the governed blueprint for a component (token bindings, required state matrix, and a " +
        "copy-ready code sample for the stack). Copy this instead of inventing styles. " +
        `Available: ${listComponentNames().join(", ")}.`,
      inputSchema: {
        name: z.string().describe("Component name, e.g. 'button'."),
        stack: z.enum(STACKS).default("css-vars").describe("Target stack."),
      },
      outputSchema: {
        ok: z.boolean(),
        stackSupported: z.boolean().optional().describe("False when this component has no blueprint for the stack yet."),
        spec: z.object({ name: z.string() }).passthrough().optional(),
        error: z.string().optional(),
        available: z.array(z.string()).optional(),
      },
      annotations: READ_ONLY,
    },
    async ({ name, stack }) => guarded(() => result(getComponentSpec(name, stack as Stack)))
  );

  server.registerTool(
    "scaffold_theme",
    {
      title: "Scaffold theme + adoption artifacts",
      description:
        "Generate the theme foundation for a stack (css-vars / vanilla: tokens.css, components.css; " +
        "tailwind: tokens.css + preset; flutter: ThemeData map) plus the N-mode switcher and adoption " +
        "artifacts (CLAUDE.md, .cursorrules, config, pre-commit / CI / Stop-hook wiring). " +
        "Writes to outDir if given (never overwrites CLAUDE.md, .cursorrules, the config or index.html); " +
        "otherwise returns the file contents.",
      inputSchema: {
        stack: z.enum(STACKS).default("css-vars").describe("Target stack."),
        modes: z.array(z.string()).optional().describe("Modes to enable (subset of declared). Defaults to all."),
        outDir: z.string().optional().describe("Directory to write files into."),
      },
      annotations: WRITES_FILES,
    },
    async ({ stack, modes, outDir }) =>
      guarded(() => {
        const out = scaffoldTheme(source().theme, { stack: stack as Stack, modes });
        if (outDir) return result({ ...out, files: undefined, outDir, ...writeFiles(outDir, out.files) });
        return result(out);
      })
  );

  server.registerTool(
    "generate_demo",
    {
      title: "Generate the showcase site",
      description:
        "Generate a living-documentation site for the active theme: mode gallery, a real validator run, " +
        "every governed component and every token, across ALL enabled modes — built from tokens only " +
        "(it validates 100/100). Writes to outDir if given, otherwise returns the file contents.",
      inputSchema: {
        stack: z.enum(["css-vars", "vanilla"]).default("css-vars").describe("Target stack (web stacks only)."),
        modes: z.array(z.string()).optional().describe("Modes to render. Defaults to all."),
        outDir: z.string().optional().describe("Directory to write files into."),
      },
      annotations: WRITES_FILES,
    },
    async ({ stack, modes, outDir }) =>
      guarded(() => {
        const out = generateDemo(source().theme, { stack, modes });
        if (outDir) return result({ ...out, files: undefined, outDir, ...writeFiles(outDir, out.files) });
        return result(out);
      })
  );

  server.registerTool(
    "validate_code",
    {
      title: "Validate code against the contract",
      description:
        "Scan a code snippet (or in-memory files) with the stack's code rules: raw colors, raw " +
        "spacing / radius / shadow / font values, mixed mode strategy, missing interactive states. " +
        "Returns structured findings + a compliance score. Use it to check your own work before finishing.",
      inputSchema: {
        stack: z.enum(STACKS).default("css-vars").describe("Target stack."),
        code: z.string().optional().describe("Inline source to scan."),
        path: z.string().optional().describe("Filename hint for `code` (e.g. 'app.css', 'Card.vue')."),
        files: z
          .array(z.object({ path: z.string(), content: z.string() }))
          .optional()
          .describe("Multiple in-memory files to scan."),
      },
      outputSchema: reportShape,
      annotations: READ_ONLY,
    },
    async ({ stack, code, path, files }) =>
      guarded(() => result(validateCode({ stack: stack as Stack, code, path, files })))
  );

  server.registerTool(
    "validate_project",
    {
      title: "Validate a project directory",
      description:
        "Scan a directory with the stack's code rules AND check the project theme's token rules " +
        "(mode-completeness, WCAG AA contrast in every mode). Reads the directory's " +
        "theme-governance.config.json for its stack, theme and severity overrides. " +
        "`scannedFiles: 0` means nothing was checked — wrong directory or stack.",
      inputSchema: {
        dir: z.string().describe("Project directory to validate."),
        stack: z
          .enum(STACKS)
          .optional()
          .describe("Stack whose rules to run. Defaults to the project config's stack, else css-vars."),
        codeOnly: z.boolean().default(false).describe("Skip theme-kind (token) rules."),
      },
      outputSchema: { ...reportShape, stack: z.enum(STACKS), theme: z.string() },
      annotations: READ_ONLY,
    },
    async ({ dir, stack, codeOnly }) =>
      guarded(() => {
        const src = source(dir);
        const used = (stack ?? src.stack ?? "css-vars") as Stack;
        const report = validateProject(dir, {
          stack: used,
          theme: src.theme,
          codeOnly,
          severityOverrides: src.severityOverrides,
        });
        return result({ ...report, stack: used, theme: src.theme.name });
      })
  );

  server.registerTool(
    "suggest_fix",
    {
      title: "Suggest a fix for a finding",
      description:
        "Given a finding, return a fix. Deterministic for raw colors and on-scale lengths (maps to the " +
        "exact var(--token)); a description when there is no mechanical fix (contrast, off-scale values).",
      inputSchema: {
        finding: z
          .object({
            ruleId: z.string(),
            severity: z.enum(["error", "warning"]).optional(),
            message: z.string(),
            suggestedFix: z.string().optional(),
          })
          .passthrough()
          .describe("A finding object from validate_code/validate_project."),
      },
      outputSchema: {
        ruleId: z.string(),
        fixable: z.boolean(),
        replacement: z.string().optional(),
        description: z.string(),
      },
      annotations: READ_ONLY,
    },
    async ({ finding }) => guarded(() => result(suggestFix(finding as unknown as Finding, source().theme)))
  );

  server.registerTool(
    "fix_code",
    {
      title: "Apply the deterministic fixes",
      description:
        "Return the given code with every DETERMINISTIC fix applied: a raw color that equals a " +
        "mode-invariant token, an on-scale spacing / radius / font-size, a `.dark` selector. Nothing is " +
        "written to disk. Findings that need a decision (off-scale values, rgb() colors, shadows, missing " +
        "states) are left in `after` — fix those yourself, then validate again.",
      inputSchema: {
        stack: z.enum(STACKS).default("css-vars").describe("Target stack."),
        code: z.string().optional().describe("Inline source to fix."),
        path: z.string().optional().describe("Filename hint for `code` (e.g. 'app.css', 'Card.tsx')."),
        files: z
          .array(z.object({ path: z.string(), content: z.string() }))
          .optional()
          .describe("Multiple in-memory files to fix."),
      },
      outputSchema: {
        appliedCount: z.number(),
        files: z.array(
          z.object({
            path: z.string(),
            content: z.string().describe("The fixed source."),
            applied: z.array(
              z.object({ ruleId: z.string(), line: z.number(), before: z.string(), after: z.string() })
            ),
          })
        ),
        before: z.object(reportShape),
        after: z.object(reportShape).describe("What is still wrong after the automatic fixes."),
      },
      annotations: READ_ONLY,
    },
    async ({ stack, code, path, files }) =>
      guarded(() => {
        const input = files ? [...files] : [];
        if (code !== undefined) input.push({ path: path ?? "snippet.css", content: code });
        return result(fixFiles(input, { stack: stack as Stack, theme: source().theme }));
      })
  );

  server.registerTool(
    "import_theme",
    {
      title: "Import a theme from CSS, Tailwind, DTCG or Figma",
      description:
        "Normalize an external source to DTCG and REPORT gaps (missing modes, WCAG AA contrast). " +
        "Accepts CSS (`:root`/`[data-theme]` vars), a parsed tailwind.config object, standard DTCG JSON " +
        "(one document, or one per mode), or a Figma local-variables REST payload. " +
        "Does not fail on gaps — it reports them. Nothing is written to disk.",
      inputSchema: {
        format: z.enum(["css", "tailwind", "dtcg", "figma"]).describe("Source format."),
        source: z.string().optional().describe("CSS text (format=css)."),
        config: z.record(z.string(), z.unknown()).optional().describe("Parsed tailwind.config (format=tailwind)."),
        data: z
          .record(z.string(), z.unknown())
          .optional()
          .describe("format=dtcg: a DTCG document. format=figma: the GET /v1/files/:key/variables/local response."),
        modes: z
          .record(z.string(), z.record(z.string(), z.unknown()))
          .optional()
          .describe("format=dtcg only: one DTCG document per mode, e.g. { light: {...}, dark: {...} }."),
        name: z.string().optional().describe("Name for the imported theme."),
      },
      annotations: READ_ONLY,
    },
    async ({ format, source: css, config, data, modes, name }) =>
      guarded(() => {
        switch (format) {
          case "css":
            return result(importTheme({ format: "css", source: css ?? "", name }));
          case "tailwind":
            return result(importTheme({ format: "tailwind", config: config ?? {}, name }));
          case "dtcg":
            return result(importTheme({ format: "dtcg", document: data, modes, name }));
          case "figma":
            return result(importTheme({ format: "figma", data, name }));
        }
      })
  );

  server.registerTool(
    "export_tokens",
    {
      title: "Export the theme as DTCG JSON",
      description:
        "Return the active theme as standard DTCG (Design Tokens Community Group) JSON, one document per " +
        "mode — readable by Style Dictionary, Tokens Studio and Figma token plugins. Derived colors are " +
        "written as hex. Nothing is written to disk.",
      inputSchema: {
        modes: z.array(z.string()).optional().describe("Modes to export. Defaults to all."),
        resolved: z.boolean().default(false).describe("Replace {aliases} with their final values."),
      },
      outputSchema: {
        theme: z.string(),
        files: z.array(z.object({ path: z.string(), content: z.string() })),
      },
      annotations: READ_ONLY,
    },
    async ({ modes, resolved }) =>
      guarded(() => {
        const { theme } = source();
        const files = exportDtcg(theme, { modes, resolved }).map((f) => ({ path: f.path, content: f.content }));
        return result({ theme: theme.name, files });
      })
  );

  server.registerTool(
    "register_theme",
    {
      title: "Check a DTCG theme definition",
      description:
        "Validate a caller-provided DTCG theme definition against the theme rules (mode-completeness, " +
        "contrast) and return acceptance + gaps. This only CHECKS it — to make a theme the project's " +
        "active one, save it as a theme directory and point theme-governance.config.json at it " +
        "(`dsmcp theme-init`).",
      inputSchema: {
        definition: z
          .object({
            name: z.string(),
            modes: z.array(z.object({ name: z.string() }).passthrough()),
            defaultMode: z.string(),
            tokens: z.record(z.string(), z.unknown()),
          })
          .passthrough()
          .describe("A DTCG ThemeDefinition."),
      },
      annotations: READ_ONLY,
    },
    async ({ definition }) => guarded(() => result(registerTheme(definition as unknown as ThemeDefinition)))
  );

  // ------------------------------------------------------------- resources

  const json = (uri: URL, value: unknown) => ({
    contents: [{ uri: uri.href, mimeType: "application/json", text: JSON.stringify(plain(value), null, 2) }],
  });

  for (const stack of STACKS) {
    server.registerResource(
      `contract-${stack}`,
      `dsmcp://contract/${stack}`,
      {
        title: `Governance contract (${stack})`,
        description: `Approved tokens, enforced rules and the instruction block for the ${stack} stack.`,
        mimeType: "application/json",
      },
      async (uri) => json(uri, buildContract(source().theme, stack))
    );
  }
  server.registerResource(
    "tokens",
    "dsmcp://tokens",
    {
      title: "Design tokens",
      description: "Every approved token with its resolved value in every mode.",
      mimeType: "application/json",
    },
    async (uri) => json(uri, listTokens(source().theme))
  );
  server.registerResource(
    "rules",
    "dsmcp://rules",
    { title: "Enforced rules", description: "The rule catalog the validator runs.", mimeType: "application/json" },
    async (uri) => json(uri, RULE_DEFS)
  );
  server.registerResource(
    "components",
    "dsmcp://components",
    {
      title: "Governed components",
      description: "Every governed component blueprint: bindings, required states, per-stack code.",
      mimeType: "application/json",
    },
    async (uri) => json(uri, COMPONENT_SPECS)
  );

  // --------------------------------------------------------------- prompts

  server.registerPrompt(
    "build-ui",
    {
      title: "Build UI under the contract",
      description: "Generate UI that follows the project's design-system contract, then self-check it.",
      argsSchema: {
        task: z.string().describe("What to build, e.g. 'a pricing page with three plans'."),
        stack: z.enum(STACKS).optional().describe("Target stack (defaults to the project's)."),
      },
    },
    ({ task, stack }) => ({
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text:
              `Build this UI: ${task}\n\n` +
              `Follow the dsmcp contract strictly:\n` +
              `1. Call get_contract${stack ? ` with stack "${stack}"` : ""} and read the rules.\n` +
              `2. For every component you need, call get_component_spec and copy the blueprint. Available: ${listComponentNames().join(", ")}.\n` +
              `3. Use only approved tokens (list_tokens / resolve_token). No hardcoded colors, spacing, radii, shadows or fonts.\n` +
              `4. Every interactive element needs hover, active, focus-visible and disabled states.\n` +
              `5. Before you finish, run validate_code on what you wrote and fix every finding. Report the final score.`,
          },
        },
      ],
    })
  );

  server.registerPrompt(
    "fix-violations",
    {
      title: "Fix design-system violations",
      description: "Validate a directory and fix every finding, errors first.",
      argsSchema: {
        dir: z.string().describe("Project directory to validate and fix."),
        stack: z.enum(STACKS).optional().describe("Stack whose rules to run (defaults to the project's)."),
      },
    },
    ({ dir, stack }) => ({
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text:
              `Bring ${dir} into compliance with the dsmcp contract.\n\n` +
              `1. Call validate_project with dir "${dir}"${stack ? ` and stack "${stack}"` : ""}. If scannedFiles is 0, stop and say so — nothing was checked.\n` +
              `2. For each finding call suggest_fix. Apply deterministic fixes (fixable: true) exactly; for the rest, choose the nearest token and say which you chose.\n` +
              `3. Fix errors before warnings. Do not silence a rule with a dsmcp-ignore comment unless I ask.\n` +
              `4. Re-run validate_project and report the before/after score and anything left unfixed, with the reason.`,
          },
        },
      ],
    })
  );

  return server;
}

async function main(): Promise<void> {
  const server = createServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
  // stdio transport keeps the process alive; log to stderr only (stdout is the channel).
  let theme = "theme failed to load — tools will report why";
  try {
    const src = source();
    theme = `theme '${src.theme.name}' (${src.origin === "default" ? "bundled default" : `${src.origin}: ${src.dir}`})`;
  } catch (err) {
    theme += `: ${(err as Error).message}`;
  }
  process.stderr.write(`dsmcp MCP server v${packageVersion()} running on stdio — ${theme}\n`);
}

// Run only when invoked directly (works cross-platform incl. Windows paths).
const isMain = !!process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  main().catch((err) => {
    process.stderr.write(`dsmcp server fatal: ${(err as Error).stack ?? err}\n`);
    process.exit(1);
  });
}
