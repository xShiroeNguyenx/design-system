// v0.2 proof: raw-value rules, project theme resolution, severity overrides,
// derived action states, mode brightness, and the governed-component gate.
import { mkdtempSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  loadDefaultTheme,
  validateProject,
  validateCode,
  suggestFix,
  classifyDeclaration,
  resolveTheme,
  readProjectConfig,
  ejectDefaultTheme,
  writeFiles,
  checkComponentCoverage,
  modeBrightness,
  resolveTokenSafe,
  emitCssVars,
  emitComponentCss,
  importCss,
  listComponentNames,
  getComponentSpec,
  RULE_DEFS,
  CONFIG_FILE,
} from "../dist/engine/index.js";

let failures = 0;
const fail = (m) => { console.error("✗ " + m); failures++; };
const ok = (m) => console.log("✓ " + m);
const eq = (label, got, want) => (got === want ? ok(`${label} = ${got}`) : fail(`${label}: got ${got}, want ${want}`));
const countBy = (findings, id) => findings.filter((f) => f.ruleId === id).length;
const throws = (label, fn, re) => {
  try { fn(); fail(`${label}: expected an error`); }
  catch (e) { re.test(e.message) ? ok(`${label}: ${e.message.split(":")[0]}`) : fail(`${label}: wrong error: ${e.message}`); }
};

const theme = loadDefaultTheme();
const modes = theme.modes.map((m) => m.name);

// 1. raw-value rules: exact counts on the fixture, as WARNINGS (never fail validate)
const raw = validateProject("test/fixtures/css-vars/raw-values", { codeOnly: true });
eq("raw no-raw-spacing", countBy(raw.findings, "no-raw-spacing"), 3);
eq("raw no-raw-radius", countBy(raw.findings, "no-raw-radius"), 1);
eq("raw no-raw-shadow", countBy(raw.findings, "no-raw-shadow"), 1);
eq("raw no-raw-font", countBy(raw.findings, "no-raw-font"), 2);
eq("raw errors", raw.errors, 0);
eq("raw warnings", raw.warnings, 7);
eq("raw score", raw.score, 79); // 100 - 3*7
if (!raw.pass) fail("warnings alone must not fail validate");
else ok("raw-value findings are warnings: validate still passes");
if (raw.findings.some((f) => /\.logo|3px/.test(f.snippet ?? ""))) fail("dsmcp-ignore comment was not honored");
else ok("dsmcp-ignore <rule> comment is honored");

// 2. the pure classifier: layout properties and safe values are never flagged
for (const [prop, value] of [
  ["width", "320px"], ["border", "1px solid red"], ["padding", "0"], ["margin", "0 auto"],
  ["gap", "var(--space-2)"], ["border-radius", "50%"], ["box-shadow", "none"],
  ["font-size", "1.2em"], ["font-family", "var(--font-family-mono)"], ["--x", "12px"], ["padding", "inherit"],
]) {
  if (classifyDeclaration(prop, value).length) fail(`false positive: ${prop}: ${value}`);
}
ok("classifier: no false positives on layout / tokens / keywords / definitions");
eq("classifier: padding 4px 8px", classifyDeclaration("padding", "4px 8px").length, 2);

// 3. suggest_fix: exact token on-scale, nearest hint off-scale
const onScale = suggestFix(raw.findings.find((f) => /'12px'/.test(f.message)), theme);
if (!onScale.fixable || onScale.replacement !== "var(--space-3)") fail(`12px should map to var(--space-3), got ${onScale.replacement}`);
else ok(`on-scale spacing fix: ${onScale.replacement}`);
const rem = suggestFix(raw.findings.find((f) => /'1rem'/.test(f.message)), theme);
eq("1rem maps to", rem.replacement, "var(--space-4)");
const offScale = suggestFix(raw.findings.find((f) => /'18px'/.test(f.message)), theme);
if (offScale.fixable || !/Nearest token/.test(offScale.description)) fail("18px must be reported off-scale with a nearest token");
else ok("off-scale spacing: not auto-fixable, nearest token suggested");
const radiusFix = suggestFix(raw.findings.find((f) => f.ruleId === "no-raw-radius"), theme);
if (radiusFix.fixable) fail("6px radius is off-scale and must not be auto-fixable");
else ok("off-scale radius: not auto-fixable");

