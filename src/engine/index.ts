/**
 * dsmcp engine — public API (transport-agnostic core).
 *
 * The MCP server (`mcp/server.ts`), CLI (`cli.ts`) and hooks all import from
 * here. NOTHING under `engine/` may import `@modelcontextprotocol/sdk`.
 */

export * from "./tokens/types.js";
export * from "./tokens/resolver.js";
export * from "./tokens/query.js";
export { loadDefaultTheme, loadTheme, defaultThemeDir } from "./tokens/loader.js";
export * from "./tokens/project.js";
export * from "./tokens/brightness.js";
export { COMPONENT_LAYER } from "./adapters/css-vars/emit.js";
export { classifyDeclaration, checkRawValues } from "./rules/raw-value-rules.js";
export * from "./contract/builder.js";
export * from "./components/types.js";
export * from "./components/specs.js";
export { cssVarName, cssVarRef, toCssValue } from "./adapters/css-vars/naming.js";
export {
  emitCssVars,
  emitComponentCss,
  emitTypeThemeCss,
  googleFontsLinks,
  referencedVarNames,
  definedVarNames,
} from "./adapters/css-vars/emit.js";
export * from "./util/files.js";
export { packageVersion } from "./util/version.js";
export * from "./scaffold/scaffold.js";
export * from "./scaffold/demo.js";
export * from "./rules/types.js";
export * from "./rules/defs.js";
export * from "./rules/contrast.js";
export { checkInteractiveCompleteness } from "./rules/interactive.js";
export * from "./rules/engine.js";
export * from "./rules/autofix.js";
export { inlineStyleDecls, cssTemplates, classValues, openTags } from "./rules/jsx-scan.js";
export { suggestFix } from "./rules/fix.js";
export type { SuggestFixResult } from "./rules/fix.js";
export * from "./importers/index.js";
export * from "./exporters/dtcg.js";
export * from "./report/formats.js";
export * from "./report/baseline.js";
export { evalColor } from "./tokens/color.js";
