/**
 * Auto-fix (`dsmcp fix`, MCP `fix_code`): apply the fixes that are
 * DETERMINISTIC — and only those.
 *
 *  - no-raw-color   a hex equal to a token that has that value in EVERY mode
 *                   (a primitive) -> var(--token); rendering cannot change
 *  - no-raw-spacing / no-raw-radius / no-raw-font
 *                   a length that sits exactly on the scale   -> var(--token)
 *  - single-mode-strategy   `.dark` selector -> `[data-theme="dark"]`
 *
 * Everything else is left untouched and stays in the report: an off-scale
 * length, an rgb() color, a hand-written shadow, a missing interactive state or
 * a contrast failure all need a decision, and a tool that guesses one silently
 * is worse than a finding.
 *
 * Pure: takes file contents, returns new contents + what changed. Callers write.
 */

import { Stack, ThemeDefinition } from "../tokens/types.js";
import { Finding, SourceFile, ComplianceReport, buildReport } from "./types.js";
import { runCodeRules, applySeverityOverrides } from "./engine.js";
import { suggestFix } from "./fix.js";

export interface AppliedFix {
  ruleId: string;
  line: number;
  before: string;
  after: string;
}

export interface FixedFile {
  path: string;
  /** New content (identical to the input when nothing was applied). */
  content: string;
  applied: AppliedFix[];
}

export interface FixResult {
  files: FixedFile[];
  /** Total fixes applied across files. */
  appliedCount: number;
  /** Code-rule report before fixing. */
  before: ComplianceReport;
  /** Code-rule report after fixing — what still needs a human (or model) decision. */
  after: ComplianceReport;
}

const escapeRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Files where a `.dark` SELECTOR can be rewritten (not prose or JS strings). */
const SELECTOR_FILES = [".css", ".html", ".htm", ".vue", ".svelte", ".astro"];

/** How far past the reported line a multi-line declaration may run. */
const MAX_DECL_LINES = 8;

/** The raw literal a finding is about: the first quoted chunk of its message. */
function rawLiteral(finding: Finding): string | undefined {
  return finding.message.match(/'([^']+)'/)?.[1];
}

/**
 * Replace the first standalone occurrence of `raw` on/after `lineIdx`, staying
 * inside the declaration (stops at `}` or after MAX_DECL_LINES). Lines that
 * DEFINE a custom property are skipped: `--brand: #fff` is a token definition.
 */
function replaceLiteral(lines: string[], lineIdx: number, raw: string, replacement: string): number {
  const re = new RegExp(`(?<![\\w#.-])${escapeRe(raw)}(?![\\w-])`, "i");
  for (let i = lineIdx; i < lines.length && i <= lineIdx + MAX_DECL_LINES; i++) {
    if (!/^\s*--[\w-]+\s*:/.test(lines[i]) && re.test(lines[i])) {
      lines[i] = lines[i].replace(re, () => replacement);
      return i;
    }
    if (i > lineIdx && lines[i].includes("}")) break;
  }
  return -1;
}

/** Apply every deterministic fix for `findings` to one file's content. */
export function fixContent(file: SourceFile, findings: Finding[], theme: ThemeDefinition): FixedFile {
  // Keep the file's own line endings: split on \n only, any \r stays on its line.
  const lines = file.content.split("\n");
  const applied: AppliedFix[] = [];

  for (const f of findings) {
    if (f.file !== file.path || !f.line) continue;
    const idx = f.line - 1;
    if (idx < 0 || idx >= lines.length) continue;

    if (f.ruleId === "single-mode-strategy") {
      if (!SELECTOR_FILES.some((e) => file.path.endsWith(e))) continue;
      const re = /(^|[\s,>{])\.dark\b/;
      if (!re.test(lines[idx])) continue;
      const before = lines[idx];
      lines[idx] = before.replace(re, (_, lead: string) => `${lead}[data-theme="dark"]`);
      applied.push({ ruleId: f.ruleId, line: f.line, before: before.trim(), after: lines[idx].trim() });
      continue;
    }

    // preserveRendering: a color is only swapped for a token with the same value
    // in every mode, so an automatic rewrite never changes a pixel.
    const fix = suggestFix(f, theme, { preserveRendering: true });
    const raw = rawLiteral(f);
    if (!fix.fixable || !fix.replacement || !raw) continue;
    const beforeLines = lines.slice(idx, idx + MAX_DECL_LINES + 1);
    const at = replaceLiteral(lines, idx, raw, fix.replacement);
    if (at < 0) continue; // e.g. a numeric JSX value (`padding: 12`) — no literal to swap
    applied.push({ ruleId: f.ruleId, line: at + 1, before: beforeLines[at - idx].trim(), after: lines[at].trim() });
  }

  return { path: file.path, content: lines.join("\n"), applied };
}

export interface FixOptions {
  stack: Stack;
  theme: ThemeDefinition;
  severityOverrides?: Record<string, "error" | "warning" | "off">;
}

/** Fix a set of in-memory files and report before / after. */
export function fixFiles(files: SourceFile[], opts: FixOptions): FixResult {
  const grade = (fs: SourceFile[]) => applySeverityOverrides(runCodeRules(fs, opts.stack), opts.severityOverrides);
  const beforeFindings = grade(files);
  const fixed = files.map((f) => fixContent(f, beforeFindings, opts.theme));
  const afterFindings = grade(fixed.map((f) => ({ path: f.path, content: f.content })));
  return {
    files: fixed,
    appliedCount: fixed.reduce((n, f) => n + f.applied.length, 0),
    before: buildReport(beforeFindings),
    after: buildReport(afterFindings),
  };
}
