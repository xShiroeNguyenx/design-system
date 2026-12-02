/**
 * Accessibility rules that generated UI breaks most often.
 *
 *  - focus-indicator: `outline: none` with nothing in its place. On a `:focus`
 *    selector that is unambiguous (error). On a resting selector it is only a
 *    problem when no `:focus` / `:focus-visible` rule for the same element
 *    restores an indicator anywhere in the scanned files (warning — the style
 *    may live somewhere we cannot see). Tailwind: `outline-none` in a class list
 *    with no `focus-visible:` / `focus:` ring, outline, border or shadow.
 *  - target-size: a real control (button / form field) sized under 24×24 CSS px,
 *    the WCAG 2.2 AA minimum (2.5.8). Links are exempt (inline targets are).
 *    Only literal sizes are judged: a `var()` size is the theme's business.
 *  - interactive-completeness-dart: a tappable built from `GestureDetector`,
 *    which has no hover / focus / pressed feedback and is not keyboard
 *    focusable, or a Material control with its ink feedback switched off.
 *
 * Escape hatch everywhere: a `dsmcp-ignore <rule-id>` comment before the
 * rule / tag / call.
 */

import postcss, { Rule, ChildNode } from "postcss";
import { Finding, SourceFile } from "./types.js";
import { classifyInteractive } from "./interactive.js";
import { classValues, cssTemplates, hasSpread, isScript, lineOf, openTags } from "./jsx-scan.js";

const MARKUP_EXT = [".html", ".htm", ".vue", ".svelte", ".astro"];
const isMarkup = (path: string): boolean => MARKUP_EXT.some((e) => path.endsWith(e));

/** WCAG 2.2 SC 2.5.8 (AA): pointer targets are at least 24×24 CSS px. */
export const MIN_TARGET_PX = 24;

/** Every block of CSS a file carries, with the line offset to add to a declaration's line. */
function cssBlocks(file: SourceFile): Array<{ css: string; baseLine: number }> {
  const { path, content } = file;
  if (path.endsWith(".css")) return [{ css: content, baseLine: 0 }];
  if (isScript(path)) {
    return cssTemplates(content).map((t) => ({ css: `.dsmcp-template{${t.css}}`, baseLine: t.line - 1 }));
  }
  if (!isMarkup(path)) return [];
  const out: Array<{ css: string; baseLine: number }> = [];
  const styleRe = /<style[^>]*>([\s\S]*?)<\/style>/gi;
  let m: RegExpExecArray | null;
  while ((m = styleRe.exec(content))) out.push({ css: m[1], baseLine: lineOf(content, m.index) - 1 });
  return out;
}

function ignored(node: ChildNode, ruleId: string): boolean {
  for (let n = node.prev(); n && n.type === "comment"; n = n.prev()) {
    if (new RegExp(`dsmcp-ignore\\s+${ruleId}\\b`).test(n.text)) return true;
  }
  return false;
}

const rightmost = (selector: string): string => selector.trim().split(/\s*[>+~]\s*|\s+/).pop() ?? selector;
/** A compound with its pseudo-classes / pseudo-elements removed: `.btn:hover::before` -> `.btn`. */
const baseOf = (selector: string): string => rightmost(selector).replace(/::?[\w-]+(\([^)]*\))?/g, "");
const isFocusSelector = (selector: string): boolean => /:focus(-visible|-within)?\b/.test(selector);

const REMOVES_OUTLINE = (prop: string, value: string): boolean =>
  (prop === "outline" && /^(none|0|0px)(\s+!important)?$/i.test(value.trim())) ||
  (prop === "outline-style" && /^none\b/i.test(value.trim())) ||
  (prop === "outline-width" && /^0(px)?\b/i.test(value.trim()));

