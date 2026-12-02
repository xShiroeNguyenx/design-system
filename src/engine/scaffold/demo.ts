/**
 * generate_demo (PLAN §6 tool 8, §8.1). Produces the showcase SITE for a theme:
 * a landing-style page that leads with what the system is and proves it live,
 * then documents every token and governed component.
 *
 * Page order: hero → (product pitch, when `landing`) → mode gallery → governance
 * in action → components → tokens → (install, when `landing`) → footer.
 *
 * Two content flavours, same layout:
 *  - default: living documentation for WHATEVER theme is active — what a team
 *    generates for its own design system;
 *  - `landing: true`: dsmcp's own product page (pitch, install, repo links). It
 *    is opt-in because that copy advertises dsmcp, not the user's theme.
 *
 * The page is a golden fixture — the test suite validates the output and it
 * must score 100/100 against the very rules it documents:
 *  - colors ONLY via `var(--token)`; token *paths* are printed as text, never
 *    resolved color values, and `#` in sample code is entity-encoded,
 *  - spacing / radius / shadow / font via tokens (see demo-css.ts),
 *  - color modes via `[data-theme]`, typefaces via `[data-type]`,
 *  - real controls are the governed components; nothing is restyled ad hoc.
 *
 * NOT fully self-contained: when the theme declares Google-font type-packs the
 * <head> links fonts.googleapis.com; offline, packs fall back to system stacks.
 */

import { ModeName, ThemeDefinition } from "../tokens/types.js";
import { createContext, flattenTokens, resolveToken } from "../tokens/resolver.js";
import { modeBrightness } from "../tokens/brightness.js";
import { cssVarName, toCssValue } from "../adapters/css-vars/naming.js";
import { emitCssVars, emitComponentCss, emitTypeThemeCss, googleFontsLinks } from "../adapters/css-vars/emit.js";
import { COMPONENT_SPECS } from "../components/specs.js";
import { CONTRAST_PAIRS, AA_LARGE, AA_NORMAL, contrastRatio } from "../rules/contrast.js";
import { RULE_DEFS } from "../rules/defs.js";
import { validateCode } from "../rules/engine.js";
import { suggestFix } from "../rules/fix.js";
import { fixFiles } from "../rules/autofix.js";
import { emitSwitcherJs } from "./switcher.js";
import { GeneratedFile } from "../util/files.js";
import { packageVersion } from "../util/version.js";
import { DEMO_CSS } from "./demo-css.js";
import { DEMO_JS } from "./demo-js.js";

export interface DemoOptions {
  stack: "css-vars" | "vanilla";
  modes?: ModeName[];
  /**
   * Render dsmcp's own product landing content (pitch, install, repo links)
   * around the documentation. Opt-in (default off): a demo generated for a
   * team's theme should describe that theme, not advertise dsmcp.
   */
  landing?: boolean;
  /**
   * Append dsmcp's own mcprush listing card to the footer. Opt-in (default
   * off) for the same reason as `landing`.
   */
  listingBadge?: boolean;
}

export interface DemoResult {
  modes: ModeName[];
  defaultMode: ModeName;
  files: GeneratedFile[];
}

const PKG = "@shiroe_nguyen/dsmcp";
const REPO_URL = "https://github.com/xShiroeNguyenx/design-system";
const NPM_URL = `https://www.npmjs.com/package/${PKG}`;
const LISTING_URL = "https://mcprush.com/xshiroenguyenx/dsmcp";

/** A flattened token leaf carrying its DTCG type, inherited from ancestors. */
interface Leaf {
  path: string;
  type?: string;
  value: unknown;
}

/**
 * Flatten the token tree, propagating the group-level `$type` down to leaves
 * (DTCG type inheritance). The shared `flattenTokens` deliberately drops group
 * `$type`, so the demo carries its own walk to select scales by type.
 */
function collectLeaves(tree: Record<string, unknown>, prefix = "", inherited?: string): Leaf[] {
  const out: Leaf[] = [];
  const groupType = typeof tree.$type === "string" ? tree.$type : inherited;
  for (const [key, node] of Object.entries(tree)) {
    if (key.startsWith("$")) continue;
    if (!node || typeof node !== "object") continue;
    const path = prefix ? `${prefix}.${key}` : key;
    const obj = node as Record<string, unknown>;
    if ("$value" in obj) {
      const type = typeof obj.$type === "string" ? (obj.$type as string) : groupType;
      out.push({ path, type, value: obj.$value });
    } else {
      out.push(...collectLeaves(obj, path, groupType));
    }
  }
  return out;
}

/**
 * Escape text for HTML. `#` is entity-encoded too: sample code shown on the
 * page contains hex colors, and the page must stay free of literal `#rrggbb`.
 */
const esc = (s: string): string =>
  s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/#/g, "&#35;");

/** A literal value, but only when it is safe and useful to print as text. */
function valueText(value: unknown): string {
  if (typeof value === "number") return String(value);
  if (Array.isArray(value)) return toCssValue(value as never);
  // References ("{…}") and composites are not literals; skip them.
  if (typeof value === "string" && !value.includes("{")) return value;
  return "";
}

const plural = (n: number, one: string, many = one + "s"): string => `${n} ${n === 1 ? one : many}`;

// ---------------------------------------------------------------------------
// Shared building blocks
// ---------------------------------------------------------------------------

interface SectionOpts {
  id: string;
  eyebrow: string;
  title: string;
  desc: string;
  body: string;
  tint?: boolean;
}

function section(o: SectionOpts): string {
  return `<section class="section${o.tint ? " section--tint" : ""}" id="${o.id}">
    <div class="wrap">
      <div class="section__head">
        <span class="eyebrow">${o.eyebrow}</span>
        <h2>${o.title}</h2>
        <p class="section__desc">${o.desc}</p>
      </div>
      ${o.body}
    </div>
  </section>`;
}

