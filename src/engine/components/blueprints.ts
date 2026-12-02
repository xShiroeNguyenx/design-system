/**
 * Governed blueprints beyond the original button / input / card trio.
 *
 * Authoring rules these all follow (they are what the validator enforces, so the
 * blueprints must be the first thing to pass):
 *  - colors, spacing, radius, shadow, font size/family come from tokens only;
 *  - interactive ones define the full element-appropriate state matrix;
 *  - status colors are SOLID fills paired with their own `fg` (AA-checked in
 *    every mode) — never status-colored text on the page background, whose
 *    contrast cannot be guaranteed across 18 modes.
 */

import { ComponentSpec } from "./types.js";

const FOCUS_RING = "outline: var(--focus-width) solid var(--color-focus-ring); outline-offset: var(--focus-offset);";

const BADGE_CSS = `/* Governed badge — static label / status pill. */
.badge {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  padding: var(--space-1) var(--space-3);
  background: var(--color-bg-subtle);
  color: var(--color-text-secondary);
  border: 1px solid var(--color-border-default);
  border-radius: var(--radius-pill);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-xs);
  font-weight: var(--font-weight-semibold);
  line-height: var(--font-lineHeight-normal);
  white-space: nowrap;
}
.badge--success { background: var(--color-status-success-bg); color: var(--color-status-success-fg); border-color: var(--color-status-success-bg); }
.badge--warning { background: var(--color-status-warning-bg); color: var(--color-status-warning-fg); border-color: var(--color-status-warning-bg); }
.badge--info    { background: var(--color-status-info-bg);    color: var(--color-status-info-fg);    border-color: var(--color-status-info-bg); }
.badge--danger  { background: var(--color-status-danger-bg);  color: var(--color-status-danger-fg);  border-color: var(--color-status-danger-bg); }`;

const ALERT_CSS = `/* Governed alert — inline message. Status shows as the accent edge; the text
   stays on the neutral surface so it is readable in every mode. */
.alert {
  padding: var(--space-3) var(--space-4);
  background: var(--color-bg-subtle);
  color: var(--color-text-primary);
  border: 1px solid var(--color-border-default);
  border-inline-start: var(--space-1) solid var(--color-text-muted);
  border-radius: var(--radius-control);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  line-height: var(--font-lineHeight-normal);
}
.alert__title { display: block; margin-bottom: var(--space-1); font-weight: var(--font-weight-semibold); }
.alert--success { border-inline-start-color: var(--color-status-success-bg); }
.alert--warning { border-inline-start-color: var(--color-status-warning-bg); }
.alert--info    { border-inline-start-color: var(--color-status-info-bg); }
.alert--danger  { border-inline-start-color: var(--color-status-danger-bg); }`;

const SELECT_CSS = `/* Governed select — native <select>, same field look as .input. */
.select {
  width: 100%;
  padding: var(--space-2) var(--space-3);
  background: var(--input-bg);
  color: var(--input-fg);
  border: 1px solid var(--input-border);
  border-radius: var(--input-radius);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-md);
  cursor: pointer;
  transition: border-color var(--motion-exit) var(--easing-standard);
}
.select:hover:not(:disabled) { border-color: var(--color-text-muted); }
.select:focus-visible        { ${FOCUS_RING} border-color: var(--input-focus); }
.select:disabled             { background: var(--color-bg-subtle); color: var(--color-text-muted); cursor: not-allowed; }`;

const CHECKBOX_CSS = `/* Governed checkbox — native <input type="checkbox">, themed through accent-color. */
.checkbox {
  flex: none;
  width: var(--space-6);
  height: var(--space-6);
  margin: 0;
  accent-color: var(--color-action-primary-bg);
  cursor: pointer;
}
.checkbox:hover:not(:disabled) { accent-color: var(--color-action-primary-hover); }
.checkbox:focus-visible        { ${FOCUS_RING} }
.checkbox:disabled             { cursor: not-allowed; opacity: var(--opacity-disabled); }`;