/** Does this rule draw some visible focus indicator of its own? */
function hasIndicator(rule: Rule): boolean {
  let found = false;
  rule.each((node) => {
    if (node.type !== "decl") return;
    const prop = node.prop.toLowerCase();
    const value = node.value.trim();
    if (/^(none|0|0px|transparent)$/i.test(value)) return;
    if (prop === "outline" || prop === "outline-color" || prop === "box-shadow") found = true;
    else if (/^border(-(top|right|bottom|left|inline|block)(-(start|end))?)?(-color|-width)?$/.test(prop)) found = true;
    else if (/^background(-color)?$/.test(prop) || /^text-decoration/.test(prop)) found = true;
  });
  return found;
}

// ---------------------------------------------------------------------------
// focus-indicator
// ---------------------------------------------------------------------------

const TW_FOCUS_STYLE = /\b(?:focus-visible|focus|focus-within):(?:ring|outline|border|shadow|bg|underline|decoration)(?!-none\b)[\w-]*/;
const TW_OUTLINE_NONE = /(?:^|\s)((?:focus-visible:|focus:)?outline-none)(?=\s|$)/;

export function checkFocusIndicator(files: SourceFile[]): Finding[] {
  const findings: Finding[] = [];
  const removals: Array<{ rule: Rule; selector: string; file: string; line: number }> = [];
  /** Bases (`.btn`, `button`) that some focus rule gives an indicator to. */
  const restored = new Set<string>();

  for (const f of files) {
    for (const block of cssBlocks(f)) {
      let root;
      try {
        root = postcss.parse(block.css);
      } catch {
        continue;
      }
      root.walkRules((rule) => {
        const selectors = rule.selectors ?? [rule.selector];
        if (selectors.some(isFocusSelector) && hasIndicator(rule)) {
          for (const s of selectors.filter(isFocusSelector)) restored.add(baseOf(s));
        }
        let removes = false;
        rule.each((node) => {
          if (node.type === "decl" && REMOVES_OUTLINE(node.prop.toLowerCase(), node.value)) removes = true;
        });
        if (!removes || ignored(rule, "focus-indicator")) return;
        for (const selector of selectors) {
          removals.push({ rule, selector, file: f.path, line: block.baseLine + (rule.source?.start?.line ?? 1) });
        }
      });
    }

    // Tailwind class lists: outline removed, nothing put back on focus.
    if (isMarkup(f.path) || isScript(f.path)) {
      for (const attr of classValues(f.content)) {
        const hit = attr.value.match(TW_OUTLINE_NONE);
        if (!hit || !attr.static || TW_FOCUS_STYLE.test(attr.value)) continue;
        if (/dsmcp-ignore\s+focus-indicator\b/.test(f.content.slice(Math.max(0, attr.index - 160), attr.index))) continue;
        findings.push({
          ruleId: "focus-indicator",
          severity: "error",
          file: f.path,
          line: lineOf(f.content, attr.index),
          snippet: hit[1],
          message: `'${hit[1]}' removes the focus outline and nothing replaces it. Keyboard users lose track of focus.`,
          suggestedFix: "Add focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus-ring (or a focus-visible:ring-*).",
        });
      }
    }
  }

  for (const r of removals) {
    const onFocus = isFocusSelector(r.selector);
    if (onFocus) {
      if (hasIndicator(r.rule)) continue; // outline swapped for a ring / border in the same rule
      findings.push({
        ruleId: "focus-indicator",
        severity: "error",
        file: r.file,
        line: r.line,
        snippet: r.selector,
        message: `'${r.selector}' removes the focus outline and nothing replaces it. Keyboard users lose track of focus.`,
        suggestedFix: "Keep an indicator: outline: var(--focus-width) solid var(--color-focus-ring); outline-offset: var(--focus-offset);",
      });
    } else if (!restored.has(baseOf(r.selector))) {
      findings.push({
        ruleId: "focus-indicator",
        severity: "warning",
        file: r.file,
        line: r.line,
        snippet: r.selector,
        message: `'${r.selector}' sets outline to none and no :focus-visible rule for it restores an indicator in the scanned files.`,
        suggestedFix: `Add ${baseOf(r.selector)}:focus-visible { outline: var(--focus-width) solid var(--color-focus-ring); } — or remove the outline reset.`,
      });
    }
  }
  return findings;
}

