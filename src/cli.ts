#!/usr/bin/env node
/**
 * dsmcp CLI (PLAN §7) — the enforcement façade. Same engine as the MCP server.
 *
 * Every command runs against the project's ACTIVE theme: `--theme <dir>`, else
 * `DSMCP_THEME`, else `"theme"` in theme-governance.config.json, else the
 * bundled default (see engine/tokens/project.ts).
 */

import {
  buildContract,
  validateTheme,
  listTokens,
  resolveTokenSafe,
  getComponentSpec,
  listComponentNames,
  scaffoldTheme,
  generateDemo,
  writeFiles,
  validateProject,
  importTheme,
  resolveTheme,
  ejectDefaultTheme,
  checkComponentCoverage,
  runThemeRules,
  CONFIG_FILE,
  Stack,
  ThemeSource,
} from "./engine/index.js";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, relative, resolve as resolvePath } from "node:path";

const STACKS: Stack[] = ["css-vars", "tailwind", "vanilla", "flutter"];

type Flags = Record<string, string | boolean>;

interface ParsedArgs {
  positionals: string[];
  flags: Flags;
}

function parseArgs(args: string[]): ParsedArgs {
  const flags: Flags = {};
  const positionals: string[] = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a.startsWith("--")) {
      const key = a.slice(2);
      const next = args[i + 1];
      if (next && !next.startsWith("--")) {
        flags[key] = next;
        i++;
      } else {
        flags[key] = true;
      }
    } else {
      positionals.push(a);
    }
  }
  return { positionals, flags };
}

/** A usage error: printed without a stack trace, exit 1. */
class UsageError extends Error {}

/**
 * `--stack` when given (rejecting unknown values — silently validating a
 * Tailwind project with the css-vars rules is a false "pass"), else `fallback`.
 */
function stackFrom(flags: Flags, fallback: Stack = "css-vars"): Stack {
  if (flags.stack === undefined) return fallback;
  if (typeof flags.stack === "string" && (STACKS as string[]).includes(flags.stack)) return flags.stack as Stack;
  throw new UsageError(`--stack must be one of: ${STACKS.join(", ")} (got ${JSON.stringify(flags.stack)})`);
}

/** The theme governing `projectDir` (see the resolution order in the header). */
function activeTheme(flags: Flags, projectDir?: string): ThemeSource {
  if (flags.theme === true) throw new UsageError("--theme needs a directory: --theme <dir>");
  return resolveTheme({ themeDir: typeof flags.theme === "string" ? flags.theme : undefined, projectDir });
}

function printHelp(): void {
  process.stdout.write(
    [
      "dsmcp — Theme Governance CLI",
      "",
      "Usage: dsmcp <command> [options]",
      "",
      "Commands:",
      "  contract    Print the governance contract        [--stack <s>] [--json]",
      "  list-tokens List approved tokens                 [--category color] [--json]",
      "  resolve     Resolve a token in a mode            <token> [--mode <mode>]",
      "  component   Print a governed component blueprint [name] [--stack <s>] [--json]",
      "  scaffold    Generate theme + adoption artifacts  --out <dir> [--stack <s>] [--modes light,dark]",
      "  demo        Generate the showcase site           --out <dir> [--modes ...] [--landing] [--listing-badge]",
      "  validate    Validate a dir against the contract  [path] [--stack <s>] [--code-only] [--json]  (exit 1 on errors)",
      "  report      Compliance report + score            [path] [--stack <s>] [--json]                (always exit 0)",
      "  import      Import a theme -> DTCG + gap report  --from css|tailwind --file <path> [--json]",
      "  theme-init  Copy the default theme to edit as your own  --out <dir>",
      "  doctor      Check the active theme (tokens, contrast, component coverage)",
      "  help        Show this help",
      "",
      "Stacks: " + STACKS.join(", "),
      "",
      "Active theme (every command): --theme <dir>  >  DSMCP_THEME  >  \"theme\" in",
      `${CONFIG_FILE}  >  bundled default. validate/report also read "stack" and`,
      '"rules.severityOverrides" from that config.',
      "",
    ].join("\n")
  );
}

