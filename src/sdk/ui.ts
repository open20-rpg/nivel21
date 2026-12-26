/*
 * The SDK's own UI, the same on every VTT: themed Shadow DOM roots, dialogs,
 * floating windows (panels), short notices and a rich text editor.
 *
 * Every root shares one stylesheet: the UI kit (kit.css) plus the VTT's
 * theme (adapter.themeCss(), scoped to :host), and data-theme="dark|light"
 * on its host. The page's styles never reach inside, ours never leak out.
 */
import { h } from "./dom.ts";
import { iconSvg } from "./icons.ts";
import kit from "./kit.css";
import { richTextNodes, richTextOf } from "./richtext.ts";
import type { DialogOptions, RichTextEditor, RichTextEditorOptions, Off, Panel, PanelOptions, PromptOptions } from "./types.ts";

/* -------------------------------- theme -------------------------------- */

/** A page's stylesheet → one for a shadow root: :root, html/body and .o20-page are the host. */
export function scopeCss(css: string): string {
  return css
    .replace(/@font-face\s*\{[^}]*\}/g, "")
    .replace(/:root\[([^\]]+)\]/g, ":host([$1])")
    .replace(/:root\b/g, ":host")
    .replace(/(^|[\s,{}])html\s*,\s*body\b/g, "$1:host")
    .replace(/\.o20-page\b/g, ":host");
}

const sheet = new CSSStyleSheet();
sheet.replaceSync(kit);
const hosts = new Set<HTMLElement>();
let dark = true;

export const theme = {
  setVttCss(css: string): void {
    sheet.replaceSync(`${kit}\n${scopeCss(css)}`);
  },
  setDark(value: boolean): void {
    dark = value;
    for (const host of hosts) host.dataset.theme = dark ? "dark" : "light";
  },
  isDark: () => dark,
};

/** A themed shadow root on `host`. */
export function themedRoot(host: HTMLElement, css = ""): ShadowRoot {
  const root = host.shadowRoot ?? host.attachShadow({ mode: "open" });
  const own = new CSSStyleSheet();
  own.replaceSync(css);
  root.adoptedStyleSheets = [sheet, own];
  host.dataset.theme = dark ? "dark" : "light";
  hosts.add(host);
  return root;
}

/** A themed root's host that's gone: it no longer follows the theme. */
export function forgetRoot(host: HTMLElement): void {
  hosts.delete(host);
}

/** The highest layer's z-index: each new one (or a panel brought back) goes above the rest. */
let top = 13000;
const raise = (host: HTMLElement) => void (host.style.zIndex = String(++top));

/** A fixed layer on top of the page and of every other layer, with its themed root. */
function layer(css: string): { host: HTMLElement; root: ShadowRoot; remove(): void } {
  const host = h("div", { class: "n21-layer", style: "position:fixed;inset:0;pointer-events:none" });
  raise(host);
  document.body.append(host);
  const root = themedRoot(host, css);
  return {
    host,
    root,
    remove() {
      hosts.delete(host);
      host.remove();
    },
  };
}

/* ------------------------------- dialogs ------------------------------- */

const DIALOG_CSS = `
.back { position: fixed; inset: 0; background: rgba(0,0,0,.45); display: grid; place-items: center; pointer-events: auto; }
.box { min-width: 280px; max-width: 460px; background: var(--o20-bg); color: var(--o20-fg); border: 1px solid var(--o20-border);
  border-radius: var(--o20-radius); box-shadow: var(--o20-shadow); padding: 16px; display: grid; gap: 12px; font-family: var(--o20-font); }
h2 { margin: 0; font-size: 16px; }
p { margin: 0; white-space: pre-wrap; }
.buttons { display: flex; justify-content: flex-end; gap: 8px; }`;

