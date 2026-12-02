// v0.3 proof: JSX / CSS-in-JS scanning, auto-fix, and Tailwind / Flutter blueprints.
import { readFileSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import {
  loadDefaultTheme,
  validateProject,
  validateCode,
  fixFiles,
  fixContent,
  suggestFix,
  inlineStyleDecls,
  cssTemplates,
  classValues,
  openTags,
  listComponentNames,
  getComponentSpec,
  scaffoldTheme,
  emitComponentCss,
} from "../dist/engine/index.js";

let failures = 0;
const fail = (m) => { console.error("✗ " + m); failures++; };
const ok = (m) => console.log("✓ " + m);
const eq = (label, got, want) => (got === want ? ok(`${label} = ${got}`) : fail(`${label}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`));
const countBy = (findings, id) => findings.filter((f) => f.ruleId === id).length;

const theme = loadDefaultTheme();

// ---------------------------------------------------------------- JSX scan
// 1. the extractors themselves
const decls = inlineStyleDecls(`<div style={{ color: "#fff", padding: 12, opacity: 0.5, margin: 0, width: w, fontSize: \`\${n}px\`, "border-radius": '4px' }} />`);
eq("style object entries", decls.map((d) => `${d.prop}:${d.value}`).join("|"), "color:#fff|padding:12px|opacity:0.5|margin:0|border-radius:4px");

const tpl = cssTemplates("const A = styled.a`\n  color: ${c};\n  ${mixin}\n  margin: 4px;\n`;\nconst g = css`gap: 2px;`;\nconst k = styled(A).attrs({ x: 1 })`top: 0;`;");
eq("templates found", tpl.map((t) => t.tag).join("|"), "styled.a|css|styled(A)");
eq("styled.a element", tpl[0].element, "a");
if (/\$\{/.test(tpl[0].css)) fail("interpolation left in template css");
else ok("interpolations are neutralised");
eq("template keeps line count", tpl[0].css.split("\n").length, 5);

const tags = openTags(`<button onClick={() => a > b} className="x y">`, ["button"]);
eq("tag survives an arrow fn + '>'", classValues(" " + tags[0].attrs)[0]?.value, "x y");
eq("cn() literals", classValues(` className={cn("a b", on && "c")}`)[0].value, "a b c");
eq("cn() with a condition is not static", classValues(` className={cn("a", on && "c")}`)[0].static, false);
eq("cn() of literals is static", classValues(` className={cn("a", "c")}`)[0].static, true);
eq("template with ${} is not static", classValues(" className={`a ${b}`}")[0].static, false);

// 2. css-vars rules on the JSX fixture: exact counts
const jsx = validateProject("test/fixtures/jsx/drifted", { codeOnly: true });
eq("jsx no-raw-color", countBy(jsx.findings, "no-raw-color"), 3);
eq("jsx no-raw-spacing", countBy(jsx.findings, "no-raw-spacing"), 4);
eq("jsx no-raw-radius", countBy(jsx.findings, "no-raw-radius"), 1);
eq("jsx interactive-completeness", countBy(jsx.findings, "interactive-completeness"), 1);
eq("jsx errors", jsx.errors, 4);
eq("jsx warnings", jsx.warnings, 5);
const ic = jsx.findings.find((f) => f.ruleId === "interactive-completeness");
eq("flagged template", ic?.snippet, "styled.button");
eq("flagged template line", ic?.line, 8);
if (!/active, focus-visible, disabled/.test(ic?.message ?? "")) fail("Cta should miss active, focus-visible, disabled");
else ok("missing states = active, focus-visible, disabled");
// line numbers point into the template, past the interpolations
const src = readFileSync("test/fixtures/jsx/drifted/Card.tsx", "utf8").split("\n");
for (const f of jsx.findings.filter((x) => x.ruleId !== "interactive-completeness")) {
  const raw = f.message.match(/'([^']+)'/)[1].replace(/px$/, "");
  if (!src[f.line - 1].includes(raw)) fail(`finding line ${f.line} does not contain '${raw}': ${src[f.line - 1]}`);
}
ok("every JSX finding's line number points at its literal");
// an ignore comment inside the template silences the flagship rule
const ignored = validateCode({ stack: "css-vars", files: [{ path: "B.tsx", content: "const B = styled.button`\n  /* dsmcp-ignore interactive-completeness: icon-only */\n  &:hover { opacity: 1; }\n`;" }] });
eq("ignored template", countBy(ignored.findings, "interactive-completeness"), 0);
// plain .ts with no styling is not a source of findings
eq("plain ts", validateCode({ stack: "css-vars", files: [{ path: "util.ts", content: "export const css = (a: string) => a; const x = `#fff ${1}`;" }] }).findings.length, 0);

// 3. tailwind rules on JSX
const tw = validateProject("test/fixtures/jsx/tailwind", { stack: "tailwind", codeOnly: true });
eq("tailwind jsx no-raw-class", countBy(tw.findings, "no-raw-class"), 2);
eq("tailwind jsx interactive", countBy(tw.findings, "interactive-completeness-tailwind"), 1);
eq("tailwind jsx errors", tw.errors, 3);

// ---------------------------------------------------------------- auto-fix
// 4. only deterministic fixes, and they never change rendering
const files = [{ path: "Card.tsx", content: readFileSync("test/fixtures/jsx/drifted/Card.tsx", "utf8") }];
const fx = fixFiles(files, { stack: "css-vars", theme });
eq("fix applied", fx.appliedCount, 5); // 3 hex + 12px + 16px
eq("fix after errors", fx.after.errors, 1); // the missing states need a human
eq("fix after warnings", fx.after.warnings, 3); // 18px off-scale, numeric 12, 6px off-scale
const out = fx.files[0].content;
for (const want of ["background: var(--color-blue-500);", "padding: var(--space-3) 18px;", "margin: var(--space-4);", 'color: "var(--color-gray-900)"', "padding: 12,", 'borderRadius: "6px"']) {
  if (!out.includes(want)) fail(`fixed output missing: ${want}`);
}
ok("fixed: on-scale + exact-token literals; left alone: off-scale, numeric, dynamic");
eq("fix is idempotent", fixFiles([{ path: "Card.tsx", content: out }], { stack: "css-vars", theme }).appliedCount, 0);

// a color is only swapped for a token with the same value in EVERY mode
const white = fixFiles([{ path: "a.css", content: ".a { color: #ffffff; }\n" }], { stack: "css-vars", theme });
if (!white.files[0].content.includes("var(--color-white)")) fail(`#ffffff should become the invariant primitive, got: ${white.files[0].content}`);
else ok("auto-fix picks the mode-invariant token (var(--color-white)), not a mode-varying role");
const suggestion = suggestFix({ ruleId: "no-raw-color", severity: "error", message: "Raw color '#ffffff' in 'color'." }, theme);
if (suggestion.replacement === "var(--color-white)") fail("suggest_fix (advice) should still prefer a semantic role");
else ok(`suggest_fix still advises a role: ${suggestion.replacement}`);

// definitions are never rewritten; CRLF and untouched lines survive byte-for-byte
const crlf = ":root { --brand: #3b82f6; }\r\n.a {\r\n  color: #3b82f6;\r\n  padding:\r\n    8px;\r\n}\r\n.dark .a { gap: 4px; }\r\n[data-theme=\"dark\"] .a { gap: var(--space-1); }\r\n";
const cf = fixFiles([{ path: "a.css", content: crlf }], { stack: "css-vars", theme });
const fixed = cf.files[0].content;
if (!fixed.includes("--brand: #3b82f6;")) fail("a custom-property definition was rewritten");
else ok("custom-property definitions are left alone");
if (!fixed.includes("color: var(--color-blue-500);\r\n")) fail("CRLF line ending lost");
else ok("CRLF line endings preserved");
if (!fixed.includes("    var(--space-2);")) fail("multi-line declaration not fixed");
else ok("multi-line declaration fixed on the line that holds the literal");
if (!fixed.includes('[data-theme="dark"] .a { gap: var(--space-1); }')) fail(".dark selector not rewritten");
else ok(".dark selector rewritten to [data-theme=\"dark\"]");
eq("css fix leaves nothing", cf.after.findings.length, 0);
eq("unchanged file content is identical", fixContent({ path: "x.css", content: ".ok{margin:0}" }, [], theme).content, ".ok{margin:0}");

// 5. the CLI: --dry-run writes nothing, a real run rewrites the file
const proj = mkdtempSync(join(tmpdir(), "dsmcp-fix-"));
const target = join(proj, "app.css");
writeFileSync(target, ".a { color: #3b82f6; padding: 8px 18px; }\n");
const dry = execFileSync(process.execPath, ["dist/cli.js", "fix", proj, "--dry-run"], { encoding: "utf8" });
if (!/would apply 2 fix/.test(dry)) fail("dry-run summary wrong: " + dry);
if (readFileSync(target, "utf8").includes("var(")) fail("--dry-run wrote the file");
else ok("fix --dry-run reports 2 fixes and writes nothing");
const real = execFileSync(process.execPath, ["dist/cli.js", "fix", proj], { encoding: "utf8" });
eq("fix wrote the file", readFileSync(target, "utf8"), ".a { color: var(--color-blue-500); padding: var(--space-2) 18px; }\n");
if (!/1 finding\(s\) need a decision/.test(real)) fail("fix should report the leftover off-scale value: " + real);
else ok("fix reports what it left for a human");

// ------------------------------------------------------------- blueprints
// 6. every component has a blueprint on every stack, and each passes its own stack's rules
for (const name of listComponentNames()) {
  for (const [stack, ext] of [["css-vars", "css"], ["tailwind", "html"], ["flutter", "dart"]]) {
    const res = getComponentSpec(name, stack);
    const code = res.ok ? res.spec.code[stack] : undefined;
    if (!code) { fail(`${name}: no ${stack} blueprint`); continue; }
    const report = validateCode({ stack, files: [{ path: `${name}.${ext}`, content: code }] });
    if (report.findings.length) fail(`${name} (${stack}) blueprint violates: ${report.findings.map((f) => f.ruleId + " " + (f.snippet ?? "")).join("; ")}`);
  }
}
ok(`${listComponentNames().length} components × css-vars / tailwind / flutter: every blueprint passes its stack's rules`);
// vanilla shares the css-vars code
const body = (stack) => emitComponentCss(stack).split("\n").slice(1).join("\n"); // drop the header line naming the stack
if (body("vanilla") !== body("css-vars")) fail("vanilla component CSS differs from css-vars");
else ok("vanilla component CSS = css-vars");

// 7. Flutter scaffold: status colors ride on a ThemeExtension; COMPONENTS.md ships
const fl = scaffoldTheme(theme, { stack: "flutter" });
const appTheme = fl.files.find((f) => f.path === "lib/theme/app_theme.dart").content;
if (!/class StatusColors extends ThemeExtension<StatusColors>/.test(appTheme)) fail("app_theme.dart missing StatusColors");
else ok("flutter theme defines the StatusColors extension");
eq("StatusColors per mode", (appTheme.match(/^const StatusColors _status_/gm) || []).length, theme.modes.length);
eq("ThemeData entries wire the extension", (appTheme.match(/extensions: const <ThemeExtension<dynamic>>\[_status_/g) || []).length, theme.modes.length);
for (const [open, close] of ["{}", "()", "[]"].map((p) => p.split(""))) {
  const o = appTheme.split(open).length, c = appTheme.split(close).length;
  if (o !== c) fail(`app_theme.dart has unbalanced ${open}${close} (${o - 1} vs ${c - 1})`);
}
ok("app_theme.dart brackets are balanced (structure only — NOT compiled)");
const doc = fl.files.find((f) => f.path === "COMPONENTS.md");
if (!doc || !doc.content.includes("## switch")) fail("flutter COMPONENTS.md missing");
else ok("flutter scaffold ships COMPONENTS.md");

if (failures) { console.error(`\nFAILED: ${failures} issue(s)`); process.exit(1); }
console.log("\nSOURCES VERIFY PASS");
