/**
 * Fetch a file's local variables from Figma's REST API (CLI side — the engine
 * importer only ever sees the parsed JSON).
 *
 * The token comes from the FIGMA_TOKEN environment variable ONLY: a value on
 * the command line is readable by every user on the machine via the process
 * list. It is sent as a header and never printed.
 */

const DEFAULT_BASE = "https://api.figma.com";

export interface FigmaFetchOptions {
  fileKey: string;
  /** Personal access token (scope: file_variables:read). */
  token: string | undefined;
  /** Override the API origin (tests, proxies). */
  baseUrl?: string;
}

/** GET /v1/files/:key/variables/local. Throws with a cause a person can act on. */
export async function fetchFigmaVariables(opts: FigmaFetchOptions): Promise<unknown> {
  if (!opts.token) {
    throw new Error(
      "FIGMA_TOKEN is not set. Create a Figma personal access token with the file_variables:read scope and export it as FIGMA_TOKEN (never pass it as an argument)."
    );
  }
  if (!/^[A-Za-z0-9]+$/.test(opts.fileKey)) {
    throw new Error(`'${opts.fileKey}' is not a Figma file key (the part after /design/ or /file/ in the file URL).`);
  }
  const url = `${(opts.baseUrl ?? DEFAULT_BASE).replace(/\/+$/, "")}/v1/files/${opts.fileKey}/variables/local`;
  let res: Response;
  try {
    res = await fetch(url, { headers: { "X-Figma-Token": opts.token } });
  } catch (err) {
    throw new Error(`Could not reach Figma (${(err as Error).message}).`);
  }
  if (res.status === 403) {
    throw new Error(
      "Figma refused the request (403): the token lacks the file_variables:read scope, cannot open this file, " +
        "or the file's plan has no Variables REST API (it is an Enterprise feature). " +
        "Without API access, export the variables to JSON with a plugin and use --from dtcg."
    );
  }
  if (res.status === 404) throw new Error(`Figma file '${opts.fileKey}' was not found (404) — check the file key.`);
  if (!res.ok) throw new Error(`Figma API returned ${res.status} ${res.statusText}.`);
  return res.json();
}
