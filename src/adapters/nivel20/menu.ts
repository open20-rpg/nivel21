/*
 * Nivel20 adapter — the toolkit's menu: a "Nivel21" tab in the board's
 * toolbar, built like Nivel20's own tabs so it behaves like them.
 *
 * - Its classes (hud-tab, hud-icon, hud-label, hud-caret) give it Nivel20's
 *   look, and the icon-only mode of narrow layouts (Nivel20's CSS).
 * - Nivel20 handles clicks on any .hud-tab of its rail: it opens its own
 *   popover (#hud-options) under the tab and closes it on a pick, Escape
 *   or a click outside. The items live in a section of that popover, shown
 *   while our tab (or "Más", with our tab folded) is the open one.
 * - Nivel20 folds its tabs into "Más" when they don't fit, but only the
 *   ones it knows: ours folds by the same rule (data-folded) after it.
 *
 * Nivel20 uses: #tabletop-toolbar, .hud-rail, .hud-tab[data-folded],
 * .hud-more, .hud-presence, .hud-popover and its section[data-options].
 */
import type { MenuSpec, Off } from "../../sdk/types.ts";
import { iconSvg } from "../../sdk/icons.ts";
import icon from "./nivel21-icon.png";

type Item = MenuSpec & { onClick: () => void };

const items = new Map<string, Item>();
let tab: HTMLButtonElement | null = null;
let section: HTMLElement | null = null;
let observers: { disconnect(): void }[] = [];

function createTab(): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "hud-tab";
  button.dataset.section = "nivel21";
  button.setAttribute("aria-label", "Nivel21");
  button.setAttribute("aria-controls", "hud-options");
  button.setAttribute("aria-expanded", "false");
  const image = document.createElement("i");
  image.className = "hud-icon";
  image.setAttribute("aria-hidden", "");
  image.style.cssText = `display:inline-block;width:18px;height:18px;background:url("${icon}") center/contain no-repeat`;
  const label = document.createElement("span");
  label.className = "hud-label";
  label.textContent = "Nivel21";
  const caret = document.createElement("i");
  caret.className = "fa fa-caret-down hud-caret";
  caret.setAttribute("aria-hidden", "");
  button.append(image, label, caret);
  return button;
}

function createSection(): HTMLElement {
  const el = document.createElement("section");
  el.dataset.options = "nivel21";
  el.setAttribute("aria-labelledby", "hud-heading-nivel21");
  el.hidden = true;
  return el;
}

/** The items, like the buttons of Nivel20's own sections. */
function renderItems() {
  if (!section) return;
  const heading = document.createElement("h6");
  heading.id = "hud-heading-nivel21";
  heading.textContent = "Nivel21";
  const buttons = [...items.values()]
    .sort((a, b) => (a.order ?? 500) - (b.order ?? 500))
    .map((item) => {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.menuId = `nivel21-${item.id}`;
      // Where Nivel20 puts its icon font's <i>: the toolkit's icon, its size.
      const i = document.createElement("i");
      i.setAttribute("aria-hidden", "true");
      i.style.cssText = "display:inline-flex;align-items:center;justify-content:center";
      const svg = iconSvg(item.icon, "1em");
      i.append(svg);
      const span = document.createElement("span");
      span.textContent = item.title;
      button.append(i, span);
      // A toggle, as Nivel20's own ("Modo oscuro"): aria-pressed.
      if (item.toggle) button.setAttribute("aria-pressed", String(!!item.active));
      button.addEventListener("click", () => item.onClick());
      return button;
    });
  section.replaceChildren(heading, ...buttons);
}

const width = (el: Element | null) => el?.getBoundingClientRect().width ?? 0;

function setAttr(el: Element, name: string, on: boolean) {
  if (el.hasAttribute(name) !== on) el.toggleAttribute(name, on);
}

/** Our tab in place, folded when it doesn't fit (Nivel20's rule), and our section shown when it's the open one. */
function update() {
  const toolbar = document.getElementById("tabletop-toolbar");
  const hud = toolbar?.closest(".tabletop-hud");
  const rail = toolbar?.querySelector(".hud-rail");
  const popover = toolbar?.querySelector(".hud-popover");
  const more = rail?.querySelector(".hud-more");
  if (!toolbar || !hud || !rail || !popover || !more || !tab || !section) return;
  if (!tab.isConnected) rail.insertBefore(tab, more);
  if (!section.isConnected) popover.append(section);

  const theirs = [...rail.querySelectorAll(".hud-tab:not(.hud-more):not(.hud-presence)")].filter((t) => t !== tab);
  const theyFold = theirs.some((t) => t.hasAttribute("data-folded"));
  const used = theirs.filter((t) => !t.hasAttribute("data-folded")).reduce((sum, t) => sum + width(t), 0);
  const available = hud.clientWidth - 2 - width(rail.querySelector(".hud-presence"));
  const fold = used + width(tab) + (theyFold ? width(more) : 0) > available;
  if (fold && tab.getAttribute("aria-expanded") === "true") tab.click(); // closes its popover, as Nivel20 does
  setAttr(tab, "data-folded", fold);
  setAttr(more, "data-folded", !fold && !theyFold);

  const open = tab.getAttribute("aria-expanded") === "true" || (fold && more.getAttribute("aria-expanded") === "true");
  if (section.hidden === open) section.hidden = !open;
}

function install() {
  tab = createTab();
  section = createSection();
  renderItems();
  const hud = document.querySelector(".tabletop-hud");
  if (!hud) return;
  const mutations = new MutationObserver(update);
  mutations.observe(hud, { subtree: true, childList: true, attributes: true, attributeFilter: ["data-folded", "aria-expanded"] });
  const resize = new ResizeObserver(update);
  resize.observe(hud);
  observers = [mutations, resize];
  update();
}

function uninstall() {
  for (const observer of observers) observer.disconnect();
  observers = [];
  tab?.remove();
  section?.remove();
  tab = section = null;
  const more = document.querySelector("#tabletop-toolbar .hud-more");
  const theyFold = !!document.querySelector("#tabletop-toolbar .hud-tab[data-folded]:not(.hud-more)");
  if (more) setAttr(more, "data-folded", !theyFold);
}

/** A toggle item on or off. */
export function setMenuActive(id: string, active: boolean): void {
  const item = items.get(id);
  if (!item || !item.toggle) return;
  item.active = active;
  section?.querySelector(`[data-menu-id="nivel21-${CSS.escape(id)}"]`)?.setAttribute("aria-pressed", String(active));
}

/** An item of the "Nivel21" menu (only on the board, where Nivel20 has its toolbar). */
export function addMenuItem(spec: MenuSpec, onClick: () => void): Off {
  if (!document.getElementById("tabletop-toolbar")) return () => {};
  items.set(spec.id, { ...spec, onClick });
  if (!tab) install();
  else renderItems();
  return () => {
    items.delete(spec.id);
    if (items.size) renderItems();
    else uninstall();
  };
}
