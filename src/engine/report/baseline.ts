/**
 * Baseline comparison: judge a change by what it ADDS, not by the debt that was
 * already there. A legacy project with 200 findings cannot adopt a gate that
 * fails on all of them — but it can adopt "no new errors".
 *
 * Findings are matched by a fingerprint that ignores line numbers, so code
 * moving up or down a file is not a "new" finding.
 */

import { ComplianceReport, Finding } from "../rules/types.js";

/** Stable identity of a finding across edits that only shift lines. */
export function fingerprint(f: Finding): string {
  // The message can embed positions/values that are already in `snippet`; the
  // snippet (or, for theme findings, token + mode) is the real identity.
  const what = f.snippet ?? f.tokenPath ?? f.message;
  return [f.ruleId, f.file ?? "", f.mode ?? "", what.replace(/\s+/g, " ").trim()].join("|");
}

export interface BaselineComparison {
  /** Findings present now but not in the baseline. */
  added: Finding[];
  /** Baseline findings that are gone. */
  fixed: Finding[];
  /** Count of findings present in both. */
  unchanged: number;
  score: number;
  baselineScore: number;
  /** score − baselineScore. */
  delta: number;
  /** New error-severity findings — what a gate should fail on. */
  newErrors: number;
}

/** Parse a baseline file's JSON (a `dsmcp report --json` report). Throws with the reason if it is not one. */
export function parseBaseline(text: string, source = "baseline"): ComplianceReport {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (err) {
    throw new Error(`${source} is not valid JSON (${(err as Error).message}). Create it with: dsmcp report --json`);
  }
  const r = raw as Partial<ComplianceReport>;
  if (!r || !Array.isArray(r.findings) || typeof r.score !== "number") {
    throw new Error(`${source} is not a dsmcp report (needs "findings" and "score"). Create it with: dsmcp report --json`);
  }
  return r as ComplianceReport;
}

/** Compare a report with a baseline report (multiset match on fingerprints). */
export function compareToBaseline(report: ComplianceReport, baseline: ComplianceReport): BaselineComparison {
  const remaining = new Map<string, Finding[]>();
  for (const f of baseline.findings) {
    const key = fingerprint(f);
    remaining.set(key, [...(remaining.get(key) ?? []), f]);
  }
  const added: Finding[] = [];
  let unchanged = 0;
  for (const f of report.findings) {
    const bucket = remaining.get(fingerprint(f));
    if (bucket?.length) {
      bucket.pop();
      unchanged++;
    } else {
      added.push(f);
    }
  }
  const fixed = [...remaining.values()].flat();
  return {
    added,
    fixed,
    unchanged,
    score: report.score,
    baselineScore: baseline.score,
    delta: report.score - baseline.score,
    newErrors: added.filter((f) => f.severity === "error").length,
  };
}