const SWITCH_CSS = `/* Governed switch — <input type="checkbox" role="switch">. */
.switch {
  appearance: none;
  -webkit-appearance: none;
  position: relative;
  flex: none;
  width: var(--space-10);
  height: var(--space-6);
  margin: 0;
  background: var(--color-text-muted);
  border-radius: var(--radius-pill);
  cursor: pointer;
  transition: background-color var(--motion-exit) var(--easing-standard);
}
.switch::before {
  content: "";
  position: absolute;
  top: var(--space-1);
  left: var(--space-1);
  width: var(--space-4);
  height: var(--space-4);
  background: var(--color-bg-default);
  border-radius: var(--radius-pill);
  transition: transform var(--motion-exit) var(--easing-standard);
}
.switch:checked         { background: var(--color-action-primary-bg); }
.switch:checked::before { transform: translateX(var(--space-4)); background: var(--color-action-primary-fg); }
.switch:hover:not(:disabled)         { background: var(--color-text-secondary); }
.switch:checked:hover:not(:disabled) { background: var(--color-action-primary-hover); }
.switch:focus-visible                { ${FOCUS_RING} }
.switch:disabled                     { cursor: not-allowed; opacity: var(--opacity-disabled); }`;

const TABS_CSS = `/* Governed tabs — <div class="tabs" role="tablist"> of <button class="tab" role="tab">. */
.tabs {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1);
  border-bottom: 1px solid var(--color-border-default);
}
.tab {
  margin: 0;
  padding: var(--space-2) var(--space-4);
  background: transparent;
  color: var(--color-text-secondary);
  border: 0;
  border-bottom: 2px solid transparent;
  border-radius: var(--radius-sm) var(--radius-sm) 0 0;
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-semibold);
  cursor: pointer;
  transition: color var(--motion-exit) var(--easing-standard),
              background-color var(--motion-exit) var(--easing-standard);
}
.tab:hover:not(:disabled)  { color: var(--color-text-primary); background: var(--color-bg-subtle); }
.tab:active:not(:disabled) { background: var(--color-action-secondary-bg); }
.tab:focus-visible         { ${FOCUS_RING} }
.tab:disabled              { color: var(--color-text-muted); cursor: not-allowed; }
.tab[aria-selected="true"] { color: var(--color-text-primary); border-bottom-color: var(--color-action-primary-bg); }
.tabs__panel { padding: var(--space-4) 0; }`;

const MODAL_CSS = `/* Governed modal — native <dialog class="modal">; open with dialog.showModal(). */
.modal {
  width: min(100% - var(--space-8), 480px);
  padding: 0;
  background: var(--color-bg-raised);
  color: var(--color-text-primary);
  border: 1px solid var(--color-border-default);
  border-radius: var(--radius-surface);
  box-shadow: var(--elevation-modal);
  font-family: var(--font-family-sans);
}
.modal::backdrop { background: var(--color-overlay); }
.modal__header {
  padding: var(--space-4) var(--space-6);
  border-bottom: 1px solid var(--color-border-subtle);
  font-size: var(--font-size-lg);
  font-weight: var(--font-weight-semibold);
}
.modal__body   { padding: var(--space-6); color: var(--color-text-secondary); font-size: var(--font-size-md); }
.modal__footer {
  display: flex;
  justify-content: flex-end;
  gap: var(--space-3);
  padding: var(--space-4) var(--space-6);
  border-top: 1px solid var(--color-border-subtle);
}`;

const TOOLTIP_CSS = `/* Governed tooltip — wrap the trigger; the bubble shows on hover and keyboard focus. */
.tooltip { position: relative; display: inline-flex; }
.tooltip__bubble {
  position: absolute;
  bottom: calc(100% + var(--space-2));
  left: 50%;
  transform: translateX(-50%);
  padding: var(--space-1) var(--space-3);
  background: var(--color-text-primary);
  color: var(--color-bg-default);
  border-radius: var(--radius-sm);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-xs);
  white-space: nowrap;
  opacity: 0;
  pointer-events: none;
  z-index: var(--z-dropdown);
  transition: opacity var(--motion-exit) var(--easing-standard);
}
.tooltip:hover .tooltip__bubble,
.tooltip:focus-within .tooltip__bubble { opacity: 1; }`;

