// Regenerate the checked-in examples/ from the current generators (run after
// changing tokens, components, emitters or the demo): `npm run examples`.
//
// Unlike `dsmcp scaffold`, this overwrites EVERY generated file — including the
// ones a real project keeps (CLAUDE.md, the config, index.html) — because here
// they are fixtures that must track the generator. It never deletes anything.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { loadDefaultTheme, scaffoldTheme, generateDemo } from "../dist/engine/index.js";

const theme = loadDefaultTheme();

function write(outDir, files) {
  for (const f of files) {
    const full = join(outDir, f.path);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, f.content, "utf8");
  }
  console.log(`✓ ${outDir} — ${files.length} files`);
}

for (const stack of ["css-vars", "vanilla", "tailwind", "flutter"]) {
  write(join("examples", stack), scaffoldTheme(theme, { stack }).files);
}
write(join("examples", "css-vars", "demo"), generateDemo(theme, { stack: "css-vars" }).files);
