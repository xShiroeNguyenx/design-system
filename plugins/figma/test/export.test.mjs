import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { runInNewContext } from "node:vm";

const read = path => readFileSync(path, "utf8");
const manifest = JSON.parse(read("manifest.json"));
const fixture = JSON.parse(read("../../test/fixtures/import/figma-variables.json")).meta;

// Exercise the actual bundled entrypoint with a read-only Plugin API stub.
async function runPlugin(meta) {
  const messages = [];
  const figma = {
    showUI(html) { assert.match(html, /Save JSON/); },
    ui: { postMessage(message) { messages.push(message); } },
    variables: {
      async getLocalVariableCollectionsAsync() { return Object.values(meta.variableCollections); },
      async getLocalVariablesAsync() {
        if (!meta.variables) throw new Error("Access denied");
        return Object.values(meta.variables);
      },
    },
  };
  runInNewContext(read(manifest.main), { figma, __html__: read(manifest.ui) });
  await figma.ui.onmessage("read");
  assert.equal(messages.length, 1);
  return messages[0];
}

function importSnapshot(json) {
  const dir = mkdtempSync(join(tmpdir(), "dsmcp-figma-"));
  try {
    const file = join(dir, "figma-variables.json");
    writeFileSync(file, json);
    return JSON.parse(execFileSync(process.execPath, [
      "../../dist/cli.js", "import", "--from", "figma", "--file", file, "--json",
    ], { encoding: "utf8" }));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("two local collections reach the CLI with aliases, modes and units intact", async () => {
  const meta = structuredClone(fixture);
  // Exclude the two deliberate negative cases from the upstream fixture.
  delete meta.variables["VariableID:1:7"]; // boolean
  delete meta.variables["VariableID:2:4"]; // unresolved library alias
  const result = await runPlugin(meta);
  assert.equal(result.type, "snapshot");
  assert.deepEqual(JSON.parse(result.json).meta, meta);
  const { theme, report, gaps } = importSnapshot(result.json);
  assert.equal(report.errors, 0);
  assert.deepEqual(gaps, ["No structural gaps detected."]);
  assert.deepEqual(theme.modes.map(mode => mode.name), ["light", "dark"]);
  assert.equal(theme.defaultMode, "light");
  assert.deepEqual(theme.tokens.color.bg.default.$value, {
    light: "{color.white}", dark: "{color.gray.900}",
  });
  assert.equal(theme.tokens.color.scrim.$value, "#00000099");
  assert.equal(theme.tokens.space["4"].$value, "16px");
  assert.equal(theme.tokens.opacity.disabled.$value, 0.5);
});

test("the CLI can report unsupported values and missing aliases", async () => {
  const { json } = await runPlugin(fixture);
  const { gaps, report } = importSnapshot(json);
  assert.ok(report.errors > 0);
  assert.ok(gaps.some(gap => gap.includes("BOOLEAN")));
  assert.ok(gaps.some(gap => gap.includes("alias")));
});

test("empty files and failed reads are distinct", async () => {
  const empty = await runPlugin({ variableCollections: {}, variables: {} });
  assert.equal(empty.count, 0);
  const failure = await runPlugin({ variableCollections: {} });
  assert.equal(failure.type, "error");
  assert.match(failure.message, /Refresh to retry/);
});
