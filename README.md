# dsmcp — Theme Governance MCP

[![npm version](https://img.shields.io/npm/v/@shiroe_nguyen/dsmcp.svg)](https://www.npmjs.com/package/@shiroe_nguyen/dsmcp)
[![license](https://img.shields.io/npm/l/@shiroe_nguyen/dsmcp.svg)](LICENSE)
[![node](https://img.shields.io/node/v/@shiroe_nguyen/dsmcp.svg)](package.json)
[![live demo](https://img.shields.io/badge/live%20demo-online-brightgreen)](https://xshiroenguyenx.github.io/design-system/)

[![Dsmcp MCP server](https://mcprush.com/badge/dsmcp/card.svg)](https://mcprush.com/to/dsmcp?ref=badge)

🔗 **[Live demo](https://xshiroenguyenx.github.io/design-system/)** — every token & component across all 18 modes × 6 typefaces, with two live switchers.

**Contract + enforcement that makes AI use fixed design tokens, components and
rules instead of guessing styles** — so generated UIs come out consistent, in
the right mode, with no drift.

> **"AI can call a tool" ≠ "AI complies."** The engine is pure TypeScript exposed
> through three façades: **MCP** (suggestion — the AI calls `get_contract` while
> generating), **CLI**, and **hooks / CI** (deterministic enforcement that runs
> whether or not the AI cooperates). All logic lives in `src/engine/`; nothing
> there imports the MCP SDK.

Status: **v0.3.1**. What changed: [CHANGELOG.md](CHANGELOG.md). Full scope and what is
intentionally deferred: [PLAN.md §0](PLAN.md).

## Features

- **DTCG token model** — 3 layers (primitive → semantic → component), mode-aware
  values with `extends` inheritance. The resolver flags missing-mode, circular,
  and dangling references.
- **18 color modes** out of the box — 10 functional (`light`, `dark`, `dim`,
  `midnight`, high-contrast light/dark, `sepia`, solarized light/dark, `nord`) +
  8 aesthetic (`love`, `future`, `synthwave`, `sakura`, `forest`, `ocean`,
  `coffee`, `aurora`). **Every mode passes WCAG-AA contrast + completeness.**
  Switch via `[data-theme]`.
- **Independent typeface axis** — 6 font-packs (`system`, `serif`, `mono`,
  `rounded`, `humanist`, `slab`) switched **separately** from color via
  `[data-type]`. A pack repoints `--font-family-sans|mono`, so the whole UI
  follows with no component change. Two axes compose freely (mode × typeface).
- **Validator** — errors: `no-raw-color`, `mode-completeness`, `contrast-aa`
  (text, hover / active states and the focus ring, in every mode),
  `focus-indicator`, and the ⭐ flagship `interactive-completeness` (every
  interactive element must define hover/active/focus-visible/disabled in every
  mode). Warnings: `no-raw-spacing`, `no-raw-radius`, `no-raw-shadow`,
  `no-raw-font`, `target-size`, `single-mode-strategy`. Structured findings + a compliance score +
  `suggest_fix`, which maps a raw color or on-scale length to its exact token.
- **Reads where UI is actually written** — CSS, HTML, Vue / Svelte / Astro
  `<style>`, plus JSX / TSX: `style={{ … }}` objects, styled-components / Emotion
  templates, and Tailwind class lists inside `cn()` / `clsx()`.
- **Works with your tools** — import Figma variables, DTCG / Tokens Studio JSON,
  CSS variables or a Tailwind config; export standard DTCG for Style Dictionary.
- **CI-ready reports** — SARIF for code scanning, inline PR annotations, a
  markdown summary, and a baseline so only new errors fail the build.
- **Auto-fix** — `dsmcp fix` rewrites what has exactly one right answer and never
  changes how anything renders; everything else stays in the report.
- **13 governed components** — `button`, `input`, `card`, `badge`, `alert`,
  `select`, `checkbox`, `switch`, `tabs`, `modal`, `tooltip`, `table`, `link`.
  Each ships its token bindings, required states and a copy-ready blueprint for
  all four stacks.
- **Your own theme** — every command and MCP tool governs the project's active
  theme, not just the bundled one (see [Your own theme](#your-own-theme)).
- **4 target stacks** — CSS variables, Tailwind, vanilla CSS, and Flutter. Rules
  are stack-aware, so each stack only runs the rules that apply to it.
- **Scaffolding & adoption** — `scaffold_theme` emits tokens + governed
  components + mode/typeface switchers + adoption artifacts
  (`CLAUDE.md` / `.cursorrules` / pre-commit / GitHub Action / Stop-hook).
  `generate_demo` builds a showcase site: mode gallery, a real validator run,
  component specimens, and every token with live per-mode contrast ratios.

## Install

```bash
npm install -g @shiroe_nguyen/dsmcp   # puts `dsmcp` + `dsmcp-mcp` on your PATH
# or run without installing:
npx @shiroe_nguyen/dsmcp doctor
```

## Quickstart (CLI)

```bash
dsmcp doctor                              # check the active theme (tokens, contrast, component coverage)
dsmcp scaffold --out ./app --stack css-vars   # tokens + components + switchers + adoption files
dsmcp demo --out ./app/demo               # generate the living showcase
dsmcp validate ./app                      # exit 1 if any error → fails commits / CI
dsmcp fix ./app --dry-run                 # preview the deterministic fixes (drop --dry-run to apply)
dsmcp report ./app --json                 # compliance report (always exit 0; CI artifact)
```

Other lookups: `dsmcp contract --stack css-vars`, `dsmcp list-tokens --category color`,
`dsmcp resolve color.bg.default --mode dark`, `dsmcp component` (lists them),
`dsmcp component switch`.

`validate` and `report` take `--stack <css-vars|tailwind|vanilla|flutter>`. Without
it they use `"stack"` from the directory's `theme-governance.config.json` (written
by `scaffold`), then fall back to `css-vars`.

## Your own theme

```bash
dsmcp theme-init --out ./design/theme   # copy the default theme as editable JSON
dsmcp doctor                            # check it: tokens, contrast, component coverage
```

`theme-init` writes `manifest.json` plus the token files, and creates
`theme-governance.config.json` pointing at them (if the config already exists it is
left alone and the line to add is printed). From then on the CLI and the MCP server
use that theme. The active theme is chosen in this order:

1. `--theme <dir>` (on a CLI command, or on the `dsmcp-mcp` server command),
2. the `DSMCP_THEME` environment variable,
3. `"theme"` in `theme-governance.config.json`,
4. the bundled default.

The same config tunes the rules:

```json
{
  "stack": "css-vars",
  "theme": "./design/theme",
  "rules": { "severityOverrides": { "no-raw-spacing": "error", "no-raw-shadow": "off" } }
}
```

A config that exists but is broken (invalid JSON, unknown stack, missing theme
directory) is an error with the reason — it never falls back silently.

To skip one line, put `/* dsmcp-ignore <rule-id>: <reason> */` before the declaration
or its rule.

## From Figma to dsmcp

Your Figma variables can be the contract the AI has to follow. No plugin and no API key
are needed:

**1. Export the variables from Figma.** Open the Variables panel, right-click a
collection and choose **Export modes**: you get one JSON file per mode. Do this for each
collection — usually a *Primitives* collection (one mode) and a *Semantic* one
(Light / Dark…). Figma lists variable modes as a Professional-plan-and-up feature.

**2. Import them.** Point `--file` at the folder of per-mode files, and add the
primitives file with `*=` so the semantic aliases have something to resolve to:

```bash
dsmcp import --from dtcg \
  --file "./figma/semantic,*=./figma/Primitives.tokens.json" \
  --out ./design/theme
```

Each file in the folder becomes a mode named after the file (`Dark.tokens.json` →
`dark`). The gap report tells you what is missing: a token defined in only one mode, an
alias that points nowhere, text that fails WCAG AA.

**3. Make it the active theme and check it.**

```json
{ "stack": "css-vars", "theme": "./design/theme" }
```

Save that as `theme-governance.config.json`, then run `dsmcp doctor`. It also reports
which tokens the governed components need that your file does not define yet (compare
with `dsmcp theme-init`).

**4. Let the AI build with it.** Add the MCP server ([below](#use-as-an-mcp-server)).
The model now reads *your* tokens through `get_contract`, and `dsmcp validate` rejects
code that drifts from them.

Notes:

- **Enterprise plan?** Skip the export: `dsmcp import --from figma --figma-file <fileKey> --out ./design/theme`
  reads the variables over Figma's REST API. Put a token with `file_variables:read` in the
  `FIGMA_TOKEN` environment variable (never on the command line).
- **Using Figma's own MCP server too?** They complement each other: Figma's server lets the
  model read the design; dsmcp makes the code it writes use your tokens and checks the result.
- **Variables only.** Figma exports variables, not styles: shadows, gradients and text
  styles are not in the file. Add those tokens by hand after importing.
- The export reader follows the token format Figma documents for its import/export. If
  a real export does not import cleanly, please [open an issue](https://github.com/xShiroeNguyenx/design-system/issues)
  with the file — it is the one path not yet verified against a live Figma account.

## Import and export

```bash
dsmcp import --from figma    --file variables.json --out ./design/theme   # a saved Figma variables payload
dsmcp import --from figma    --figma-file <fileKey> --out ./design/theme  # fetch it (token in FIGMA_TOKEN)
dsmcp import --from dtcg     --file ./figma/semantic --out ./design/theme            # a folder: one mode per file
dsmcp import --from dtcg     --file "light=light.json,dark=dark.json,*=shared.json" --out ./design/theme
dsmcp import --from css      --file tokens.css
dsmcp import --from tailwind --file tailwind.config.js
dsmcp export --out ./tokens-dtcg            # tokens.<mode>.json per mode + index.json
```

Every import prints a gap report (missing modes, tokens that do not resolve, contrast
failures, anything it could not map) and never fails on gaps. Add `--out <dir>` to save
the result as a theme directory, then point `"theme"` at it to make it the active theme.

- **Figma**: variable `color/bg/default` becomes token `color.bg.default`; a
  collection's modes become modes; aliases become references. The Variables REST API
  needs an Enterprise plan and a token with `file_variables:read`. Put the token in the
  `FIGMA_TOKEN` environment variable — it is never accepted as an argument or printed.
  Without API access, export the variables with a plugin and use `--from dtcg`.
- **DTCG**: one document, a folder of per-mode files, or `mode=file` pairs. `*=file` adds
  tokens shared by every mode (e.g. primitives). Tokens Studio's `value` / `type` keys and the
  2025 object values (`{ value, unit }`, color objects) are accepted.
- **Export** writes standard DTCG, one file per mode, because a per-mode value map is
  not standard. Aliases are kept (`--resolved` flattens them) and derived colors are
  written as hex. `dsmcp import --from dtcg --file <dir>/index.json` reads it back.

## CI

```bash
dsmcp validate . --format github                         # inline annotations on the pull request
dsmcp report . --format markdown >> "$GITHUB_STEP_SUMMARY"
dsmcp report . --format sarif --output dsmcp.sarif       # for github/codeql-action/upload-sarif
```

`dsmcp scaffold` generates a workflow with the first two steps.

**Adopting on an existing codebase** — commit a baseline, then gate on what changes:

```bash
dsmcp report . --json > dsmcp-baseline.json
dsmcp validate . --baseline dsmcp-baseline.json    # exit 1 only for errors the baseline does not have
```

With a baseline the output lists only new findings and shows the score delta. Findings
are matched without line numbers, so code that merely moves is not "new".

## Auto-fix

```bash
dsmcp fix ./app --dry-run   # show what would change
dsmcp fix ./app             # apply it, then print the before/after score
```

`fix` only makes changes that cannot be wrong:

| Finding | Fixed when | Otherwise |
|---|---|---|
| raw hex color | it equals a token whose value is the same in every mode | left: needs a role |
| raw spacing / radius / font-size | the length is exactly on the scale | left: off-scale, nearest token is suggested |
| `.dark` selector | always → `[data-theme="dark"]` | |
| `rgb()` colors, shadows, font stacks, missing states, contrast | never | left: needs a decision |

A color is replaced with its primitive (`var(--color-blue-500)`), so no pixel changes;
choosing the semantic role is left to you. Token definitions (`--brand: #fff`) are never
touched, and line endings are preserved.

### What gets scanned

| Source | Rules |
|---|---|
| `.css`; `<style>` and `style=""` in `.html` / `.vue` / `.svelte` / `.astro` | all css-vars rules |
| `style={{ … }}` in `.jsx` / `.tsx` (literal entries only) | raw color / spacing / radius / shadow / font |
| `styled.x` / `styled(X)` / `css` / `createGlobalStyle` / `keyframes` templates in `.js` / `.ts` / `.jsx` / `.tsx` | the same, plus interactive states for `styled.button` and other real controls |
| `class` / `className`, including literals inside `cn()` / `clsx()` | Tailwind rules |
| `.dart` | Flutter rules (raw colors, tappable `GestureDetector`, disabled ink feedback) |

Not scanned: Vue `:style` bindings, object-syntax CSS-in-JS (`styled.div({ … })`,
`sx={{ … }}`) and class lists built at runtime. Anything dynamic is skipped, never guessed.

## Use as an MCP server

The package ships a `dsmcp-mcp` stdio server. Register it with Claude Code /
Cursor / Claude Desktop. **In `.mcp.json` the args are passed literally (no
shell), so the scoped name needs no quoting — copy as-is:**

**macOS / Linux:**

```json
{
  "mcpServers": {
    "dsmcp": { "command": "npx", "args": ["-y", "-p", "@shiroe_nguyen/dsmcp", "dsmcp-mcp"] }
  }
}
```

**Windows** (wrap with `cmd /c` — clients can't always spawn `npx.cmd` directly):

```json
{
  "mcpServers": {
    "dsmcp": { "command": "cmd", "args": ["/c", "npx", "-y", "-p", "@shiroe_nguyen/dsmcp", "dsmcp-mcp"] }
  }
}
```

> **Testing in a terminal?** Quote the scoped name — PowerShell otherwise reads
> `@…` as splatting and drops the package:
> `npx -y -p "@shiroe_nguyen/dsmcp" dsmcp doctor`

**13 tools**: `get_contract`, `list_tokens`, `resolve_token`,
`get_component_spec`, `scaffold_theme`, `generate_demo`, `validate_code`,
`validate_project`, `suggest_fix`, `fix_code`, `import_theme`, `export_tokens`,
`register_theme`. Each declares
whether it is read-only (only `scaffold_theme` and `generate_demo` write files) and
returns typed `structuredContent` next to the text. `fix_code` returns the fixed source
and what is still wrong; it does not write files.

**Resources**: `dsmcp://contract/<stack>`, `dsmcp://tokens`, `dsmcp://rules`,
`dsmcp://components`. **Prompts**: `build-ui`, `fix-violations`.

To serve your own theme, add `"--theme", "./design/theme"` to the args, or keep a
`theme-governance.config.json` in the directory the client starts the server in.

## Use as a library

```js
import { loadDefaultTheme, scaffoldTheme, validateProject } from "@shiroe_nguyen/dsmcp";

const theme = loadDefaultTheme();
const report = validateProject("./app", { stack: "css-vars" });
console.log(report.score, report.findings);
```

## Demo

**▶ Live: https://xshiroenguyenx.github.io/design-system/**

The site leads with a mode gallery and a real validator run, then documents every
governed component and token across **all 18 modes × 6 typefaces**. It is built from
tokens only and scores 100/100 against its own rules. It is auto-deployed to GitHub
Pages on every push to `main` (see [`.github/workflows/demo.yml`](.github/workflows/demo.yml)).

Generate it yourself anytime:

```bash
dsmcp demo --out ./demo
npx serve ./demo        # or any static server, then open the printed URL
```

By default the site documents the active theme. `--landing` adds dsmcp's own product
sections and `--listing-badge` its MCP listing card; both are off unless asked for,
and are what the live demo uses.

## Develop

```bash
npm install
npm test          # build + 7 harnesses: MCP smoke, scaffold/demo, validator, importer, project/rules, JSX/fix/blueprints, a11y/DTCG/Figma/CI
npm run examples  # regenerate examples/ after changing tokens, components or generators
```

The compiled CLI is `node dist/cli.js <cmd>` (same commands as `dsmcp <cmd>`).

```
src/engine/    pure core (tokens, resolver, rules, contract) — no MCP/CLI deps
src/mcp/       MCP stdio façade
src/cli.ts     CLI façade
themes/default DTCG default theme + typefaces.json
test/          smoke harnesses + good-vs-drifted fixtures
```

## Docs

- **[CHANGELOG.md](CHANGELOG.md)** — what changed in each version.
- **[PLAN.md](PLAN.md)** — full design, architecture, and delivery status (§0).
- **[RELEASE.md](RELEASE.md)** — how to publish (manual + tag-driven CI).

## License

[MIT](LICENSE)
