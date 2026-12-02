# Changelog

All notable changes to `@shiroe_nguyen/dsmcp`.

## 0.3.1

### Added

- **Figma's own variable export imports directly.** `dsmcp import --from dtcg
  --file <folder>` reads a folder of per-mode files (each file becomes a mode
  named after it), and `*=file` adds tokens shared by every mode — so a Semantic
  collection's aliases resolve into a separately exported Primitives collection:
  `--file "./figma/semantic,*=./figma/Primitives.tokens.json"`.
- README: a step-by-step **From Figma to dsmcp** guide; the same on the live demo.

### Changed

- The DTCG importer skips Figma BOOLEAN variables (written as tagged numbers).
- `import` names a theme after its folder when the file is a generic `index.json`.
- npm keywords and description mention Figma, DTCG and CI.

### Note

- The Figma export reader follows the token format Figma documents; it has not
  been run against a file exported from a live Figma account.

## 0.3.0

### Added

- **`dsmcp fix [path]`** (and the MCP tool **`fix_code`**) applies the fixes that
  have exactly one right answer: a raw color equal to a token with that value in
  every mode, an on-scale spacing / radius / font-size, a `.dark` selector.
  `--dry-run` prints the changes without writing. Off-scale values, `rgb()`
  colors, hand-written shadows and missing states are left in the report.
- **JSX / TSX and CSS-in-JS are scanned.** The css-vars rules now read
  `style={{ … }}` objects and `styled.x` / `styled(X)` / `css` /
  `createGlobalStyle` / `keyframes` templates in `.jsx`, `.tsx`, `.js`, `.ts`.
  `interactive-completeness` checks `styled.button` / `a` / `input` / `select` /
  `textarea` templates for their `&:hover`-style states.
- **Tailwind and Flutter blueprints for every component** (13 × 4 stacks). The
  Flutter scaffold adds a `StatusColors` ThemeExtension and a `COMPONENTS.md`.
- **Figma and DTCG.** `dsmcp import --from figma` reads a Figma local-variables
  payload (`--file variables.json`, or `--figma-file <key>` with the token in
  `FIGMA_TOKEN`); `--from dtcg` reads standard DTCG JSON (one document, or one
  per mode; Tokens Studio keys and 2025 object values accepted). `--out <dir>`
  saves any import as a theme directory you can activate.
  `dsmcp export --out <dir>` (MCP: `export_tokens`) writes the theme as
  standard DTCG, one file per mode, for Style Dictionary / Tokens Studio.
- **CI reporting.** `validate` / `report` take `--format sarif | github |
  markdown | json` and `--output <file>`. `--baseline <report.json>` judges a
  run by what it adds: only NEW errors fail, so a legacy project can adopt the
  gate. The scaffolded GitHub workflow now annotates the PR and writes a summary.
- **Three rules**: `focus-indicator` (an outline removed with nothing in its
  place — CSS and Tailwind `outline-none`), `target-size` (a button or form
  control under 24×24px, WCAG 2.5.8), `interactive-completeness-dart` (a tappable
  `GestureDetector`, or ink feedback switched off).
- **Contrast for interactive states.** Derived colors (`color-mix()`) are now
  evaluated, so `contrast-aa` checks the label on hover and active fills, and
  the focus ring against the page (3:1).

### Changed

- Tailwind rules read class lists inside `cn()` / `clsx()` / `classNames()` /
  `twMerge()`, and no longer mis-read a tag whose attributes contain `=>` or `>`.
- Tailwind `interactive-completeness` only judges an element whose class list
  is fully visible: one built from a variable or condition, or a tag with
  `{...props}`, is skipped instead of reported.
- `suggest_fix` passes through a rule's own hint instead of answering
  "No suggestion available".

### Fixed

- **Default theme: hovered / pressed buttons lost AA contrast in most dark modes**
  (the fill was lightened under a white label). The new state-contrast check
  found it; hover and active now darken the fill, except in `future` and `aurora`
  where the label is dark. Every state passes AA in all 18 modes.
- The governed checkbox was 20px; it is now 24px (the `target-size` minimum).
- `single-mode-strategy` reported the line before the `.dark` selector.
- A tag name mentioned inside an HTML or JS comment was checked as markup.

### Upgrade notes

- A project that styles with styled-components / Emotion or inline style objects
  will see findings it did not see before — that code was not scanned until now.
  `dsmcp fix --dry-run` shows how many are mechanical.
- Not scanned: Vue `:style` bindings, object-syntax CSS-in-JS
  (`styled.div({ … })`, `sx={{ … }}`), and class lists assembled at runtime.
- Auto-fix replaces a color with a *primitive* token (`var(--color-blue-500)`) so
  rendering cannot change; moving it to a semantic role is still your call.
- The generated Flutter code is structurally checked, not compiled.
- `focus-indicator` is an error rule: CSS that removes a focus outline on a
  `:focus` selector now fails `validate`. Use `--baseline` to adopt gradually.
- A custom theme's hover / active colors are now contrast-checked; `dsmcp doctor`
  reports any that fail.
- The Figma REST path could only be tested against a local stand-in server, not
  the real API (it needs an Enterprise plan). File-based import is fully tested.

## 0.2.0

### Added

- **Your own theme.** Every CLI command and MCP tool now runs against the
  project's active theme instead of always the bundled default. Resolution:
  `--theme <dir>` → `DSMCP_THEME` → `"theme"` in `theme-governance.config.json`
  → bundled default. `dsmcp theme-init --out <dir>` copies the default theme as
  editable JSON and points the config at it.
- **Four raw-value rules** (warnings): `no-raw-spacing`, `no-raw-radius`,
  `no-raw-shadow`, `no-raw-font`. `suggest_fix` maps an on-scale length to its
  exact token and names the nearest token for an off-scale one.
- **Ten governed components**: `badge`, `alert`, `select`, `checkbox`, `switch`,
  `tabs`, `modal`, `tooltip`, `table`, `link` (css-vars / vanilla blueprints).
- **Tokens**: status colors (`color.status.*`, AA-checked in every mode), focus
  ring (`color.focus.ring`, `focus.width`, `focus.offset`), `color.overlay`,
  `z.*`, `opacity.*`, `breakpoint.*`, `radius.pill`, larger spacing and type
  steps.
- **MCP surface**: typed output (`outputSchema` + `structuredContent`) and
  behaviour annotations on every tool; resources (`dsmcp://contract/<stack>`,
  `dsmcp://tokens`, `dsmcp://rules`, `dsmcp://components`); prompts (`build-ui`,
  `fix-violations`); server instructions.
