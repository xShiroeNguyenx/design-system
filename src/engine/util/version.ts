/**
 * The installed package's version, read from package.json at runtime so the
 * MCP server, CLI and generated site can never report a stale hard-coded one.
 */

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

let cached: string | undefined;

/** e.g. "0.2.0"; "0.0.0" only if package.json cannot be read. */
export function packageVersion(): string {
  if (cached) return cached;
  try {
    // dist/engine/util/version.js -> up 3 = package root
    const root = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
    const pkg = JSON.parse(readFileSync(resolve(root, "package.json"), "utf8")) as { version?: string };
    cached = pkg.version ?? "0.0.0";
  } catch {
    cached = "0.0.0";
  }
  return cached;
}
