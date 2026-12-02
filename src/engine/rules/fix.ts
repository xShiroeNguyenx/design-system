/**
 * suggest_fix (PLAN §6 tool 7). Honest per rule:
 *  - no-raw-color: deterministic — reverse-map the raw hex to a token and
 *    suggest `var(--token)` (preferring a semantic token over a primitive).
 *  - single-mode-strategy: the finding already carries a concrete replacement.
 *  - contrast-aa / mode-completeness: NO mechanical fix — return a description.
 */

import { ThemeDefinition } from "../tokens/types.js";
import { createContext, flattenTokens, resolveToken } from "../tokens/resolver.js";
import { cssVarName } from "../adapters/css-vars/naming.js";
import { Finding } from "./types.js";

const SEMANTIC_RE = /^color\.(bg|text|border|action)\b/;

/**
 * value (normalized hex) -> token path, semantic preferred over primitive.
 *
 * With `invariantOnly`, only tokens whose value is the SAME in every mode
 * qualify (in practice the primitives). That is what an automatic rewrite must
 * use: `color: #fff` -> `var(--color-white)` renders identically everywhere,
 * whereas `var(--color-bg-default)` would silently turn dark in dark mode.
 */
function buildReverseColorMap(theme: ThemeDefinition, invariantOnly = false): Map<string, string> {
  const ctx = createContext(theme);
  const map = new Map<string, string>();
  const defaultMode = theme.defaultMode;
  const modes = theme.modes.map((m) => m.name);
  for (const [path] of flattenTokens(theme.tokens)) {
    if (!path.startsWith("color.")) continue;
    let value: string;
    try {
      value = String(resolveToken(path, defaultMode, ctx));
      if (invariantOnly && !modes.every((m) => String(resolveToken(path, m, ctx)) === value)) continue;
    } catch {
      continue;
    }
    if (!/^#[0-9a-fA-F]{3,8}$/.test(value)) continue;
    const key = value.toLowerCase();
    const existing = map.get(key);
    // Advice: prefer a semantic role. Rendering-preserving rewrite: prefer the
    // primitive (first seen — primitives are declared first), since a role that
    // merely happens to be constant today is still the wrong thing to bind to.
    if (!existing || (!invariantOnly && SEMANTIC_RE.test(path) && !SEMANTIC_RE.test(existing))) {
      map.set(key, path);
    }
  }
  return map;
}

function normalizeHex(hex: string): string {
  const s = hex.toLowerCase().replace(/^#/, "");
  const full = s.length === 3 ? s.split("").map((c) => c + c).join("") : s;
  return "#" + full;
}

/** Scale each raw-value rule maps onto. */
const SCALE_PREFIX: Record<string, string> = {
  "no-raw-spacing": "space",
  "no-raw-radius": "radius",
  "no-raw-font": "font.size",
};

/** px value of a length (1rem/1em = 16px, 1pt = 4/3px), rounded to 2 decimals. */
function toPx(n: number, unit: string): number {
  const f = unit === "px" ? 1 : unit === "pt" ? 4 / 3 : 16;
  return Math.round(n * f * 100) / 100;
}

/**
 * The plain scale under `prefix` (e.g. `space.4`), as px. Only direct scale
 * steps — aliases like `space.inset.md` are skipped so the suggestion is the
 * canonical step, not whichever alias happens to share its value.
 */
function buildScale(theme: ThemeDefinition, prefix: string): Array<{ path: string; px: number }> {
  const ctx = createContext(theme);
  const depth = prefix.split(".").length + 1;
  const out: Array<{ path: string; px: number }> = [];
  for (const [path] of flattenTokens(theme.tokens)) {
    if (!path.startsWith(prefix + ".") || path.split(".").length !== depth) continue;
    let value: string;
    try {
      value = String(resolveToken(path, theme.defaultMode, ctx));
    } catch {
      continue;
    }
    const m = value.match(/^(\d*\.?\d+)(px|rem|em|pt)$/);
    if (m) out.push({ path, px: toPx(Number(m[1]), m[2]) });
  }
  return out;
}

export interface SuggestFixResult {
  ruleId: string;
  fixable: boolean;
  /** Suggested replacement snippet, when deterministic. */
  replacement?: string;
  description: string;
}

export interface SuggestFixOptions {
  /**
   * Only propose a color token that has the same value in EVERY mode, so the
   * replacement cannot change how anything renders. Used by auto-fix.
   */
  preserveRendering?: boolean;
}

/** Return a fix suggestion for a finding. */
export function suggestFix(finding: Finding, theme: ThemeDefinition, opts: SuggestFixOptions = {}): SuggestFixResult {
  switch (finding.ruleId) {
    case "no-raw-color": {
      const hex = finding.message.match(/#[0-9a-fA-F]{3,8}\b/)?.[0];
      if (!hex) {
        return {
          ruleId: finding.ruleId,
          fixable: false,
          description: "Raw color uses rgb()/hsl(); replace with a var(--token).",
        };
      }
      const map = buildReverseColorMap(theme, opts.preserveRendering === true);
      const path = map.get(normalizeHex(hex));
      if (path) {
        const ref = `var(${cssVarName(path)})`;
        return {
          ruleId: finding.ruleId,
          fixable: true,
          replacement: ref,
          description: `Replace '${hex}' with ${ref} (token ${path}).`,
        };
      }
      return {
        ruleId: finding.ruleId,
        fixable: false,
        description: `No token matches '${hex}'. Add it to the theme or pick the nearest semantic token.`,
      };
    }
    case "no-raw-spacing":
    case "no-raw-radius":
    case "no-raw-font": {
      const raw = finding.message.match(/'(\d*\.?\d+)(px|rem|em|pt)'/);
      const prefix = SCALE_PREFIX[finding.ruleId];
      if (!raw || finding.message.includes("font-family")) {
        return {
          ruleId: finding.ruleId,
          fixable: false,
          description: "Replace the literal with the matching token (var(--font-family-sans) for a font stack).",
        };
      }
      const px = toPx(Number(raw[1]), raw[2]);
      const scale = buildScale(theme, prefix);
      const exact = scale.find((s) => s.px === px);
      if (exact) {
        const ref = `var(${cssVarName(exact.path)})`;
        return {
          ruleId: finding.ruleId,
          fixable: true,
          replacement: ref,
          description: `Replace ${raw[0]} with ${ref} (token ${exact.path}).`,
        };
      }
      const nearest = [...scale].sort((a, b) => Math.abs(a.px - px) - Math.abs(b.px - px))[0];
      return {
        ruleId: finding.ruleId,
        fixable: false,
        description: nearest
          ? `${raw[0]} is off-scale. Nearest token: var(${cssVarName(nearest.path)}) (${nearest.px}px) — pick it, or add a token.`
          : `${raw[0]} has no matching token under ${prefix}.*.`,
      };
    }
    case "no-raw-shadow":
      return {
        ruleId: finding.ruleId,
        fixable: false,
        description: "Replace the hand-written shadow with var(--elevation-card | -popover | -modal).",
      };
    case "single-mode-strategy":
      return {
        ruleId: finding.ruleId,
        fixable: true,
        replacement: finding.suggestedFix,
        description: finding.suggestedFix ?? "Use a single mode strategy (data-theme).",
      };
    case "contrast-aa":
      return {
        ruleId: finding.ruleId,
        fixable: false,
        description:
          finding.suggestedFix ??
          "No mechanical fix — adjust the fg/bg token values to meet WCAG AA, then re-validate.",
      };
    case "mode-completeness":
      return {
        ruleId: finding.ruleId,
        fixable: false,
        description: "Add the missing mode value / fix the reference, then re-validate.",
      };
    default:
      // Rules that carry their own hint (interactive-completeness, the Tailwind
      // and Dart rules) — pass it through rather than claiming there is none.
      return {
        ruleId: finding.ruleId,
        fixable: false,
        description: finding.suggestedFix ?? "No suggestion available.",
      };
  }
}
