/*
 * Nivel20 adapter — the board's context menu: Nivel20 has none, so it's
 * ours. A right click (or a long press on touch screens) on the board that
 * didn't drag opens it, with the items of the features that apply there.
 *
 * Where it was opened comes from the extensions API: board.tokenAt (the
 * visible token under the pointer, or none: the map), board.screenToWorld
 * (the point on the board), tokens.selected and camera.get.
 *
 * Nivel20 uses: its board's canvas (#application-canvas), its right button
 * (it turns the camera when dragged: a press that moves isn't a click) and
 * the body's darkmode--activated (the menu's colors).
 */
import type { ContextMenuEntrySpec } from "../../sdk/adapter.ts";
import type {
  ContextMenuAnswer,
  ContextMenuClickEvent,
  ContextMenuContext,
  ContextMenuItem,
  ContextMenuSpec,
  Off,
} from "../../sdk/types.ts";
import { iconSvg } from "../../sdk/icons.ts";
import { camera } from "./camera.ts";
import { extensions, openSession } from "./extensions.ts";

type Spec = ContextMenuSpec | ContextMenuEntrySpec;
type Entry = { spec: Spec; onClick: (click: ContextMenuClickEvent) => void };
type Item = ContextMenuItem & { checked?: boolean };

/** A press that moves more than this (CSS px) is a drag, not a click. */
const CLICK_MAX_MOVE = 4;
const LONG_PRESS_MS = 500;
const LONG_PRESS_MAX_MOVE = 10;
/** How long the menu waits for the features' answers (ms). */
const RESOLVE_WAIT = 300;
/** How long the pointer rests on an item before its submenu replaces the open one (ms). */
const HOVER_SWITCH = 150;

const entries = new Map<string, Entry>();
let menu: HTMLElement | null = null;
let installed: (() => void) | null = null;
/** Counts the menus being opened: only the last one shows. */
let opening = 0;
/** What the open menu's panels undo when it closes. */
let cleanups: (() => void)[] = [];

const CSS_TEXT = `
.n21-ctx { --bg: rgba(252,252,251,.98); --border: rgba(0,0,0,.14); --fg: #1f2023; --hover: rgba(0,0,0,.07); --muted: rgba(0,0,0,.45);
  position: fixed; z-index: 12000; min-width: 170px; padding: 6px; border-radius: 8px; border: 1px solid var(--border);
  background: var(--bg); color: var(--fg); box-shadow: 0 8px 24px rgba(0,0,0,.35); font: 14px/1.25 "Open Sans", system-ui, sans-serif; }
body.darkmode--activated .n21-ctx { --bg: rgba(16,16,18,.96); --border: rgba(255,255,255,.15); --fg: #ecebe8; --hover: rgba(255,255,255,.1); --muted: rgba(255,255,255,.45); }
.n21-ctx-wrap { position: relative; }
.n21-ctx-item { display: flex; align-items: center; gap: 8px; width: 100%; text-align: left; background: transparent; border: 0;
  padding: 8px 10px; border-radius: 6px; color: inherit; font: inherit; cursor: pointer; white-space: nowrap; }
.n21-ctx-item:hover, .n21-ctx-item:focus-visible { background: var(--hover); outline: none; }
.n21-ctx-item[aria-disabled="true"] { color: var(--muted); cursor: default; background: transparent; }
.n21-ctx-check { display: none; width: 1em; flex: none; text-align: center; }
.n21-ctx-checks > .n21-ctx-item > .n21-ctx-check { display: block; }
.n21-ctx-label { flex: 1; }
.n21-ctx-figure { flex: none; width: 16px; height: 16px; opacity: .85; }
.n21-ctx-img { width: 22px; height: 22px; margin: -3px 0; border-radius: 50%; object-fit: cover; opacity: 1; }
.n21-ctx-initial { display: flex; align-items: center; justify-content: center; background: var(--hover); font-size: 12px; font-weight: 600; }
.n21-ctx-caret { flex: none; font-weight: bold; }
.n21-ctx .n21-ctx-sub { display: none; position: absolute; left: 100%; top: -7px; margin-left: 4px; max-height: 60vh; overflow-y: auto; }
.n21-ctx .n21-ctx-sub.n21-ctx-left { left: auto; right: 100%; margin: 0 4px 0 0; }
.n21-ctx .n21-ctx-sub.n21-ctx-up { top: auto; bottom: -7px; }
.n21-ctx-wrap.n21-ctx-open > .n21-ctx-sub { display: block; }
.n21-ctx-wrap.n21-ctx-open > .n21-ctx-item { background: var(--hover); }
.n21-ctx .n21-ctx-sub.n21-ctx-panel { padding: 0; max-height: none; overflow: visible; }
`;

