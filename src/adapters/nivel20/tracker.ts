/*
 * Nivel20 adapter — the combat tracker ("Registro de combate"): its rows
 * as the page shows them to this user. A row this user doesn't see isn't
 * in the page, so nothing hidden can come out of here.
 *
 * Nivel20 uses: #tracking-rows .character-row[data-row-type][data-row-id]
 * (name, subtitle, portrait, sheet link, CA, initiative) and each row's
 * .progress.health-bar with its jQuery data (HP, status, resources).
 */
import type { CharacterEntry, CharacterRef } from "../../sdk/types.ts";
import { entryOf } from "./formats.ts";
import { dataOf } from "./globals.ts";

const ROW = (type: string, id: string) =>
  `#tracking-rows .character-row[data-row-type="${CSS.escape(type)}"][data-row-id="${CSS.escape(id)}"]`;
const BARS = (type: string, id: string) =>
  `#tracking-rows .progress.health-bar[data-row-type="${CSS.escape(type)}"][data-row-id="${CSS.escape(id)}"]`;

const text = (el: Element | null | undefined) => el?.textContent?.trim() ?? "";

/** The tracker's entry for ref, or null if this user doesn't see it. */
export function trackerEntry(ref: CharacterRef): CharacterEntry | null {
  const row = document.querySelector(ROW(ref.type, ref.id));
  const bars = [...document.querySelectorAll(BARS(ref.type, ref.id))];
  // Creature groups ("3 x Espía") have a health bar per creature.
  const bar = bars.find((b) => Number(dataOf(b, "rowIndex") ?? 0) === ref.index) ?? (ref.index === 0 ? bars[0] : undefined);
  if (!row || !bar) return null;
  const attribute = (short: string) =>
    text(
      [...row.querySelectorAll(".character-attr .mod-box")]
        .find((box) => text(box.querySelector(".name")) === short)
        ?.querySelector(".modifier"),
    ) || null;
  const sheet = row.querySelector(".char-name a, .char-details a")?.getAttribute("href");
  return entryOf({
    type: ref.type,
    id: ref.id,
    index: ref.index,
    data: (dataOf(bar) ?? {}) as Record<string, unknown>,
    name: text(row.querySelector(".char-name")),
    subtitle: [...row.querySelectorAll(".character-desc .text-muted")].map(text).filter(Boolean).join(" "),
    imageUrl: row.querySelector(".char-details img")?.getAttribute("src") || null,
    sheetUrl: sheet || null,
    editable: bar.classList.contains("editable"),
    instanceCount: Math.max(bars.length, 1),
    ac: attribute("CA"),
    initiative: text(row.querySelector(".char-initiative-value")),
  });
}

/** Where a character's sheet is (the tracker's link, or its plain path). */
export function sheetPath(charId: string): string {
  const href = document.querySelector(ROW("character", charId))?.querySelector('a[href*="/characters/"]')?.getAttribute("href");
  return href?.split(/[?#]/)[0] || `/characters/${charId}`;
}

/** The campaign's game system ("dnd-2024"), from the tracker's base URL or the page's. */
export const gameSystem = (): string | null =>
  /\/games\/([^/]+)/.exec(location.pathname)?.[1] ??
  /\/games\/([^/]+)/.exec(document.querySelector<HTMLElement>(".combat-tracking")?.dataset.baseUrl ?? "")?.[1] ??
  null;
