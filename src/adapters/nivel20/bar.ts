/*
 * Nivel20 adapter — the action bar. Nivel20 draws every bar (the board's
 * and the sheets') with window.createBar(element, items, loading): while a
 * feature uses the bar, that call is wrapped so its items go through the
 * SDK's builder (Nivel20's items → BarItem → the features → back) and
 * Nivel20 draws the result with its own bar: its folders, search and tabs
 * (a "spells" item shows its Conjuros tab).
 *
 * Each tile is marked (setStates: a badge, dimmed; a folder shown as a
 * plain tile) from the item Nivel20 keeps in its button's jQuery data.
 * Nivel20 draws the tiles again on its own (a tab, a folder, the search):
 * each bar is watched to mark them again, only while there's something
 * to mark.
 *
 * An item with a tab of its own gets a category of the toolkit's, and its
 * tab a button next to Nivel20's (placeTabs).
 *
 * Nivel20 uses: window.createBar (wrapped), the bar's data-actor-key,
 * its tab buttons ([data-action-filter], the bar's dock-state),
 * .fixed-actionbar (the board's bar), its tiles (.action-bar-element >
 * .action-bar-button, with the item in data("element")) and their
 * .action-bar-indicator (the folder mark).
 */
import type { VttAdapter } from "../../sdk/adapter.ts";
import { report } from "../../sdk/errors.ts";
import { notYet, page, patch as viaPatch } from "../../sdk/implementation.ts";
import { richTextHtml, richTextNodes } from "../../sdk/richtext.ts";
import { tracer } from "../../sdk/trace.ts";
import type { Actor, BarItem, BarItemState } from "../../sdk/types.ts";
import { actorOfKey, barMemo, itemFromNative, itemToNative, TAB_PREFIX, type NativeBarItem } from "./formats.ts";
import { dataOf, nivel20, patch, type JQ } from "./globals.ts";

type Builder = (items: BarItem[], actor: Actor | null, context: "board" | "panel") => BarItem[];

let build: Builder | null = null;
/** Each bar's last createBar call from Nivel20 (its own items): rerender draws them again. */
const lastCalls = new Map<Element, { element: JQ; items: NativeBarItem[]; rest: unknown[] }>();

/** Nivel20's items through the builder; if it fails, Nivel20's own (the bar never breaks). */
function rebuild(el: Element, items: NativeBarItem[]): NativeBarItem[] {
  if (!build) return items;
  const bar = el.closest(".action-bar");
  const actor = actorOfKey(bar?.getAttribute("data-actor-key"));
  const context = bar?.closest(".fixed-actionbar") ? "board" : "panel";
  try {
    const memo = barMemo();
    const generic = items.map((i) => itemFromNative(i, memo, location.origin)).filter((i): i is BarItem => i !== null);
    return build(generic, actor, context)
      .map((i) => itemToNative(i, memo, richTextHtml))
      .filter((i): i is NativeBarItem => i !== null);
  } catch (error) {
    report("adapter bar.build", error);
    return items;
  }
}

/* ------------------------------ marks ------------------------------ */

let states = new Map<string, BarItemState>();
const watched = new Map<Element, MutationObserver>();

const CSS_TEXT = `
.n21-bar-plain .action-bar-indicator { display: none; }
.n21-bar-dimmed .action-bar-button { filter: grayscale(1); opacity: 0.6; }
.n21-bar-badge {
  position: absolute; top: 3px; right: 3px; z-index: 3; display: flex; align-items: center; justify-content: center;
  min-width: 16px; height: 16px; padding: 0 3px; box-sizing: border-box; border-radius: 0 0 0 3px;
  background: rgba(0, 0, 0, 0.6); color: #f2f0ea; text-shadow: none; pointer-events: none;
  font: 700 12px/1 Georgia, "Times New Roman", serif;
}
/* Georgia's numerals sit high in their line: a pixel down centers them. */
.n21-bar-badge { padding-top: 1px; }
.n21-bar-badge:has(svg) { padding: 0; }
.n21-bar-badge svg { width: 9px; height: 9px; stroke-width: 3; }`;

