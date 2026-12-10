/*
 * Rich text: the only way a feature's text gets formatting in the VTT's
 * page. A small markdown subset — **bold**, *italic*, ~~struck~~,
 * [text](https://…), line breaks, "# " "## " "### " headings, "- " and "1. "
 * lists, "> " quotes, "---" rules, "| a | b |" tables and :icon-name: (an
 * icon of the toolkit's own set) — turned into nodes with
 * createElement/textContent. Anything else stays
 * literal text: there is no HTML to escape because none is ever parsed.
 * Links to the page's own site are marked (data-o20-content) so the SDK can
 * open the VTT's content in its panel.
 */

import { iconSvg, isIcon } from "./icons.ts";

const MAX_CHARS = 8000;
const MAX_DEPTH = 3;
const MAX_ICONS = 200;
// Link first: its text may contain asterisks that aren't emphasis.
const INLINE = /\[([^\]\n]{1,300})\]\(([^)\s]{1,2000})\)|\*\*([^\n]+?)\*\*|\*([^*\n]+?)\*|:([a-z0-9][a-z0-9-]{0,39}):|~~([^\n]+?)~~/g;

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
  svg.dataset.icon = name;
  return svg;
}

function inline(text: string, parent: Node & ParentNode, depth: number, budget: { icons: number }) {
  let last = 0;
  for (const m of text.matchAll(INLINE)) {
    parent.append(text.slice(last, m.index));
    if (m[1] !== undefined && m[2] !== undefined) parent.append(link(m[1], m[2], m[0]));
    else if (m[5] !== undefined) parent.append(icon(m[5], m[0], budget));
    else {
      const node = document.createElement(m[3] !== undefined ? "strong" : m[6] !== undefined ? "s" : "em");
      const inner = m[3] ?? m[4] ?? m[6] ?? "";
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

const HEADING = /^(#{1,3}) (.*)$/;
const BULLET = /^\s*- (.*)$/;
const NUMBERED = /^\s*\d{1,3}\. (.*)$/;
const QUOTE = /^> ?(.*)$/;
const RULE = /^\s*-{3,}\s*$/;

/**
 * Rich text → a DocumentFragment of text, strong, em, s, a, br, headings
 * ("# ", "## ", "### "), lists ("- ", "1. "), quotes ("> "), rules ("---"),
 * tables and the set's icons.
 */
export function richTextNodes(text: string | null | undefined): DocumentFragment {
  const fragment = document.createDocumentFragment();
  const budget = { icons: MAX_ICONS };
  const lines = String(text ?? "")
    .slice(0, MAX_CHARS)
    .split(/\r?\n/);
  let list: HTMLUListElement | HTMLOListElement | null = null;
  let quote: HTMLQuoteElement | null = null;
  // The last thing added was a block (a list, a table…): no line break after it.
  let afterBlock = true;
  const block = (el: HTMLElement) => {
    fragment.append(el);
    afterBlock = true;
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? "";
    const quoted = QUOTE.exec(line);
    if (!quoted) quote = null;
    const bullet = BULLET.exec(line);
    const numbered = bullet ? null : NUMBERED.exec(line);
    const item = bullet ?? numbered;
    if (!item || (list?.tagName === "UL") !== !!bullet) list = null;
    if (ROW.test(line)) {
      const rows: string[] = [];
      while (i < lines.length && ROW.test(lines[i] ?? "")) rows.push(lines[i++] ?? "");
      i--;
      block(table(rows, budget));
      continue;
    }
    if (RULE.test(line)) {
      block(document.createElement("hr"));
      continue;
    }
    const heading = HEADING.exec(line);
    if (heading) {
      const el = document.createElement(`h${heading[1]?.length ?? 1}`);
      inline(heading[2] ?? "", el, 0, budget);
      block(el);
      continue;
    }
    if (quoted) {
      if (quote) quote.append(document.createElement("br"));
      else block((quote = document.createElement("blockquote")));
      inline(quoted[1] ?? "", quote, 0, budget);
      continue;
    }
    if (item) {
      if (!list) block((list = document.createElement(bullet ? "ul" : "ol")));
      const li = document.createElement("li");
      inline(item[1] ?? "", li, 0, budget);
      list.append(li);
      continue;
    }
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

const LINES = new Set(["DIV", "P", "PRE"]);
const HEADINGS: Record<string, string> = { H1: "# ", H2: "## ", H3: "### ", H4: "### ", H5: "### ", H6: "### " };

/**
 * The other way: what an editable copy of richTextNodes() holds (with what
 * the browser adds as it's edited: div and p lines, b, i, strike) back to
 * rich text. What it doesn't know keeps its text.
 */
export function richTextOf(root: Node): string {
  let out = "";
  const newline = () => {
    if (out && !out.endsWith("\n")) out += "\n";
  };
  /** A block's text on one line (or, keepLines, its lines). */
  const inlineOf = (node: Node, keepLines = false): string => {
    let text = "";
    for (const child of node.childNodes) text += piece(child);
    text = text.replace(/\n+$/, "");
    return keepLines ? text : text.replace(/\n/g, " ");
  };
  const piece = (node: Node): string => {
    if (node.nodeType === Node.TEXT_NODE) return (node.textContent ?? "").replace(/ /g, " ");
    if (!(node instanceof Element)) return "";
    const tag = node.tagName.toUpperCase();
    if (tag === "BR") return "\n";
    if (tag === "SVG") return node instanceof SVGElement && node.dataset.icon ? `:${node.dataset.icon}:` : "";
    let inner = "";
    for (const child of node.childNodes) inner += piece(child);
    if (LINES.has(tag) || tag === "LI" || tag in HEADINGS) return `${inner.replace(/\n+$/, "")}\n`;
    if (!inner.trim()) return inner;
    if (tag === "B" || tag === "STRONG") return `**${inner}**`;
    if (tag === "I" || tag === "EM") return `*${inner}*`;
    if (tag === "S" || tag === "STRIKE" || tag === "DEL") return `~~${inner}~~`;
    if (tag === "A") return `[${inner}](${node.getAttribute("href") ?? ""})`;
    return inner;
  };
  const block = (node: Node) => {
    const tag = node instanceof Element ? node.tagName.toUpperCase() : "";
    const el = node as Element;
    if (tag in HEADINGS) {
      newline();
      out += `${HEADINGS[tag]}${inlineOf(el).trim()}\n`;
    } else if (tag === "UL" || tag === "OL") {
      newline();
      [...el.children].forEach((li, i) => (out += `${tag === "UL" ? "-" : `${i + 1}.`} ${inlineOf(li).trim()}\n`));
    } else if (tag === "BLOCKQUOTE") {
      newline();
      for (const line of inlineOf(el, true).split("\n")) out += `> ${line}\n`;
    } else if (tag === "HR") {
      newline();
      out += "---\n";
    } else if (tag === "TABLE") {
      newline();
      el.querySelectorAll("tr").forEach((tr, i) => {
        const cells = [...tr.children].map((cell) => inlineOf(cell).replace(/\|/g, " ").trim());
        out += `| ${cells.join(" | ")} |\n`;
        if (i === 0 && tr.querySelector("th")) out += `| ${cells.map(() => "---").join(" | ")} |\n`;
      });
    } else if (LINES.has(tag)) {
      // A line: an empty one holds just a <br>.
      newline();
      const empty = el.childNodes.length === 1 && el.firstChild instanceof Element && el.firstChild.tagName.toUpperCase() === "BR";
      if (!empty) for (const child of el.childNodes) block(child);
      out += "\n";
    } else out += piece(node);
  };
  for (const child of root.childNodes) block(child);
  return out.replace(/\n+$/, "");
}
