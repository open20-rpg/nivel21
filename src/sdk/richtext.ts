/*
 * Rich text: the only way a feature's text gets formatting in the VTT's
 * page. A small markdown subset — **bold**, *italic*, [text](https://…),
 * line breaks, "- " lists and :icon-name: (an icon of the toolkit's own set)
 * — turned into nodes with createElement/textContent. Anything else stays
 * literal text: there is no HTML to escape because none is ever parsed.
 * Links to the page's own site are marked (data-o20-content) so the SDK can
 * open the VTT's content in its panel.
 */

import { iconSvg, isIcon } from "./icons.ts";

const MAX_CHARS = 8000;
const MAX_DEPTH = 3;
const MAX_ICONS = 200;
// Link first: its text may contain asterisks that aren't emphasis.
const INLINE = /\[([^\]\n]{1,300})\]\(([^)\s]{1,2000})\)|\*\*([^\n]+?)\*\*|\*([^*\n]+?)\*|:([a-z0-9][a-z0-9-]{0,39}):/g;

function link(text: string, href: string, source: string): Node {
  let url: URL | null = null;
  try {
    url = new URL(href);
  } catch {
    // Not a URL: literal text.
  }
  // Only absolute http(s): no javascript:, data:, or the page's own paths.
  if (!url || (url.protocol !== "https:" && url.protocol !== "http:")) return document.createTextNode(source);
  const a = document.createElement("a");
  a.href = url.href;
  a.target = "_blank";
  a.rel = "noopener noreferrer";
  a.textContent = text;
  if (url.origin === location.origin) a.dataset.o20Content = "";
  return a;
}

// Only a name of the set; its SVG comes from the extension's own file (icons.ts).
function icon(name: string, source: string, budget: { icons: number }): Node {
  if (budget.icons <= 0 || !isIcon(name)) return document.createTextNode(source);
  budget.icons--;
  const svg = iconSvg(name);
  svg.classList.add("n21-inline-icon");
  return svg;
}

function inline(text: string, parent: Node & ParentNode, depth: number, budget: { icons: number }) {
  let last = 0;
  for (const m of text.matchAll(INLINE)) {
    parent.append(text.slice(last, m.index));
    if (m[1] !== undefined && m[2] !== undefined) parent.append(link(m[1], m[2], m[0]));
    else if (m[5] !== undefined) parent.append(icon(m[5], m[0], budget));
    else {
      const node = document.createElement(m[3] !== undefined ? "strong" : "em");
      const inner = m[3] ?? m[4] ?? "";
      if (depth < MAX_DEPTH) inline(inner, node, depth + 1, budget);
      else node.textContent = inner;
      parent.append(node);
    }
    last = m.index + m[0].length;
  }
  parent.append(text.slice(last));
}

const ROW = /^\s*\|(.*)\|\s*$/;
const SEPARATOR = /^\s*\|(\s*:?-+:?\s*\|)+\s*$/;
const cells = (line: string) => (ROW.exec(line)?.[1] ?? "").split("|").map((cell) => cell.trim());

/** "| a | b |" rows → a table; the first is its header when a "| --- |" row follows it. */
function table(rows: string[], budget: { icons: number }): HTMLTableElement {
  const el = document.createElement("table");
  const header = rows.length > 1 && SEPARATOR.test(rows[1] ?? "");
  rows.forEach((row, i) => {
    if (header && i === 1) return;
    const tr = document.createElement("tr");
    for (const cell of cells(row)) {
      const td = document.createElement(header && i === 0 ? "th" : "td");
      inline(cell, td, 0, budget);
      tr.append(td);
    }
    (header && i === 0 ? (el.tHead ?? el.createTHead()) : (el.tBodies[0] ?? el.createTBody())).append(tr);
  });
  return el;
}

/** Rich text → a DocumentFragment of text, strong, em, a, br, ul, li, tables and the set's icons. */
export function richTextNodes(text: string | null | undefined): DocumentFragment {
  const fragment = document.createDocumentFragment();
  const budget = { icons: MAX_ICONS };
  const lines = String(text ?? "")
    .slice(0, MAX_CHARS)
    .split(/\r?\n/);
  let list: HTMLUListElement | null = null;
  // The last thing added was a block (a list or a table): no line break after it.
  let afterBlock = true;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? "";
    if (ROW.test(line)) {
      const rows: string[] = [];
      while (i < lines.length && ROW.test(lines[i] ?? "")) rows.push(lines[i++] ?? "");
      i--;
      list = null;
      fragment.append(table(rows, budget));
      afterBlock = true;
      continue;
    }
    const item = /^\s*- (.*)$/.exec(line);
    if (item) {
      if (!list) fragment.append((list = document.createElement("ul")));
      const li = document.createElement("li");
      inline(item[1] ?? "", li, 0, budget);
      list.append(li);
      afterBlock = true;
      continue;
    }
    list = null;
    if (!afterBlock) fragment.append(document.createElement("br"));
    afterBlock = false;
    inline(line, fragment, 0, budget);
  }
  return fragment;
}

/**
 * The same nodes serialized, for VTT APIs that only take an HTML string
 * (tooltips): the browser escapes every text and attribute, so the result
 * has exactly the elements richTextNodes() built.
 */
export function richTextHtml(text: string | null | undefined): string {
  const box = document.createElement("div");
  box.append(richTextNodes(text));
  return box.innerHTML;
}
