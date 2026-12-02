/**
 * Figma Variables importer (PLAN §9, §13): the JSON of Figma's REST endpoint
 * `GET /v1/files/:key/variables/local` -> a dsmcp ThemeDefinition.
 *
 * Mapping:
 *  - variable name `color/bg/default`   -> token path `color.bg.default`
 *  - a collection's modes (Light, Dark) -> dsmcp modes (`light`, `dark`)
 *  - COLOR `{r,g,b,a}` (0–1 floats)     -> `#rrggbb` / `#rrggbbaa`
 *  - FLOAT                              -> `<n>px` when its scopes say it is a
 *                                          length (gap, radius, size, font size…),
 *                                          otherwise a bare number
 *  - VARIABLE_ALIAS                     -> `{path.of.target}`
 *  - a single-mode collection           -> mode-agnostic values (primitives)
 *
 * Pure: it takes the parsed JSON. Fetching it (which needs a token) is the
 * CLI's job. It reports what it could not map instead of dropping it silently.
 */

import { ModeDefinition, ModeName, ThemeDefinition, TokenTree } from "../tokens/types.js";

type Json = Record<string, unknown>;
const isObject = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);

interface FigmaMode { modeId: string; name: string }
interface FigmaCollection { id: string; name: string; modes: FigmaMode[]; defaultModeId?: string }
interface FigmaVariable {
  id: string;
  name: string;
  resolvedType: string;
  variableCollectionId: string;
  valuesByMode: Record<string, unknown>;
  scopes?: string[];
  description?: string;
  deletedButReferenced?: boolean;
}

export interface FigmaImportResult {
  theme: ThemeDefinition;
  /** Things the importer could not map (shown in the gap report). */
  notes: string[];
}

/** Scopes that make a FLOAT a pixel length. */
const LENGTH_SCOPES = new Set([
  "CORNER_RADIUS", "WIDTH_HEIGHT", "GAP", "STROKE_FLOAT", "FONT_SIZE", "LETTER_SPACING",
  "PARAGRAPH_SPACING", "PARAGRAPH_INDENT", "EFFECT_FLOAT",
]);

/** `Light Mode` -> `light-mode`; `color/Bg Default` segment -> `bg-default`. */
const slug = (s: string): string =>
  s.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "unnamed";

const pathOf = (name: string): string => name.split("/").map(slug).join(".");

const hex2 = (n: number): string => Math.min(255, Math.max(0, Math.round(n * 255))).toString(16).padStart(2, "0");

function colorToHex(c: Json): string | undefined {
  if (typeof c.r !== "number" || typeof c.g !== "number" || typeof c.b !== "number") return undefined;
  const a = typeof c.a === "number" ? c.a : 1;
  return "#" + hex2(c.r) + hex2(c.g) + hex2(c.b) + (a < 1 ? hex2(a) : "");
}

function asList<T>(value: unknown): T[] {
  if (Array.isArray(value)) return value as T[];
  return isObject(value) ? (Object.values(value) as T[]) : [];
}

function setDeep(tree: Json, path: string, value: unknown): void {
  const parts = path.split(".");
  let cur = tree;
  for (let i = 0; i < parts.length - 1; i++) {
    if (!isObject(cur[parts[i]]) || "$value" in (cur[parts[i]] as Json)) cur[parts[i]] = {};
    cur = cur[parts[i]] as Json;
  }
  cur[parts[parts.length - 1]] = value;
}

