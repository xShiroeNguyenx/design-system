/**
 * Project-level theme resolution: WHICH theme (and stack) governs a project.
 *
 * Until this existed every façade hard-wired the bundled default theme, so a
 * team's own tokens could be imported and checked once but never actually
 * governed. Resolution order (first hit wins):
 *
 *   1. an explicit directory (CLI `--theme`, MCP server `--theme`),
 *   2. the `DSMCP_THEME` environment variable,
 *   3. `"theme"` in the project's `theme-governance.config.json`,
 *   4. the bundled default theme.
 *
 * Everything here is pure decision + file reads; no MCP / CLI dependencies.
 */

import { existsSync, readFileSync } from "node:fs";
import { isAbsolute, join, resolve } from "node:path";

import { Stack, ThemeDefinition } from "./types.js";
import { defaultThemeDir, loadTheme } from "./loader.js";
import { GeneratedFile } from "../util/files.js";

/** Project config written by `scaffold` (and read back here). */
export const CONFIG_FILE = "theme-governance.config.json";

const STACKS: Stack[] = ["css-vars", "tailwind", "vanilla", "flutter"];

export interface ProjectConfig {
  /** Absolute path of the config file that was read. */
  path: string;
  /** Stack the project declared (validated). */
  stack?: Stack;
  /** Theme directory, resolved to an absolute path. */
  themeDir?: string;
  /** Per-rule severity overrides from `rules.severityOverrides`. */
  severityOverrides?: SeverityOverrides;
}

/** `ruleId -> "error" | "warning" | "off"` (from the project config). */
export type SeverityOverrides = Record<string, "error" | "warning" | "off">;

/**
 * Read `<dir>/theme-governance.config.json`. Returns `undefined` when there is
 * none. A config that exists but is broken THROWS with the reason — silently
 * falling back to the default theme would validate the project against the
 * wrong tokens and report a meaningless "pass".
 */
export function readProjectConfig(dir: string): ProjectConfig | undefined {
  const path = resolve(dir, CONFIG_FILE);
  if (!existsSync(path)) return undefined;
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(path, "utf8"));
  } catch (err) {
    throw new Error(`${CONFIG_FILE} is not valid JSON (${(err as Error).message}): ${path}`);
  }
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    throw new Error(`${CONFIG_FILE} must be a JSON object: ${path}`);
  }
  const cfg = raw as Record<string, unknown>;
  const out: ProjectConfig = { path };
  if (cfg.stack !== undefined) {
    if (typeof cfg.stack !== "string" || !(STACKS as string[]).includes(cfg.stack)) {
      throw new Error(`${CONFIG_FILE}: "stack" must be one of ${STACKS.join(", ")} (got ${JSON.stringify(cfg.stack)}): ${path}`);
    }
    out.stack = cfg.stack as Stack;
  }
  if (cfg.theme !== undefined) {
    if (typeof cfg.theme !== "string" || !cfg.theme.trim()) {
      throw new Error(`${CONFIG_FILE}: "theme" must be a path to a theme directory: ${path}`);
    }
    out.themeDir = isAbsolute(cfg.theme) ? cfg.theme : resolve(dir, cfg.theme);
  }
  const overrides = (cfg.rules as { severityOverrides?: unknown } | undefined)?.severityOverrides;
  if (overrides !== undefined) {
    if (typeof overrides !== "object" || overrides === null || Array.isArray(overrides)) {
      throw new Error(`${CONFIG_FILE}: "rules.severityOverrides" must be an object: ${path}`);
    }
    for (const [rule, level] of Object.entries(overrides)) {
      if (level !== "error" && level !== "warning" && level !== "off") {
        throw new Error(
          `${CONFIG_FILE}: severity for "${rule}" must be "error", "warning" or "off" (got ${JSON.stringify(level)}): ${path}`
        );
      }
    }
    if (Object.keys(overrides).length) out.severityOverrides = overrides as SeverityOverrides;
  }
  return out;
}

export type ThemeOrigin = "explicit" | "env" | "config" | "default";

export interface ThemeSource {
  theme: ThemeDefinition;
  /** Absolute directory the theme was loaded from. */
  dir: string;
  /** Why this theme was chosen. */
  origin: ThemeOrigin;
  /** Stack declared by the project config, when there is one. */
  stack?: Stack;
  /** Severity overrides declared by the project config, when there are any. */
  severityOverrides?: SeverityOverrides;
}

export interface ResolveThemeOptions {
  /** Explicit theme directory (highest priority). */
  themeDir?: string;
  /** Project directory searched for the config. Defaults to `process.cwd()`. */
  projectDir?: string;
  /** Environment to read `DSMCP_THEME` from. Defaults to `process.env`. */
  env?: Record<string, string | undefined>;
}

/** Resolve the theme (and declared stack) governing a project. */
export function resolveTheme(opts: ResolveThemeOptions = {}): ThemeSource {
  const projectDir = opts.projectDir ?? process.cwd();
  const env = opts.env ?? process.env;
  const config = readProjectConfig(projectDir);

  let dir: string;
  let origin: ThemeOrigin;
  if (opts.themeDir) {
    dir = resolve(opts.themeDir);
    origin = "explicit";
  } else if (env.DSMCP_THEME) {
    dir = resolve(env.DSMCP_THEME);
    origin = "env";
  } else if (config?.themeDir) {
    dir = config.themeDir;
    origin = "config";
  } else {
    dir = defaultThemeDir();
    origin = "default";
  }
  return {
    theme: loadTheme(dir),
    dir,
    origin,
    stack: config?.stack,
    severityOverrides: config?.severityOverrides,
  };
}

/**
 * The bundled default theme as editable source files, for `dsmcp theme-init`:
 * the starting point of a project-owned theme. Never overwrites existing files.
 */
export function ejectDefaultTheme(): GeneratedFile[] {
  const dir = defaultThemeDir();
  const manifest = JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8")) as {
    tokenFiles: string[];
    typefaceFile?: string;
  };
  const names = ["manifest.json", ...manifest.tokenFiles, ...(manifest.typefaceFile ? [manifest.typefaceFile] : [])];
  return names.map((name) => ({
    path: name,
    content: readFileSync(join(dir, name), "utf8"),
    preserveExisting: true,
  }));
}
