# dsmcp · Export Variables

Read-only development plugin for Figma Design. It exports **all local
collections** to one JSON file for the existing dsmcp Figma importer.
No network requests, access tokens or changes to the document. Review the
snapshot before sharing it, since names, descriptions and values are included.

## Build and test

From the repository root, with Node.js 20 or newer:

```sh
npm ci
npm run build
npm --prefix plugins/figma ci
npm --prefix plugins/figma test
```

The plugin test builds the bundle, runs it against a stub of the Variables API
and passes its JSON to the real CLI. It reuses the upstream Figma fixture,
including a negative case with a boolean and a missing library alias.
To rebuild only the plugin, run `npm --prefix plugins/figma run build`.

## Try it in Figma Desktop

1. Choose **Plugins → Development → Import plugin from manifest** and select
   `plugins/figma/manifest.json`. The manifest uses a local development ID.
   Use a Figma-assigned ID before publishing.
2. In a test file, create a Primitives collection with colors `color/white`
   (#ffffff) and `color/gray/900` (#111827). Add `space/4` (16, Gap scope)
   and `opacity/disabled` (0.5, Opacity scope).
3. Create Semantic with Light and Dark modes. Alias `color/bg/default` to
   white in Light and gray/900 in Dark. Reverse those references for
   `color/text/primary`.
4. Run **dsmcp · Export Variables**. Check both collections, click **Refresh**
   after edits, then **Save JSON**. The file reflects the last read.
5. From the repo root, adjust the download path as needed:

```sh
stage=$(mktemp -d)
node dist/cli.js import --from figma --file "$HOME/Downloads/figma-variables.json" \
  --out "$stage/theme" --json
node dist/cli.js resolve color.bg.default --mode dark --theme "$stage/theme"
```

Expect dark background #111827, spacing 16px and unitless opacity 0.5.
Inspect `report.errors`, `gaps` and `saved.skipped` even on exit code 0.
Use a fresh directory each time because the importer preserves existing files.

## Scope

This first version exports raw data. The CLI skips booleans, may drop
unresolved aliases, normalizes names and merges mode names across collections.
Use one multi-mode collection plus single-mode primitives for the initial
trial. Check the diff before adopting a theme. Collection selection,
preflight validation, writing to Figma and live sync are outside this version.
