/**
 * Report formats for CI. All pure: a ComplianceReport in, a string out.
 *
 *  - sarif     SARIF 2.1.0 — GitHub code scanning shows each finding on its line
 *              in the pull request and tracks it across commits.
 *  - github    GitHub Actions workflow commands (`::error file=…,line=…::…`) —
 *              inline annotations with no extra setup or permissions.
 *  - markdown  a summary table for `$GITHUB_STEP_SUMMARY` or a PR comment.
 */

import { ComplianceReport, Finding } from "../rules/types.js";
import { RULE_DEFS } from "../rules/defs.js";
import { BaselineComparison, fingerprint } from "./baseline.js";

export const REPORT_FORMATS = ["text", "json", "sarif", "github", "markdown"] as const;
export type ReportFormat = (typeof REPORT_FORMATS)[number];

export interface FormatContext {
  /** Tool version (for SARIF). */
  version: string;
  /** Stack the rules ran for. */
  stack: string;
  /** Theme name. */
  theme: string;
  /**
   * Path of the scanned directory relative to the repository root, `/`-separated
   * ("" or "." when it IS the root). Finding paths are relative to the scanned
   * directory; CI needs them relative to the repo.
   */
  baseDir?: string;
  /**
   * Repo-relative file that theme findings (contrast, completeness) are attached
   * to — they have no source line of their own. Defaults to the project config.
   */
  themeFile?: string;
  comparison?: BaselineComparison;
}

const INFO_URI = "https://github.com/xShiroeNguyenx/design-system#readme";

function repoPath(file: string, baseDir?: string): string {
  const base = (baseDir ?? "").replace(/\\/g, "/").replace(/^\.\/?/, "").replace(/\/+$/, "");
  return base ? `${base}/${file}` : file;
}

const themeFileOf = (ctx: FormatContext): string => ctx.themeFile ?? repoPath("theme-governance.config.json", ctx.baseDir);

// ---------------------------------------------------------------------------
// SARIF
// ---------------------------------------------------------------------------

export function toSarif(report: ComplianceReport, ctx: FormatContext): string {
  const ruleIds = [...new Set([...RULE_DEFS.map((r) => r.id), ...report.findings.map((f) => f.ruleId)])];
  const rules = ruleIds.map((id) => {
    const def = RULE_DEFS.find((r) => r.id === id);
    return {
      id,
      name: id,
      shortDescription: { text: def?.summary ?? id },
      helpUri: INFO_URI,
      defaultConfiguration: { level: def?.severity ?? "warning" },
    };
  });
  const results = report.findings.map((f) => ({
    ruleId: f.ruleId,
    ruleIndex: ruleIds.indexOf(f.ruleId),
    level: f.severity,
    message: { text: f.suggestedFix ? `${f.message} Fix: ${f.suggestedFix}` : f.message },
    locations: [
      {
        physicalLocation: {
          artifactLocation: { uri: f.file ? repoPath(f.file, ctx.baseDir) : themeFileOf(ctx) },
          region: { startLine: f.line ?? 1, ...(f.column ? { startColumn: f.column } : {}) },
        },
      },
    ],
    partialFingerprints: { "dsmcp/v1": fingerprint(f) },
    properties: { ...(f.mode ? { mode: f.mode } : {}), ...(f.tokenPath ? { token: f.tokenPath } : {}) },
  }));
  const sarif = {
    $schema: "https://json.schemastore.org/sarif-2.1.0.json",
    version: "2.1.0",
    runs: [
      {
        tool: { driver: { name: "dsmcp", version: ctx.version, informationUri: INFO_URI, rules } },
        results,
        properties: { score: report.score, stack: ctx.stack, theme: ctx.theme, scannedFiles: report.scannedFiles ?? 0 },
      },
    ],
  };
  return JSON.stringify(sarif, null, 2) + "\n";
}

// ---------------------------------------------------------------------------
// GitHub Actions annotations
// ---------------------------------------------------------------------------

/** Escape per the workflow-command grammar (data vs. property positions). */
const escData = (s: string): string => s.replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A");
const escProp = (s: string): string => escData(s).replace(/:/g, "%3A").replace(/,/g, "%2C");