function addCss() {
  if (document.getElementById("n21-bar-css")) return;
  const style = document.createElement("style");
  style.id = "n21-bar-css";
  style.textContent = CSS_TEXT;
  document.head.append(style);
}

/** Marks a bar's tiles; writes only what changed (the observer sees every write). */
function mark(root: ParentNode) {
  for (const tile of root.querySelectorAll<HTMLElement>(".action-bar-element")) {
    const button = tile.querySelector(".action-bar-button");
    const item = (button ? dataOf(button, "element") : null) as NativeBarItem | null;
    if (tile.classList.contains("n21-bar-plain") !== !!item?.o20_plain) tile.classList.toggle("n21-bar-plain", !!item?.o20_plain);
    const state = item?.o20_key ? states.get(item.o20_key) : undefined;
    if (tile.classList.contains("n21-bar-dimmed") !== !!state?.dimmed) tile.classList.toggle("n21-bar-dimmed", !!state?.dimmed);
    let badge = tile.querySelector(".n21-bar-badge");
    if (state?.badge && button) {
      if (!badge) {
        badge = document.createElement("span");
        badge.className = "n21-bar-badge";
        button.append(badge);
      }
      // Rich text (":square:" is an icon): drawn again only when it changes.
      if (badge.getAttribute("data-o20-badge") !== state.badge) {
        badge.setAttribute("data-o20-badge", state.badge);
        badge.replaceChildren(richTextNodes(state.badge));
      }
    } else badge?.remove();
  }
}

/** Marks every bar Nivel20 drew, and watches them while there's something to mark. */
function markAll() {
  const wanted = !!build || states.size > 0;
  if (wanted) addCss();
  for (const [bar, observer] of watched)
    if (!wanted || !bar.isConnected) {
      observer.disconnect();
      watched.delete(bar);
    }
  for (const el of lastCalls.keys()) {
    const bar = el.closest(".action-bar") ?? el;
    if (!bar.isConnected) continue;
    mark(bar);
    if (!wanted || watched.has(bar)) continue;
    const observer = new MutationObserver(() => {
      try {
        mark(bar);
      } catch (error) {
        report("adapter bar.marks", error);
      }
    });
    observer.observe(bar, { childList: true, subtree: true });
    watched.set(bar, observer);
  }
}

/* ------------------------------ tabs ------------------------------ */

/**
 * The toolkit's tabs in a bar, after the tab of the section they follow:
 * buttons like Nivel20's ([data-action-filter] with their category), which
 * Nivel20 already handles (it filters by category, highlights the chosen
 * one and hides the empty ones). Placed again on every createBar.
 */
function placeTabs(el: Element, items: NativeBarItem[]) {
  const bar = el.closest(".action-bar") ?? el;
  for (const old of bar.querySelectorAll("li[data-o20-tab]")) old.remove();
  const tabs = new Map<string, { label: string; after: string }>();
  for (const item of items)
    if (typeof item.category === "string" && item.category.startsWith(TAB_PREFIX) && item.o20_tab && !tabs.has(item.category))
      tabs.set(item.category, { label: item.o20_tab, after: item.o20_tab_after ?? "" });
  if (!tabs.size) return;
  const lastOf = (after: string) =>
    (after && bar.querySelector(`[data-action-filter="${CSS.escape(after)}"]`)?.closest("li")) ||
    bar.querySelector(".responsive-visible-actions > li:last-child");
  const state = [bar, ...bar.querySelectorAll("*")].map((e) => dataOf(e, "dock-state") as { filter?: string } | undefined).find(Boolean);
  const placed = new Map<string, Element>();
  for (const [category, { label, after }] of tabs) {
    const anchor = placed.get(after) ?? lastOf(after);
    if (!anchor) return;
    const model = anchor.querySelector("button");
    const active = state?.filter === category;
    const button = document.createElement("button");
    button.type = "button";
    button.className = (model?.className ?? "").replace(/\bactive\b/, "").trim();
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
    button.dataset.actionFilter = category;
    button.textContent = label;
    const li = document.createElement("li");
    li.className = "list-inline-item";
    li.dataset.o20Tab = "";
    li.append(button);
    anchor.after(li);
    placed.set(after, li);
  }
}

