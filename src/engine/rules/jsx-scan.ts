/**
 * Source extraction for JS / JSX / TSX files — where most AI-generated UI
 * actually lives. No AST dependency: small, conservative scanners that pull out
 * the three places styling hides, and hand them to the existing rules:
 *
 *  1. inline style objects        `style={{ color: "#fff", padding: 12 }}`
 *  2. CSS-in-JS tagged templates  styled.button`…`, styled(X)`…`, css`…`,
 *                                 createGlobalStyle`…`, keyframes`…`
 *  3. JSX opening tags + their className expressions (Tailwind rules)
 *
 * The bias is toward MISSING a finding over inventing one: anything dynamic
 * (an expression, a variable, a spread) is skipped, never guessed at.
 */

/** Extensions that can hold JSX and/or CSS-in-JS. */
export const SCRIPT_EXT = [".jsx", ".tsx", ".js", ".ts", ".mjs", ".cjs"];

export function isScript(path: string): boolean {
  return SCRIPT_EXT.some((e) => path.endsWith(e));
}

export function lineOf(content: string, index: number): number {
  let line = 1;
  for (let i = 0; i < index && i < content.length; i++) if (content[i] === "\n") line++;
  return line;
}

/** Index just past the string literal starting at `i` (quote char at `i`). */
function skipString(src: string, i: number): number {
  const quote = src[i];
  let j = i + 1;
  while (j < src.length) {
    if (src[j] === "\\") j += 2;
    else if (src[j] === quote) return j + 1;
    else if (quote === "`" && src[j] === "$" && src[j + 1] === "{") j = skipBalanced(src, j + 1, "{", "}");
    else j++;
  }
  return src.length;
}

/** Index just past the bracket group opening at `i` (strings inside are skipped). */
function skipBalanced(src: string, i: number, open: string, close: string): number {
  let depth = 0;
  let j = i;
  while (j < src.length) {
    const c = src[j];
    if (c === '"' || c === "'" || c === "`") {
      j = skipString(src, j);
      continue;
    }
    if (c === open) depth++;
    else if (c === close) {
      depth--;
      if (depth === 0) return j + 1;
    }
    j++;
  }
  return src.length;
}

// ---------------------------------------------------------------------------
// 1. Inline style objects
// ---------------------------------------------------------------------------

export interface InlineDecl {
  /** kebab-case CSS property. */
  prop: string;
  /** CSS value as it would be written (numbers get `px` where React adds it). */
  value: string;
  line: number;
  /** The source text of the entry, for reporting. */
  snippet: string;
}

/** React style props whose bare numbers are NOT pixel lengths. */
const UNITLESS = new Set([
  "opacity", "z-index", "font-weight", "line-height", "flex", "flex-grow", "flex-shrink",
  "order", "zoom", "scale", "aspect-ratio", "column-count", "tab-size",
]);

const kebab = (s: string): string => s.replace(/[A-Z]/g, (c) => "-" + c.toLowerCase());

/** Split `a: 1, b: fn(x, y), c: "x,y"` on top-level commas. */
function splitTopLevel(src: string): Array<{ text: string; offset: number }> {
  const out: Array<{ text: string; offset: number }> = [];
  let start = 0;
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (c === '"' || c === "'" || c === "`") { i = skipString(src, i); continue; }
    if (c === "(") { i = skipBalanced(src, i, "(", ")"); continue; }
    if (c === "{") { i = skipBalanced(src, i, "{", "}"); continue; }
    if (c === "[") { i = skipBalanced(src, i, "[", "]"); continue; }
    if (c === ",") { out.push({ text: src.slice(start, i), offset: start }); start = i + 1; }
    i++;
  }
  if (start < src.length) out.push({ text: src.slice(start), offset: start });
  return out;
}

/**
 * Every literal entry of every `style={{ … }}` object. Entries whose value is
 * an expression (a variable, a ternary, a template with `${}`) are skipped.
 */
