/**
 * DTCG export: the theme as standard Design Tokens Community Group JSON, one
 * file per mode — the shape Style Dictionary, Tokens Studio and Figma token
 * plugins read ("one token set per theme").
 *
 * dsmcp's own source keeps every mode in ONE document (a `$value` may be a
 * per-mode map). That is not standard DTCG, so the export flattens it:
 *
 *  - a mode map becomes that mode's value;
 *  - a whole-token reference stays an alias (`{color.blue.600}`) unless
 *    `resolved` is set;
 *  - a derived color (`color-mix()` of tokens) is evaluated to a hex, because
 *    DTCG has no expressions — a consumer would otherwise get an invalid color;
 *  - `$type` is written on every leaf (ours is inherited from groups), mapped to
 *    the standard vocabulary.
 *
 * Also the inverse helper `themeToFiles`: a ThemeDefinition as a dsmcp theme
 * DIRECTORY (manifest.json + tokens.json), which is how an imported theme
 * becomes the project's active one.
 */

import { ModeName, ThemeDefinition } from "../tokens/types.js";
import { createContext, resolveToken, ResolverContext } from "../tokens/resolver.js";
import { evalColor } from "../tokens/color.js";
import { GeneratedFile } from "../util/files.js";

export interface DtcgExportOptions {
  /** Modes to export; defaults to every declared mode. */
  modes?: ModeName[];
  /** Replace aliases with their final values (some tools cannot follow aliases). */
  resolved?: boolean;
}

/** dsmcp `$type` -> the DTCG type a consumer expects. */
const DTCG_TYPE: Record<string, string> = {
  fontSize: "dimension",
  letterSpacing: "dimension",
  lineHeight: "number",
};

const WHOLE_REF = /^\{[^{}]+\}$/;

function isModeMap(value: unknown, modeNames: Set<string>): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const keys = Object.keys(value);
  return keys.length > 0 && keys.every((k) => modeNames.has(k));
}

function leafValue(
  path: string,
  raw: unknown,
  type: string | undefined,
  mode: ModeName,
  ctx: ResolverContext,
  resolved: boolean
): unknown {
  let value = raw;
  if (isModeMap(raw, ctx.modeNames)) {
    const chain = ctx.modeChains.get(mode) ?? [mode];
    value = chain.map((m) => raw[m]).find((v) => v !== undefined);
  }
  if (!resolved && typeof value === "string" && WHOLE_REF.test(value)) return value; // keep the alias

  let final: unknown;
  try {
    final = resolveToken(path, mode, ctx);
  } catch {
    return undefined; // unresolved in this mode — omitted (doctor reports it)
  }
  if (type === "color") return evalColor(final) ?? final;
  return final;
}

function walk(
  tree: Record<string, unknown>,
  prefix: string,
  inherited: string | undefined,
  mode: ModeName,
  ctx: ResolverContext,
  resolved: boolean
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const groupType = typeof tree.$type === "string" ? tree.$type : inherited;
  if (typeof tree.$description === "string") out.$description = tree.$description;
  for (const [key, node] of Object.entries(tree)) {
    if (key.startsWith("$") || !node || typeof node !== "object") continue;
    const path = prefix ? `${prefix}.${key}` : key;
    const obj = node as Record<string, unknown>;
    if ("$value" in obj) {
      const type = typeof obj.$type === "string" ? obj.$type : groupType;
      const value = leafValue(path, obj.$value, type, mode, ctx, resolved);
      if (value === undefined) continue;
      const leaf: Record<string, unknown> = { $value: value };
      if (type) leaf.$type = DTCG_TYPE[type] ?? type;
      if (typeof obj.$description === "string") leaf.$description = obj.$description;
      out[key] = leaf;
    } else {
      const group = walk(obj, path, groupType, mode, ctx, resolved);
      if (Object.keys(group).length) out[key] = group;
    }
  }
  return out;
}

/** The theme's tokens for one mode, as a standard DTCG document. */
export function dtcgForMode(theme: ThemeDefinition, mode: ModeName, resolved = false): Record<string, unknown> {
  return walk(theme.tokens as unknown as Record<string, unknown>, "", undefined, mode, createContext(theme), resolved);
}

/** One `tokens.<mode>.json` per mode + an `index.json` listing them. */
export function exportDtcg(theme: ThemeDefinition, opts: DtcgExportOptions = {}): GeneratedFile[] {
  const declared = theme.modes.map((m) => m.name);
  const modes = opts.modes?.length ? opts.modes : declared;
  const unknown = modes.filter((m) => !declared.includes(m));
  if (unknown.length) throw new Error(`Unknown mode(s): ${unknown.join(", ")}. Declared: ${declared.join(", ")}`);

  const files: GeneratedFile[] = modes.map((mode) => ({
    path: `tokens.${mode}.json`,
    content: JSON.stringify(dtcgForMode(theme, mode, opts.resolved === true), null, 2) + "\n",
  }));
  const index = {
    name: theme.name,
    format: "DTCG (Design Tokens Community Group) — one token set per mode",
    aliases: opts.resolved ? "resolved to final values" : "kept as {path.to.token} references",
    defaultMode: modes.includes(theme.defaultMode) ? theme.defaultMode : modes[0],
    modes: modes.map((mode) => ({ name: mode, file: `tokens.${mode}.json` })),
  };
  files.push({ path: "index.json", content: JSON.stringify(index, null, 2) + "\n" });
  return files;
}

/**
 * A ThemeDefinition as a dsmcp theme directory. Point
 * `theme-governance.config.json` -> "theme" at it and it governs the project.
 * Existing files are never overwritten.
 */
export function themeToFiles(theme: ThemeDefinition): GeneratedFile[] {
  const manifest: Record<string, unknown> = {
    name: theme.name,
    ...(theme.description ? { description: theme.description } : {}),
    defaultMode: theme.defaultMode,
    modes: theme.modes,
    tokenFiles: ["tokens.json"],
  };
  const files: GeneratedFile[] = [
    { path: "tokens.json", content: JSON.stringify(theme.tokens, null, 2) + "\n", preserveExisting: true },
  ];
  if (theme.typeThemes?.length) {
    manifest.typefaceFile = "typefaces.json";
    files.push({
      path: "typefaces.json",
      content: JSON.stringify({ default: theme.defaultTypeTheme ?? theme.typeThemes[0].name, packs: theme.typeThemes }, null, 2) + "\n",
      preserveExisting: true,
    });
  }
  files.unshift({ path: "manifest.json", content: JSON.stringify(manifest, null, 2) + "\n", preserveExisting: true });
  return files;
}