/** A modal: resolves with what `done` was called with (Escape or a click outside: `cancel`). */
function modal<T>(title: string | undefined, body: Node[], buttons: (done: (value: T) => void) => Node[], cancel: T): Promise<T> {
  return new Promise((resolve) => {
    const { root, remove } = layer(DIALOG_CSS);
    const done = (value: T) => {
      remove();
      resolve(value);
    };
    const box = h(
      "div",
      { class: "box", role: "dialog" },
      title ? h("h2", null, title) : null,
      body,
      h("div", { class: "buttons" }, buttons(done)),
    );
    const back = h("div", { class: "back", onClick: (e: Event) => e.target === back && done(cancel) }, box);
    back.addEventListener("keydown", (e) => e.key === "Escape" && done(cancel));
    root.append(back);
    (box.querySelector("input, .o20-btn.primary") as HTMLElement | null)?.focus();
  });
}

const button = (label: string, onClick: () => void, primary = false) =>
  h("button", { class: `o20-btn${primary ? " primary" : ""}`, onClick }, label);

export const dialogs = {
  alert(text: string, options: DialogOptions = {}): Promise<void> {
    return modal(
      options.title,
      [h("p", null, text)],
      (done) => [button(options.okLabel ?? "Aceptar", () => done(undefined), true)],
      undefined,
    );
  },
  confirm(text: string, options: DialogOptions = {}): Promise<boolean> {
    return modal(
      options.title,
      [h("p", null, text)],
      (done) => [
        button(options.cancelLabel ?? "Cancelar", () => done(false)),
        button(options.okLabel ?? "Aceptar", () => done(true), true),
      ],
      false,
    );
  },
  prompt(text: string, options: PromptOptions = {}): Promise<string | null> {
    const input = h("input", { class: "o20-input", value: options.value ?? "", placeholder: options.placeholder ?? "" });
    return modal<string | null>(
      options.title,
      [h("p", null, text), input],
      (done) => {
        input.addEventListener("keydown", (e) => e.key === "Enter" && done(input.value));
        return [
          button(options.cancelLabel ?? "Cancelar", () => done(null)),
          button(options.okLabel ?? "Aceptar", () => done(input.value), true),
        ];
      },
      null,
    );
  },
};

/* ------------------------------- notices ------------------------------- */

const NOTICE_CSS = `
.notice { position: fixed; right: 16px; bottom: 16px; max-width: 360px; padding: 10px 14px; pointer-events: auto;
  background: var(--o20-bg); color: var(--o20-fg); border: 1px solid var(--o20-border); border-radius: var(--o20-radius);
  box-shadow: var(--o20-shadow); font: 13px var(--o20-font); }`;

/** A short notice in a corner, for a few seconds. */
export function notify(text: string): void {
  const { root, remove } = layer(NOTICE_CSS);
  root.append(h("div", { class: "notice", role: "status", onClick: remove }, String(text).slice(0, 300)));
  setTimeout(remove, 6000);
}

/* -------------------------------- panels ------------------------------- */

const WINDOW_CSS = `
.window { position: fixed; display: flex; flex-direction: column; pointer-events: auto; min-width: 200px; min-height: 120px;
  background: var(--o20-bg); color: var(--o20-fg); border: 1px solid var(--o20-border); border-radius: var(--o20-radius);
  box-shadow: var(--o20-shadow); font-family: var(--o20-font); overflow: hidden; }
.window.resizable { resize: both; }
header { display: flex; align-items: center; gap: 8px; padding: 6px 8px 6px 12px; cursor: move; user-select: none;
  border-bottom: 1px solid var(--o20-border); font-weight: 600; font-size: 14px; }
header .title { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
header button { all: unset; cursor: pointer; display: grid; place-items: center; width: 24px; height: 24px; border-radius: 4px; }
header button:hover { background: var(--o20-surface-2); }
.body { flex: 1; overflow: auto; }`;

const panels = new Map<string, { panel: Panel; host: HTMLElement }>();

