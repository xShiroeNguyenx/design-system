/**
 * Raw-value rules beyond color (PLAN §5: "no raw spacing/radius/shadow literals
 * when a token exists"). Four code-kind rules sharing one declaration walker:
 *
 *  - no-raw-spacing: px/rem/em/pt literals in padding / margin / gap,
 *  - no-raw-radius:  px/rem/em/pt literals in border-radius (and corner longhands),
 *  - no-raw-shadow:  a hand-written box-shadow instead of an elevation token,
 *  - no-raw-font:    px/rem/pt font-size, or a font-family that is not a token.
 *
 * Deliberately NARROW (false positives are what kills adoption):
 *  - only those properties — widths, heights, max-widths, grid tracks, borders
 *    and offsets are layout, not scale, and are never flagged;
 *  - `0`, percentages, viewport units, keywords and anything inside `var(...)`
 *    are fine; `font-size` also accepts `em` (a relative size is not drift);
 *  - custom-property DEFINITIONS (`--x: 12px`) are how tokens are declared;
 *  - `/* dsmcp-ignore <rule-id>: <reason> *​/` before the declaration or its rule
 *    is the escape hatch.
 *
 * Severity is `warning`: these lower the score without failing `validate`, so
 * adopting the rules never blocks a project that was passing before them.
 */

import postcss, { Declaration, ChildNode } from "postcss";
import { Finding, SourceFile } from "./types.js";
import { cssTemplates, inlineStyleDecls, isScript } from "./jsx-scan.js";

export type RawValueRuleId = "no-raw-spacing" | "no-raw-radius" | "no-raw-shadow" | "no-raw-font";

/** File kinds whose `<style>` blocks / inline styles hold CSS. */
const MARKUP_EXT = [".html", ".htm", ".vue", ".svelte", ".astro"];

