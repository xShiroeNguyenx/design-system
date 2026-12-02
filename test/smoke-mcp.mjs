// MCP stdio round-trip against dist/mcp/server.js: exercises every tool through
// the actual MCP handler path (not just the engine). Exits non-zero on failure.
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { mkdtempSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const transport = new StdioClientTransport({
  command: process.execPath,
  args: ["dist/mcp/server.js"],
});

const client = new Client({ name: "smoke", version: "0" });
await client.connect(transport);

const tools = await client.listTools();
const names = tools.tools.map((t) => t.name);
console.log("tools/list:", names.join(", "));
if (!names.includes("get_contract")) throw new Error("get_contract not advertised");

const res = await client.callTool({
  name: "get_contract",
  arguments: { stack: "css-vars" },
});
const text = res.content.find((c) => c.type === "text")?.text ?? "";
if (!text.includes("Theme Governance Contract")) {
  throw new Error("get_contract returned unexpected content");
}
const json = JSON.parse(res.content[1].text);
console.log(
  `get_contract OK — stack=${json.stack}, modes=[${json.modes}], categories=${Object.keys(json.tokensByCategory).length}, components=[${json.components}], rules=${json.rules.length}`
);

// list_tokens (color category)
const lt = await client.callTool({ name: "list_tokens", arguments: { category: "color" } });
const tokens = JSON.parse(lt.content[0].text);
if (!Array.isArray(tokens) || tokens.length === 0) throw new Error("list_tokens empty");
console.log(`list_tokens OK — ${tokens.length} color tokens`);

// resolve_token in dark mode
const rt = await client.callTool({
  name: "resolve_token",
  arguments: { name: "button.primary.bg", mode: "dark" },
});
const rtj = JSON.parse(rt.content[0].text);
if (!rtj.ok) throw new Error("resolve_token failed: " + rtj.error);
console.log(`resolve_token OK — button.primary.bg@dark = ${rtj.value}`);

// get_component_spec (button / css-vars)
const cs = await client.callTool({
  name: "get_component_spec",
  arguments: { name: "button", stack: "css-vars" },
});
const csj = JSON.parse(cs.content[0].text);
if (!csj.ok || !csj.stackSupported || !csj.spec.code["css-vars"].includes(".btn"))
  throw new Error("get_component_spec failed");
console.log(`get_component_spec OK — button states=[${csj.spec.states}]`);

// scaffold_theme through the MCP handler's outDir write branch
const scDir = mkdtempSync(join(tmpdir(), "dsmcp-scaffold-"));
const sc = await client.callTool({
  name: "scaffold_theme",
  arguments: { stack: "css-vars", outDir: scDir },
});
const scj = JSON.parse(sc.content[0].text);
if (!scj.written?.includes("theme/tokens.css")) throw new Error("scaffold_theme did not write tokens.css");
if (!existsSync(join(scDir, "theme/tokens.css"))) throw new Error("scaffold_theme file missing on disk");
console.log(`scaffold_theme OK — wrote ${scj.written.length} files (switcher=${scj.switcherKind})`);

// generate_demo through the MCP handler's outDir write branch
const dmDir = mkdtempSync(join(tmpdir(), "dsmcp-demo-"));
const dm = await client.callTool({
  name: "generate_demo",
  arguments: { stack: "css-vars", outDir: dmDir },
});
const dmj = JSON.parse(dm.content[0].text);
if (!existsSync(join(dmDir, "index.html"))) throw new Error("generate_demo did not write index.html");
console.log(`generate_demo OK — wrote ${dmj.written.length} files (modes=[${dmj.modes}])`);

// validate_code (inline snippet with a raw color)
const vc = await client.callTool({
  name: "validate_code",
  arguments: { stack: "css-vars", code: ".a{color:#000}", path: "a.css" },
});
const vcj = JSON.parse(vc.content[0].text);
if (vcj.errors !== 1) throw new Error("validate_code expected 1 error, got " + vcj.errors);
console.log(`validate_code OK — ${vcj.errors} error, score ${vcj.score}`);

// validate_project on the clean scaffold we just wrote
const vp = await client.callTool({ name: "validate_project", arguments: { dir: scDir } });
const vpj = JSON.parse(vp.content[0].text);
if (!vpj.pass) throw new Error("validate_project: scaffold should pass, got score " + vpj.score);
console.log(`validate_project OK — clean scaffold passes (score ${vpj.score})`);

// suggest_fix for a raw-color finding
const sf = await client.callTool({
  name: "suggest_fix",
  arguments: { finding: { ruleId: "no-raw-color", severity: "error", message: "Raw color '#3b82f6' in 'color'." } },
});
const sfj = JSON.parse(sf.content[0].text);
if (!sfj.fixable || !sfj.replacement?.startsWith("var(--")) throw new Error("suggest_fix not deterministic");
console.log(`suggest_fix OK — ${sfj.replacement}`);

// import_theme (css) — reports gaps, doesn't throw
const it = await client.callTool({
  name: "import_theme",
  arguments: { format: "css", source: ":root{--color-bg-default:#fff;--color-text-primary:#111}" },
});
const itj = JSON.parse(it.content[0].text);
if (!Array.isArray(itj.gaps) || itj.theme.modes.length !== 1) throw new Error("import_theme bad result");
console.log(`import_theme OK — modes=${itj.theme.modes.length}, gaps=${itj.gaps.length}`);

// register_theme — validate a tiny DTCG theme
const rg = await client.callTool({
  name: "register_theme",
  arguments: {
    definition: {
      name: "tiny",
      modes: [{ name: "light" }],
      defaultMode: "light",
      tokens: { color: { bg: { default: { $value: "#ffffff" } } } },
    },
  },
});
const rgj = JSON.parse(rg.content[0].text);
if (typeof rgj.accepted !== "boolean") throw new Error("register_theme bad result");
console.log(`register_theme OK — accepted=${rgj.accepted}`);

// ---- v0.2 surface -------------------------------------------------------
const must = (cond, msg) => { if (!cond) throw new Error(msg); };

// server identity comes from package.json, not a hard-coded string
const { readFileSync } = await import("node:fs");
const pkgVersion = JSON.parse(readFileSync("package.json", "utf8")).version;
must(client.getServerVersion()?.version === pkgVersion, `server version ${client.getServerVersion()?.version} != package ${pkgVersion}`);
must(/get_contract/.test(client.getInstructions() ?? ""), "server instructions missing");
console.log(`server identity OK — v${pkgVersion}, instructions present`);

// every tool declares behaviour annotations; the two writers are not read-only
must(names.length === 13, `expected 13 tools, got ${names.length}`);
for (const t of tools.tools) must(t.annotations && typeof t.annotations.readOnlyHint === "boolean", `${t.name}: no annotations`);
const writers = tools.tools.filter((t) => !t.annotations.readOnlyHint).map((t) => t.name).sort().join(",");
must(writers === "generate_demo,scaffold_theme", `unexpected non-read-only tools: ${writers}`);
must(tools.tools.find((t) => t.name === "validate_code").outputSchema, "validate_code has no outputSchema");
console.log("annotations OK — 11 read-only tools, 2 writers; typed output declared");

// export_tokens: standard DTCG, one document per mode, derived colors as hex
const ex = await client.callTool({ name: "export_tokens", arguments: { modes: ["light", "sakura"] } });
must(ex.structuredContent.files.length === 3, `export_tokens files = ${ex.structuredContent.files.length}, want 3`);
const exSakura = JSON.parse(ex.structuredContent.files.find((f) => f.path === "tokens.sakura.json").content);
must(/^#[0-9a-f]{6}$/.test(exSakura.color.action.primary.hover.$value), "export_tokens left a derived color unevaluated");
// ...and it imports straight back
const reimport = await client.callTool({ name: "import_theme", arguments: { format: "dtcg", modes: { light: JSON.parse(ex.structuredContent.files[0].content), sakura: exSakura } } });
must(JSON.parse(reimport.content[0].text).theme.modes.length === 2, "import_theme(dtcg) did not rebuild two modes");
// Figma variables payload
const figPayload = JSON.parse(readFileSync("test/fixtures/import/figma-variables.json", "utf8"));
const figImport = JSON.parse((await client.callTool({ name: "import_theme", arguments: { format: "figma", data: figPayload } })).content[0].text);
must(figImport.theme.modes.length === 2 && figImport.gaps.some((g) => /BOOLEAN/.test(g)), "import_theme(figma) wrong result");
console.log("export_tokens / import_theme OK — DTCG round-trip + Figma variables");

// fix_code: deterministic fixes only, returned (not written), with what is left
const fc = await client.callTool({
  name: "fix_code",
  arguments: { stack: "css-vars", path: "Card.tsx", code: 'const A = styled.div`\n  color: #3b82f6;\n  padding: 8px 18px;\n`;' },
});
must(fc.structuredContent.appliedCount === 2, `fix_code applied ${fc.structuredContent.appliedCount}, want 2`);
must(fc.structuredContent.files[0].content.includes("color: var(--color-blue-500);"), "fix_code did not rewrite the color");
must(fc.structuredContent.files[0].content.includes("padding: var(--space-2) 18px;"), "fix_code touched the off-scale value");
must(fc.structuredContent.after.warnings === 1 && fc.structuredContent.after.errors === 0, "fix_code `after` should hold the one off-scale warning");
console.log("fix_code OK — 2 deterministic fixes in a styled-components template, 1 finding left for a decision");

// a Tailwind blueprint for a v0.2 component (was css-vars only)
const twSwitch = await client.callTool({ name: "get_component_spec", arguments: { name: "switch", stack: "tailwind" } });
must(twSwitch.structuredContent.stackSupported === true && /checked:bg-action-primary-bg/.test(twSwitch.structuredContent.spec.code.tailwind), "switch has no Tailwind blueprint");
const flBadge = await client.callTool({ name: "get_component_spec", arguments: { name: "badge", stack: "flutter" } });
must(flBadge.structuredContent.stackSupported === true && /StatusColors/.test(flBadge.structuredContent.spec.code.flutter), "badge has no Flutter blueprint");
console.log("blueprints OK — Tailwind + Flutter served for the newer components");

// structured output alongside the text
must(vc.structuredContent?.errors === 1 && Array.isArray(vc.structuredContent.findings), "validate_code structuredContent missing");
must(lt.structuredContent?.count === tokens.length, "list_tokens structuredContent.count mismatch");
must(rt.structuredContent?.ok === true, "resolve_token structuredContent missing");
console.log("structuredContent OK — validate_code / list_tokens / resolve_token");

// validate_project honours the stack: a Tailwind project is NOT judged by css rules
const tw = await client.callTool({ name: "validate_project", arguments: { dir: "test/fixtures/tailwind/drifted", stack: "tailwind", codeOnly: true } });
must(tw.structuredContent.stack === "tailwind", "validate_project ignored stack");
must(tw.structuredContent.findings.some((f) => f.ruleId === "no-raw-class"), "tailwind rules did not run");
// ...and with no stack argument it reads the project's own config
const twCfg = await client.callTool({ name: "validate_project", arguments: { dir: "examples/tailwind" } });
must(twCfg.structuredContent.stack === "tailwind", `config stack not used (got ${twCfg.structuredContent.stack})`);
must(twCfg.structuredContent.pass === true, "examples/tailwind should pass under its own stack");
console.log("validate_project OK — explicit stack and config stack both respected");

// a raw-value warning + its deterministic fix, end to end
const rv = await client.callTool({ name: "validate_code", arguments: { stack: "css-vars", code: ".a{padding:16px}", path: "a.css" } });
const rvFinding = rv.structuredContent.findings[0];
must(rvFinding?.ruleId === "no-raw-spacing" && rv.structuredContent.pass === true, "expected one no-raw-spacing warning");
const rvFix = await client.callTool({ name: "suggest_fix", arguments: { finding: rvFinding } });
must(rvFix.structuredContent.replacement === "var(--space-4)", `16px fix = ${rvFix.structuredContent.replacement}`);
console.log(`raw-value rule OK — ${rvFinding.ruleId} -> ${rvFix.structuredContent.replacement}`);

// a bad argument is a tool error with a reason, not a crash
const bad = await client.callTool({ name: "validate_project", arguments: { dir: "test/fixtures/does-not-exist" } });
must(bad.isError === true && /dsmcp:/.test(bad.content[0].text), "missing dir should be a tool error");
console.log("tool errors OK — reported with a reason");

// new components are served
const sw = await client.callTool({ name: "get_component_spec", arguments: { name: "switch" } });
must(sw.structuredContent.ok && sw.structuredContent.spec.code["css-vars"].includes(".switch:focus-visible"), "switch blueprint missing");
console.log(`components OK — ${json.components.length} governed`);

// resources
const resources = (await client.listResources()).resources.map((r) => r.uri);
for (const uri of ["dsmcp://contract/css-vars", "dsmcp://contract/flutter", "dsmcp://tokens", "dsmcp://rules", "dsmcp://components"]) {
  must(resources.includes(uri), `resource ${uri} not listed`);
}
const rulesRes = await client.readResource({ uri: "dsmcp://rules" });
must(JSON.parse(rulesRes.contents[0].text).some((r) => r.id === "no-raw-spacing"), "rules resource missing no-raw-spacing");
const contractRes = await client.readResource({ uri: "dsmcp://contract/tailwind" });
must(JSON.parse(contractRes.contents[0].text).stack === "tailwind", "contract resource wrong stack");
console.log(`resources OK — ${resources.length} listed, rules + contract readable`);

// prompts
const prompts = (await client.listPrompts()).prompts.map((p) => p.name).sort().join(",");
must(prompts === "build-ui,fix-violations", `prompts: ${prompts}`);
const bp = await client.getPrompt({ name: "build-ui", arguments: { task: "a pricing page" } });
must(/a pricing page/.test(bp.messages[0].content.text) && /get_contract/.test(bp.messages[0].content.text), "build-ui prompt malformed");
console.log("prompts OK — build-ui, fix-violations");

await client.close();
console.log("SMOKE PASS");