/* ------------------------------ clicks ------------------------------ */

const actionListeners = new Set<(item: BarItem, actor: Actor | null) => void>();

/** A click on any bar's tile: the item it shows (Nivel20's data("element")) and whose bar it is. */
function onTileClick(event: MouseEvent) {
  const tile = (event.target as Element | null)?.closest?.(".action-bar .action-bar-element");
  const button = tile?.querySelector(".action-bar-button");
  if (!tile || !button) return;
  const item = itemFromNative(dataOf(button, "element"), null, location.origin);
  if (!item) return;
  const actor = actorOfKey(tile.closest(".action-bar")?.getAttribute("data-actor-key"));
  for (const listener of [...actionListeners]) listener(item, actor);
}

function safeTileClick(event: MouseEvent) {
  try {
    onTileClick(event);
  } catch (error) {
    report("adapter bar.onAction", error);
  }
}

/* ------------------------------ createBar ------------------------------ */

function install() {
  patch(
    "createBar",
    (original) =>
      function (this: unknown, element: JQ, items: unknown, ...rest: unknown[]) {
        const el = element?.[0];
        if (!el) return original.call(this, element, items, ...rest);
        // What the toolkit added before is never Nivel20's (it may hand it back).
        const own = (Array.isArray(items) ? items : []).filter((i: NativeBarItem) => !i?.o20) as NativeBarItem[];
        lastCalls.set(el, { element, items: own, rest });
        const shown = rebuild(el, own);
        tracer.vtt("createBar", [el.closest(".action-bar")?.getAttribute("data-actor-key") ?? null, `${shown.length} ítems`], null);
        const result = original.call(this, element, shown, ...rest);
        try {
          placeTabs(el, shown);
        } catch (error) {
          report("adapter bar.tabs", error);
        }
        markAll();
        return result;
      },
  );
}

function rerender() {
  const createBar = nivel20().createBar;
  if (!createBar) return;
  for (const [el, call] of lastCalls) {
    if (!el.isConnected) lastCalls.delete(el);
    else createBar(call.element, call.items, ...call.rest);
  }
}

export const bar: VttAdapter["bar"] = {
  setBuilder: viaPatch(
    [
      "window.createBar (envuelta): los ítems de cada barra pasan por el SDK",
      "data-actor-key de la barra",
      "pestañas propias: botones [data-action-filter] junto a los de Nivel20, con la categoría de sus ítems",
    ],
    (fn: Builder | null) => {
      build = fn;
      if (fn) install();
      rerender();
      markAll();
    },
  ),
  rerender: viaPatch(["window.createBar con los últimos ítems de Nivel20"], rerender),
  current: page(["data-actor-key de .fixed-actionbar .action-bar"], async () =>
    actorOfKey(document.querySelector(".fixed-actionbar .action-bar")?.getAttribute("data-actor-key")),
  ),
  execute: notYet("bar.execute"),
  onAction: page(['clics en .action-bar-element: el ítem en data("element") del botón (jQuery)', "data-actor-key de la barra"], (fn) => {
    // Capture: Nivel20 handles the click on the tile itself.
    if (!actionListeners.size) document.addEventListener("click", safeTileClick, true);
    actionListeners.add(fn);
    return () => {
      actionListeners.delete(fn);
      if (!actionListeners.size) document.removeEventListener("click", safeTileClick, true);
    };
  }),
  setStates: page(
    ['data("element") del botón de cada casilla (jQuery)', "el DOM de las casillas: .action-bar-element, .action-bar-indicator"],
    (map) => {
      states = new Map(map);
      markAll();
    },
  ),
  setNested: notYet("bar.setNested"),
  mount: notYet("bar.mount"),
  editor: {
    available: notYet("bar.editor.available"),
    load: notYet("bar.editor.load"),
    write: notYet("bar.editor.write"),
    pickIcon: notYet("bar.editor.pickIcon"),
    mount: notYet("bar.editor.mount"),
  },
};