const boardCanvas = () => document.getElementById("application-canvas");

/** Closes the menu, and any still being opened. */
function close() {
  opening++;
  menu?.remove();
  menu = null;
  const done = cleanups;
  cleanups = [];
  for (const cleanup of done) cleanup();
}

function button(
  label: string,
  options: { checked?: boolean; submenu?: boolean; disabled?: boolean; icon?: string; image?: string | null } = {},
) {
  const el = document.createElement("button");
  el.type = "button";
  el.className = "n21-ctx-item";
  el.setAttribute("role", "menuitem");
  const check = document.createElement("span");
  check.className = "n21-ctx-check";
  check.textContent = options.checked ? "✓" : "";
  const text = document.createElement("span");
  text.className = "n21-ctx-label";
  text.textContent = label;
  el.append(check);
  // Its figure: a picture, an initial (someone without one) or an icon.
  if (options.image) {
    const img = document.createElement("img");
    img.className = "n21-ctx-figure n21-ctx-img";
    img.alt = "";
    img.src = options.image;
    el.append(img);
  } else if (options.image === null) {
    const initial = document.createElement("span");
    initial.className = "n21-ctx-figure n21-ctx-img n21-ctx-initial";
    initial.textContent = label.trim().charAt(0).toUpperCase();
    el.append(initial);
  } else if (options.icon) {
    const svg = iconSvg(options.icon, 16);
    svg.classList.add("n21-ctx-figure");
    el.append(svg);
  }
  el.append(text);
  if (options.submenu) {
    const caret = document.createElement("span");
    caret.className = "n21-ctx-caret";
    caret.textContent = "›";
    el.append(caret);
    el.setAttribute("aria-haspopup", "menu");
  }
  if (options.disabled) el.setAttribute("aria-disabled", "true");
  return el;
}

/** Keeps a submenu on screen: to the left or upwards when it doesn't fit. */
function place(sub: HTMLElement) {
  sub.classList.remove("n21-ctx-left", "n21-ctx-up");
  const rect = sub.getBoundingClientRect();
  if (rect.right > innerWidth - 4) sub.classList.add("n21-ctx-left");
  if (rect.bottom > innerHeight - 4) sub.classList.add("n21-ctx-up");
}

/** What each feature shows here (null: nothing), in order. */
async function resolveAll(context: ContextMenuContext): Promise<{ entry: Entry; items: Item[] | null }[]> {
  const isGM = openSession()?.context().player.isGameMaster ?? false;
  const fits = [...entries.values()].filter(({ spec }) => {
    if (spec.gmOnly && !isGM) return false;
    if (spec.showOn === "token" && !context.tokenId) return false;
    if (spec.showOn === "map" && context.tokenId) return false;
    if ("singleSelectionOnly" in spec && spec.singleSelectionOnly && context.selection.length > 1) return false;
    return true;
  });
  const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), RESOLVE_WAIT));
  const answers = await Promise.all(
    fits.map(async (entry): Promise<{ entry: Entry; items: Item[] | null } | null> => {
      const { spec } = entry;
      if (!("resolve" in spec)) return { entry, items: spec.items?.length ? spec.items : null };
      let answer: ContextMenuAnswer | null = null;
      try {
        answer = await Promise.race([Promise.resolve(spec.resolve(context)), timeout]);
      } catch {
        return null;
      }
      if (!answer || answer.visible === false) return null;
      return { entry, items: spec.panel || spec.hasItems || answer.items ? (answer.items ?? []) : null };
    }),
  );
  return answers.filter((a) => a !== null).sort((a, b) => (a.entry.spec.order ?? 500) - (b.entry.spec.order ?? 500));
}

