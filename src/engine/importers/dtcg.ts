/**
 * DTCG importer: standard Design Tokens JSON -> a dsmcp ThemeDefinition.
 *
 * Accepts one document (a single-mode theme) or one document PER MODE (how
 * Style Dictionary / Tokens Studio / Figma token plugins ship themes); the
 * per-mode documents are merged back into mode maps. Lenient about dialects:
 *  - `$value` / `$type` (DTCG) and `value` / `type` (Tokens Studio legacy),
 *  - 2025-format objects: color `{ colorSpace, components, alpha, hex }` and
 *    dimension / duration `{ value, unit }` are normalised to CSS strings.
 */

import { ModeDefinition, ModeName, ThemeDefinition, TokenTree } from "../tokens/types.js";

type Json = Record<string, unknown>;

const isObject = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);

const hex2 = (n: number): string => Math.min(255, Math.max(0, Math.round(n))).toString(16).padStart(2, "0");

/** Normalise one token value to the string / number / composite form dsmcp uses. */
export function normalizeDtcgValue(value: unknown): unknown {
  if (!isObject(value)) return value;
  // 2025 color object
  if (Array.isArray(value.components) && typeof value.colorSpace === "string") {
    if (typeof value.hex === "string") {
      const alpha = typeof value.alpha === "number" ? value.alpha : 1;
      return alpha < 1 ? value.hex + hex2(alpha * 255) : value.hex;
    }
    if (value.colorSpace === "srgb" && value.components.length === 3) {
      const [r, g, b] = value.components as number[];
      const alpha = typeof value.alpha === "number" ? value.alpha : 1;
      return "#" + hex2(r * 255) + hex2(g * 255) + hex2(b * 255) + (alpha < 1 ? hex2(alpha * 255) : "");
    }
    return value; // another color space: keep as-is, the gap report will show it cannot be checked
  }
  // 2025 dimension / duration object
  if (typeof value.value === "number" && typeof value.unit === "string" && Object.keys(value).length === 2) {
    return `${value.value}${value.unit}`;
  }
  // composite (shadow, typography…): normalise its members
  return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, normalizeDtcgValue(v)]));
}

interface Leaf {
  type?: string;
  description?: string;
  value: unknown;
}

function collect(tree: Json, prefix: string, inherited: string | undefined, out: Map<string, Leaf>): void {
  // A group may set the type its tokens inherit (DTCG `$type`).
  const type = typeof tree.$type === "string" ? tree.$type : inherited;
  for (const [key, node] of Object.entries(tree)) {
    if (key.startsWith("$") || !isObject(node)) continue;
    const path = prefix ? `${prefix}.${key}` : key;
    // A token: DTCG `$value`, or the Tokens Studio legacy pair `value` + `type`.
    const isToken = "$value" in node || ("value" in node && typeof node.type === "string");
    if (isToken) {
      // Figma writes a BOOLEAN variable as a number tagged in $extensions — not a design token.
      const ext = isObject(node.$extensions) ? node.$extensions : {};
      const figma = isObject(ext["com.figma"]) ? ext["com.figma"] : {};
      if (ext["com.figma.type"] === "boolean" || figma.type === "boolean") continue;
      const raw = "$value" in node ? node.$value : node.value;
      const leafType = (node.$type ?? node.type) as unknown;
      const desc = (node.$description ?? node.description) as unknown;
      out.set(path, {
        type: typeof leafType === "string" ? leafType : type,
        description: typeof desc === "string" ? desc : undefined,
        value: normalizeDtcgValue(raw),
      });
    } else {
      collect(node, path, type, out);
    }
  }
}

function setDeep(tree: Json, path: string, value: unknown): void {
  const parts = path.split(".");
  let cur = tree;
  for (let i = 0; i < parts.length - 1; i++) {
    if (!isObject(cur[parts[i]])) cur[parts[i]] = {};
    cur = cur[parts[i]] as Json;
  }
  cur[parts[parts.length - 1]] = value;
}

export interface DtcgImportInput {
  /** A single DTCG document (one mode), or … */
  document?: unknown;
  /** … one DTCG document per mode: `{ light: {...}, dark: {...} }`. */
  modes?: Record<ModeName, unknown>;
  /** Default mode when `modes` is given (defaults to "light" if present, else the first). */
  defaultMode?: ModeName;
}

/** Build a ThemeDefinition from standard DTCG JSON. Throws only on unusable input. */
export function importDtcg(input: DtcgImportInput, name = "imported-dtcg"): ThemeDefinition {
  const byMode: Record<ModeName, unknown> = input.modes ?? { default: input.document };
  const modeNames = Object.keys(byMode);
  if (!modeNames.length || modeNames.some((m) => !isObject(byMode[m]))) {
    throw new Error("DTCG import needs a JSON object (one document, or one per mode).");
  }

  const perMode = new Map<ModeName, Map<string, Leaf>>();
  for (const mode of modeNames) {
    const leaves = new Map<string, Leaf>();
    collect(byMode[mode] as Json, "", undefined, leaves);
    perMode.set(mode, leaves);
  }

  const paths = new Set<string>();
  for (const leaves of perMode.values()) for (const p of leaves.keys()) paths.add(p);

  const tokens: Json = {};
  for (const path of paths) {
    const values: Record<ModeName, unknown> = {};
    let type: string | undefined;
    let description: string | undefined;
    for (const mode of modeNames) {
      const leaf = perMode.get(mode)!.get(path);
      if (!leaf) continue;
      values[mode] = leaf.value;
      type ??= leaf.type;
      description ??= leaf.description;
    }
    const distinct = new Set(Object.values(values).map((v) => JSON.stringify(v)));
    const everywhere = Object.keys(values).length === modeNames.length;
    const node: Json = {
      // Same value in every mode -> a plain scalar; otherwise a per-mode map.
      $value: distinct.size === 1 && everywhere ? Object.values(values)[0] : values,
    };
    if (type) node.$type = type;
    if (description) node.$description = description;
    setDeep(tokens, path, node);
  }

  const modes: ModeDefinition[] = modeNames.map((m) => ({ name: m }));
  const defaultMode =
    input.defaultMode && modeNames.includes(input.defaultMode)
      ? input.defaultMode
      : modeNames.includes("light")
        ? "light"
        : modeNames[0];
  return { name, modes, defaultMode, tokens: tokens as TokenTree };
}