/** A floating window; its content is a themed root of its own. Opening an open id brings it back (created: false). */
export function openPanel(options: PanelOptions): Panel {
  const open = panels.get(options.id);
  if (open) {
    raise(open.host);
    return { ...open.panel, created: false };
  }
  const { host, root, remove } = layer(WINDOW_CSS);
  const closedSubs = new Set<() => void>();
  const resizedSubs = new Set<(size: { width: number; height: number }) => void>();
  const body = h("div", { class: "body" });
  const close = () => {
    // Only this one: another with its id may be open by now.
    if (panels.get(options.id)?.panel !== panel) return;
    panels.delete(options.id);
    observer.disconnect();
    forgetRoot(body);
    remove();
    for (const fn of closedSubs) fn();
  };
  const header = h(
    "header",
    null,
    options.icon ? iconSvg(options.icon, 16) : null,
    h("span", { class: "title" }, options.title ?? ""),
    h("button", { title: "Cerrar", onClick: close }, iconSvg("x", 16)),
  );
  const width = options.width ?? 360;
  const height = options.height ?? 420;
  const win = h(
    "div",
    {
      class: `window${options.resize === false ? "" : " resizable"}`,
      style: { width: `${width}px`, height: `${height}px`, left: `${Math.max(8, innerWidth / 2 - width / 2)}px`, top: "80px" },
      onPointerdown: () => raise(host),
    },
    header,
    body,
  );
  draggable(header, win);
  const observer = new ResizeObserver(() => {
    for (const fn of resizedSubs) fn({ width: win.offsetWidth, height: win.offsetHeight });
  });
  observer.observe(win);
  root.append(win);
  const panel: Panel = {
    id: options.id,
    root: themedRoot(body),
    created: true,
    close,
    resize(size) {
      if (size.width) win.style.width = `${size.width}px`;
      if (size.height) win.style.height = `${size.height}px`;
    },
    onClosed: (fn) => (closedSubs.add(fn), () => void closedSubs.delete(fn)),
    onResized: (fn) => (resizedSubs.add(fn), () => void resizedSubs.delete(fn)),
  };
  panels.set(options.id, { panel, host });
  return panel;
}

export const closePanel = (id: string): void => panels.get(id)?.panel.close();

function draggable(handle: HTMLElement, target: HTMLElement) {
  handle.addEventListener("pointerdown", (down) => {
    if ((down.target as HTMLElement).closest("button")) return;
    const start = { x: down.clientX - target.offsetLeft, y: down.clientY - target.offsetTop };
    const move = (e: PointerEvent) => {
      target.style.left = `${Math.max(0, e.clientX - start.x)}px`;
      target.style.top = `${Math.max(0, e.clientY - start.y)}px`;
    };
    const up = () => {
      removeEventListener("pointermove", move);
      removeEventListener("pointerup", up);
    };
    addEventListener("pointermove", move);
    addEventListener("pointerup", up);
  });
}

/* ------------------------------ helpers ------------------------------ */

/** fn() on every press outside `inside` (an element or root of the feature's). */
export function onPressOutside(inside: Node, fn: () => void): Off {
  const pressed = (event: Event) => {
    if (!event.composedPath().includes(inside)) fn();
  };
  document.addEventListener("pointerdown", pressed, true);
  return () => document.removeEventListener("pointerdown", pressed, true);
}

/**
 * A rich text editor that formats as it's written: a block style (text,
 * title, subtitle, heading), bold, italic, struck, lists, quotes, rules and
 * links, with their markdown shortcuts as you type ("# ", "- ", "1. ", "> ");
 * the tables the text has stay editable. It shows richTextNodes() editable
 * and gives back rich text (richTextOf). Pasting takes only the text.
 */