/** Parse a Figma "local variables" payload into a theme. Throws on a payload that is not one. */
export function importFigmaVariables(payload: unknown, name = "imported-figma"): FigmaImportResult {
  const root = isObject(payload) && isObject(payload.meta) ? payload.meta : payload;
  if (!isObject(root) || (!root.variables && !root.variableCollections)) {
    throw new Error(
      "Not a Figma variables payload: expected { meta: { variables, variableCollections } } " +
        "(the response of GET /v1/files/:key/variables/local)."
    );
  }
  const collections = asList<FigmaCollection>(root.variableCollections).filter((c) => isObject(c) && Array.isArray(c.modes));
  const variables = asList<FigmaVariable>(root.variables).filter(
    (v) => isObject(v) && typeof v.name === "string" && isObject(v.valuesByMode) && !v.deletedButReferenced
  );
  const notes: string[] = [];
  if (!variables.length) throw new Error("The Figma payload contains no variables.");

  const collectionById = new Map(collections.map((c) => [c.id, c]));
  const pathById = new Map(variables.map((v) => [v.id, pathOf(v.name)]));

  // Modes: every mode name of every MULTI-mode collection. A single-mode
  // collection (the usual home of primitives) contributes no mode of its own.
  const modeNames: ModeName[] = [];
  let defaultMode: ModeName | undefined;
  for (const c of collections) {
    if (c.modes.length < 2) continue;
    for (const m of c.modes) {
      const n = slug(m.name);
      if (!modeNames.includes(n)) modeNames.push(n);
      if (!defaultMode && m.modeId === c.defaultModeId) defaultMode = n;
    }
  }
  if (!modeNames.length) modeNames.push("default");
  defaultMode ??= modeNames.includes("light") ? "light" : modeNames[0];

  let skippedBooleans = 0;
  let unresolvedAliases = 0;
  let duplicates = 0;
  const seen = new Set<string>();
  const tokens: Json = {};

  for (const v of variables) {
    const path = pathById.get(v.id)!;
    if (seen.has(path)) { duplicates++; continue; }
    if (v.resolvedType === "BOOLEAN") { skippedBooleans++; continue; }
    const collection = collectionById.get(v.variableCollectionId);
    const isLength = (v.scopes ?? []).some((s) => LENGTH_SCOPES.has(s));

    const convert = (raw: unknown): unknown => {
      if (isObject(raw) && raw.type === "VARIABLE_ALIAS" && typeof raw.id === "string") {
        const target = pathById.get(raw.id);
        if (!target) { unresolvedAliases++; return undefined; }
        return `{${target}}`;
      }
      if (v.resolvedType === "COLOR") return isObject(raw) ? colorToHex(raw) : undefined;
      if (v.resolvedType === "FLOAT") return typeof raw === "number" ? (isLength ? `${raw}px` : raw) : undefined;
      return typeof raw === "string" ? raw : undefined;
    };

    const values: Record<ModeName, unknown> = {};
    for (const [modeId, raw] of Object.entries(v.valuesByMode)) {
      const figmaMode = collection?.modes.find((m) => m.modeId === modeId);
      const value = convert(raw);
      if (value === undefined) continue;
      values[figmaMode ? slug(figmaMode.name) : modeId] = value;
    }
    const list = Object.values(values);
    if (!list.length) continue;

    const multiMode = (collection?.modes.length ?? 1) > 1;
    const type =
      v.resolvedType === "COLOR" ? "color"
      : v.resolvedType === "FLOAT" ? ((v.scopes ?? []).includes("FONT_SIZE") ? "fontSize" : isLength ? "dimension" : "number")
      : (v.scopes ?? []).includes("FONT_FAMILY") ? "fontFamily" : "string";

    const node: Json = { $type: type, $value: multiMode ? values : list[0] };
    if (v.description) node.$description = v.description;
    setDeep(tokens, path, node);
    seen.add(path);
  }

  if (skippedBooleans) notes.push(`${skippedBooleans} BOOLEAN variable(s) skipped — not a design-token value.`);
  if (unresolvedAliases) notes.push(`${unresolvedAliases} alias(es) point to a variable that is not in this file (a library?) and were dropped.`);
  if (duplicates) notes.push(`${duplicates} variable(s) share a path with another after normalising names and were skipped.`);
  if (collections.filter((c) => c.modes.length > 1).length > 1) {
    notes.push("Several collections have modes; their mode names were merged into one mode list — check that names line up.");
  }

  const modes: ModeDefinition[] = modeNames.map((m) => ({ name: m }));
  return { theme: { name, modes, defaultMode, tokens: tokens as TokenTree }, notes };
}