const SPACING_PROP = /^(padding|margin)(-(top|right|bottom|left|inline|block)(-(start|end))?)?$|^(row-|column-)?gap$/;
const RADIUS_PROP = /^border(-(top|bottom|start|end)-(left|right|start|end))?-radius$/;
const ABS_LENGTH = /(?<![\w.#-])(\d*\.?\d+)(px|rem|em|pt)\b/g;
const CSS_WIDE = /^(inherit|initial|unset|revert|revert-layer)$/i;

/** Drop every `var(...)` (incl. nested fallbacks) so only authored literals remain. */
function stripVars(value: string): string {
  let out = value;
  let prev: string;
  do {
    prev = out;
    out = out.replace(/var\([^()]*\)/g, " ");
  } while (out !== prev);
  return out;
}

/** Non-zero absolute lengths in a value, e.g. ["12px", "1.5rem"]. */
function rawLengths(value: string, units: string[]): string[] {
  const out: string[] = [];
  for (const m of stripVars(value).matchAll(ABS_LENGTH)) {
    if (!units.includes(m[2])) continue;
    if (Number(m[1]) === 0) continue;
    out.push(m[0]);
  }
  return out;
}

interface Hit {
  ruleId: RawValueRuleId;
  message: string;
}

/** Pure decision: which raw-value rules does this declaration break? */
export function classifyDeclaration(prop: string, value: string): Hit[] {
  const p = prop.trim().toLowerCase();
  const v = value.trim();
  if (p.startsWith("--") || CSS_WIDE.test(v)) return [];

  if (SPACING_PROP.test(p)) {
    return rawLengths(v, ["px", "rem", "em", "pt"]).map((raw) => ({
      ruleId: "no-raw-spacing" as const,
      message: `Raw length '${raw}' in '${p}'. Use a spacing token: var(--space-*).`,
    }));
  }
  if (RADIUS_PROP.test(p)) {
    return rawLengths(v, ["px", "rem", "em", "pt"]).map((raw) => ({
      ruleId: "no-raw-radius" as const,
      message: `Raw length '${raw}' in '${p}'. Use a radius token: var(--radius-*).`,
    }));
  }
  if (p === "box-shadow") {
    if (/^none$/i.test(v)) return [];
    // Anything left after removing var() that still carries a number is hand-authored.
    if (/\d/.test(stripVars(v))) {
      return [{
        ruleId: "no-raw-shadow",
        message: `Hand-written box-shadow '${v}'. Use an elevation token: var(--elevation-*).`,
      }];
    }
    return [];
  }
  if (p === "font-size") {
    return rawLengths(v, ["px", "rem", "pt"]).map((raw) => ({
      ruleId: "no-raw-font" as const,
      message: `Raw length '${raw}' in 'font-size'. Use a type-scale token: var(--font-size-*).`,
    }));
  }
  if (p === "font-family") {
    if (v.includes("var(")) return [];
    return [{
      ruleId: "no-raw-font",
      message: `Raw font stack in 'font-family'. Use var(--font-family-sans) / var(--font-family-mono) so the typeface axis applies.`,
    }];
  }
  return [];
}

function ignoredRules(node: ChildNode | undefined): Set<string> {
  const out = new Set<string>();
  for (let n = node?.prev(); n && n.type === "comment"; n = n.prev()) {
    const m = n.text.match(/dsmcp-ignore\s+([\w-]+)/);
    if (m) out.add(m[1]);
  }
  return out;
}

function scanCss(css: string, file: string, baseLine: number): Finding[] {
  const findings: Finding[] = [];
  let root;
  try {
    root = postcss.parse(css);
  } catch {
    return findings; // unparseable fragment — skip
  }
  root.walkDecls((decl: Declaration) => {
    const hits = classifyDeclaration(decl.prop, decl.value);
    if (!hits.length) return;
    const ignored = new Set([
      ...ignoredRules(decl),
      ...ignoredRules(decl.parent?.type === "rule" ? (decl.parent as ChildNode) : undefined),
    ]);
    for (const hit of hits) {
      if (ignored.has(hit.ruleId)) continue;
      findings.push({
        ruleId: hit.ruleId,
        severity: "warning",
        file,
        line: baseLine + (decl.source?.start?.line ?? 1),
        column: decl.source?.start?.column,
        snippet: `${decl.prop}: ${decl.value}`,
        message: hit.message,
      });
    }
  });
  return findings;
}

function lineOf(content: string, index: number): number {
  let line = 1;
  for (let i = 0; i < index && i < content.length; i++) if (content[i] === "\n") line++;
  return line;
}

/** All four raw-value rules over one file (CSS, or markup with <style> / inline styles). */
export function checkRawValues(file: SourceFile): Finding[] {
  const { path, content } = file;
  if (path.endsWith(".css")) return scanCss(content, path, 0);

  // JS / JSX / TSX: CSS-in-JS templates + literal entries of style={{…}} objects.
  if (isScript(path)) {
    const out: Finding[] = [];
    for (const t of cssTemplates(content)) {
      out.push(...scanCss(`.dsmcp-template{${t.css}}`, path, t.line - 1));
    }
    for (const d of inlineStyleDecls(content)) {
      for (const hit of classifyDeclaration(d.prop, d.value)) {
        out.push({
          ruleId: hit.ruleId,
          severity: "warning",
          file: path,
          line: d.line,
          snippet: d.snippet,
          message: hit.message,
        });
      }
    }
    return out;
  }
  if (!MARKUP_EXT.some((e) => path.endsWith(e))) return [];

  const findings: Finding[] = [];
  const styleRe = /<style[^>]*>([\s\S]*?)<\/style>/gi;
  let m: RegExpExecArray | null;
  while ((m = styleRe.exec(content))) {
    findings.push(...scanCss(m[1], path, lineOf(content, m.index) - 1));
  }
  const attrRe = /\sstyle\s*=\s*"([^"]*)"/gi;
  while ((m = attrRe.exec(content))) {
    for (const d of m[1].split(";")) {
      const idx = d.indexOf(":");
      if (idx < 0) continue;
      const prop = d.slice(0, idx).trim();
      const value = d.slice(idx + 1).trim();
      for (const hit of classifyDeclaration(prop, value)) {
        findings.push({
          ruleId: hit.ruleId,
          severity: "warning",
          file: path,
          line: lineOf(content, m.index),
          snippet: `style="...${prop}: ${value}..."`,
          message: hit.message,
        });
      }
    }
  }
  return findings;
}

/** One parse per file set, shared by the four per-rule detectors below. */
const scanCache = new WeakMap<SourceFile[], Finding[]>();

/** Findings for one rule id (the engine registers each rule separately). */
export function rawValueDetector(ruleId: RawValueRuleId): (files: SourceFile[]) => Finding[] {
  return (files) => {
    let all = scanCache.get(files);
    if (!all) {
      all = files.flatMap((f) => checkRawValues(f));
      scanCache.set(files, all);
    }
    return all.filter((f) => f.ruleId === ruleId);
  };
}