let codeSeq = 0;
/** A titled code block with a copy button. */
function codeBlock(label: string, code: string): string {
  const id = `code-${++codeSeq}`;
  return `<div class="code">
      <div class="code__bar"><span>${esc(label)}</span><button class="btn btn--secondary btn--sm" type="button" data-copy-from="${id}">Copy</button></div>
      <pre><code id="${id}">${esc(code)}</code></pre>
    </div>`;
}

const ICONS: Record<string, string> = {
  contract: `<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5"/><path d="M9 13h7"/><path d="M9 17h5"/>`,
  shield: `<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/>`,
  modes: `<circle cx="12" cy="12" r="9"/><path d="M12 3v18"/><path d="M12 7h6"/><path d="M12 12h8"/><path d="M12 17h6"/>`,
  pointer: `<path d="M5 3l14 8-6 2-2 6z"/>`,
  layers: `<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 13l9 5 9-5"/><path d="M3 17l9 5 9-5"/>`,
  import: `<path d="M12 3v12"/><path d="M7 10l5 5 5-5"/><path d="M4 20h16"/>`,
};
const icon = (name: string): string =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`;

// ---------------------------------------------------------------------------
// Hero + product sections
// ---------------------------------------------------------------------------

/** The live preview window in the hero: governed components in the current mode. */
function heroWindow(): string {
  return `<div class="window" aria-label="Live preview of governed components">
      <div class="window__bar">
        <span class="window__dot"></span><span class="window__dot"></span><span class="window__dot"></span>
        <span class="window__title">live preview — mode: <code data-current-mode></code></span>
      </div>
      <div class="window__body">
        <div class="row">
          <button class="btn btn--primary" type="button">Primary</button>
          <button class="btn btn--secondary" type="button">Secondary</button>
          <button class="btn btn--danger" type="button">Danger</button>
        </div>
        <label class="field">Email<input class="input" type="email" placeholder="you@example.com" /></label>
        <div class="row">
          <span class="badge badge--success">Passing</span>
          <span class="badge badge--warning">Review</span>
          <span class="badge badge--info">Info</span>
          <span class="badge">Neutral</span>
        </div>
        <div class="row">
          <label class="check"><input class="switch" type="checkbox" role="switch" checked /> Notifications</label>
          <label class="check"><input class="checkbox" type="checkbox" checked /> Remember me</label>
        </div>
        <div class="alert alert--success" role="status"><span class="alert__title">Every state, every mode</span>Switch the mode — nothing here is restyled by hand.</div>
      </div>
    </div>`;
}

function hero(theme: ThemeDefinition, modes: ModeName[], landing: boolean): string {
  const types = theme.typeThemes?.length ?? 0;
  const copy = landing
    ? `<span class="pill"><span class="pill__dot"></span>MCP server · CLI · CI hooks — v${esc(packageVersion())}</span>
        <h1>Design tokens your AI <span class="hero__mark">can’t ignore</span>.</h1>
        <p class="lede">dsmcp is a contract plus an enforcement layer for design systems. An MCP server tells the model exactly which tokens, components and states exist — and a CLI, pre-commit hook and CI gate reject whatever drifts, whether or not the model cooperated.</p>
        <div class="hero__cta">
          <a class="btn btn--primary btn--lg" href="#install">Get started</a>
          <a class="btn btn--secondary btn--lg" href="${REPO_URL}">View on GitHub</a>
        </div>
        <div class="cmd"><span class="cmd__prompt">$</span><code>npx -y ${PKG} doctor</code><button class="btn btn--secondary btn--sm" type="button" data-copy="npx -y ${PKG} doctor">Copy</button></div>`
    : `<span class="pill"><span class="pill__dot"></span>Living documentation</span>
        <h1>${esc(theme.name)} — <span class="hero__mark">design system</span></h1>
        <p class="lede">Every token and governed component across ${plural(modes.length, "color mode")}${types ? ` × ${plural(types, "typeface")}` : ""}. Switch the mode and the whole page follows — it is built from the same tokens it documents, with zero hardcoded values.</p>
        <div class="hero__cta">
          <a class="btn btn--primary btn--lg" href="#components">Components</a>
          <a class="btn btn--secondary btn--lg" href="#tokens">Browse tokens</a>
        </div>`;
  return `<section class="hero">
    <div class="wrap hero__inner">
      <div class="hero__copy">
        ${copy}
      </div>
      ${heroWindow()}
    </div>
  </section>`;
}

function stats(theme: ThemeDefinition, modes: ModeName[]): string {
  const items: Array<[string, string]> = [
    [String(modes.length), "color modes"],
    [String(theme.typeThemes?.length ?? 0), "typefaces"],
    [String(flattenTokens(theme.tokens).size), "design tokens"],
    [String(Object.keys(COMPONENT_SPECS).length), "governed components"],
    [String(RULE_DEFS.length), "enforced rules"],
  ];
  return `<div class="wrap"><div class="stats">${items
    .filter(([n]) => n !== "0")
    .map(([n, label]) => `<div class="stat"><span class="stat__num">${n}</span><span class="stat__label">${label}</span></div>`)
    .join("")}</div></div>`;
}

function whySection(modes: ModeName[]): string {
  const features: Array<[icon: string, title: string, body: string, wide?: boolean]> = [
    ["contract", "A contract, not a suggestion", "<code>get_contract</code> hands the model the approved tokens, the rules it will be judged by, and a paste-ready instruction block — before it writes a line of UI.", true],
    ["shield", "Enforcement that runs without the AI", "“The AI can call a tool” is not “the AI complies”. <code>dsmcp validate</code> exits 1 on a violation from a pre-commit hook, a CI job or a Claude Code Stop-hook.", true],
    ["modes", `${modes.length} modes, one strategy`, "Every token resolves in every mode and every text/background pair is checked against WCAG AA per mode. One mechanism: <code>data-theme</code>."],
    ["pointer", "Interactive completeness", "The flagship rule: every button, link and field must define hover, active, focus-visible and disabled — so no state is forgotten in some mode."],
    ["layers", "Four stacks", "CSS variables, Tailwind, vanilla CSS and Flutter share one token model. Rules are stack-aware, so a Tailwind project is never “passed” by CSS rules."],
    ["import", "Bring your own theme", "Import existing CSS variables or a Tailwind config, or run <code>dsmcp theme-init</code> and edit the JSON. Gaps are reported, not hidden.", true],
    ["contract", "Fixes, not just findings", "<code>dsmcp fix</code> rewrites what has exactly one right answer — a color that equals a token, a length on the scale — and never changes how a pixel renders. The rest is reported, not guessed.", true],
  ];
  const cards = features
    .map(
      ([ic, title, body, wide]) => `<article class="feature${wide ? " feature--wide" : ""}">
        <span class="feature__icon">${icon(ic)}</span>
        <h3>${title}</h3>
        <p>${body}</p>
      </article>`
    )
    .join("\n");
  return section({
    id: "why",
    eyebrow: "Why dsmcp",
    title: "Generated UI drifts. Governance stops it.",
    desc: "Models guess: a slightly different blue, a 13px padding, a button with no focus ring in dark mode. dsmcp replaces guessing with a contract — and checks the result.",
    body: `<div class="bento">${cards}</div>`,
  });
}

function howSection(): string {
  const steps: Array<[string, string]> = [
    ["The model reads the contract", "Over MCP it calls <code>get_contract</code>, then <code>get_component_spec</code> to copy a governed blueprint instead of inventing styles."],
    ["It builds with tokens", "<code>list_tokens</code> and <code>resolve_token</code> answer “which token, in which mode?”. <code>validate_code</code> lets it check its own work mid-task."],
    ["The gate has the last word", "The same engine runs as a CLI in pre-commit and CI. A raw hex, an off-scale radius or a missing state fails the build, deterministically."],
  ];
  return section({
    id: "how",
    eyebrow: "How it works",
    title: "One engine, three façades.",
    desc: "All logic lives in a pure TypeScript engine. MCP suggests, the CLI checks, hooks enforce — they can never disagree, because they are the same code.",
    tint: true,
    body: `<div class="steps">${steps.map(([t, b]) => `<div class="step"><h3>${t}</h3><p>${b}</p></div>`).join("")}</div>`,
  });
}

/** Landing only: the path from a Figma file to a governed codebase. */
function figmaSection(): string {
  const steps: Array<[string, string]> = [
    ["Export your variables", "In Figma’s Variables panel, right-click a collection and choose <strong>Export modes</strong>. You get one JSON file per mode. Do it for each collection — typically <em>Primitives</em> and <em>Semantic</em>."],
    ["Import them", "<code>dsmcp import</code> turns the files into a theme and prints a gap report: missing modes, aliases that do not resolve, text that fails contrast."],
    ["Make it the active theme", "Point <code>theme-governance.config.json</code> at the folder and run <code>dsmcp doctor</code>. Every command and MCP tool now uses <em>your</em> tokens."],
    ["Let the AI build with them", "Add the MCP server to Claude Code or Cursor. The model reads your tokens before it writes UI, and <code>dsmcp validate</code> rejects anything off-system."],
  ];
  const commands = `# 1 folder of per-mode files from the Semantic collection + the Primitives file its aliases point into