function cmdContract(flags: Flags): number {
  const src = activeTheme(flags);
  const contract = buildContract(src.theme, stackFrom(flags, src.stack));
  if (flags.json) {
    process.stdout.write(JSON.stringify(contract, null, 2) + "\n");
  } else {
    process.stdout.write(contract.instructions + "\n");
  }
  return 0;
}

function cmdListTokens(flags: Flags): number {
  const { theme } = activeTheme(flags);
  const category = typeof flags.category === "string" ? flags.category : undefined;
  const tokens = listTokens(theme, category);
  if (flags.json) {
    process.stdout.write(JSON.stringify(tokens, null, 2) + "\n");
  } else {
    for (const t of tokens) {
      const tag = t.modeVarying ? " [mode-varying]" : "";
      process.stdout.write(`${t.path} (${t.type ?? "?"})${tag}\n`);
    }
    process.stdout.write(`\n${tokens.length} token(s)\n`);
  }
  return 0;
}

function cmdResolve(positionals: string[], flags: Flags): number {
  const name = positionals[0];
  if (!name) throw new UsageError("resolve: missing token path. Usage: dsmcp resolve <token> [--mode <mode>]");
  const { theme } = activeTheme(flags);
  const mode = typeof flags.mode === "string" ? flags.mode : theme.defaultMode;
  const result = resolveTokenSafe(theme, name, mode);
  if (flags.json) {
    process.stdout.write(JSON.stringify(result, null, 2) + "\n");
    return result.ok ? 0 : 1;
  }
  if (result.ok) {
    process.stdout.write(`${name} @ ${mode} = ${JSON.stringify(result.value)}\n`);
    return 0;
  }
  process.stderr.write(`✗ ${result.error}\n`);
  return 1;
}

function cmdComponent(positionals: string[], flags: Flags): number {
  const name = positionals[0];
  if (!name) {
    process.stdout.write(`Governed components: ${listComponentNames().join(", ")}\n`);
    process.stdout.write("Usage: dsmcp component <name> [--stack <s>] [--json]\n");
    return 0;
  }
  const stack = stackFrom(flags);
  const result = getComponentSpec(name, stack);
  if (!result.ok) {
    process.stderr.write(`✗ ${result.error}. Available: ${result.available.join(", ")}\n`);
    return 1;
  }
  if (flags.json) {
    process.stdout.write(JSON.stringify(result, null, 2) + "\n");
    return 0;
  }
  const { spec } = result;
  process.stdout.write(`# ${spec.name} — ${spec.description}\n`);
  process.stdout.write(`interactive: ${spec.interactive} | variants: ${spec.variants.join(", ")}\n`);
  if (spec.states.length) process.stdout.write(`states: ${spec.states.join(", ")}\n`);
  const code = spec.code[stack];
  process.stdout.write(
    "\n" +
      (code ??
        `(no ${stack} blueprint for '${spec.name}' — available for: ${Object.keys(spec.code).join(", ")})`) +
      "\n"
  );
  return 0;
}

function parseModes(flags: Flags): string[] | undefined {
  if (typeof flags.modes !== "string") return undefined;
  return flags.modes.split(",").map((m) => m.trim()).filter(Boolean);
}

function requireOut(cmd: string, flags: Flags): string {
  if (typeof flags.out !== "string") throw new UsageError(`${cmd}: --out <dir> is required.`);
  return flags.out;
}

function cmdScaffold(flags: Flags): number {
  const out = requireOut("scaffold", flags);
  const { theme } = activeTheme(flags);
  const result = scaffoldTheme(theme, { stack: stackFrom(flags), modes: parseModes(flags) });
  const w = writeFiles(out, result.files);
  process.stdout.write(
    `✓ scaffolded ${result.stack} (${result.switcherKind} switcher, modes: ${result.modes.join(", ")}) -> ${out}\n`
  );
  process.stdout.write(`  written: ${w.written.length}, skipped(existing): ${w.skipped.join(", ") || "none"}\n`);
  return 0;
}

