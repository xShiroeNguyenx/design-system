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
  collectProjectFiles,
  fixFiles,
  exportDtcg,
  themeToFiles,
  formatReport,
  compareToBaseline,
  parseBaseline,
  packageVersion,
  REPORT_FORMATS,
  ReportFormat,
  BaselineComparison,
  CONFIG_FILE,
  Stack,
  ThemeSource,
} from "./engine/index.js";
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { basename, dirname, join, relative, resolve as resolvePath } from "node:path";
import { fetchFigmaVariables } from "./figma-fetch.js";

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
      "  validate    Validate a dir against the contract  [path] [--stack <s>] [--code-only] [--format <f>] [--baseline <report.json>] [--output <file>]",
      "  fix         Apply the deterministic fixes        [path] [--stack <s>] [--dry-run] [--json]",
      "  report      Compliance report + score            [path] [--stack <s>] [--format <f>] [--baseline …] [--output <file>]   (always exit 0)",
      "  import      Import a theme + gap report          --from css|tailwind|dtcg|figma --file <path> [--out <dir>] [--json]",
      "  export      Export the theme as DTCG JSON        --out <dir> [--modes light,dark] [--resolved]",
      "  theme-init  Copy the default theme to edit as your own  --out <dir>",
      "  doctor      Check the active theme (tokens, contrast, component coverage)",
      "  help        Show this help",
      "",
      "Stacks: " + STACKS.join(", "),
      "Formats (--format): " + REPORT_FORMATS.join(", ") + "   (--json = --format json)",
      "validate exits 1 on any error; with --baseline, only on errors the baseline does not have.",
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