const TABLE_CSS = `/* Governed table — static data grid. */
.table {
  width: 100%;
  border-collapse: collapse;
  color: var(--color-text-primary);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
}
.table th {
  padding: var(--space-2) var(--space-4);
  background: var(--color-bg-subtle);
  color: var(--color-text-secondary);
  border-bottom: 1px solid var(--color-border-default);
  font-weight: var(--font-weight-semibold);
  text-align: left;
}
.table td {
  padding: var(--space-3) var(--space-4);
  border-bottom: 1px solid var(--color-border-subtle);
}`;

const LINK_CSS = `/* Governed link — text keeps the readable text color; the ACCENT lives in the
   underline, because accent-colored text is not AA on every mode's background. */
.link {
  color: var(--color-text-primary);
  border-radius: var(--radius-sm);
  text-decoration: underline;
  text-decoration-color: var(--color-action-primary-bg);
  text-decoration-thickness: 2px;
  text-underline-offset: 0.2em;
  transition: background-color var(--motion-exit) var(--easing-standard);
}
.link:hover         { background: var(--color-bg-subtle); }
.link:active        { color: var(--color-text-secondary); }
.link:focus-visible { ${FOCUS_RING} }`;

const css = (code: string) => ({ "css-vars": code, vanilla: code });

const STATUS_VARIANTS = ["neutral", "success", "warning", "info", "danger"];

function statusBindings(neutralBg: string, neutralFg: string) {
  const out: Record<string, { part: string; token: string }[]> = {
    neutral: [
      { part: "background", token: neutralBg },
      { part: "text", token: neutralFg },
    ],
  };
  for (const s of STATUS_VARIANTS.slice(1)) {
    out[s] = [
      { part: "background", token: `color.status.${s}.bg` },
      { part: "text", token: `color.status.${s}.fg` },
    ];
  }
  return out;
}

