/**
 * Rule catalog (PLAN §5). Metadata only — surfaced via `get_contract` so an AI
 * knows what it will be checked against. Detection lives in the sibling modules.
 *
 * Every rule listed here is enforced. The raw-color and interactive rules are
 * `error` (they fail `validate`); the raw spacing/radius/shadow/font rules are
 * `warning` (they lower the score only).
 */

import { RuleDef } from "./types.js";

export const RULE_DEFS: RuleDef[] = [
  {
    id: "no-raw-color",
    kind: "code",
    severity: "error",
    summary:
      "No raw hex/rgb/hsl color in property VALUES; use var(--token). " +
      "Custom-property definitions (--x: #fff) are allowed.",
    appliesTo: ["css-vars", "vanilla"],
  },
  {
    id: "single-mode-strategy",
    kind: "code",
    severity: "warning",
    summary:
      "Use one mode strategy: data-theme=\"<mode>\". Don't mix the 2-mode .dark " +
      "class with [data-theme] selectors.",
    appliesTo: ["css-vars", "vanilla"],
  },
  {
    id: "mode-completeness",
    kind: "theme",
    severity: "error",
    summary: "Every token resolves in every declared mode (no missing/dangling/cyclic).",
    appliesTo: [],
  },
  {
    id: "contrast-aa",
    kind: "theme",
    severity: "error",
    summary: "Declared text↔bg token pairs meet WCAG AA (4.5:1) in every mode.",
    appliesTo: [],
  },
  {
    id: "interactive-completeness",
    kind: "code",
    severity: "error",
    summary:
      "Every interactive element (button/input/link) defines its required states " +
      "(hover/active/focus-visible/disabled, element-type-aware) — which cover " +
      "every mode via mode-scoped vars.",
    appliesTo: ["css-vars", "vanilla"],
  },
  {
    id: "no-raw-spacing",
    kind: "code",
    severity: "warning",
    summary:
      "No raw px/rem/em lengths in padding / margin / gap; use var(--space-*). " +
      "0, percentages and layout properties (width, height, borders) are not checked.",
    appliesTo: ["css-vars", "vanilla"],
  },
  {
    id: "no-raw-radius",
    kind: "code",
    severity: "warning",
    summary: "No raw lengths in border-radius; use var(--radius-*).",
    appliesTo: ["css-vars", "vanilla"],
  },
  {
    id: "no-raw-shadow",
    kind: "code",
    severity: "warning",
    summary: "No hand-written box-shadow; use var(--elevation-*) (or `none`).",
    appliesTo: ["css-vars", "vanilla"],
  },
  {
    id: "no-raw-font",
    kind: "code",
    severity: "warning",
    summary:
      "No raw px/rem font-size and no literal font-family; use var(--font-size-*) and " +
      "var(--font-family-sans|mono) so the typeface axis applies.",
    appliesTo: ["css-vars", "vanilla"],
  },
  {
    id: "no-raw-class",
    kind: "code",
    severity: "error",
    summary:
      "No raw Tailwind palette utilities (bg-blue-500, text-red-600…) in markup; " +
      "use the semantic preset utilities (bg-bg-default, text-text-primary…).",
    appliesTo: ["tailwind"],
  },
  {
    id: "interactive-completeness-tailwind",
    kind: "code",
    severity: "error",
    summary:
      "Every interactive element defines its required state VARIANTS " +
      "(hover:/active:/focus-visible:/disabled:, element-type-aware) in markup.",
    appliesTo: ["tailwind"],
  },
  {
    id: "no-raw-color-dart",
    kind: "code",
    severity: "error",
    summary:
      "No hardcoded Color(0x…) (outside a // dsmcp:generated theme source) or " +
      "Colors.<name> palette in Dart; use Theme.of(context).colorScheme.*.",
    appliesTo: ["flutter"],
  },
  {
    id: "focus-indicator",
    kind: "code",
    severity: "error",
    summary:
      "Never remove the focus outline without a replacement. `outline: none` on a :focus rule (or a " +
      "Tailwind `outline-none` with no focus-visible: ring/outline) is an error; on a resting selector " +
      "with no :focus-visible rule restoring it, a warning.",
    appliesTo: ["css-vars", "vanilla", "tailwind"],
  },
  {
    id: "target-size",
    kind: "code",
    severity: "warning",
    summary:
      "Buttons and form controls are at least 24×24 CSS px (WCAG 2.5.8). Only literal sizes are " +
      "checked; links are exempt.",
    appliesTo: ["css-vars", "vanilla", "tailwind"],
  },
  {
    id: "interactive-completeness-dart",
    kind: "code",
    severity: "warning",
    summary:
      "No tappable GestureDetector (no hover/focus/pressed feedback, not keyboard-focusable) and no " +
      "NoSplash / transparent overlayColor on Material controls; use Material controls or InkWell.",
    appliesTo: ["flutter"],
  },
];

/** Rules declared but not yet enforced. */
export const PLANNED_RULES: RuleDef[] = [];