// ---------------------------------------------------------------------------
// target-size
// ---------------------------------------------------------------------------

const SIZE_PROP = /^(min-)?(height|width|block-size|inline-size)$/;

/** A single literal length in px (rem/em at 16px); undefined for anything else. */
function literalPx(value: string): number | undefined {
  const m = value.trim().match(/^(\d*\.?\d+)(px|rem|em)$/);
  if (!m) return undefined;
  return Number(m[1]) * (m[2] === "px" ? 1 : 16);
}

/** Tailwind `h-4` / `w-[18px]` / `size-5` -> px; undefined when not a literal size. */
function twSizePx(token: string): number | undefined {
  const m = token.match(/^(?:h|w|size)-(?:(\d+(?:\.\d+)?)|\[(\d*\.?\d+)(px|rem)\])$/);
  if (!m) return undefined;
  if (m[1] !== undefined) return Number(m[1]) * 4;
  return Number(m[2]) * (m[3] === "px" ? 1 : 16);
}

const TW_CONTROL_TAGS = ["button", "input", "select", "textarea"];

export function checkTargetSize(files: SourceFile[]): Finding[] {
  const findings: Finding[] = [];
  for (const f of files) {
    for (const block of cssBlocks(f)) {
      let root;
      try {
        root = postcss.parse(block.css);
      } catch {
        continue;
      }
      root.walkRules((rule) => {
        const control = (rule.selectors ?? [rule.selector])
          .map((s) => classifyInteractive(rightmost(s)))
          .find((c) => c && c.type !== "link");
        if (!control || ignored(rule, "target-size")) return;
        const sizes = new Map<string, number>();
        rule.each((node) => {
          if (node.type !== "decl" || !SIZE_PROP.test(node.prop.toLowerCase())) return;
          const px = literalPx(node.value);
          if (px !== undefined) sizes.set(node.prop.toLowerCase(), px);
        });
        for (const axis of ["height", "width"]) {
          const alt = axis === "height" ? "block-size" : "inline-size";
          const size = sizes.get(axis) ?? sizes.get(alt);
          const min = sizes.get(`min-${axis}`) ?? sizes.get(`min-${alt}`);
          const effective = Math.max(size ?? 0, min ?? 0);
          if ((size === undefined && min === undefined) || effective >= MIN_TARGET_PX) continue;
          findings.push({
            ruleId: "target-size",
            severity: "warning",
            file: f.path,
            line: block.baseLine + (rule.source?.start?.line ?? 1),
            snippet: `${rule.selector} { ${axis}: ${effective}px }`,
            message: `${control.type} '${control.key}' is ${effective}px ${axis === "height" ? "tall" : "wide"}; pointer targets need at least ${MIN_TARGET_PX}×${MIN_TARGET_PX}px (WCAG 2.5.8).`,
            suggestedFix: `Use ${axis}: var(--space-6) (24px) or larger, or add min-${axis}: var(--space-6).`,
          });
        }
      });
    }

    if (isMarkup(f.path) || isScript(f.path)) {
      for (const tag of openTags(f.content, TW_CONTROL_TAGS)) {
        if (/type\s*=\s*["']hidden["']/.test(tag.attrs)) continue;
        if (/dsmcp-ignore\s+target-size\b/.test(f.content.slice(Math.max(0, tag.index - 160), tag.index))) continue;
        const attr = classValues(` ${tag.attrs}`)[0];
        if (!attr || !attr.static || hasSpread(tag.attrs)) continue;
        // Only base (unprefixed) utilities: `md:h-4` is a breakpoint override.
        const tokens = attr.value.split(/\s+/).filter((t) => t && !t.includes(":"));
        const px = (prefixes: string[]): number | undefined => {
          const vals = tokens
            .filter((t) => prefixes.some((p) => t.startsWith(p + "-")))
            .map((t) => twSizePx(t.replace(/^min-/, "")))
            .filter((v): v is number => v !== undefined);
          return vals.length ? Math.max(...vals) : undefined;
        };
        for (const [axis, letter] of [["height", "h"], ["width", "w"]] as const) {
          const size = px([letter, "size", `min-${letter}`]);
          if (size === undefined || size >= MIN_TARGET_PX) continue;
          findings.push({
            ruleId: "target-size",
            severity: "warning",
            file: f.path,
            line: lineOf(f.content, tag.index),
            snippet: `<${tag.name}>`,
            message: `<${tag.name}> is ${size}px ${axis === "height" ? "tall" : "wide"}; pointer targets need at least ${MIN_TARGET_PX}×${MIN_TARGET_PX}px (WCAG 2.5.8).`,
            suggestedFix: `Use ${letter}-6 (24px) or larger, or add min-${letter}-6.`,
          });
        }
      }
    }
  }
  return findings;
}

// ---------------------------------------------------------------------------
// interactive-completeness-dart
// ---------------------------------------------------------------------------

const DART_IGNORE = /dsmcp-ignore\s+interactive-completeness/;

function dartIgnored(content: string, index: number): boolean {
  const lineStart = content.lastIndexOf("\n", index) + 1;
  const prevStart = content.lastIndexOf("\n", lineStart - 2) + 1;
  const lineEnd = content.indexOf("\n", index);
  return DART_IGNORE.test(content.slice(prevStart, lineEnd < 0 ? content.length : lineEnd));
}

/** Text of the call's argument list, from its `(` to the matching `)`. */
function callArgs(content: string, open: number): string {
  let depth = 0;
  for (let i = open; i < content.length; i++) {
    if (content[i] === "(") depth++;
    else if (content[i] === ")" && --depth === 0) return content.slice(open, i + 1);
  }
  return content.slice(open);
}

export function checkInteractiveDart(files: SourceFile[]): Finding[] {
  const findings: Finding[] = [];
  for (const f of files) {
    if (!f.path.endsWith(".dart")) continue;

    // A tappable GestureDetector: no hover / focus / pressed feedback, not focusable.
    for (const m of f.content.matchAll(/\bGestureDetector\s*\(/g)) {
      const args = callArgs(f.content, m.index! + m[0].length - 1);
      if (!/\bon(Tap|TapUp|TapDown|LongPress|DoubleTap)\s*:/.test(args)) continue; // drag/scale only: not a button
      if (dartIgnored(f.content, m.index!)) continue;
      findings.push({
        ruleId: "interactive-completeness-dart",
        severity: "warning",
        file: f.path,
        line: lineOf(f.content, m.index!),
        snippet: "GestureDetector(onTap: …)",
        message:
          "A tappable GestureDetector has no hover / focus / pressed feedback and cannot be reached by keyboard.",
        suggestedFix:
          "Use a Material control (FilledButton, IconButton, ListTile…) or InkWell, which provide every state — or // dsmcp-ignore interactive-completeness: <reason>.",
      });
    }

    // Ink / overlay feedback switched off on a Material control.
    for (const m of f.content.matchAll(/\bNoSplash\.splashFactory\b|\boverlayColor\s*:\s*(?:const\s+)?(?:WidgetStatePropertyAll|MaterialStatePropertyAll|(?:Widget|Material)StateProperty\.all)\s*(?:<[^>]*>)?\s*\(\s*Colors\.transparent\s*\)/g)) {
      if (dartIgnored(f.content, m.index!)) continue;
      findings.push({
        ruleId: "interactive-completeness-dart",
        severity: "warning",
        file: f.path,
        line: lineOf(f.content, m.index!),
        snippet: m[0].replace(/\s+/g, " "),
        message: "This turns off the control's hover / focus / pressed feedback in every state.",
        suggestedFix: "Remove it and let the theme's state layers show, or restyle per state with WidgetStateProperty.resolveWith.",
      });
    }
  }
  return findings;
}