export const EXTRA_COMPONENT_SPECS: Record<string, ComponentSpec> = {
  badge: {
    name: "badge",
    description: "Static label / status pill. Solid status fills with an AA-checked foreground.",
    interactive: false,
    variants: STATUS_VARIANTS,
    states: [],
    bindings: statusBindings("color.bg.subtle", "color.text.secondary"),
    notes: [
      "Not interactive — for a clickable chip use a button.",
      "Status variants use color.status.<name>.bg with its paired .fg; never recolor the text alone.",
    ],
    code: css(BADGE_CSS),
  },
  alert: {
    name: "alert",
    description: "Inline message. Status is carried by the accent edge; text stays on the neutral surface.",
    interactive: false,
    variants: STATUS_VARIANTS,
    states: [],
    bindings: Object.fromEntries(
      STATUS_VARIANTS.map((s) => [
        s,
        [
          { part: "background", token: "color.bg.subtle" },
          { part: "text", token: "color.text.primary" },
          { part: "accent", token: s === "neutral" ? "color.text.muted" : `color.status.${s}.bg` },
        ],
      ])
    ),
    notes: [
      'Add role="alert" (urgent) or role="status" (polite) so it is announced.',
      "Do not rely on the accent color alone — lead with a title that names the status.",
    ],
    code: css(ALERT_CSS),
  },
  select: {
    name: "select",
    description: "Native dropdown field, matching the text input.",
    interactive: true,
    variants: ["default"],
    states: ["default", "hover", "focus-visible", "disabled"],
    bindings: {
      default: [
        { part: "background", token: "input.bg" },
        { part: "text", token: "input.fg" },
        { part: "border", token: "input.border", states: { "focus-visible": "input.focus" } },
      ],
    },
    notes: ["Use a real <select> and pair it with a <label>."],
    code: css(SELECT_CSS),
  },
  checkbox: {
    name: "checkbox",
    description: "Native checkbox, themed through accent-color.",
    interactive: true,
    variants: ["default"],
    states: ["default", "hover", "focus-visible", "disabled"],
    bindings: {
      default: [
        { part: "accent", token: "color.action.primary.bg", states: { hover: "color.action.primary.hover" } },
        { part: "ring", token: "color.focus.ring" },
      ],
    },
    notes: ['Use <input type="checkbox" class="checkbox"> inside (or associated with) a <label>.'],
    code: css(CHECKBOX_CSS),
  },
  switch: {
    name: "switch",
    description: "On/off toggle built on a native checkbox.",
    interactive: true,
    variants: ["default"],
    states: ["default", "hover", "focus-visible", "disabled"],
    bindings: {
      default: [
        { part: "track-off", token: "color.text.muted", states: { hover: "color.text.secondary" } },
        { part: "track-on", token: "color.action.primary.bg", states: { hover: "color.action.primary.hover" } },
        { part: "thumb-off", token: "color.bg.default" },
        { part: "thumb-on", token: "color.action.primary.fg" },
        { part: "ring", token: "color.focus.ring" },
      ],
    },
    notes: ['Use <input type="checkbox" role="switch" class="switch"> with a visible <label>.'],
    code: css(SWITCH_CSS),
  },
  tabs: {
    name: "tabs",
    description: "Tab list of buttons with a selected indicator.",
    interactive: true,
    variants: ["default"],
    states: ["default", "hover", "active", "focus-visible", "disabled"],
    bindings: {
      default: [
        { part: "text", token: "color.text.secondary", states: { hover: "color.text.primary", disabled: "color.text.muted" } },
        { part: "background", token: "color.bg.default", states: { hover: "color.bg.subtle", active: "color.action.secondary.bg" } },
        { part: "indicator", token: "color.action.primary.bg" },
        { part: "ring", token: "color.focus.ring" },
      ],
    },
    notes: [
      'Markup: role="tablist" on .tabs, role="tab" + aria-selected on each .tab <button>, role="tabpanel" on .tabs__panel.',
      "Selection is driven by aria-selected — do not add a separate 'active' class.",
    ],
    code: css(TABS_CSS),
  },
  modal: {
    name: "modal",
    description: "Dialog surface on the native <dialog> element, with a scrim backdrop.",
    interactive: false,
    variants: ["default"],
    states: [],
    bindings: {
      default: [
        { part: "background", token: "color.bg.raised" },
        { part: "text", token: "color.text.primary" },
        { part: "border", token: "color.border.default" },
        { part: "shadow", token: "elevation.modal" },
        { part: "backdrop", token: "color.overlay" },
      ],
    },
    notes: [
      "Open with dialog.showModal() so focus is trapped and Esc closes it natively.",
      "Action buttons inside use the governed .btn — the dialog itself has no states.",
    ],
    code: css(MODAL_CSS),
  },
  tooltip: {
    name: "tooltip",
    description: "Short hint shown on hover and on keyboard focus of its trigger.",
    interactive: false,
    variants: ["default"],
    states: [],
    bindings: {
      default: [
        { part: "background", token: "color.text.primary" },
        { part: "text", token: "color.bg.default" },
      ],
    },
    notes: [
      'Give the bubble role="tooltip" and point the trigger at it with aria-describedby.',
      "Inverted surface: it reuses the text/background pair, so contrast holds in every mode.",
    ],
    code: css(TOOLTIP_CSS),
  },
  table: {
    name: "table",
    description: "Static data table with a subtle header row.",
    interactive: false,
    variants: ["default"],
    states: [],
    bindings: {
      default: [
        { part: "text", token: "color.text.primary" },
        { part: "header-background", token: "color.bg.subtle" },
        { part: "header-text", token: "color.text.secondary" },
        { part: "border", token: "color.border.subtle" },
      ],
    },
    notes: ['Use real <table>/<th scope="col"> markup; wrap in an overflow-x container on narrow screens.'],
    code: css(TABLE_CSS),
  },
  link: {
    name: "link",
    description: "Inline text link. The accent lives in the underline, not the text color.",
    interactive: true,
    variants: ["default"],
    states: ["default", "hover", "active", "focus-visible"],
    bindings: {
      default: [
        { part: "text", token: "color.text.primary", states: { active: "color.text.secondary" } },
        { part: "underline", token: "color.action.primary.bg" },
        { part: "background", token: "color.bg.default", states: { hover: "color.bg.subtle" } },
        { part: "ring", token: "color.focus.ring" },
      ],
    },
    notes: ["Use a real <a href>. Links have no disabled state — remove the href or use a button instead."],
    code: css(LINK_CSS),
  },
};