export function toGithubAnnotations(report: ComplianceReport, ctx: FormatContext): string {
  // With a baseline, annotate only what the change introduced.
  const findings = ctx.comparison ? ctx.comparison.added : report.findings;
  const lines = findings.map((f) => {
    const props = [
      `file=${escProp(f.file ? repoPath(f.file, ctx.baseDir) : themeFileOf(ctx))}`,
      `line=${f.line ?? 1}`,
      ...(f.column ? [`col=${f.column}`] : []),
      `title=${escProp(`dsmcp ${f.ruleId}${f.mode ? ` (${f.mode})` : ""}`)}`,
    ].join(",");
    const text = f.suggestedFix ? `${f.message} Fix: ${f.suggestedFix}` : f.message;
    return `::${f.severity} ${props}::${escData(text)}`;
  });
  lines.push(summaryLine(report, ctx));
  return lines.join("\n") + "\n";
}

function summaryLine(report: ComplianceReport, ctx: FormatContext): string {
  const base = `dsmcp: score ${report.score}/100 — ${report.errors} error(s), ${report.warnings} warning(s)`;
  if (!ctx.comparison) return `${base} — ${report.pass ? "PASS" : "FAIL"}`;
  const c = ctx.comparison;
  const sign = c.delta > 0 ? "+" : "";
  return `${base} (baseline ${c.baselineScore}, ${sign}${c.delta}); ${c.added.length} new, ${c.fixed.length} fixed — ${c.newErrors ? "FAIL (new errors)" : "PASS"}`;
}

// ---------------------------------------------------------------------------
// Markdown
// ---------------------------------------------------------------------------

/** Keep a table cell on one line and literal. */
const cell = (s: string): string => s.replace(/\|/g, "\\|").replace(/\s*\n\s*/g, " ").trim();

function table(findings: Finding[], ctx: FormatContext, limit: number): string {
  if (!findings.length) return "";
  const rows = findings.slice(0, limit).map((f) => {
    const where = f.file ? `\`${repoPath(f.file, ctx.baseDir)}${f.line ? ":" + f.line : ""}\`` : `theme${f.mode ? ` · ${f.mode}` : ""}`;
    return `| ${f.severity === "error" ? "❌" : "⚠️"} | \`${f.ruleId}\` | ${where} | ${cell(f.message)} |`;
  });
  const more = findings.length > limit ? `\n\n…and ${findings.length - limit} more.` : "";
  return `| | Rule | Where | Finding |\n|---|---|---|---|\n${rows.join("\n")}${more}`;
}

export function toMarkdown(report: ComplianceReport, ctx: FormatContext, limit = 50): string {
  const c = ctx.comparison;
  const failing = c ? c.newErrors > 0 : !report.pass;
  const out: string[] = [`## ${failing ? "❌" : "✅"} dsmcp — design-system compliance`, ""];
  if (c) {
    const sign = c.delta > 0 ? "+" : "";
    out.push(
      `**Score ${report.score}/100** (baseline ${c.baselineScore}, ${sign}${c.delta}) · ` +
        `${c.added.length} new · ${c.fixed.length} fixed · ${c.unchanged} unchanged`
    );
  } else {
    out.push(`**Score ${report.score}/100** · ${report.errors} error(s) · ${report.warnings} warning(s)`);
  }
  out.push("", `Stack \`${ctx.stack}\` · theme \`${ctx.theme}\` · ${report.scannedFiles ?? 0} file(s) scanned`, "");
  if (!(report.scannedFiles ?? 0)) out.push("> ⚠️ 0 files were scanned — the code rules checked nothing (wrong path or stack?).", "");

  if (c) {
    out.push(c.added.length ? "### New in this change\n\n" + table(c.added, ctx, limit) : "No new findings. 🎉", "");
    if (c.fixed.length) out.push(`### Fixed\n\n${c.fixed.length} finding(s) from the baseline are gone.`, "");
  } else {
    out.push(report.findings.length ? table(report.findings, ctx, limit) : "No findings. 🎉", "");
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trimEnd() + "\n";
}

/** Render `report` in `format` (the text format lives in the CLI). */
export function formatReport(report: ComplianceReport, format: Exclude<ReportFormat, "text">, ctx: FormatContext): string {
  switch (format) {
    case "json":
      return JSON.stringify(ctx.comparison ? { ...report, comparison: ctx.comparison } : report, null, 2) + "\n";
    case "sarif":
      return toSarif(report, ctx);
    case "github":
      return toGithubAnnotations(report, ctx);
    case "markdown":
      return toMarkdown(report, ctx);
  }
}