// 4. SFC <style> blocks are scanned (was css/html only)
const vue = validateCode({ stack: "css-vars", files: [{ path: "Card.vue", content: "<template/><style>.a{color:#000;padding:5px}</style>" }] });
eq("vue raw color", countBy(vue.findings, "no-raw-color"), 1);
eq("vue raw spacing", countBy(vue.findings, "no-raw-spacing"), 1);

// 5. every rule in the catalog has a detector or is a theme rule (no silent no-op)
const all = validateCode({ stack: "css-vars", code: ".x{color:#fff;padding:3px;border-radius:3px;box-shadow:0 0 3px #000;font-size:11px} button:hover{color:#fff;height:10px} .y:focus{outline:none}", path: "x.css" });
for (const def of RULE_DEFS.filter((r) => r.kind === "code" && r.appliesTo.includes("css-vars") && r.id !== "single-mode-strategy")) {
  if (!countBy(all.findings, def.id)) fail(`rule '${def.id}' is in the catalog but produced no finding`);
}
ok("every css-vars code rule in the catalog actually fires");

// 6. project config: stack + theme + severity overrides, and broken configs are LOUD
const proj = mkdtempSync(join(tmpdir(), "dsmcp-proj-"));
writeFileSync(join(proj, "app.css"), ".a{padding:12px}\n");
if (readProjectConfig(proj) !== undefined) fail("no config should read as undefined");
eq("no config -> default origin", resolveTheme({ projectDir: proj, env: {} }).origin, "default");

const themeDir = join(proj, "design", "theme");
const ejected = writeFiles(themeDir, ejectDefaultTheme());
if (!ejected.written.includes("manifest.json")) fail("theme-init files missing manifest.json");
else ok(`ejected default theme: ${ejected.written.length} files`);
eq("eject keeps existing files", writeFiles(themeDir, ejectDefaultTheme()).skipped.length, ejected.written.length);

writeFileSync(join(proj, CONFIG_FILE), JSON.stringify({ stack: "vanilla", theme: "./design/theme", rules: { severityOverrides: { "no-raw-spacing": "error" } } }));
const src = resolveTheme({ projectDir: proj, env: {} });
eq("config origin", src.origin, "config");
eq("config stack", src.stack, "vanilla");
eq("config theme modes", src.theme.modes.length, modes.length);
eq("env beats config", resolveTheme({ projectDir: proj, env: { DSMCP_THEME: themeDir } }).origin, "env");
eq("explicit beats env", resolveTheme({ projectDir: proj, themeDir, env: { DSMCP_THEME: "nope" } }).origin, "explicit");

const strict = validateProject(proj, { stack: src.stack, theme: src.theme, codeOnly: true, severityOverrides: src.severityOverrides });
eq("override warning->error", strict.errors, 1);
if (strict.pass) fail("an overridden-to-error rule must fail validate");
const off = validateProject(proj, { codeOnly: true, severityOverrides: { "no-raw-spacing": "off" } });
eq("override off", off.findings.length, 0);

writeFileSync(join(proj, CONFIG_FILE), "{ not json");
throws("broken config JSON", () => resolveTheme({ projectDir: proj, env: {} }), /not valid JSON/);
writeFileSync(join(proj, CONFIG_FILE), JSON.stringify({ stack: "react" }));
throws("unknown stack in config", () => resolveTheme({ projectDir: proj, env: {} }), /"stack" must be one of/);
writeFileSync(join(proj, CONFIG_FILE), JSON.stringify({ rules: { severityOverrides: { "no-raw-color": "ignore" } } }));
throws("bad severity in config", () => resolveTheme({ projectDir: proj, env: {} }), /must be "error", "warning" or "off"/);
writeFileSync(join(proj, CONFIG_FILE), JSON.stringify({ theme: "./missing" }));
throws("theme dir without manifest", () => resolveTheme({ projectDir: proj, env: {} }), /Not a dsmcp theme directory/);