- **Config**: `validate` / `report` / `validate_project` read `stack` and
  `rules.severityOverrides` (`"error" | "warning" | "off"`) from
  `theme-governance.config.json`. `validate` and `report` accept `--stack`.
- **Showcase site**: `dsmcp demo` now generates a landing-style site — mode
  gallery, a real validator run, component specimens with their blueprint CSS,
  click-to-copy tokens with a filter, and live per-mode contrast ratios.
  `--landing` adds dsmcp's own product sections (opt-in).
- Generated CSS: `color-scheme` per mode, motion tokens zeroed under
  `prefers-reduced-motion`, governed components wrapped in `@layer dsmcp`.
- `<style>` blocks in `.vue`, `.svelte` and `.astro` files are now scanned.

### Changed

- **Hover / active / disabled / focus colors follow each mode's own accent**
  (derived with `color-mix()`); previously every themed mode fell back to the
  default blue or gray on hover.
- Governed component CSS is inside `@layer dsmcp`, so any unlayered rule in your
  app overrides it regardless of specificity.
- `.select`, `.checkbox`, `.switch`, `.tab` and `.link` are now governed class
  names: `interactive-completeness` requires their states.
- The MCP SDK dependency is `^1.32.2`.

### Fixed

- `validate_project` (MCP) and `dsmcp validate` always ran the css-vars rules,
  so a Tailwind or Flutter project was checked by the wrong rule set.
- Generated hooks invoked `npx dsmcp`, which is not this package; they now call
  `npx --yes @shiroe_nguyen/dsmcp`.
- Flutter `Brightness` and the new CSS `color-scheme` are decided from the
  background's luminance; mode names without "dark" (`midnight`, `nord`,
  `ocean`…) were treated as light.
- The MCP server reported version `0.0.0`; it now reports the package version.
- An unknown `--stack` value is rejected instead of silently becoming css-vars.

### Upgrade notes

- Regenerate `theme/tokens.css` and `theme/components.css` (`dsmcp scaffold`) to
  get the new tokens; the new components reference them.
- Hover/active colors use `color-mix()` (all evergreen browsers since 2023).
- The new raw-value rules are warnings: they lower the score but do not fail
  `validate`. Turn one off, or make it an error, in `rules.severityOverrides`.

## 0.1.0

Initial release: DTCG token model with N modes, 18-mode default theme, typeface
axis, validator (`no-raw-color`, `single-mode-strategy`, `mode-completeness`,
`contrast-aa`, `interactive-completeness`), four stacks, importers, 11 MCP tools.
