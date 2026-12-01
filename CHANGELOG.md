# Changelog

All notable changes to `@shiroe_nguyen/dsmcp`.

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
