/**
 * Is a mode dark or light? Decided from the RESOLVED page background's
 * luminance — not from the mode's name. Name-sniffing (`/dark/`) gets
 * `midnight`, `dim`, `nord`, `ocean`… wrong, which matters for the CSS
 * `color-scheme` (native form controls, scrollbars) and Flutter's `Brightness`.
 */

import { ModeName, ThemeDefinition } from "./types.js";
import { createContext, resolveToken, ResolverContext } from "./resolver.js";
import { parseHex, relativeLuminance } from "../rules/contrast.js";

/** Token whose luminance decides the mode's brightness. */
export const BRIGHTNESS_TOKEN = "color.bg.default";

/** Luminance below this reads as a dark surface (midpoint of the WCAG contrast scale). */
const DARK_BELOW = 0.179;

export type Brightness = "light" | "dark";

/**
 * Brightness of `mode`. Falls back to name-sniffing only when the background
 * token is missing or is not a hex color (e.g. an imported theme using `oklch()`).
 */
export function modeBrightness(
  theme: ThemeDefinition,
  mode: ModeName,
  ctx: ResolverContext = createContext(theme)
): Brightness {
  try {
    const bg = String(resolveToken(BRIGHTNESS_TOKEN, mode, ctx));
    return relativeLuminance(parseHex(bg)) < DARK_BELOW ? "dark" : "light";
  } catch {
    return /dark|night|dim/i.test(mode) ? "dark" : "light";
  }
}
