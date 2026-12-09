/*
 * The toolkit's icon set (icons.json: Feather and a few drawn in its
 * style). Features and settings name icons from it — never markup, classes
 * or URLs — and the SVG always comes from this file: the markup below is
 * the extension's own, so it's the one place where innerHTML is used.
 * Unknown names fall back to "box" (or stay as text in rich text).
 */
import set from "./icons.json";

const LINE: Readonly<Record<string, string>> = set.line;
const SOLID: Readonly<Record<string, string>> = set.solid;
const SVG_NS = "http://www.w3.org/2000/svg";

/** Whether `name` is an icon of the set (own keys only: never "constructor" and the like). */
export const isIcon = (name: unknown): name is string =>
  typeof name === "string" && (Object.hasOwn(LINE, name) || Object.hasOwn(SOLID, name));

/** The name if it's one of the set, else "box". */
export const safeIcon = (name: unknown): string => (isIcon(name) ? name : "box");

/** An icon as an <svg> (1em and the text's color unless a size is given). */
export function iconSvg(name: unknown, size: number | string = "1em"): SVGSVGElement {
  const key = safeIcon(name);
  const solid = Object.hasOwn(SOLID, key);
  const svg = document.createElementNS(SVG_NS, "svg");
  const attrs: Record<string, string> = {
    viewBox: "0 0 24 24",
    width: String(size),
    height: String(size),
    fill: solid ? "currentColor" : "none",
    stroke: solid ? "none" : "currentColor",
    "stroke-width": "2",
    "stroke-linecap": "round",
    "stroke-linejoin": "round",
    "aria-hidden": "true",
  };
  for (const [k, v] of Object.entries(attrs)) svg.setAttribute(k, v);
  svg.classList.add("o20-svg");
  // The extension's own markup (icons.json), never a feature's string.
  svg.innerHTML = (solid ? SOLID[key] : LINE[key]) ?? "";
  return svg;
}