export function richTextEditor(parent: HTMLElement, options: RichTextEditorOptions = {}): RichTextEditor {
  const area = h("div", {
    class: "o20-rich",
    contenteditable: "true",
    role: "textbox",
    "aria-multiline": "true",
    "aria-label": options.label ?? "",
    "data-placeholder": options.placeholder ?? "",
  });
  const load = (text: string) => area.replaceChildren(richTextNodes(text));
  load(options.value ?? "");
  const changed = () => options.onChange?.(richTextOf(area));
  // The selection inside a shadow root is the root's (Chrome) or the document's.
  const selection = () =>
    (area.getRootNode() as Document | (ShadowRoot & { getSelection?(): Selection | null })).getSelection?.() ?? document.getSelection();
  let saved: Range | null = null;
  const inside = (node: Node | null) => !!node && area.contains(node);
  /** Brings the text's selection back (a control took the focus). */
  const restore = () => {
    area.focus();
    const sel = selection();
    if (saved && sel) {
      sel.removeAllRanges();
      sel.addRange(saved);
    }
  };
  /** The block the caret is in, up to the area. */
  const blockAt = (): string => {
    let node: Node | null = selection()?.anchorNode ?? null;
    while (node && node !== area) {
      if (node instanceof Element && /^(H1|H2|H3|BLOCKQUOTE)$/.test(node.tagName)) return node.tagName.toLowerCase();
      node = node.parentNode;
    }
    return "div";
  };

  const exec = (command: string, value?: string) => {
    restore();
    document.execCommand(command, false, value);
    changed();
    update();
  };
  const buttons: [HTMLButtonElement, string][] = [];
  const tool = (face: Node, title: string, run: () => void, state?: string) => {
    const button = h(
      "button",
      {
        type: "button",
        class: "o20-btn o20-small",
        title,
        "aria-label": title,
        // Keeps the selection in the text.
        onMousedown: (e: Event) => e.preventDefault(),
        onClick: run,
      },
      face,
    );
    if (state) buttons.push([button, state]);
    return button;
  };
  const style = h(
    "select",
    {
      class: "o20-select o20-small",
      "aria-label": "Estilo",
      onChange: () => exec("formatBlock", style.value),
    },
    h("option", { value: "div" }, "Texto"),
    h("option", { value: "h1" }, "Título"),
    h("option", { value: "h2" }, "Subtítulo"),
    h("option", { value: "h3" }, "Encabezado"),
  );
  const link = async () => {
    const range = saved;
    const url = await dialogs.prompt("Dirección del enlace", { title: "Enlace", value: "https://", okLabel: "Poner" });
    saved = range;
    const href = url?.trim() ?? "";
    if (!/^https?:\/\/\S+$/.test(href)) return;
    restore();
    const sel = selection();
    // Nothing selected: the address is its text.
    if (sel?.isCollapsed) {
      document.execCommand("insertText", false, href);
      const node = sel.anchorNode;
      if (node instanceof Text && sel.anchorOffset >= href.length) {
        const range = document.createRange();
        range.setStart(node, sel.anchorOffset - href.length);
        range.setEnd(node, sel.anchorOffset);
        sel.removeAllRanges();
        sel.addRange(range);
      }
      saved = sel.rangeCount ? sel.getRangeAt(0).cloneRange() : null;
    }
    exec("createLink", href);
  };
  /** The toolbar shows where the caret is. */
  const update = () => {
    const block = blockAt();
    style.value = block === "blockquote" ? "div" : block;
    for (const [button, state] of buttons)
      button.classList.toggle("active", state === "blockquote" ? block === "blockquote" : document.queryCommandState(state));
  };
  const remember = () => {
    const sel = selection();
    if (sel?.rangeCount && inside(sel.anchorNode)) {
      saved = sel.getRangeAt(0).cloneRange();
      update();
    }
  };
  for (const type of ["keyup", "mouseup", "focus"]) area.addEventListener(type, remember);

  // Markdown as you type: "# " a title, "## " a subtitle, "### " a heading,
  // "- " a list, "1. " a numbered one, "> " a quote, at the start of a line.
  const SHORTCUTS: Record<string, [string, string?]> = {
    "#": ["formatBlock", "h1"],
    "##": ["formatBlock", "h2"],
    "###": ["formatBlock", "h3"],
    "-": ["insertUnorderedList"],
    "*": ["insertUnorderedList"],
    "1.": ["insertOrderedList"],
    ">": ["formatBlock", "blockquote"],
  };
  area.addEventListener("input", (e) => {
    changed();
    if (!(e instanceof InputEvent) || e.inputType !== "insertText" || e.data !== " ") return;
    const sel = selection();
    const node = sel?.anchorNode;
    if (!sel || !(node instanceof Text) || !inside(node)) return;
    const before = node.data.slice(0, sel.anchorOffset).replace(/ /g, " ");
    const shortcut = SHORTCUTS[before.slice(0, -1)];
    // Only at a line's start: nothing before it on its line, and not already in a list.
    const prev = node.previousSibling;
    if (!shortcut || (prev && !(prev instanceof HTMLBRElement)) || node.parentElement?.closest("li")) return;
    const range = document.createRange();
    range.setStart(node, 0);
    range.setEnd(node, sel.anchorOffset);
    sel.removeAllRanges();
    sel.addRange(range);
    document.execCommand("delete");
    saved = sel.rangeCount ? sel.getRangeAt(0).cloneRange() : null;
    exec(shortcut[0], shortcut[1]);
  });
  area.addEventListener("paste", (e) => {
    e.preventDefault();
    document.execCommand("insertText", false, e.clipboardData?.getData("text/plain") ?? "");
  });
  // Enter on an empty line of a quote ends it (as lists do).
  area.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" || e.shiftKey) return;
    const sel = selection();
    const anchor = sel?.anchorNode;
    const quote = (anchor instanceof Element ? anchor : anchor?.parentElement)?.closest("blockquote");
    if (!sel || !quote || !inside(quote) || quote.textContent?.trim()) return;
    e.preventDefault();
    const line = h("div", null, h("br"));
    quote.replaceWith(line);
    const range = document.createRange();
    range.setStart(line, 0);
    sel.removeAllRanges();
    sel.addRange(range);
    changed();
    update();
  });
  // What's typed is the editor's: not the page's shortcuts.
  for (const type of ["keydown", "keyup", "keypress"]) area.addEventListener(type, (e) => e.stopPropagation());

  const gap = () => h("span", { class: "o20-rich-gap" });
  const box = h(
    "div",
    { class: "o20-rich-editor" },
    h(
      "div",
      { class: "o20-rich-tools" },
      style,
      gap(),
      tool(h("b", null, "B"), "Negrita (Ctrl+B)", () => exec("bold"), "bold"),
      tool(h("i", null, "I"), "Cursiva (Ctrl+I)", () => exec("italic"), "italic"),
      tool(h("s", null, "S"), "Tachado", () => exec("strikeThrough"), "strikeThrough"),
      gap(),
      tool(iconSvg("list", 14), "Lista", () => exec("insertUnorderedList"), "insertUnorderedList"),
      tool(h("span", null, "1."), "Lista numerada", () => exec("insertOrderedList"), "insertOrderedList"),
      tool(h("span", null, "❝"), "Cita", () => exec("formatBlock", blockAt() === "blockquote" ? "div" : "blockquote"), "blockquote"),
      tool(iconSvg("minus", 14), "Separador", () => exec("insertHorizontalRule")),
      tool(iconSvg("external-link", 14), "Enlace", () => void link()),
      gap(),
      tool(iconSvg("x", 14), "Quitar formato", () => {
        exec("removeFormat");
        exec("formatBlock", "div");
      }),
    ),
    area,
  );
  parent.append(box);
  return {
    value: () => richTextOf(area),
    setValue: (text) => load(text),
    focus: () => area.focus(),
    destroy: () => box.remove(),
  };
}