npx -y ${PKG} import --from dtcg --file "./figma/semantic,*=./figma/Primitives.tokens.json" --out ./design/theme

# then, in theme-governance.config.json:  { "stack": "css-vars", "theme": "./design/theme" }
npx -y ${PKG} doctor`;
  return section({
    id: "figma",
    eyebrow: "From Figma",
    title: "Start from the variables you already have.",
    desc: "No plugin and no API key: Figma exports variables as standard design-token JSON, and dsmcp reads it. Your design file becomes the contract the AI has to follow.",
    body: `<div class="steps">${steps.map(([t, b]) => `<div class="step"><h3>${t}</h3><p>${b}</p></div>`).join("")}</div>
      <div class="install figma-cmd">
        ${codeBlock("terminal", commands)}
        <p class="install__note">On a Figma Enterprise plan you can skip the export: <code>dsmcp import --from figma --figma-file &lt;fileKey&gt;</code> reads the variables over the REST API (token in the <code>FIGMA_TOKEN</code> environment variable). Tokens Studio and Style Dictionary JSON import the same way, and <code>dsmcp export</code> writes your theme back out as DTCG.</p>
      </div>`,
  });
}

function installSection(): string {
  const mac = `{
  "mcpServers": {
    "dsmcp": { "command": "npx", "args": ["-y", "-p", "${PKG}", "dsmcp-mcp"] }
  }
}`;
  const win = `{
  "mcpServers": {
    "dsmcp": { "command": "cmd", "args": ["/c", "npx", "-y", "-p", "${PKG}", "dsmcp-mcp"] }
  }
}`;
  const cli = `npx -y ${PKG} scaffold --out . --stack css-vars
npx -y ${PKG} validate .
npx -y ${PKG} fix . --dry-run`;
  const own = `npx -y ${PKG} theme-init --out ./design/theme
