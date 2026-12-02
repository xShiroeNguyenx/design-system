/**
 * Evaluate a resolved color token to a concrete hex.
 *
 * Tokens may be plain hex or a `color-mix()` OF hex colors (the action hover /
 * active / disabled states are derived that way). Anything that needs the real
 * color — the contrast rule, the DTCG / Figma export, the Flutter emitter — goes
 * through here, so a derived state is checked and exported like any other color
 * instead of being silently skipped for "not being hex".
 *
 * Supported: `#rgb` / `#rrggbb` / `#rrggbbaa`, and
 * `color-mix(in oklab | srgb, <color> [p%], <color> [p%])`, nested. Opaque
 * colors only — returns `undefined` for anything else (never a guess).
 */

export type Rgb = [number, number, number];

/** `#rgb` / `#rrggbb` -> [r,g,b] in 0–255; undefined when not an opaque hex. */
function parseOpaqueHex(input: string): Rgb | undefined {
  const s = input.trim().replace(/^#/, "");
  let hex = s;
  if (s.length === 3) hex = s.split("").map((c) => c + c).join("");
  else if (s.length === 8) {
    if (s.slice(6).toLowerCase() !== "ff") return undefined; // translucent
    hex = s.slice(0, 6);
  }
  if (!/^[0-9a-fA-F]{6}$/.test(hex) || !input.trim().startsWith("#")) return undefined;
  return [parseInt(hex.slice(0, 2), 16), parseInt(hex.slice(2, 4), 16), parseInt(hex.slice(4, 6), 16)];
}

const toLinear = (c: number): number => {
  const s = c / 255;
  return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
};
const fromLinear = (v: number): number => {
  const s = v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055;
  return Math.min(255, Math.max(0, Math.round(s * 255)));
};

function rgbToOklab([r, g, b]: Rgb): [number, number, number] {
  const R = toLinear(r), G = toLinear(g), B = toLinear(b);
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

function oklabToRgb([L, a, b]: [number, number, number]): Rgb {
  const l = Math.pow(L + 0.3963377774 * a + 0.2158037573 * b, 3);
  const m = Math.pow(L - 0.1055613458 * a - 0.0638541728 * b, 3);
  const s = Math.pow(L - 0.0894841775 * a - 1.291485548 * b, 3);
  return [
    fromLinear(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    fromLinear(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    fromLinear(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  ];
}

/** Split on top-level commas (commas inside nested parentheses stay put). */
function splitArgs(src: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < src.length; i++) {
    if (src[i] === "(") depth++;
    else if (src[i] === ")") depth--;
    else if (src[i] === "," && depth === 0) {
      out.push(src.slice(start, i));
      start = i + 1;
    }
  }
  out.push(src.slice(start));
  return out.map((s) => s.trim());
}

/** `<color> [p%]` -> the color and its percentage (if given). */
function colorAndPct(arg: string): { rgb: Rgb; pct?: number } | undefined {
  const m = arg.match(/^([\s\S]*?)\s+(\d*\.?\d+)%$/);
  const rgb = evalRgb(m ? m[1] : arg);
  return rgb ? { rgb, pct: m ? Number(m[2]) : undefined } : undefined;
}

function evalRgb(value: string): Rgb | undefined {
  const v = value.trim();
  if (v.startsWith("#")) return parseOpaqueHex(v);
  const mix = v.match(/^color-mix\(([\s\S]*)\)$/i);
  if (!mix) return undefined;
  const args = splitArgs(mix[1]);
  if (args.length !== 3) return undefined;
  const space = args[0].match(/^in\s+(oklab|srgb)$/i)?.[1]?.toLowerCase();
  const a = colorAndPct(args[1]);
  const b = colorAndPct(args[2]);
  if (!space || !a || !b) return undefined;

  // CSS percentage normalisation: a missing one is 100 − the other; both missing = 50/50.
  let p1 = a.pct;
  let p2 = b.pct;
  if (p1 === undefined && p2 === undefined) p1 = p2 = 50;
  else if (p1 === undefined) p1 = 100 - p2!;
  else if (p2 === undefined) p2 = 100 - p1;
  const sum = p1! + p2!;
  if (sum <= 0 || sum < 99.999) return undefined; // a sum under 100% yields a translucent result
  const w1 = p1! / sum;
  const w2 = p2! / sum;

  if (space === "srgb") {
    return [0, 1, 2].map((i) => Math.round(a.rgb[i] * w1 + b.rgb[i] * w2)) as Rgb;
  }
  const A = rgbToOklab(a.rgb);
  const B = rgbToOklab(b.rgb);
  return oklabToRgb([A[0] * w1 + B[0] * w2, A[1] * w1 + B[1] * w2, A[2] * w1 + B[2] * w2]);
}

/** Concrete `#rrggbb` for a resolved color value, or `undefined` if it cannot be known. */
export function evalColor(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const rgb = evalRgb(value);
  return rgb ? "#" + rgb.map((c) => c.toString(16).padStart(2, "0")).join("") : undefined;
}
