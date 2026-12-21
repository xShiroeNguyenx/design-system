import { build } from "esbuild";
import { copyFile } from "node:fs/promises";

await build({
  entryPoints: ["src/main.ts"],
  bundle: true,
  format: "iife",
  target: "es2017",
  outfile: "dist/main.js",
});
await copyFile("src/ui.html", "dist/ui.html");
