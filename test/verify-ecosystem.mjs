// Proof for: derived-color evaluation + state contrast, the a11y rules, DTCG
// export / import, the Figma importer (incl. the fetch path), and CI reporting.
import { createServer } from "node:http";
import { mkdtempSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import {
  loadDefaultTheme,
  loadTheme,
  evalColor,
  contrastRatio,
  runThemeRules,
  resolveTokenSafe,
  CONTRAST_PAIRS,
  validateProject,
  validateCode,
  exportDtcg,
  dtcgForMode,
  importDtcg,
  importTheme,
  importFigmaVariables,
  themeToFiles,
  writeFiles,
  toSarif,
  toGithubAnnotations,
  toMarkdown,
  compareToBaseline,
  parseBaseline,
  fingerprint,
  scaffoldTheme,
  RULE_DEFS,
} from "../dist/engine/index.js";

let failures = 0;
const fail = (m) => { console.error("✗ " + m); failures++; };
const ok = (m) => console.log("✓ " + m);
const eq = (label, got, want) => (got === want ? ok(`${label} = ${got}`) : fail(`${label}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`));
const countBy = (findings, id, sev) => findings.filter((f) => f.ruleId === id && (!sev || f.severity === sev)).length;
const cli = (args, env = {}) => spawnSync(process.execPath, ["dist/cli.js", ...args], { encoding: "utf8", env: { ...process.env, ...env } });

const theme = loadDefaultTheme();
const modes = theme.modes.map((m) => m.name);

// ------------------------------------------------------- derived colors
eq("hex passthrough", evalColor("#3B82F6"), "#3b82f6");
eq("short hex", evalColor("#fff"), "#ffffff");
eq("srgb mix 50/50", evalColor("color-mix(in srgb, #000000, #ffffff)"), "#808080");
eq("mix 100% keeps the color", evalColor("color-mix(in oklab, #2563eb 100%, #000000)"), "#2563eb");
eq("mix with one percentage", evalColor("color-mix(in srgb, #ff0000 25%, #0000ff)"), "#4000bf");
const nested = evalColor("color-mix(in oklab, color-mix(in srgb, #000000, #ffffff) 50%, #808080)");
eq("nested mix", nested, "#808080");
eq("translucent is unknowable", evalColor("#00000080"), undefined);
eq("under-100% sum is unknowable", evalColor("color-mix(in srgb, #000 20%, #fff 20%)"), undefined);
eq("not a color", evalColor("var(--x)"), undefined);
// an oklab mix toward black is darker than the base and keeps its hue family
const darker = evalColor("color-mix(in oklab, #2563eb 80%, #000000)");
if (!(contrastRatio(darker, "#ffffff") > contrastRatio("#2563eb", "#ffffff"))) fail(`oklab darken did not darken: ${darker}`);
else ok(`oklab mix toward black darkens (${darker})`);

// the state pairs are really checked now (they were skipped as "not hex")
const statePairs = CONTRAST_PAIRS.filter((p) => /\.(hover|active)$/.test(p.bg));
eq("hover/active contrast pairs", statePairs.length, 6);
eq("default theme: every pair in every mode", runThemeRules(theme).length, 0);
let checked = 0;
for (const mode of modes) for (const p of statePairs) {
  const fg = evalColor(resolveTokenSafe(theme, p.fg, mode).value), bg = evalColor(resolveTokenSafe(theme, p.bg, mode).value);
  if (!fg || !bg) fail(`${p.bg} @ ${mode} could not be evaluated`);
  else if (contrastRatio(fg, bg) < 4.5) fail(`${p.fg} on ${p.bg} @ ${mode} = ${contrastRatio(fg, bg).toFixed(2)}`);
  else checked++;
}
eq("state pairs evaluated + AA", checked, modes.length * 6);
// and the rule catches a regression: lighten a white-label button and it must fail
const broken = structuredClone(theme);
broken.tokens.color.action.primary.hover = { $value: "color-mix(in oklab, {color.action.primary.bg} 60%, {color.white})" };
if (!runThemeRules(broken).some((f) => f.ruleId === "contrast-aa" && /primary\.hover/.test(f.message))) fail("a low-contrast hover state was not reported");
else ok("contrast-aa reports a low-contrast hover state");

// ----------------------------------------------------------- a11y rules
const a11y = validateProject("test/fixtures/a11y", { codeOnly: true });
eq("focus-indicator errors", countBy(a11y.findings, "focus-indicator", "error"), 2);
eq("focus-indicator warnings", countBy(a11y.findings, "focus-indicator", "warning"), 1);
eq("target-size warnings", countBy(a11y.findings, "target-size"), 2);
eq("a11y fixture: nothing else", a11y.findings.length, 5);
const twA11y = validateCode({ stack: "tailwind", files: [{ path: "A.tsx", content: `
  <button className="h-4 w-8 outline-none hover:a active:a focus-visible:b disabled:c">x</button>
  <button className="h-6 w-6 outline-none focus-visible:ring-2 hover:a active:a disabled:c">ok</button>
  <button className="md:h-4 h-8 hover:a active:a focus-visible:ring-2 disabled:c">ok</button>
  <input type="hidden" className="h-1" />
` }] });
eq("tailwind focus-indicator", countBy(twA11y.findings, "focus-indicator"), 1);
eq("tailwind target-size", countBy(twA11y.findings, "target-size"), 1);
eq("tailwind a11y: nothing else", twA11y.findings.length, 2);
const dart = validateProject("test/fixtures/flutter/interactive", { stack: "flutter", codeOnly: true });
eq("interactive-completeness-dart", countBy(dart.findings, "interactive-completeness-dart"), 3);
eq("dart interaction findings are warnings", dart.errors, 1); // the one Colors.transparent is a raw-color error
// own output stays clean under the new rules
for (const [dir, stack] of [["examples/css-vars", "css-vars"], ["examples/tailwind", "tailwind"], ["examples/flutter", "flutter"]]) {
  const r = validateProject(dir, { stack });
  if (r.findings.length) fail(`${dir} has findings under the new rules: ${r.findings.map((f) => f.ruleId).join(", ")}`);
}
ok("examples (css-vars / tailwind / flutter) are clean under the a11y rules");

// --------------------------------------------------------- DTCG export
const files = exportDtcg(theme);
eq("export files", files.length, modes.length + 1);
const light = JSON.parse(files.find((f) => f.path === "tokens.light.json").content);
const sakura = JSON.parse(files.find((f) => f.path === "tokens.sakura.json").content);
eq("alias kept", light.color.bg.default.$value, "{color.white}");
eq("type on every leaf", light.color.bg.default.$type, "color");
eq("fontSize -> dimension", light.font.size.md.$type, "dimension");
eq("mode map flattened per mode", sakura.color.bg.default.$value, "{color.sakura.bg}");
if (!/^#[0-9a-f]{6}$/.test(sakura.color.action.primary.hover.$value)) fail(`derived color not exported as hex: ${sakura.color.action.primary.hover.$value}`);
else ok(`derived color exported as hex (${sakura.color.action.primary.hover.$value})`);
if (JSON.stringify(light).includes("color-mix(")) fail("export still contains color-mix()");
else ok("no expression left in the export");
const walkLeaves = (t, fn, p = "") => { for (const [k, v] of Object.entries(t)) { if (k.startsWith("$") || typeof v !== "object") continue; "$value" in v ? fn(p + k, v) : walkLeaves(v, fn, p + k + "."); } };
let badMode = 0; walkLeaves(light, (path, leaf) => { if (leaf.$value && typeof leaf.$value === "object" && "light" in leaf.$value) badMode++; });
eq("no per-mode maps left in a mode's document", badMode, 0);
eq("resolved export has no aliases", JSON.stringify(dtcgForMode(theme, "dark", true)).includes("{color."), false);
try { exportDtcg(theme, { modes: ["nope"] }); fail("unknown mode should throw"); } catch (e) { ok("unknown export mode is rejected: " + e.message.split(".")[0]); }

// round trip: export -> import -> the same resolved values in every mode
const back = importDtcg({ modes: Object.fromEntries(modes.map((m) => [m, JSON.parse(files.find((f) => f.path === `tokens.${m}.json`).content)])) }, "roundtrip");
eq("round-trip modes", back.modes.length, modes.length);
eq("round-trip default mode", back.defaultMode, "light");
let mismatches = 0;
for (const mode of modes) for (const path of ["color.bg.default", "color.text.primary", "color.action.primary.bg", "space.4", "radius.control", "font.size.lg"]) {
  const a = resolveTokenSafe(theme, path, mode).value, b = resolveTokenSafe(back, path, mode).value;
  if (String(a) !== String(b)) { mismatches++; if (mismatches < 4) console.error(`  ${path}@${mode}: ${a} vs ${b}`); }
}
eq("round-trip value mismatches", mismatches, 0);
eq("round-trip theme rules", runThemeRules(back).length, 0);

// dialects: Tokens Studio legacy keys + 2025 object values
const dialect = importDtcg({ document: {
  brand: { value: "#112233", type: "color" },
  gap: { $type: "dimension", $value: { value: 8, unit: "px" } },
  accent: { $type: "color", $value: { colorSpace: "srgb", components: [1, 0, 0], alpha: 0.5 } },
  group: { $type: "color", nested: { $value: "#abcdef" } },
} });
eq("legacy value/type", dialect.tokens.brand.$value, "#112233");
eq("2025 dimension object", dialect.tokens.gap.$value, "8px");
eq("2025 color object", dialect.tokens.accent.$value, "#ff000080");
eq("inherited group type", dialect.tokens.group.nested.$type, "color");

// Figma's own "Export modes" (DTCG, one file per mode): a folder of mode files + the
// primitives collection its aliases point into. Fixture shape follows Figma's published
// import format — NOT a capture of a real export.
const native = "test/fixtures/import/figma-native";
const nat = cli(["import", "--from", "dtcg", "--file", `${native}/modes,*=${native}/Primitives.tokens.json`, "--json"]);
eq("figma-native import exit", nat.status, 0);
const natTheme = JSON.parse(nat.stdout).theme;
eq("figma-native modes from file names", natTheme.modes.map((m) => m.name).join(","), "dark,light");
eq("figma-native default mode", natTheme.defaultMode, "light");
eq("figma-native alias through shared primitives", resolveTokenSafe(natTheme, "color.bg.default", "dark").value, "#111827");
eq("figma-native color object -> hex", natTheme.tokens.color.accent.$value, "#E32828");
eq("figma-native dimension object", natTheme.tokens.space.inset.$value, "16px");
eq("figma-native duration object", natTheme.tokens.motion.enter.$value, "0.3s");
eq("figma-native boolean skipped", "flags" in natTheme.tokens, false);
eq("figma-native: no gaps", JSON.parse(nat.stdout).report.errors, 0);
// without the primitives file the aliases dangle — and that is reported, not hidden
const dangling = JSON.parse(cli(["import", "--from", "dtcg", "--file", `${native}/modes`, "--json"]).stdout);
if (!dangling.gaps.some((g) => /do not resolve in every mode/.test(g))) fail("dangling aliases should be reported: " + dangling.gaps.join(" | "));
else ok("figma-native: a missing primitives file shows up as unresolved tokens");

// an imported theme saved as a theme directory loads back as the same theme
const themeDir = mkdtempSync(join(tmpdir(), "dsmcp-theme-"));
writeFiles(themeDir, themeToFiles(back));
eq("saved theme reloads", loadTheme(themeDir).modes.length, modes.length);
eq("saving again keeps existing files", writeFiles(themeDir, themeToFiles(back)).written.length, 0);

// ------------------------------------------------------------- Figma
const payload = JSON.parse(readFileSync("test/fixtures/import/figma-variables.json", "utf8"));
const fig = importFigmaVariables(payload, "acme");
eq("figma modes", fig.theme.modes.map((m) => m.name).join(","), "light,dark");
eq("figma default mode", fig.theme.defaultMode, "light");
eq("figma color", fig.theme.tokens.color.white.$value, "#ffffff");
eq("figma alias per mode", JSON.stringify(fig.theme.tokens.color.bg.default.$value), '{"light":"{color.white}","dark":"{color.gray.900}"}');
eq("figma name normalised", "default" in fig.theme.tokens.color.bg, true);
eq("figma description", fig.theme.tokens.color.bg.default.$description, "Page background");
eq("figma length float", fig.theme.tokens.space["4"].$value, "16px");
eq("figma plain float", fig.theme.tokens.opacity.disabled.$value, 0.5);
eq("figma alpha color", fig.theme.tokens.color.scrim.$value, "#00000099");
eq("figma resolves through the alias", resolveTokenSafe(fig.theme, "color.bg.default", "dark").value, "#111827");
if (!fig.notes.some((n) => /1 BOOLEAN/.test(n)) || !fig.notes.some((n) => /1 alias/.test(n))) fail("figma notes should report the skipped boolean and the dangling alias: " + fig.notes.join(" | "));
else ok("figma: skipped boolean + dangling alias are reported, not dropped silently");
const figResult = importTheme({ format: "figma", data: payload, name: "acme" });
if (!figResult.gaps.some((g) => /do not resolve in every mode/.test(g)) || !figResult.gaps.some((g) => /fail WCAG AA/.test(g))) fail("figma gap report should flag the incomplete + low-contrast token: " + figResult.gaps.join(" | "));
else ok("figma import reports mode-completeness and contrast gaps");
try { importFigmaVariables({ nope: 1 }); fail("non-figma payload should throw"); } catch (e) { ok("non-Figma JSON is rejected with a reason"); }

// the fetch path, against a local server on an ephemeral port
let seenToken, seenPath;
const server = createServer((req, res) => {
  seenToken = req.headers["x-figma-token"]; seenPath = req.url;
  if (req.url.includes("FORBIDDEN")) { res.writeHead(403); res.end("{}"); return; }
  res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify(payload));
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${server.address().port}`;
const outDir = join(mkdtempSync(join(tmpdir(), "dsmcp-figma-")), "theme");
const run = (args, env) => new Promise((resolve) => {
  import("node:child_process").then(({ execFile }) => execFile(process.execPath, ["dist/cli.js", ...args], { env: { ...process.env, ...env } }, (err, stdout, stderr) => resolve({ code: err ? err.code : 0, stdout, stderr })));
});
const fetched = await run(["import", "--from", "figma", "--figma-file", "abc123", "--out", outDir, "--name", "acme"], { FIGMA_TOKEN: "test-token-value", FIGMA_API_BASE: base });
eq("figma fetch exit", fetched.code, 0);
eq("figma fetch path", seenPath, "/v1/files/abc123/variables/local");
eq("figma token sent as a header", seenToken, "test-token-value");
if ((fetched.stdout + fetched.stderr).includes("test-token-value")) fail("the Figma token was printed");
else ok("the Figma token is never printed");
if (!existsSync(join(outDir, "manifest.json"))) fail("import --out did not write the theme directory");
else ok("import --out wrote a loadable theme directory");
eq("fetched theme loads", loadTheme(outDir).name, "acme");
const noToken = await run(["import", "--from", "figma", "--figma-file", "abc123"], { FIGMA_TOKEN: "", FIGMA_API_BASE: base });
if (noToken.code !== 1 || !/FIGMA_TOKEN is not set/.test(noToken.stderr)) fail("missing token should fail with the reason: " + noToken.stderr);
else ok("missing FIGMA_TOKEN fails with a reason");
const forbidden = await run(["import", "--from", "figma", "--figma-file", "FORBIDDEN"], { FIGMA_TOKEN: "t", FIGMA_API_BASE: base });
if (forbidden.code !== 1 || !/403/.test(forbidden.stderr)) fail("403 should be explained: " + forbidden.stderr);
else ok("a 403 from Figma is explained (scope / plan)");
server.close();

// ----------------------------------------------------------- CI formats
const drift = validateProject("test/fixtures/css-vars/drifted");
const ctx = { version: "9.9.9", stack: "css-vars", theme: "t", baseDir: "apps/web" };
const sarif = JSON.parse(toSarif(drift, ctx));
eq("sarif version", sarif.version, "2.1.0");
eq("sarif results", sarif.runs[0].results.length, drift.findings.length);
eq("sarif rules catalog", sarif.runs[0].tool.driver.rules.length, RULE_DEFS.length);
const first = sarif.runs[0].results[0];
eq("sarif path is repo-relative", first.locations[0].physicalLocation.artifactLocation.uri.startsWith("apps/web/"), true);
if (!sarif.runs[0].results.every((r) => r.locations?.[0]?.physicalLocation?.region?.startLine >= 1 && ["error", "warning"].includes(r.level))) fail("every SARIF result needs a location and a level");
else ok("every SARIF result has a location and a level");
const themeOnly = { findings: [{ ruleId: "contrast-aa", severity: "error", message: "m", mode: "dark", tokenPath: "color.x" }], errors: 1, warnings: 0, score: 90, pass: false };
eq("theme finding is attached to the config", JSON.parse(toSarif(themeOnly, ctx)).runs[0].results[0].locations[0].physicalLocation.artifactLocation.uri, "apps/web/theme-governance.config.json");

const gh = toGithubAnnotations({ ...drift, findings: [{ ruleId: "no-raw-color", severity: "error", file: "a,b.css", line: 3, message: "50% off\nnext" }] }, { ...ctx, baseDir: "" });
if (!gh.startsWith("::error file=a%2Cb.css,line=3,title=dsmcp no-raw-color::50%25 off%0Anext\n")) fail("github annotation escaping wrong: " + gh);
else ok("GitHub annotations are escaped (%, comma, newline)");

const md = toMarkdown(drift, ctx);
if (!md.includes(`**Score ${drift.score}/100**`) || !md.includes("| ❌ | `no-raw-color` | `apps/web/drift.css:")) fail("markdown summary malformed:\n" + md);
else ok("markdown summary has the score and a findings table");
if (!toMarkdown({ ...drift, scannedFiles: 0 }, ctx).includes("0 files were scanned")) fail("markdown must warn when nothing was scanned");
else ok("markdown warns when 0 files were scanned");

// baseline: only what the change adds counts
const baseline = parseBaseline(JSON.stringify(drift));
const same = compareToBaseline(drift, baseline);
eq("baseline: nothing new", same.added.length + same.fixed.length, 0);
const moved = { ...drift, findings: drift.findings.map((f) => ({ ...f, line: (f.line ?? 0) + 40 })) };
eq("baseline: moved lines are not new", compareToBaseline(moved, baseline).added.length, 0);
const extra = { ruleId: "no-raw-color", severity: "error", file: "new.css", line: 1, snippet: "color: #123456", message: "Raw color '#123456' in 'color'." };
const grown = { ...drift, findings: [...drift.findings, extra], score: drift.score - 10 };
const cmp = compareToBaseline(grown, baseline);
eq("baseline: new finding", cmp.added.length, 1);
eq("baseline: new errors", cmp.newErrors, 1);
eq("baseline: delta", cmp.delta, -10);
eq("baseline: fixed", compareToBaseline({ ...drift, findings: drift.findings.slice(1) }, baseline).fixed.length, 1);
eq("fingerprint ignores the line", fingerprint(extra), fingerprint({ ...extra, line: 99 }));
try { parseBaseline("{}", "b.json"); fail("empty baseline should throw"); } catch (e) { ok("a non-report baseline is rejected: " + e.message.slice(0, 40)); }

// the CLI gate: a failing project passes against its own baseline, and fails again when it gets worse
const proj = mkdtempSync(join(tmpdir(), "dsmcp-ci-"));
writeFileSync(join(proj, "legacy.css"), ".a { color: #123456; }\n");
const basePath = join(proj, "baseline.json");
eq("validate fails without a baseline", cli(["validate", proj, "--code-only"]).status, 1);
writeFileSync(basePath, cli(["report", proj, "--json"]).stdout);
const gated = cli(["validate", proj, "--code-only", "--baseline", basePath]);
eq("validate passes against its own baseline", gated.status, 0);
if (!/0 new/.test(gated.stdout)) fail("baseline summary missing: " + gated.stdout);
writeFileSync(join(proj, "fresh.css"), ".b { color: #654321; }\n");
const worse = cli(["validate", proj, "--code-only", "--baseline", basePath]);
eq("a new error fails the gate", worse.status, 1);
if (!/fresh\.css/.test(worse.stdout) || /legacy\.css:/.test(worse.stdout)) fail("with a baseline only the NEW finding should be listed:\n" + worse.stdout);
else ok("with a baseline only the new finding is listed");
const sarifPath = join(proj, "out.sarif");
const written = cli(["report", proj, "--format", "sarif", "--output", sarifPath]);
eq("report --output exit", written.status, 0);
eq("sarif file written", JSON.parse(readFileSync(sarifPath, "utf8")).runs[0].results.length >= 2, true);
eq("unknown --format is rejected", cli(["validate", proj, "--format", "xml"]).status, 1);
eq("missing baseline file is rejected", cli(["validate", proj, "--baseline", join(proj, "nope.json")]).status, 1);
const annot = cli(["validate", proj, "--code-only", "--format", "github"]).stdout;
if (!/^::error file=.*fresh\.css,line=1/m.test(annot)) fail("github format should annotate fresh.css:\n" + annot);
else ok("validate --format github emits annotations");

// the scaffolded workflow uses them
const wf = scaffoldTheme(theme, { stack: "css-vars" }).files.find((f) => f.path === ".github/workflows/dsmcp.yml").content;
if (!wf.includes("validate . --format github") || !wf.includes('--format markdown >> "$GITHUB_STEP_SUMMARY"')) fail("generated workflow should annotate and write a summary");
else ok("generated workflow: inline annotations + step summary");

if (failures) { console.error(`\nFAILED: ${failures} issue(s)`); process.exit(1); }
console.log("\nECOSYSTEM VERIFY PASS");