npx -y ${PKG} doctor`;
  const tabs: Array<[id: string, label: string, body: string]> = [
    ["mac", "MCP · macOS / Linux", codeBlock(".mcp.json", mac) + `<p class="install__note">Works in Claude Code, Cursor, VS Code and any MCP client that reads this shape.</p>`],
    ["win", "MCP · Windows", codeBlock(".mcp.json", win) + `<p class="install__note">Windows clients cannot always spawn <code>npx.cmd</code> directly, hence the <code>cmd /c</code> wrapper.</p>`],
    ["cli", "CLI + hooks", codeBlock("terminal", cli) + `<p class="install__note"><code>scaffold</code> writes the tokens, governed components, agent rules, and the pre-commit / CI wiring that runs <code>validate</code>.</p>`],
    ["own", "Your own theme", codeBlock("terminal", own) + `<p class="install__note"><code>theme-init</code> copies the default theme as editable JSON and points <code>theme-governance.config.json</code> at it. Every command and MCP tool then governs your tokens.</p>`],
  ];
  const tabList = tabs
    .map(
      ([id, label], i) =>
        `<button class="tab" type="button" role="tab" id="install-tab-${id}" aria-controls="install-panel-${id}" aria-selected="${i === 0}"${i === 0 ? "" : ' tabindex="-1"'}>${label}</button>`
    )
    .join("");
  const panels = tabs
    .map(
      ([id, , body], i) =>
        `<div class="tabs__panel install" role="tabpanel" id="install-panel-${id}" aria-labelledby="install-tab-${id}"${i === 0 ? "" : " hidden"}>${body}</div>`
    )
    .join("\n");
  return section({
    id: "install",
    eyebrow: "Install",
    title: "Running in a minute.",
    desc: "No account, no API key, nothing leaves your machine — it is a local stdio server and a CLI.",
    tint: true,
    body: `<div class="tabs" role="tablist" aria-label="Install options">${tabList}</div>\n${panels}`,
  });
}

// ---------------------------------------------------------------------------
// Modes
// ---------------------------------------------------------------------------

function modesSection(theme: ThemeDefinition, modes: ModeName[]): string {
  const ctx = createContext(theme);
  const tiles = modes
    .map(
      (m) => `<button class="mode-tile" type="button" data-theme="${esc(m)}" data-set-mode="${esc(m)}" aria-pressed="false">
        <span class="mode-tile__art">
          <span class="mode-tile__line"></span>
          <span class="mode-tile__line mode-tile__line--muted"></span>
          <span class="mode-tile__chips"><span class="mode-tile__chip"></span><span class="mode-tile__chip mode-tile__chip--2"></span><span class="mode-tile__chip mode-tile__chip--3"></span></span>
        </span>
        <span class="mode-tile__name">${esc(m)}<span class="mode-tile__kind">${modeBrightness(theme, m, ctx)}</span></span>
      </button>`
    )
    .join("\n");
  return section({
    id: "modes",
    eyebrow: "Modes",
    title: `${plural(modes.length, "mode")}. Pick one — the page repaints.`,
    desc: "Each tile is painted by that mode’s own tokens. Click to apply it to the whole page; your choice is remembered.",
    body: `<div class="mode-grid">${tiles}</div>`,
  });
}

/** A read-only panel showing every mode at once, each in its own data-theme scope. */
function sideBySide(modes: ModeName[]): string {
  const panels = modes
    .map(
      (m) => `<div class="mode-card" data-theme="${esc(m)}">
      <div class="mode-card__bar"><code>${esc(m)}</code></div>
      <div class="mode-card__body">
        <div class="row">
          <button class="btn btn--primary" type="button">Primary</button>
          <button class="btn btn--secondary" type="button">Secondary</button>
          <button class="btn btn--primary" type="button" disabled>Disabled</button>
        </div>
        <label class="field">Field<input class="input" placeholder="text" /></label>
        <div class="row"><span class="badge badge--success">ok</span><span class="badge badge--danger">error</span><span class="badge">neutral</span></div>
      </div>
    </div>`
    )
    .join("\n");
  return `<h3 class="subhead">All modes, side by side</h3>
      <p class="subdesc">The same governed markup rendered in every mode at once — the at-a-glance proof that nothing drifts between modes.</p>
      <div class="modes">${panels}</div>`;
}

// ---------------------------------------------------------------------------
// Governance in action (real validator output, computed at generation time)
// ---------------------------------------------------------------------------

const DRIFT_CSS = `.promo {
  background: #3b82f6;
  padding: 12px 18px;
  border-radius: 6px;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.2);
  font-family: Arial, sans-serif;
}
.promo button:hover { background: #1d4ed8; }`;

const GOVERNED_CSS = `.promo {
  background: var(--color-action-primary-bg);
  color: var(--color-action-primary-fg);
  padding: var(--space-3) var(--space-4);
  border-radius: var(--radius-surface);
  box-shadow: var(--elevation-card);
  font-family: var(--font-family-sans);
}
/* the button is the governed .btn:
   its states already cover every mode */`;

function governanceSection(theme: ThemeDefinition): string {
  const drift = validateCode({ stack: "css-vars", code: DRIFT_CSS, path: "promo.css" });
  const fixed = validateCode({ stack: "css-vars", code: GOVERNED_CSS, path: "promo.css" });
  const auto = fixFiles([{ path: "promo.css", content: DRIFT_CSS }], { stack: "css-vars", theme });
  const findings = drift.findings
    .map((f) => {
      const fix = suggestFix(f, theme);
      const tone = f.severity === "error" ? "badge--danger" : "badge--warning";
      return `<li class="finding">
          <span class="finding__head"><span class="badge ${tone}">${f.severity}</span><code class="finding__rule">${esc(f.ruleId)}</code></span>
          <span>${esc(f.message)}</span>
          <span class="finding__fix">${fix.fixable ? "fix: " : "hint: "}${esc(fix.description)}</span>
        </li>`;
    })
    .join("\n");
  const verdict = (r: typeof drift, label: string) =>
    `<div class="verdict"><span>${label}<br /><span class="verdict__score">${r.score}/100</span></span><span class="badge ${r.pass ? "badge--success" : "badge--danger"}">${r.pass ? "PASS — exit 0" : "FAIL — exit 1"}</span><span>${plural(r.errors, "error")}, ${plural(r.warnings, "warning")}</span></div>`;
  return section({
    id: "governance",
    eyebrow: "Governance in action",
    title: "Drift goes in. Findings come out.",
    desc: "This is real output: the snippet on the left was run through the validator and the fixer when this page was generated. Nothing here is mocked.",
    tint: true,
    body: `<div class="gov">
      <div class="gov__col">
        ${codeBlock("promo.css — what a model writes unprompted", DRIFT_CSS)}
        ${verdict(drift, "dsmcp validate")}
        <ul class="findings">${findings}</ul>
      </div>
      <div class="gov__col">
        ${codeBlock(`promo.css — after dsmcp fix (${plural(auto.appliedCount, "automatic fix", "automatic fixes")})`, auto.files[0].content)}
        ${verdict(auto.after, "dsmcp fix, then validate")}
        <div class="alert" role="note"><span class="alert__title">It only fixes what cannot be wrong</span>An exact color match or an on-scale length is rewritten; an off-scale value, a hand-written shadow or a missing state needs a decision, so it is left for you (or the model).</div>
        ${codeBlock("promo.css — finished by hand", GOVERNED_CSS)}
        ${verdict(fixed, "dsmcp validate")}
        <div class="alert alert--info" role="note"><span class="alert__title">Same check, three places</span>The model can run it mid-task (<code>validate_code</code>), you can run it locally (<code>dsmcp validate</code>), and CI runs it on every push.</div>
      </div>
    </div>`,
  });
}

// ---------------------------------------------------------------------------
// Components
// ---------------------------------------------------------------------------

/** Live preview markup per governed component (stack = vertical layout). */
const PREVIEWS: Record<string, { html: string; stack?: boolean }> = {
  button: {
    html: `<button class="btn btn--primary" type="button">Primary</button>
        <button class="btn btn--secondary" type="button">Secondary</button>
        <button class="btn btn--danger" type="button">Danger</button>
        <button class="btn btn--primary" type="button" disabled>Disabled</button>`,
  },
  input: {
    stack: true,
    html: `<label class="field">Email<input class="input" type="email" placeholder="you@example.com" /></label>
        <label class="field">Disabled<input class="input" value="read only" disabled /></label>`,
  },
  card: { stack: true, html: `<div class="card">A raised surface. Background, border, radius and shadow all come from tokens.</div>` },
  badge: {
    html: `<span class="badge">Neutral</span><span class="badge badge--success">Success</span><span class="badge badge--warning">Warning</span><span class="badge badge--info">Info</span><span class="badge badge--danger">Danger</span>`,
  },
  alert: {
    stack: true,
    html: `<div class="alert alert--success" role="status"><span class="alert__title">Saved</span>Your changes are live.</div>
        <div class="alert alert--danger" role="alert"><span class="alert__title">Payment failed</span>Check the card number and try again.</div>`,
  },
  select: {
    stack: true,
    html: `<label class="field">Plan<select class="select"><option>Starter</option><option>Team</option><option>Enterprise</option></select></label>`,
  },
  checkbox: {
    html: `<label class="check"><input class="checkbox" type="checkbox" checked /> Checked</label>
        <label class="check"><input class="checkbox" type="checkbox" /> Unchecked</label>
        <label class="check"><input class="checkbox" type="checkbox" disabled /> Disabled</label>`,
  },
  switch: {
    html: `<label class="check"><input class="switch" type="checkbox" role="switch" checked /> On</label>
        <label class="check"><input class="switch" type="checkbox" role="switch" /> Off</label>
        <label class="check"><input class="switch" type="checkbox" role="switch" disabled /> Disabled</label>`,
  },
  tabs: {
    stack: true,
    html: `<div class="tabs" role="tablist" aria-label="Example tabs">
          <button class="tab" type="button" role="tab" id="ex-tab-1" aria-controls="ex-panel-1" aria-selected="true">Overview</button>
          <button class="tab" type="button" role="tab" id="ex-tab-2" aria-controls="ex-panel-2" aria-selected="false" tabindex="-1">Activity</button>
          <button class="tab" type="button" role="tab" disabled>Locked</button>
        </div>
        <div class="tabs__panel" role="tabpanel" id="ex-panel-1" aria-labelledby="ex-tab-1">Overview panel.</div>
        <div class="tabs__panel" role="tabpanel" id="ex-panel-2" aria-labelledby="ex-tab-2" hidden>Activity panel.</div>`,
  },
  modal: { html: `<button class="btn btn--secondary" type="button" data-open-dialog="demo-modal">Open dialog</button>` },
  tooltip: {
    html: `<span class="tooltip"><button class="btn btn--secondary" type="button" aria-describedby="ex-tip">Hover or focus me</button><span class="tooltip__bubble" role="tooltip" id="ex-tip">Copied from the blueprint</span></span>`,
  },
  table: {
    stack: true,
    html: `<div class="table-scroll"><table class="table">
          <thead><tr><th scope="col">Rule</th><th scope="col">Severity</th></tr></thead>
          <tbody><tr><td>no-raw-color</td><td><span class="badge badge--danger">error</span></td></tr><tr><td>no-raw-spacing</td><td><span class="badge badge--warning">warning</span></td></tr></tbody>
        </table></div>`,
  },
  link: { html: `<p>Read the <a class="link" href="#governance">governance rules</a> before you ship.</p>` },
};

function componentsSection(modes: ModeName[]): string {
  const cards = Object.values(COMPONENT_SPECS)
    .map((spec) => {
      const preview = PREVIEWS[spec.name];
      const code = spec.code["css-vars"];
      const states = spec.states.filter((s) => s !== "default");
      return `<article class="specimen">
        <div class="specimen__head">
          <span class="specimen__name"><code>${esc(spec.name)}</code>${spec.interactive ? `<span class="badge badge--info">interactive</span>` : `<span class="badge">static</span>`}</span>
          <span class="specimen__desc">${esc(spec.description)}</span>
        </div>
        ${preview ? `<div class="specimen__stage${preview.stack ? " specimen__stage--stack" : ""}">${preview.html}</div>` : ""}
        ${states.length ? `<div class="specimen__meta">${states.map((s) => `<span class="state">${esc(s)}</span>`).join("")}</div>` : ""}
        ${code ? `<details><summary>Blueprint CSS</summary><pre><code>${esc(code)}</code></pre></details>` : ""}
      </article>`;
    })
    .join("\n");
  return section({
    id: "components",
    eyebrow: "Components",
    title: "Blueprints the model copies instead of inventing.",
    desc: "Each one is served by <code>get_component_spec</code> with its token bindings and required states. Try them — hover, press, tab through, then switch the mode.",
    body: `<div class="specimens">${cards}</div>
      <dialog class="modal" id="demo-modal" aria-labelledby="demo-modal-title">
        <div class="modal__header" id="demo-modal-title">Delete this theme?</div>
        <div class="modal__body">A native <code>&lt;dialog&gt;</code>: focus is trapped, Esc closes it, and the scrim is a token.</div>
        <form class="modal__footer" method="dialog">
          <button class="btn btn--secondary" type="submit">Cancel</button>
          <button class="btn btn--danger" type="submit">Delete</button>
        </form>
      </dialog>
      ${sideBySide(modes)}`,
  });
}

// ---------------------------------------------------------------------------
// Tokens
// ---------------------------------------------------------------------------

/** A click-to-copy color swatch. */
function swatch(path: string): string {
  const ref = `var(${cssVarName(path)})`;
  return `<button class="token" type="button" data-token="${esc(path.toLowerCase())}" data-copy="${esc(ref)}" title="Copy ${esc(ref)}">
        <span class="token__chip" style="background:${ref}"></span>
        <span class="token__name">${esc(path.replace(/^color\./, "")).replace(/\./g, ".<wbr />")}</span>
      </button>`;
}

/** A click-to-copy scale row: a visual + the token path + its literal value. */
function metric(visual: string, path: string, value: string): string {
  const ref = `var(${cssVarName(path)})`;
  return `<button class="token token--row" type="button" data-token="${esc(path.toLowerCase())}" data-copy="${esc(ref)}" title="Copy ${esc(ref)}">
        <span class="metric__demo">${visual}</span>
        <span class="metric__info"><code class="metric__path">${esc(path)}</code>${value ? `<span class="metric__val">${esc(value)}</span>` : ""}</span>
      </button>`;
}

function group(title: string, body: string): string {
  return `<div class="group" data-token-group><h4 class="group__title">${esc(title)}</h4>${body}</div>`;
}

/** Is this color leaf a primitive (a literal), as opposed to a role (reference / mode map)? */
const isPrimitiveColor = (l: Leaf): boolean => typeof l.value === "string" && !l.value.includes("{");

function colorGroups(leaves: Leaf[], primitive: boolean): string {
  const colors = leaves.filter((l) => l.type === "color" && l.path.startsWith("color.") && isPrimitiveColor(l) === primitive);
  const families = new Map<string, Leaf[]>();
  for (const l of colors) {
    const parts = l.path.split(".");
    // `color.white` has no family of its own — collect loose leaves under "base".
    const fam = parts.length > 2 ? parts[1] : "base";
    families.set(fam, [...(families.get(fam) ?? []), l]);
  }
  return [...families].map(([fam, items]) => group(fam, `<div class="swatch-grid">${items.map((l) => swatch(l.path)).join("\n")}</div>`)).join("\n");
}

/** Declared text/background pairs with their ratio in every mode (read live by demo.js). */
function contrastTable(theme: ThemeDefinition, modes: ModeName[], defaultMode: ModeName): string {
  const ctx = createContext(theme);
  const rows = CONTRAST_PAIRS.map((pair) => {
    const ratios: Record<string, number> = {};
    for (const mode of modes) {
      try {
        const r = contrastRatio(String(resolveToken(pair.fg, mode, ctx)), String(resolveToken(pair.bg, mode, ctx)));
        ratios[mode] = Math.round(r * 100) / 100;
      } catch {
        // unresolved or non-hex in this mode — left out; the page shows "n/a".
      }
    }
    if (!Object.keys(ratios).length) return "";
    const min = pair.large ? AA_LARGE : AA_NORMAL;
    const initial = ratios[defaultMode];
    const short = (p: string) => p.replace(/^color\./, "");
    return `<div class="contrast__row" data-ratios="${esc(JSON.stringify(ratios))}" data-min="${min}">
        <span class="contrast__sample" style="background:var(${cssVarName(pair.bg)});color:var(${cssVarName(pair.fg)})">Aa</span>
        <span class="contrast__info">
          <span class="contrast__pair">${esc(short(pair.fg))} on ${esc(short(pair.bg))}</span>
          <span class="contrast__ratio"><span data-ratio>${initial !== undefined ? initial.toFixed(2) + ":1" : "n/a"}</span><span class="badge ${initial !== undefined && initial >= min ? "badge--success" : "badge--danger"}" data-verdict>${initial !== undefined && initial >= min ? "AA pass" : "AA fail"}</span></span>
        </span>
      </div>`;
  })
    .filter(Boolean)
    .join("\n");
  if (!rows) return "";
  return `<h3 class="subhead">Contrast, checked per mode</h3>
      <p class="subdesc">These are the pairs the <code>contrast-aa</code> rule enforces. The ratios below are for the current mode (<code data-current-mode></code>) — switch modes and they update.</p>
      <div class="contrast">${rows}</div>`;
}

/** Plain two-segment scale under `root` (`space.4`, `radius.md`), in declared order. */
const scale = (leaves: Leaf[], root: string): Leaf[] =>
  leaves.filter((l) => l.path.split(".")[0] === root && l.path.split(".").length === 2);

function tokensSection(theme: ThemeDefinition, modes: ModeName[], defaultMode: ModeName): string {
  const leaves = collectLeaves(theme.tokens as unknown as Record<string, unknown>);
  const parts: string[] = [];

  parts.push(`<div class="token-tools">
      <label class="sr-only" for="token-filter">Filter tokens</label>
      <input class="input" id="token-filter" type="search" placeholder="Filter tokens — e.g. action, space, radius" autocomplete="off" />
      <span class="token-tools__count" id="token-count"></span>
    </div>`);

  const semantic = colorGroups(leaves, false);
  if (semantic) {
    parts.push(`<h3 class="subhead">Semantic colors</h3>
      <p class="subdesc">Role-based tokens that swap per mode. These are what components and app code use. Click any token to copy its <code>var()</code>.</p>
      ${semantic}`);
  }
  parts.push(contrastTable(theme, modes, defaultMode));

  const palette = colorGroups(leaves, true);
  if (palette) {
    parts.push(`<h3 class="subhead">Palette</h3>
      <p class="subdesc">Primitive values — the raw material. Components never reference these directly; they go through the semantic roles above.</p>
      ${palette}`);
  }

  const spacing = scale(leaves, "space");
  if (spacing.length) {
    parts.push(`<h3 class="subhead">Spacing</h3>
      <p class="subdesc">The spacing scale, for padding, gaps and layout rhythm.</p>
      <div class="metrics" data-token-group>${spacing.map((l) => metric(`<span class="bar" style="width:var(${cssVarName(l.path)})"></span>`, l.path, valueText(l.value))).join("\n")}</div>`);
  }
  const radius = scale(leaves, "radius");
  if (radius.length) {
    parts.push(`<h3 class="subhead">Radius</h3>
      <p class="subdesc">Corner radii for controls and surfaces.</p>
      <div class="metrics" data-token-group>${radius.map((l) => metric(`<span class="radius-box" style="border-radius:var(${cssVarName(l.path)})"></span>`, l.path, valueText(l.value))).join("\n")}</div>`);
  }
  const shadows = leaves.filter((l) => l.type === "shadow" && ["shadow", "elevation"].includes(l.path.split(".")[0]));
  if (shadows.length) {
    parts.push(`<h3 class="subhead">Elevation</h3>
      <p class="subdesc">Shadows that lift surfaces off the page.</p>
      <div class="metrics" data-token-group>${shadows.map((l) => metric(`<span class="shadow-box" style="box-shadow:var(${cssVarName(l.path)})"></span>`, l.path, "")).join("\n")}</div>`);
  }
  const sizes = leaves.filter((l) => l.type === "fontSize" && l.path.split(".")[0] === "font");
  if (sizes.length) {
    parts.push(`<h3 class="subhead">Type scale</h3>
      <p class="subdesc">Font sizes, rendered in the active typeface.</p>
      <div class="metrics" data-token-group>${sizes.map((l) => metric(`<span class="type-sample" style="font-size:var(${cssVarName(l.path)})">The quick brown fox</span>`, l.path, valueText(l.value))).join("\n")}</div>`);
  }
  const misc = leaves.filter((l) => ["z", "opacity", "breakpoint", "duration", "easing", "focus"].includes(l.path.split(".")[0]) && valueText(l.value));
  if (misc.length) {
    parts.push(`<h3 class="subhead">Layering, motion &amp; more</h3>
      <p class="subdesc">Stacking order, opacity, breakpoints, focus ring and motion. Durations collapse to 0ms under <code>prefers-reduced-motion</code>.</p>
      <div class="metrics" data-token-group>${misc.map((l) => metric(`<code class="metric__path">${esc(l.path.split(".")[0])}</code>`, l.path, valueText(l.value))).join("\n")}</div>`);
  }

  const packs = theme.typeThemes ?? [];
  if (packs.length) {
    const cards = packs
      .map(
        (p) => `<div class="mode-card" data-type="${esc(p.name)}">
      <div class="mode-card__bar"><code>${esc(p.name)}</code></div>
      <div class="mode-card__body">
        <div class="type-specimen">
          <div class="type-specimen__big">Aa Gg Qq 0123</div>
          <p>The quick brown fox jumps over the lazy dog.</p>
          <code>const pack = "${esc(p.name)}";</code>
        </div>
      </div>
    </div>`
      )
      .join("\n");
    parts.push(`<h3 class="subhead">Typefaces</h3>
      <p class="subdesc">An axis independent of color. A font-pack only repoints <code>--font-family-sans</code> / <code>-mono</code>, so the whole UI follows and it composes with any mode. Web fonts load from Google Fonts; offline they fall back to system stacks.</p>
      <div class="modes">${cards}</div>`);
  }

  return section({
    id: "tokens",
    eyebrow: "Tokens",
    title: "Every token, in the mode you are looking at.",
    desc: "Three layers — primitive, semantic, component — in the DTCG format. Nothing on this page uses a value that is not listed here.",
    body: parts.filter(Boolean).join("\n"),
  });
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

/**
 * Favicon — dsmcp's mark: a light/dark "contrast disc" (the universal mode
 * symbol — dsmcp's core is mode-aware theming) on a brand-accent rounded square.
 * Static SVG (scales crisply, no binary); colors are literal by design.
 */
const FAVICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" role="img" aria-label="dsmcp">
  <rect width="32" height="32" rx="7" fill="#2563eb"/>
  <circle cx="16" cy="16" r="8.5" fill="#ffffff"/>
  <path d="M16 7.5a8.5 8.5 0 0 1 0 17z" fill="#0b1220"/>
</svg>
`;

function footer(landing: boolean, listingBadge: boolean): string {
  const links = landing
    ? `<nav class="site-footer__links" aria-label="Project links">
          <a class="link" href="${REPO_URL}">GitHub</a>
          <a class="link" href="${NPM_URL}">npm</a>
          <a class="link" href="${REPO_URL}/blob/main/CHANGELOG.md">Changelog</a>
          <a class="link" href="${REPO_URL}/issues">Issues</a>
        </nav>`
    : "";
  const badge = listingBadge
    ? `<div class="site-footer__badge"><a href="${LISTING_URL}"><img width="380" height="200" src="https://mcprush.com/badge/dsmcp/card.svg" alt="Dsmcp MCP server" loading="lazy" /></a></div>`
    : "";
  return `<footer class="site-footer">
    <div class="wrap site-footer__inner">
      <span class="site-footer__note">${landing ? `dsmcp v${esc(packageVersion())} · MIT licensed` : "Generated by dsmcp"} · this page scores 100/100 against its own rules.</span>
      ${links}
      ${badge}
    </div>
  </footer>`;
}

function demoHtml(theme: ThemeDefinition, modes: ModeName[], defaultMode: ModeName, opts: DemoOptions): string {
  codeSeq = 0; // deterministic ids per generation
  const landing = opts.landing === true;
  const typeSwitcher = (theme.typeThemes?.length ?? 0) > 0;
  const title = landing ? "dsmcp — design tokens your AI can’t ignore" : `${theme.name} — design system`;
  const description = landing
    ? "dsmcp is a Theme Governance MCP server and CLI: a contract that makes AI use your design tokens, components and states — plus enforcement that fails the build when it does not."
    : `Living documentation for the ${theme.name} design system: every token and governed component across ${modes.length} modes.`;
  const nav: Array<[string, string]> = [
    ...(landing ? ([["why", "Why"], ["how", "How"], ["figma", "Figma"]] as Array<[string, string]>) : []),
    ["modes", "Modes"],
    ["governance", "Governance"],
    ["components", "Components"],
    ["tokens", "Tokens"],
    ...(landing ? ([["install", "Install"]] as Array<[string, string]>) : []),
  ];
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(description)}" />
  <meta property="og:title" content="${esc(title)}" />
  <meta property="og:description" content="${esc(description)}" />
  <meta property="og:type" content="website" />
  <link rel="icon" type="image/svg+xml" href="./favicon.svg" />
${googleFontsLinks(theme)}
  <link rel="stylesheet" href="./tokens.css" />
  <link rel="stylesheet" href="./components.css" />
  <link rel="stylesheet" href="./demo.css" />
  <script src="./theme.js"></script>
</head>
<body>
  <header class="site-header">
    <div class="wrap site-header__inner">
      <a class="brand" href="./">
        <span class="brand__mark"></span>
        <span>
          <span class="brand__name">${landing ? "dsmcp" : esc(theme.name)}</span><br />
          <span class="brand__sub">${landing ? "Theme Governance MCP" : "Design system · living documentation"}</span>
        </span>
      </a>
      <nav class="site-nav" aria-label="Sections">
        ${nav.map(([id, label]) => `<a class="nav-link" href="#${id}">${label}</a>`).join("")}
      </nav>
      <div class="switchers">
        <span class="switcher-field"><span class="switcher-field__label">Mode</span><span id="dsmcp-theme-switcher"></span></span>
        ${typeSwitcher ? `<span class="switcher-field"><span class="switcher-field__label">Type</span><span id="dsmcp-type-switcher"></span></span>` : ""}
      </div>
    </div>
  </header>
  <main>
    ${hero(theme, modes, landing)}
    ${stats(theme, modes)}
    ${landing ? whySection(modes) : ""}
    ${landing ? howSection() : ""}
    ${landing ? figmaSection() : ""}
    ${modesSection(theme, modes)}
    ${governanceSection(theme)}
    ${componentsSection(modes)}
    ${tokensSection(theme, modes, defaultMode)}
    ${landing ? installSection() : ""}
  </main>
  ${footer(landing, opts.listingBadge === true)}
  <div class="toast" id="toast" role="status" aria-live="polite"></div>
  <script src="./demo.js"></script>
</body>
</html>
`;
}

export function generateDemo(theme: ThemeDefinition, opts: DemoOptions): DemoResult {
  if (opts.stack !== "css-vars" && opts.stack !== "vanilla") {
    throw new Error(`demo for stack '${opts.stack}' is not supported (css-vars / vanilla only)`);
  }
  const modes = opts.modes && opts.modes.length ? opts.modes : theme.modes.map((m) => m.name);
  const defaultMode = modes.includes(theme.defaultMode) ? theme.defaultMode : modes[0];

  const typeThemes = theme.typeThemes?.map((t) => t.name);
  const files: GeneratedFile[] = [
    { path: "tokens.css", content: emitCssVars(theme, modes, defaultMode) + emitTypeThemeCss(theme) },
    { path: "components.css", content: emitComponentCss("css-vars") },
    { path: "theme.js", content: emitSwitcherJs({ modes, defaultMode, typeThemes, defaultTypeTheme: theme.defaultTypeTheme }) },
    { path: "demo.css", content: DEMO_CSS },
    { path: "demo.js", content: DEMO_JS },
    { path: "favicon.svg", content: FAVICON_SVG },
    { path: "index.html", content: demoHtml(theme, modes, defaultMode, opts) },
  ];
  return { modes, defaultMode, files };
}
