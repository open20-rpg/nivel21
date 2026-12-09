/*
 * Nivel20 adapter — character sheets: GET <sheet>.json (its
 * printable_hash), as Nivel20 serves it to this user. One request per
 * sheet for the page's life (several features share it); 202 (still being
 * built) and 429 (too many requests) are asked again a little later.
 */
import { tracer } from "../../sdk/trace.ts";
import type { CharacterSheet } from "./formats.ts";
import { sheetPath } from "./tracker.ts";

const WAITS_MS = [2000, 5000, 10000];
const cache = new Map<string, Promise<CharacterSheet>>();

async function download(url: string): Promise<CharacterSheet> {
  for (let attempt = 0; ; attempt++) {
    const response = await fetch(url, { credentials: "include", headers: { Accept: "application/json" } });
    tracer.vtt(`GET ${url}`, [], response.status);
    if (response.ok && response.status !== 202) {
      const data = (await response.json()) as { printable_hash?: CharacterSheet } | null;
      return data?.printable_hash ?? (data as CharacterSheet) ?? {};
    }
    const wait = WAITS_MS[attempt];
    if (wait === undefined || (!response.ok && response.status !== 429))
      throw new Error(`No se pudo leer la hoja ${url} (HTTP ${response.status})`);
    await new Promise((resolve) => setTimeout(resolve, wait));
  }
}

export function sheetOf(charId: string): Promise<CharacterSheet> {
  const url = `${sheetPath(charId)}.json`;
  let sheet = cache.get(url);
  if (!sheet) {
    sheet = download(url);
    // A failure isn't kept: the next one asks again.
    sheet.catch(() => cache.delete(url));
    cache.set(url, sheet);
  }
  return sheet;
}