export function inlineStyleDecls(content: string): InlineDecl[] {
  const out: InlineDecl[] = [];
  const re = /\bstyle\s*=\s*\{\s*\{/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(content))) {
    const objStart = m.index + m[0].length - 1; // the inner `{`
    const objEnd = skipBalanced(content, objStart, "{", "}");
    const body = content.slice(objStart + 1, objEnd - 1);
    for (const entry of splitTopLevel(body)) {
      const kv = entry.text.match(/^\s*(?:["']?)([A-Za-z_$][\w$-]*)(?:["']?)\s*:\s*([\s\S]*?)\s*$/);
      if (!kv) continue;
      const prop = kebab(kv[1]);
      const raw = kv[2];
      let value: string | undefined;
      const str = raw.match(/^(["'])((?:(?!\1)[^\\]|\\.)*)\1$/) ?? raw.match(/^(`)([^`$]*)`$/);
      if (str) value = str[2];
      else if (/^-?\d*\.?\d+$/.test(raw)) value = UNITLESS.has(prop) || Number(raw) === 0 ? raw : `${raw}px`;
      if (value === undefined) continue;
      out.push({
        prop,
        value,
        line: lineOf(content, objStart + 1 + entry.offset + (entry.text.length - entry.text.trimStart().length)),
        snippet: entry.text.trim(),
      });
    }
    re.lastIndex = objEnd;
  }
  return out;
}

// ---------------------------------------------------------------------------
// 2. CSS-in-JS tagged templates
// ---------------------------------------------------------------------------

export interface CssTemplate {
  /** The template body as parseable CSS (interpolations neutralised, lines preserved). */
  css: string;
  /** Line of the opening backtick (1-based); a declaration on template line N is at `line + N - 1`. */
  line: number;
  /** For `styled.<element>` templates: the element (lower-case), else undefined. */
  element?: string;
  /** e.g. "styled.button", "css" — for reporting. */
  tag: string;
}

const TEMPLATE_TAG =
  /(?<![\w$.])(styled\.([a-zA-Z][\w]*)|styled\s*\(\s*[\w$.'"]+\s*\)|css|createGlobalStyle|keyframes|injectGlobal)((?:\.(?:attrs|withConfig)\s*\((?:[^()]|\([^()]*\))*\))*)(?:<[^>`]*>)?\s*`/g;

/** Value placeholder for `${…}`: a var() so the raw-value rules see "a token-ish value". */
const INTERP = "var(--dsmcp-interp)";

/** Every CSS-in-JS template in a script file. */
export function cssTemplates(content: string): CssTemplate[] {
  const out: CssTemplate[] = [];
  TEMPLATE_TAG.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = TEMPLATE_TAG.exec(content))) {
    const tick = m.index + m[0].length - 1;
    let css = "";
    let i = tick + 1;
    while (i < content.length && content[i] !== "`") {
      if (content[i] === "\\") { css += content.slice(i, i + 2); i += 2; continue; }
      if (content[i] === "$" && content[i + 1] === "{") {
        const end = skipBalanced(content, i + 1, "{", "}");
        // Keep line numbers: carry the interpolation's own newlines through.
        const newlines = content.slice(i, end).replace(/[^\n]/g, "");
        // A `${mixin}` standing alone on its line is a block, not a value.
        const lineStart = css.lastIndexOf("\n") + 1;
        const after = content.slice(end).match(/^[ \t]*;?[ \t]*(?=\r?\n|`)/);
        const alone = css.slice(lineStart).trim() === "" && after !== null;
        if (alone) {
          css += "/* interp */" + newlines;
          i = end + after![0].length;
        } else {
          css += INTERP + newlines;
          i = end;
        }
        continue;
      }
      css += content[i++];
    }
    out.push({
      css,
      line: lineOf(content, tick),
      element: m[2]?.toLowerCase(),
      tag: m[2] ? `styled.${m[2]}` : m[1].replace(/\s+/g, ""),
    });
    TEMPLATE_TAG.lastIndex = i + 1;
  }
  return out;
}

// ---------------------------------------------------------------------------
// 3. JSX opening tags + className expressions
// ---------------------------------------------------------------------------

export interface OpenTag {
  name: string;
  /** Raw attribute source between the tag name and the closing `>`. */
  attrs: string;
  index: number;
}

/**
 * Opening tags named in `names`. Unlike a `[^>]*>` regex this walks `{…}` and
 * string literals, so `onClick={() => go()}` does not end the tag early.
 */
export function openTags(content: string, names: string[]): OpenTag[] {
  const out: OpenTag[] = [];
  // Tags mentioned inside comments are prose, not markup.
  const comments: Array<[number, number]> = [];
  for (const c of content.matchAll(/<!--[\s\S]*?-->|\/\*[\s\S]*?\*\//g)) comments.push([c.index!, c.index! + c[0].length]);
  const inComment = (i: number): boolean => comments.some(([a, b]) => i >= a && i < b);

  const re = new RegExp(`<(${names.join("|")})(?=[\\s/>])`, "gi");
  let m: RegExpExecArray | null;
  while ((m = re.exec(content))) {
    if (inComment(m.index)) continue;
    let i = m.index + m[0].length;
    while (i < content.length && content[i] !== ">") {
      const c = content[i];
      if (c === '"' || c === "'" || c === "`") i = skipString(content, i);
      else if (c === "{") i = skipBalanced(content, i, "{", "}");
      else i++;
    }
    out.push({ name: m[1], attrs: content.slice(m.index + m[0].length, i), index: m.index });
    re.lastIndex = i;
  }
  return out;
}

export interface ClassValue {
  /** All class names that are visible as string literals. */
  value: string;
  /**
   * True when every class is a literal: a plain string, or literals inside
   * cn()/clsx()/classNames()/twMerge(). False when a variable or condition is
   * involved — then the element's full class list is unknowable from here.
   */
  static: boolean;
  /** Offset of the attribute within the scanned source. */
  index: number;
}

const CLASS_HELPERS = /\b(cn|clsx|classNames|classnames|twMerge|twJoin|cx)\b/g;

function literalsIn(expr: string): string[] {
  const out: string[] = [];
  let i = 0;
  while (i < expr.length) {
    const c = expr[i];
    if (c === '"' || c === "'" || c === "`") {
      const end = skipString(expr, i);
      // For templates, keep only the static text around `${…}`.
      out.push(expr.slice(i + 1, end - 1).replace(/\$\{[^}]*\}/g, " "));
      i = end;
    } else i++;
  }
  return out;
}

/** `class` / `className` attributes in a chunk of markup or one tag's attrs. */
export function classValues(src: string): ClassValue[] {
  const out: ClassValue[] = [];
  const re = /(?<![\w-])(?:class|className)\s*=\s*/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) {
    const start = m.index + m[0].length;
    const c = src[start];
    if (c === '"' || c === "'") {
      const end = skipString(src, start);
      out.push({ value: src.slice(start + 1, end - 1), static: true, index: m.index });
      re.lastIndex = end;
    } else if (c === "{") {
      const end = skipBalanced(src, start, "{", "}");
      const expr = src.slice(start + 1, end - 1);
      // What is left once literals, helper names and punctuation are removed?
      let rest = "";
      for (let i = 0; i < expr.length; ) {
        const ch = expr[i];
        if (ch === '"' || ch === "'") { i = skipString(expr, i); continue; }
        if (ch === "`") { const e = skipString(expr, i); if (expr.slice(i, e).includes("${")) rest += "x"; i = e; continue; }
        rest += ch;
        i++;
      }
      rest = rest.replace(CLASS_HELPERS, "");
      out.push({ value: literalsIn(expr).join(" "), static: !/[A-Za-z_$]/.test(rest), index: m.index });
      re.lastIndex = end;
    }
  }
  return out;
}

/** Does this tag forward unknown props (`{...rest}`) that could carry a className? */
export const hasSpread = (attrs: string): boolean => /\{\s*\.\.\./.test(attrs);
