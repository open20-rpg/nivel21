/*
 * Nivel20 adapter — the combat tracker ("Registro de combate"): its rows
 * as the page shows them to this user. A row this user doesn't see isn't
 * in the page, so nothing hidden can come out of here.
 *
 * Nivel20 uses: #tracking-rows .character-row[data-row-type][data-row-id]
 * (name, subtitle, portrait, sheet link, CA, initiative) and each row's
 * .progress.health-bar with its jQuery data (HP, status, resources).
 */
import type { Actor, CharacterEntry, CharacterRef } from "../../sdk/types.ts";
import { entryOf } from "./formats.ts";
import { dataOf } from "./globals.ts";

const ROW = (type: string, id: string) =>
  `#tracking-rows .character-row[data-row-type="${CSS.escape(type)}"][data-row-id="${CSS.escape(id)}"]`;
const BARS = (type: string, id: string) =>
  `#tracking-rows .progress.health-bar[data-row-type="${CSS.escape(type)}"][data-row-id="${CSS.escape(id)}"]`;

const text = (el: Element | null | undefined) => el?.textContent?.trim() ?? "";

/**
 * Which creature of its row a health bar is: Nivel20's own id for it, which
 * stays when others of the group come or go (its position if it has none).
 */
const indexOf = (bar: Element, position: number) => Number(dataOf(bar, "rowIndex") ?? position) || 0;

/** The tracker's entry for ref, or null if this user doesn't see it. Index 0: the first of its row. */
export function trackerEntry(ref: CharacterRef): CharacterEntry | null {
  const row = document.querySelector(ROW(ref.type, ref.id));
  const bars = [...document.querySelectorAll(BARS(ref.type, ref.id))];
  // Creature groups ("3 x Espía") have a health bar per creature.
  const bar = bars.find((b, i) => indexOf(b, i) === ref.index) ?? (ref.index === 0 ? bars[0] : undefined);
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
    index: indexOf(bar, bars.indexOf(bar)),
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

/** Every entry the user sees, in the tracker's order (a creature group: one per creature). */
export function trackerEntries(): CharacterEntry[] {
  const refs = [...document.querySelectorAll<HTMLElement>("#tracking-rows .character-row[data-row-type][data-row-id]")]
    .map((row) => ({ type: row.dataset.rowType, id: row.dataset.rowId }))
    .filter((r): r is Actor => (r.type === "character" || r.type === "creature") && !!r.id);
  return refs.flatMap(({ type, id }) => {
    const bars = [...document.querySelectorAll(BARS(type, id))];
    return bars.map((bar, i) => trackerEntry({ type, id, index: indexOf(bar, i) })).filter((e) => e !== null);
  });
}

/** fn() when the tracker changes (HP, rows), at most once per frame; also when Nivel20 draws it again. */
export function onTrackerChange(fn: () => void): () => void {
  let queued = 0;
  const changed = () => {
    queued ||= requestAnimationFrame(() => {
      queued = 0;
      fn();
    });
  };
  const observer = new MutationObserver(changed);
  let target: Element | null = null;
  const watch = () => {
    const now = document.querySelector("#tracking-rows");
    if (now === target) return;
    observer.disconnect();
    target = now;
    if (now) observer.observe(now, { subtree: true, childList: true, attributes: true, characterData: true });
    changed();
  };
  watch();
  const timer = setInterval(watch, 1000);
  return () => {
    clearInterval(timer);
    cancelAnimationFrame(queued);
    observer.disconnect();
  };
}

/** Selects its row (as a click on it does), unless it's already the selected one. */
export function selectRow(ref: CharacterRef): void {
  const row = document.querySelector<HTMLElement>(ROW(ref.type, ref.id));
  if (row && !row.classList.contains("selected")) row.click();
}

/** Where a character's sheet is (the tracker's link, or its plain path). */
export function sheetPath(charId: string): string {
  const href = document.querySelector(ROW("character", charId))?.querySelector('a[href*="/characters/"]')?.getAttribute("href");
  return href?.split(/[?#]/)[0] || `/characters/${charId}`;
}

/** The campaign's id ("140706"), from the tracker's base URL (/games/<system>/campaigns/140706-<slug>). */
export const campaignId = (): string | null =>
  /\/campaigns\/(\d+)/.exec(document.querySelector<HTMLElement>(".combat-tracking")?.dataset.baseUrl ?? "")?.[1] ??
  /\/campaigns\/(\d+)/.exec(location.pathname)?.[1] ??
  null;

/** The campaign's game system ("dnd-2024"), from the tracker's base URL or the page's. */
export const gameSystem = (): string | null =>
  /\/games\/([^/]+)/.exec(location.pathname)?.[1] ??
  /\/games\/([^/]+)/.exec(document.querySelector<HTMLElement>(".combat-tracking")?.dataset.baseUrl ?? "")?.[1] ??
  null;