function cmdDemo(flags: Flags): number {
  const out = requireOut("demo", flags);
  const { theme } = activeTheme(flags);
  const result = generateDemo(theme, {
    stack: "css-vars",
    modes: parseModes(flags),
    landing: flags.landing === true,
    listingBadge: flags["listing-badge"] === true,
  });
  const w = writeFiles(out, result.files);
  process.stdout.write(`✓ demo generated (modes: ${result.modes.join(", ")}) -> ${out} [${w.written.length} files]\n`);
  return 0;
}

function printReport(report: ReturnType<typeof validateProject>): void {
  for (const f of report.findings) {
    const loc = f.file ? `${f.file}${f.line ? ":" + f.line : ""}` : f.tokenPath ?? "";
    const mode = f.mode ? ` (${f.mode})` : "";
    process.stdout.write(`  [${f.severity}] ${f.ruleId} ${loc}${mode}\n      ${f.message}\n`);
    if (f.suggestedFix) process.stdout.write(`      fix: ${f.suggestedFix}\n`);
  }
  process.stdout.write(
    `\nscore ${report.score}/100 — ${report.errors} error(s), ${report.warnings} warning(s) — ${report.pass ? "PASS" : "FAIL"}\n`
  );
}

/** Shared by validate + report: the project's own theme, stack and overrides. */
function runValidation(dir: string, flags: Flags, codeOnly: boolean) {
  const src = activeTheme(flags, dir);
  const stack = stackFrom(flags, src.stack);
  const report = validateProject(dir, {
    stack,
    theme: src.theme,
    codeOnly,
    severityOverrides: src.severityOverrides,
  });
  return { report, stack, src };
}

function describeRun(cmd: string, dir: string, stack: Stack, src: ThemeSource, scanned?: number): string {
  const theme = src.origin === "default" ? `${src.theme.name} (bundled)` : `${src.theme.name} (${src.origin}: ${src.dir})`;
  return `dsmcp ${cmd}: ${dir} — stack ${stack}, theme ${theme}, ${scanned ?? 0} file(s) scanned\n`;
}

function cmdValidate(positionals: string[], flags: Flags): number {
  const dir = positionals[0] ?? ".";
  const { report, stack, src } = runValidation(dir, flags, flags["code-only"] === true);
  if (flags.json) {
    process.stdout.write(JSON.stringify(report, null, 2) + "\n");
  } else {
    process.stdout.write(describeRun("validate", dir, stack, src, report.scannedFiles));
    printReport(report);
    if (!report.scannedFiles) {
      process.stdout.write("  note: 0 files scanned — nothing was checked by the code rules (wrong path or stack?).\n");
    }
  }
  return report.pass ? 0 : 1; // 0/1 only — never 2 (generated hooks rely on this)
}

function cmdReport(positionals: string[], flags: Flags): number {
  const dir = positionals[0] ?? ".";
  const { report, stack, src } = runValidation(dir, flags, false);
  if (flags.json) process.stdout.write(JSON.stringify(report, null, 2) + "\n");
  else {
    process.stdout.write(describeRun("report", dir, stack, src, report.scannedFiles));
    printReport(report);
  }
  return 0; // report is an artifact — never fails the process
}

function cmdImport(flags: Flags): number {
  const from = typeof flags.from === "string" ? flags.from : "";
  const file = typeof flags.file === "string" ? flags.file : "";
  if ((from !== "css" && from !== "tailwind") || !file) {
    throw new UsageError("import: usage: dsmcp import --from css|tailwind --file <path>");
  }
  let result;
  try {
    if (from === "css") {
      result = importTheme({ format: "css", source: readFileSync(file, "utf8"), name: file });
    } else {
      const abs = resolvePath(process.cwd(), file);
      const config = file.endsWith(".json")
        ? JSON.parse(readFileSync(abs, "utf8"))
        : createRequire(import.meta.url)(abs);
      result = importTheme({ format: "tailwind", config, name: file });
    }
  } catch (err) {
    process.stderr.write(`✗ import failed: ${(err as Error).message}\n`);
    return 1;
  }
  if (flags.json) {
    process.stdout.write(JSON.stringify(result, null, 2) + "\n");
    return 0;
  }
  process.stdout.write(`imported '${result.theme.name}' — modes: ${result.theme.modes.map((m) => m.name).join(", ")}\n`);
  process.stdout.write(`compliance score ${result.report.score}/100\n\nGaps:\n`);
  for (const g of result.gaps) process.stdout.write(`  - ${g}\n`);
  return 0;
}