/** The findings (and, when `withScore`, the score line) as text lines. */
function reportLines(report: ReturnType<typeof validateProject>, withScore: boolean): string[] {
  const lines: string[] = [];
  for (const f of report.findings) {
    const loc = f.file ? `${f.file}${f.line ? ":" + f.line : ""}` : f.tokenPath ?? "";
    const mode = f.mode ? ` (${f.mode})` : "";
    lines.push(`  [${f.severity}] ${f.ruleId} ${loc}${mode}\n      ${f.message}\n`);
    if (f.suggestedFix) lines.push(`      fix: ${f.suggestedFix}\n`);
  }
  if (withScore) {
    lines.push(
      `\nscore ${report.score}/100 — ${report.errors} error(s), ${report.warnings} warning(s) — ${report.pass ? "PASS" : "FAIL"}\n`
    );
  }
  return lines;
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

/** `--format <f>` (or the `--json` shorthand); unknown values are rejected. */
function formatFrom(flags: Flags): ReportFormat {
  if (flags.format === undefined) return flags.json ? "json" : "text";
  if (typeof flags.format === "string" && (REPORT_FORMATS as readonly string[]).includes(flags.format)) {
    return flags.format as ReportFormat;
  }
  throw new UsageError(`--format must be one of: ${REPORT_FORMATS.join(", ")} (got ${JSON.stringify(flags.format)})`);
}

/**
 * Run the rules and render the result. Shared by `validate` and `report`.
 * `--baseline <report.json>` judges the run by what it ADDED over that report.
 * Returns the exit code a gate should use.
 */
function emitValidation(cmd: "validate" | "report", positionals: string[], flags: Flags, codeOnly: boolean): number {
  const dir = positionals[0] ?? ".";
  const format = formatFrom(flags);
  const { report, stack, src } = runValidation(dir, flags, codeOnly);

  let comparison: BaselineComparison | undefined;
  if (flags.baseline !== undefined) {
    if (typeof flags.baseline !== "string") throw new UsageError("--baseline needs a file: --baseline <report.json>");
    if (!existsSync(flags.baseline)) throw new UsageError(`--baseline file not found: ${flags.baseline}. Create it with: dsmcp report --json`);
    comparison = compareToBaseline(report, parseBaseline(readFileSync(flags.baseline, "utf8"), flags.baseline));
  }

  let text: string;
  if (format === "text") {
    const lines: string[] = [describeRun(cmd, dir, stack, src, report.scannedFiles)];
    if (comparison) {
      const sign = comparison.delta > 0 ? "+" : "";
      lines.push(...reportLines({ ...report, findings: comparison.added }, false));
      lines.push(
        `\nscore ${report.score}/100 (baseline ${comparison.baselineScore}, ${sign}${comparison.delta}) — ` +
          `${comparison.added.length} new (${comparison.newErrors} error(s)), ${comparison.fixed.length} fixed, ` +
          `${comparison.unchanged} unchanged — ${comparison.newErrors ? "FAIL (new errors)" : "PASS"}\n`
      );
    } else {
      lines.push(...reportLines(report, true));
    }
    if (!report.scannedFiles) lines.push("  note: 0 files scanned — nothing was checked by the code rules (wrong path or stack?).\n");
    text = lines.join("");
  } else {
    text = formatReport(report, format, {
      version: packageVersion(),
      stack,
      theme: src.theme.name,
      baseDir: relative(process.cwd(), resolvePath(dir)).replace(/\\/g, "/"),
      // Theme findings have no source line: attach them to the theme's manifest when it lives in the repo.
      themeFile: src.origin === "default" ? undefined : relative(process.cwd(), join(src.dir, "manifest.json")).replace(/\\/g, "/"),
      comparison,
    });
  }

  if (flags.output !== undefined) {
    if (typeof flags.output !== "string") throw new UsageError("--output needs a file: --output <path>");
    writeFileSync(flags.output, text, "utf8");
    process.stdout.write(`✓ ${format} report -> ${flags.output} (score ${report.score}/100, ${report.errors} error(s), ${report.warnings} warning(s))\n`);
  } else {
    process.stdout.write(text);
  }
  // With a baseline only NEW errors fail; without one, any error does.
  return comparison ? (comparison.newErrors ? 1 : 0) : report.pass ? 0 : 1;
}

function cmdValidate(positionals: string[], flags: Flags): number {
  // 0/1 only — never 2 (generated hooks rely on this)
  return emitValidation("validate", positionals, flags, flags["code-only"] === true);
}

function cmdReport(positionals: string[], flags: Flags): number {
  emitValidation("report", positionals, flags, false);
  return 0; // report is an artifact — never fails the process
}

/**
 * Apply the deterministic fixes in place. `--dry-run` prints them without
 * writing. Only rewrites a file it actually changed.
 */
function cmdFix(positionals: string[], flags: Flags): number {
  const dir = positionals[0] ?? ".";
  const dryRun = flags["dry-run"] === true;
  const src = activeTheme(flags, dir);
  const stack = stackFrom(flags, src.stack);
  const files = collectProjectFiles(dir);
  const result = fixFiles(files, { stack, theme: src.theme, severityOverrides: src.severityOverrides });
  const changed = result.files.filter((f) => f.applied.length);

  if (!dryRun) {
    for (const f of changed) writeFileSync(join(dir, f.path), f.content, "utf8");
  }
  if (flags.json) {
    process.stdout.write(
      JSON.stringify(
        {
          dryRun,
          stack,
          applied: result.appliedCount,
          files: changed.map((f) => ({ path: f.path, applied: f.applied })),
          before: result.before,
          after: result.after,
        },
        null,
        2
      ) + "\n"
    );
    return 0;
  }
  process.stdout.write(describeRun(dryRun ? "fix --dry-run" : "fix", dir, stack, src, files.length));
  for (const f of changed) {
    process.stdout.write(`\n  ${f.path}\n`);
    for (const a of f.applied) {
      process.stdout.write(`    ${a.line}: [${a.ruleId}]\n      - ${a.before}\n      + ${a.after}\n`);
    }
  }
  const verb = dryRun ? "would apply" : "applied";
  process.stdout.write(
    `\n${verb} ${result.appliedCount} fix(es) in ${changed.length} file(s) — score ${result.before.score} -> ${result.after.score}/100\n`
  );
  const left = result.after.findings.length;
  if (left) {
    process.stdout.write(
      `${left} finding(s) need a decision and were left alone (${result.after.errors} error(s), ${result.after.warnings} warning(s)). Run \`dsmcp validate\` to see them.\n`
    );
  }
  if (!files.length) process.stdout.write("  note: 0 files scanned — nothing was checked (wrong path?).\n");
  return 0;
}

const IMPORT_USAGE =
  "import: usage:\n" +
  "  dsmcp import --from css      --file tokens.css\n" +
  "  dsmcp import --from tailwind --file tailwind.config.js\n" +
  "  dsmcp import --from dtcg     --file tokens.json | <folder of per-mode files> | light=l.json,dark=d.json[,*=shared.json]\n" +
  "  dsmcp import --from figma    --file variables.json | --figma-file <fileKey>   (token: FIGMA_TOKEN env)\n" +
  "  add --out <dir> to save the result as a theme directory, --name <name> to name it";

const readJson = (file: string): unknown => {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch (err) {
    throw new Error(`${file}: ${(err as Error).message}`);
  }
};

/** `Light.tokens.json` -> `light`; `Dark Mode.json` -> `dark-mode`. */
function modeNameFromFile(fileName: string): string {
  const stem = fileName.replace(/\.json$/i, "").replace(/\.tokens$/i, "");
  return stem.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "default";
}

/** Deep-merge DTCG documents; later ones win, tokens (objects with `$value`) are replaced whole. */
function mergeDtcg(docs: unknown[]): Record<string, unknown> {
  const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
  const merge = (into: Record<string, unknown>, from: Record<string, unknown>): void => {
    for (const [k, v] of Object.entries(from)) {
      const cur = into[k];
      if (isObj(cur) && isObj(v) && !("$value" in cur) && !("$value" in v)) merge(cur, v);
      else into[k] = isObj(v) ? structuredClone(v) : v;
    }
  };
  const out: Record<string, unknown> = {};
  for (const d of docs) if (isObj(d)) merge(out, d);
  return out;
}

/**
 * `--from dtcg --file …`: one document, a folder of per-mode files, `mode=file`
 * pairs (with optional `*=shared.json`), or an index.json written by `dsmcp export`.
 */
function dtcgInput(file: string): { document?: unknown; modes?: Record<string, unknown>; defaultMode?: string } {
  // A folder of per-mode files (e.g. an unzipped Figma "Export modes"): one mode per file.
  if (!file.includes("=") && !file.includes(",") && existsSync(file) && statSync(file).isDirectory()) {
    const names = readdirSync(file).filter((n) => n.toLowerCase().endsWith(".json") && n.toLowerCase() !== "index.json").sort();
    if (!names.length) throw new UsageError(`--file: no .json files in ${file}`);
    const modes: Record<string, unknown> = {};
    for (const n of names) modes[modeNameFromFile(n)] = readJson(join(file, n));
    return { modes };
  }
  if (file.includes("=") || file.includes(",")) {
    const modes: Record<string, unknown> = {};
    const shared: unknown[] = [];
    for (const entry of file.split(",").map((s) => s.trim()).filter(Boolean)) {
      const eq = entry.indexOf("=");
      const mode = eq < 0 ? "*" : entry.slice(0, eq).trim();
      const path = eq < 0 ? entry : entry.slice(eq + 1).trim();
      if (!mode || !path) throw new UsageError(`--file: expected mode=path (or *=path for a file shared by every mode), got '${entry}'`);
      // A bare folder among the entries: each of its files is a mode.
      if (eq < 0 && existsSync(path) && statSync(path).isDirectory()) {
        for (const n of readdirSync(path).filter((x) => x.toLowerCase().endsWith(".json") && x.toLowerCase() !== "index.json").sort()) {
          modes[modeNameFromFile(n)] = readJson(join(path, n));
        }
        continue;
      }
      // `*=primitives.json` (or a bare path): tokens every mode shares — e.g. the
      // primitives collection that a Figma semantic collection's aliases point into.
      if (mode === "*") shared.push(readJson(path));
      else modes[mode] = readJson(path);
    }
    if (!Object.keys(modes).length) throw new UsageError("--file: give at least one mode=path entry (a lone shared file has no mode).");
    for (const mode of Object.keys(modes)) modes[mode] = mergeDtcg([...shared, modes[mode]]);
    return { modes };
  }
  const doc = readJson(file) as { modes?: Array<{ name?: string; file?: string }>; defaultMode?: string };
  if (Array.isArray(doc?.modes) && doc.modes.every((m) => typeof m?.name === "string" && typeof m?.file === "string")) {
    const modes: Record<string, unknown> = {};
    for (const m of doc.modes) modes[m.name!] = readJson(join(dirname(file), m.file!));
    return { modes, defaultMode: doc.defaultMode };
  }
  return { document: doc };
}

async function cmdImport(flags: Flags): Promise<number> {
  const from = typeof flags.from === "string" ? flags.from : "";
  const file = typeof flags.file === "string" ? flags.file : "";
  const figmaKey = typeof flags["figma-file"] === "string" ? flags["figma-file"] : "";
  if (!["css", "tailwind", "dtcg", "figma"].includes(from) || (!file && !(from === "figma" && figmaKey))) {
    throw new UsageError(IMPORT_USAGE);
  }
  // Default name: the file's own, or its folder's when the file is a generic index.json.
  const stem = basename(file || figmaKey).replace(/\.[^.]+$/, "");
  const name =
    typeof flags.name === "string" ? flags.name : stem === "index" && file ? basename(dirname(resolvePath(file))) : stem;
  let result;
  try {
    if (from === "css") {
      result = importTheme({ format: "css", source: readFileSync(file, "utf8"), name });
    } else if (from === "tailwind") {
      const abs = resolvePath(process.cwd(), file);
      const config = file.endsWith(".json") ? readJson(abs) : createRequire(import.meta.url)(abs);
      result = importTheme({ format: "tailwind", config, name });
    } else if (from === "dtcg") {
      result = importTheme({ format: "dtcg", ...dtcgInput(file), name });
    } else {
      const data = file
        ? readJson(file)
        : await fetchFigmaVariables({ fileKey: figmaKey, token: process.env.FIGMA_TOKEN, baseUrl: process.env.FIGMA_API_BASE });
      result = importTheme({ format: "figma", data, name });
    }
  } catch (err) {
    if (err instanceof UsageError) throw err;
    process.stderr.write(`✗ import failed: ${(err as Error).message}\n`);
    return 1;
  }

  let saved: { out: string; written: string[]; skipped: string[] } | undefined;
  if (flags.out !== undefined) {
    const out = requireOut("import", flags);
    saved = { out, ...writeFiles(out, themeToFiles(result.theme)) };
  }
  if (flags.json) {
    process.stdout.write(JSON.stringify(saved ? { ...result, saved } : result, null, 2) + "\n");
    return 0;
  }
  process.stdout.write(`imported '${result.theme.name}' — modes: ${result.theme.modes.map((m) => m.name).join(", ")}\n`);
  process.stdout.write(`compliance score ${result.report.score}/100\n\nGaps:\n`);
  for (const g of result.gaps) process.stdout.write(`  - ${g}\n`);
  if (saved) {
    process.stdout.write(`\n✓ theme directory -> ${saved.out} (written: ${saved.written.length}, kept existing: ${saved.skipped.length})\n`);
    process.stdout.write(`  Activate it: add  "theme": "${saved.out.replace(/\\/g, "/")}"  to ${CONFIG_FILE}, then run \`dsmcp doctor\`.\n`);
  } else {
    process.stdout.write("\n(nothing was saved — add --out <dir> to write it as a theme directory)\n");
  }
  return 0;
}

/** Write the active theme as standard DTCG JSON (one file per mode). */
function cmdExport(flags: Flags): number {
  const format = flags.format === undefined ? "dtcg" : flags.format;
  if (format !== "dtcg") throw new UsageError(`export: --format must be dtcg (got ${JSON.stringify(format)})`);
  const out = requireOut("export", flags);
  const { theme } = activeTheme(flags);
  const files = exportDtcg(theme, { modes: parseModes(flags), resolved: flags.resolved === true });
  const w = writeFiles(out, files);
  process.stdout.write(
    `✓ exported '${theme.name}' as DTCG -> ${out} [${w.written.length} files: one tokens.<mode>.json per mode + index.json]\n` +
      `  aliases ${flags.resolved === true ? "resolved to final values" : "kept as {references} (use --resolved to flatten)"}; derived colors are written as hex.\n`
  );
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

async function main(): Promise<void> {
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
      case "fix":
        code = cmdFix(positionals, flags);
        break;
      case "import":
        code = await cmdImport(flags);
        break;
      case "export":
        code = cmdExport(flags);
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

void main();