async function openAt(clientX: number, clientY: number): Promise<boolean> {
  const attempt = ++opening;
  const canvas = boardCanvas();
  if (!canvas || !entries.size) return false;
  const sdk = await extensions();
  const rect = canvas.getBoundingClientRect();
  const screen = { x: clientX - rect.left, y: clientY - rect.top };
  const world = sdk.board.screenToWorld(screen);
  const context: ContextMenuContext = {
    tokenId: sdk.capabilities()["board.picking"] ? sdk.board.tokenAt(screen) : null,
    point: world ? { x: world.x, z: world.z } : null,
    selection: sdk.tokens.selected().map((t) => t.id),
    camera: await camera.get().catch(() => null),
  };
  const shown = await resolveAll(context);
  // Only the last one opened shows (two right clicks in a row: the menu is built asynchronously).
  if (attempt !== opening) return false;
  close();
  if (!shown.length) return false;

  const root = document.createElement("div");
  root.className = "n21-ctx";
  root.setAttribute("role", "menu");
  const click = (entry: Entry, itemId: string | null) => {
    close();
    entry.onClick({ id: entry.spec.id, itemId, point: context.point, tokenId: context.tokenId, selection: context.selection });
  };
  // One submenu open at a time. Hovering an item switches to it after a moment, so crossing another
  // item on the way to an open submenu doesn't switch; leaving the items keeps the open one.
  let switching: number | null = null;
  const openOnly = (wrap: HTMLElement | null) => {
    if (switching !== null) clearTimeout(switching);
    switching = null;
    for (const other of root.querySelectorAll(".n21-ctx-open")) if (other !== wrap) other.classList.remove("n21-ctx-open");
    const sub = wrap?.querySelector<HTMLElement>(":scope > .n21-ctx-sub");
    if (!wrap || !sub) return;
    wrap.classList.add("n21-ctx-open");
    place(sub);
  };
  for (const { entry, items } of shown) {
    const wrap = document.createElement("div");
    wrap.className = "n21-ctx-wrap";
    const top = button(entry.spec.label, { submenu: items !== null, icon: entry.spec.icon });
    wrap.append(top);
    top.addEventListener("mouseenter", () => {
      if (wrap.classList.contains("n21-ctx-open")) return;
      if (switching !== null) clearTimeout(switching);
      switching = window.setTimeout(() => openOnly(wrap), HOVER_SWITCH);
    });
    top.addEventListener("mouseleave", () => {
      if (switching !== null) clearTimeout(switching);
      switching = null;
    });
    if (items === null) {
      top.addEventListener("click", () => click(entry, null));
    } else if ("panel" in entry.spec && entry.spec.panel) {
      // The feature's own submenu.
      const sub = document.createElement("div");
      sub.className = "n21-ctx n21-ctx-sub n21-ctx-panel";
      const host = document.createElement("div");
      sub.append(host);
      // What's typed in it isn't for Nivel20's shortcuts.
      for (const type of ["keydown", "keyup", "keypress"]) sub.addEventListener(type, (e) => e.stopPropagation());
      wrap.append(sub);
      const cleanup = entry.spec.panel(host, context, close);
      if (cleanup) cleanups.push(cleanup);
      top.addEventListener("click", () => openOnly(wrap));
    } else {
      const sub = document.createElement("div");
      // The ✓ column, only in a list where something is checked.
      sub.className = items.some((i) => i.checked) ? "n21-ctx n21-ctx-sub n21-ctx-checks" : "n21-ctx n21-ctx-sub";
      sub.setAttribute("role", "menu");
      if (!items.length) sub.append(button("Nada para elegir", { disabled: true }));
      for (const item of items) {
        const el = button(item.label, { checked: !!item.checked, icon: item.icon, image: item.image });
        el.addEventListener("click", () => click(entry, item.id));
        sub.append(el);
      }
      wrap.append(sub);
      // A click (a tap: touch has no hover) opens it right away.
      top.addEventListener("click", () => openOnly(wrap));
    }
    root.append(wrap);
  }
  document.body.append(root);
  const box = root.getBoundingClientRect();
  root.style.left = `${Math.max(4, Math.min(clientX, innerWidth - box.width - 4))}px`;
  root.style.top = `${Math.max(4, Math.min(clientY, innerHeight - box.height - 4))}px`;
  menu = root;
  return true;
}