/** Copy the bundled theme out as project-owned source, and point the config at it. */
function cmdThemeInit(flags: Flags): number {
  const out = requireOut("theme-init", flags);
  const w = writeFiles(out, ejectDefaultTheme());
  process.stdout.write(`✓ theme source -> ${out} (written: ${w.written.length}, kept existing: ${w.skipped.length})\n`);

  const configPath = join(process.cwd(), CONFIG_FILE);
  const themeRef = "./" + relative(process.cwd(), resolvePath(out)).replace(/\\/g, "/");
  if (!existsSync(configPath)) {
    writeFileSync(configPath, JSON.stringify({ theme: themeRef }, null, 2) + "\n", "utf8");
    process.stdout.write(`✓ created ${CONFIG_FILE} pointing at it — this theme is now the active one here.\n`);
  } else {
    process.stdout.write(
      `! ${CONFIG_FILE} already exists and was left untouched. Add  "theme": "${themeRef}"  to it to activate this theme.\n`
    );
  }
  process.stdout.write("  Edit the JSON, then run `dsmcp doctor` to check it.\n");
  return 0;
}

function cmdDoctor(flags: Flags): number {
  const src = activeTheme(flags);
  const { theme } = src;
  const where = src.origin === "default" ? "bundled default" : `${src.origin}: ${src.dir}`;
  process.stdout.write(`theme '${theme.name}' (${where}) — ${theme.modes.length} mode(s)\n`);

  const diags = validateTheme(theme);
  const ruleFindings = runThemeRules(theme).filter((f) => f.ruleId !== "mode-completeness");
  const coverage = checkComponentCoverage(theme);

  for (const d of diags) {
    process.stderr.write(`  [${d.severity}] ${d.code} ${d.path ?? ""} (${d.mode ?? "-"}): ${d.message}\n`);
  }
  for (const f of [...ruleFindings, ...coverage]) {
    process.stderr.write(`  [${f.severity}] ${f.ruleId}: ${f.message}\n`);
  }
  const problems = diags.length + ruleFindings.length + coverage.length;
  if (problems === 0) {
    process.stdout.write("✓ all tokens resolve in every mode, contrast pairs meet AA, governed components are fully covered.\n");
    return 0;
  }
  process.stderr.write(
    `✗ ${problems} issue(s): ${diags.length} token, ${ruleFindings.length} contrast, ${coverage.length} component coverage.\n`
  );
  return 1;
}

function main(): void {
  const [, , cmd, ...rest] = process.argv;
  const { positionals, flags } = parseArgs(rest);

  let code = 0;
  try {
    switch (cmd) {
      case "contract":
        code = cmdContract(flags);
        break;
      case "list-tokens":
        code = cmdListTokens(flags);
        break;
      case "resolve":
        code = cmdResolve(positionals, flags);
        break;
      case "component":
        code = cmdComponent(positionals, flags);
        break;
      case "scaffold":
        code = cmdScaffold(flags);
        break;
      case "demo":
        code = cmdDemo(flags);
        break;
      case "doctor":
        code = cmdDoctor(flags);
        break;
      case "validate":
        code = cmdValidate(positionals, flags);
        break;
      case "report":
        code = cmdReport(positionals, flags);
        break;
      case "import":
        code = cmdImport(flags);
        break;
      case "theme-init":
        code = cmdThemeInit(flags);
        break;
      case "help":
      case "--help":
      case undefined:
        printHelp();
        break;
      default:
        process.stderr.write(`Unknown command: ${cmd}\n\n`);
        printHelp();
        code = 1;
    }
  } catch (err) {
    // Usage / config / theme-loading errors: say what is wrong, no stack trace.
    process.stderr.write(`✗ ${(err as Error).message}\n`);
    code = 1;
  }
  process.exit(code);
}

main();
