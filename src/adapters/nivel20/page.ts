/*
 * Nivel20 adapter — the page: which page it is, when it's ready, its theme.
 *
 * Nivel20 uses: the body's class "darkmode--activated" (dark theme) and,
 * on the board, its toolbar (#tabletop-toolbar).
 */
import type { VttAdapter } from "../../sdk/adapter.ts";
import type { Page } from "../../sdk/types.ts";
import { integrityReport } from "./integrity.ts";
import { local, notYet, page as viaPage } from "../../sdk/implementation.ts";
import themeCss from "./theme.css";

type PageArea = Omit<
  VttAdapter,
  | "id"
  | "name"
  | "broadcast"
  | "ui"
  | "tokens"
  | "board"
  | "overlay"
  | "scene"
  | "camera"
  | "measure"
  | "characters"
  | "bar"
  | "chat"
  | "dice"
>;

/** Nivel20's pages → the toolkit's. */
export function pageOf(pathname: string): Page {
  if (/^\/tabletop\//.test(pathname)) return "board";
  if (/\/characters\/\d+[^/]*\/edit_actionbar\/?$/.test(pathname)) return "barEditor";
  if (/\/characters\/\d+/.test(pathname)) return "characterSheet";
  return "other";
}

/** Resolves when `selector` is in the page (rejects after `ms`). */
export function whenPresent(selector: string, ms = 30_000): Promise<Element> {
  return new Promise((resolve, reject) => {
    const found = document.querySelector(selector);
    if (found) return resolve(found);
    const observer = new MutationObserver(() => {
      const el = document.querySelector(selector);
      if (!el) return;
      observer.disconnect();
      clearTimeout(timer);
      resolve(el);
    });
    const timer = setTimeout(() => {
      observer.disconnect();
      reject(new Error(`no apareció ${selector} en la página`));
    }, ms);
    observer.observe(document.documentElement, { childList: true, subtree: true });
  });
}

const isDark = () => document.body.classList.contains("darkmode--activated");

export const page: PageArea = {
  page: viaPage(["la URL de la página"], () => pageOf(location.pathname)),
  ready: viaPage(["#tabletop-toolbar .hud-rail (DOM): la barra del tablero ya está"], async () => {
    if (pageOf(location.pathname) === "board") await whenPresent("#tabletop-toolbar .hud-rail");
  }),
  version: notYet("version"),
  campaign: notYet("campaign"),
  me: notYet("me"),
  players: notYet("players"),
  isDark: viaPage(["clase darkmode--activated del body"], isDark),
  onThemeChange: viaPage(["clase darkmode--activated del body (MutationObserver)"], (fn: (dark: boolean) => void) => {
    let dark = isDark();
    const observer = new MutationObserver(() => {
      if (isDark() === dark) return;
      dark = !dark;
      fn(dark);
    });
    observer.observe(document.body, { attributes: true, attributeFilter: ["class"] });
    return () => observer.disconnect();
  }),
  themeCss: local(() => themeCss),
  integrity: viaPage(
    ["funciones nativas que Nivel20 bloquea (solo lectura)", "window.extensions (si el tablero ya cargó)"],
    integrityReport,
  ),
};
