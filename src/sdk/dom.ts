/*
 * h(tag, props, ...children): how a feature builds its DOM inside the
 * roots the SDK gives it (it can't touch `document`). Text is always text
 * (textContent); there is no innerHTML. Event handlers ("onClick") run
 * isolated like every callback of the feature (the api passes its wrap).
 */

export type Child = Node | string | number | null | undefined | false | readonly Child[];

export type Props = Record<string, unknown> & {
  class?: string;
  style?: string | Record<string, string | number | null | undefined>;
  dataset?: Record<string, string | number | boolean | null | undefined>;
};

export type H = <K extends keyof HTMLElementTagNameMap>(tag: K, props?: Props | null, ...children: Child[]) => HTMLElementTagNameMap[K];

// Set as properties (they're state, not just markup).
const PROPERTIES = new Set(["value", "checked", "disabled", "hidden", "selected", "readOnly", "multiple", "indeterminate", "tabIndex"]);
const URL_ATTRS = new Set(["href", "src", "poster", "action", "formaction", "xlink:href"]);
const TAG = /^[a-z][a-z0-9-]*$/;

/** Only http(s), data images, blobs, the extension's files and paths of the page; never javascript: and the like. */
export function safeUrl(value: string): string | null {
  try {
    const url = new URL(value, location.href);
    // The extension's own files too (api.assetUrl).
    if (["http:", "https:", "blob:", "chrome-extension:", "moz-extension:"].includes(url.protocol)) return value;
    if (url.protocol === "data:" && /^data:(image|video)\//i.test(value)) return value;
  } catch {
    // Not a URL.
  }
  return null;
}

export function append(parent: ParentNode, children: readonly Child[]): void {
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue;
    if (Array.isArray(child)) append(parent, child);
    else if (child instanceof Node) parent.append(child);
    else parent.append(String(child));
  }
}

/** h for a feature: its handlers go through `wrap` (isolated, counted as the feature's). */
export function createH(wrap: (where: string, fn: (event: Event) => unknown) => (event: Event) => unknown = (_w, fn) => fn): H {
  return ((tag: string, props?: Props | null, ...children: Child[]) => {
    if (typeof tag !== "string" || !TAG.test(tag) || tag === "script" || tag === "iframe" || tag === "object" || tag === "embed")
      throw new Error(`etiqueta no permitida: ${String(tag)}`);
    const el = document.createElement(tag);
    for (const [key, value] of Object.entries(props ?? {})) {
      if (value === undefined || value === null || value === false) continue;
      if (key === "class" || key === "className") el.className = String(value);
      else if (key === "style") {
        if (typeof value === "string") el.style.cssText = value;
        else
          for (const [k, v] of Object.entries(value as Record<string, unknown>))
            if (v !== null && v !== undefined)
              el.style.setProperty(
                k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`),
                String(v),
              );
      } else if (key === "dataset") {
        for (const [k, v] of Object.entries(value as Record<string, unknown>))
          if (v !== null && v !== undefined && v !== false) el.dataset[k] = String(v);
      } else if (/^on[A-Z]/.test(key)) {
        if (typeof value === "function")
          el.addEventListener(key.slice(2).toLowerCase(), wrap(`${tag}.${key}`, value as (event: Event) => unknown));
      } else if (/^on/i.test(key) || key === "innerHTML" || key === "outerHTML" || key === "srcdoc") {
        // Never markup or inline handlers.
        continue;
      } else if (PROPERTIES.has(key)) {
        (el as unknown as Record<string, unknown>)[key] = value;
      } else if (URL_ATTRS.has(key.toLowerCase())) {
        const url = safeUrl(String(value));
        if (url) el.setAttribute(key, url);
      } else if (value === true) el.setAttribute(key, "");
      else el.setAttribute(key, String(value));
    }
    append(el, children);
    return el;
  }) as H;
}

/** The runtime's own h (its handlers' errors are the runtime's). */
export const h: H = createH();