function install(): () => void {
  const style = document.createElement("style");
  style.textContent = CSS_TEXT;
  document.head.append(style);

  let press: { x: number; y: number; button: number; timer: number | null; id: number } | null = null;
  const onCanvas = (e: Event) => e.target === boardCanvas();

  const down = (e: PointerEvent) => {
    if (menu && !menu.contains(e.target as Node)) close();
    if (!onCanvas(e)) return;
    press = { x: e.clientX, y: e.clientY, button: e.button, timer: null, id: e.pointerId };
    if (e.pointerType === "touch" && e.isPrimary) {
      const { clientX, clientY } = e;
      press.timer = window.setTimeout(() => {
        if (press) press.timer = null;
        void openAt(clientX, clientY);
      }, LONG_PRESS_MS);
    }
  };
  const move = (e: PointerEvent) => {
    if (!press || e.pointerId !== press.id) return;
    const moved = Math.hypot(e.clientX - press.x, e.clientY - press.y);
    if (press.timer !== null && moved > LONG_PRESS_MAX_MOVE) {
      clearTimeout(press.timer);
      press = null;
    }
  };
  const up = (e: PointerEvent) => {
    const was = press;
    press = null;
    if (!was || e.pointerId !== was.id) return;
    if (was.timer !== null) clearTimeout(was.timer);
    if (e.button !== 2 || was.button !== 2) return;
    if (Math.hypot(e.clientX - was.x, e.clientY - was.y) > CLICK_MAX_MOVE) return;
    void openAt(e.clientX, e.clientY);
  };
  // The browser's own menu never shows over the board.
  const contextmenu = (e: Event) => {
    if (onCanvas(e)) e.preventDefault();
  };
  const key = (e: KeyboardEvent) => {
    if (e.key === "Escape") close();
  };
  const wheel = (e: Event) => {
    if (onCanvas(e)) close();
  };
  const listeners: [Window | Document, string, EventListener, boolean][] = [
    [document, "pointerdown", down as EventListener, true],
    [document, "pointermove", move as EventListener, true],
    [document, "pointerup", up as EventListener, true],
    [document, "pointercancel", (() => (press = null)) as EventListener, true],
    [document, "contextmenu", contextmenu, true],
    [document, "keydown", key as EventListener, true],
    [document, "wheel", wheel, true],
    [window, "blur", close, false],
    [window, "resize", close, false],
  ];
  for (const [target, type, fn, capture] of listeners) target.addEventListener(type, fn, capture);
  return () => {
    for (const [target, type, fn, capture] of listeners) target.removeEventListener(type, fn, capture);
    if (press?.timer) clearTimeout(press.timer);
    close();
    style.remove();
  };
}

/** A feature's entry in the board's context menu. */
export function addContextMenu(spec: Spec, onClick: (click: ContextMenuClickEvent) => void): Off {
  entries.set(spec.id, { spec, onClick });
  installed ??= install();
  return () => {
    entries.delete(spec.id);
    close();
    if (!entries.size) {
      installed?.();
      installed = null;
    }
  };
}