// 7. a custom theme that cannot drive the governed components is reported
eq("default theme component coverage gaps", checkComponentCoverage(theme).length, 0);
const partial = importCss(":root{--color-bg-default:#fff;--color-text-primary:#111}").theme;
if (!checkComponentCoverage(partial).some((f) => /--button-primary-bg/.test(f.message))) fail("partial theme should miss --button-primary-bg");
else ok("partial theme: missing component tokens are reported");

// 8. brightness comes from the background, not the mode's name
for (const [mode, want] of [["light", "light"], ["dark", "dark"], ["midnight", "dark"], ["nord", "dark"], ["ocean", "dark"], ["sepia", "light"], ["sakura", "light"], ["high-contrast-light", "light"]]) {
  if (modes.includes(mode) && modeBrightness(theme, mode) !== want) fail(`brightness(${mode}) = ${modeBrightness(theme, mode)}, want ${want}`);
}
ok("mode brightness derived from background luminance (midnight/nord/ocean are dark)");
const tokensCss = emitCssVars(theme, modes, theme.defaultMode);
if (!/\[data-theme="nord"\] \{\n  color-scheme: dark;/.test(tokensCss)) fail("tokens.css: nord block missing color-scheme: dark");
else ok("tokens.css sets color-scheme per mode");
if (!/@media \(prefers-reduced-motion: reduce\)[\s\S]*--duration-fast: 0ms;/.test(tokensCss)) fail("tokens.css missing the reduced-motion block");
else ok("tokens.css zeroes motion tokens under prefers-reduced-motion");
if (tokensCss.indexOf("prefers-reduced-motion") < tokensCss.lastIndexOf('[data-theme="')) fail("reduced-motion block must come after the mode blocks");
else ok("reduced-motion block is emitted after every mode block");
// ...and that block must not leak into a re-import as the token's value
const back = importCss(tokensCss).theme;
eq("round-trip duration.fast", resolveTokenSafe(back, "duration.fast", "light").value, "150ms");

// 9. hover/active follow each mode's OWN accent (were the default blue everywhere)
const sakuraHover = String(resolveTokenSafe(theme, "color.action.primary.hover", "sakura").value);
const sakuraBg = String(resolveTokenSafe(theme, "color.action.primary.bg", "sakura").value);
if (!sakuraHover.includes(sakuraBg)) fail(`sakura hover (${sakuraHover}) is not derived from its accent (${sakuraBg})`);
else ok("action hover is derived from the mode's own accent");

// 10. governed components: layered, self-clean, and every interactive one is complete
const componentCss = emitComponentCss("css-vars");
if (!/^@layer dsmcp \{/m.test(componentCss)) fail("components.css is not wrapped in @layer dsmcp");
else ok("components.css is wrapped in @layer dsmcp");
const self = validateCode({ stack: "css-vars", files: [{ path: "components.css", content: componentCss }] });
eq("components.css errors", self.errors, 0);
eq("components.css warnings", self.warnings, 0);
eq("governed components", listComponentNames().length, 13);
for (const name of listComponentNames()) {
  const res = getComponentSpec(name, "css-vars");
  if (!res.ok || !res.spec.code["css-vars"]) fail(`component '${name}' has no css-vars blueprint`);
}
ok("every governed component ships a css-vars blueprint");

if (failures) { console.error(`\nFAILED: ${failures} issue(s)`); process.exit(1); }
console.log("\nPROJECT VERIFY PASS");
