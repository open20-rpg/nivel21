/*
 * Boots the toolkit on a page: the adapter (or nothing, if its VTT isn't
 * here), the settings, the SDK's services and the features. Exposes
 * window.O20 for the console: diagnostics, the debug panel, the configuration.
 */
import type { VttAdapter } from "./adapter.ts";
import { Bar } from "./bar.ts";
import { domBridge, scopedStorage } from "./bridge.ts";
import { Config } from "./config.ts";
import { createDebugPanel, type Diagnostics } from "./debug.ts";
import { implementations } from "./implementation.ts";
import { traced, tracer } from "./trace.ts";
import { missingMethods, recentErrors, report } from "./errors.ts";
import type { FeatureDefinition } from "./feature.ts";
import { Hooks } from "./hooks.ts";
import { Loader } from "./loader.ts";
import { makeApi, type Services } from "./api.ts";
import { Settings } from "./settings.ts";
import type { Env, Modifiers, Off, Page, RollButtonKind, RollHighlight, SettingsTab } from "./types.ts";
import { notify, theme } from "./ui.ts";

/** localStorage: debug mode is on in this browser (O20.debug()). */
const DEBUG_MODE = "nivel21.debug-mode";

/** fn() or the fallback when the adapter can't (reported once). */
function attempt<T>(where: string, fn: () => T, fallback: T): T {
  try {
    return fn();
  } catch (error) {
    report(where, error);
    return fallback;
  }
}

export async function boot(createAdapter: () => VttAdapter | null, features: readonly FeatureDefinition[], tabs: readonly SettingsTab[]) {
  const raw = createAdapter();
  if (!raw) return;
  // Every call to the adapter (and its events back) goes to the debug panel.
  const vtt = traced(raw, "adapter", { events: true });
  const bridge = domBridge(document);
  const hello = await bridge.call("hello", {});
  const settings = new Settings(scopedStorage(bridge, "#toolkit"));
  await settings.load();
  try {
    await vtt.ready();
  } catch (error) {
    report("adapter.ready", error);
  }

  const page: Page = attempt("adapter.page", () => vtt.page(), "other");
  theme.setVttCss(attempt("adapter.themeCss", () => vtt.themeCss(), ""));
  theme.setDark(attempt("adapter.isDark", () => vtt.isDark(), true));
  const envSubs = new Set<() => void>();
  attempt(
    "adapter.onThemeChange",
    () =>
      vtt.onThemeChange((dark) => {
        theme.setDark(dark);
        for (const fn of envSubs) fn();
      }),
    () => {},
  );

  const modifiers: Modifiers = { shift: false, ctrl: false, alt: false };
  const modifierSubs = new Set<(m: Modifiers) => void>();
  const track = (e: KeyboardEvent | MouseEvent | null) => {
    const next = { shift: !!e?.shiftKey, ctrl: !!e?.ctrlKey, alt: !!(e?.altKey || e?.metaKey) };
    if (next.shift === modifiers.shift && next.ctrl === modifiers.ctrl && next.alt === modifiers.alt) return;
    Object.assign(modifiers, next);
    for (const fn of modifierSubs) fn({ ...modifiers });
  };
  for (const type of ["keydown", "keyup", "mousedown", "mouseup"] as const) addEventListener(type, track, true);
  addEventListener("blur", () => track(null));

  const sub = <T>(set: Set<T>, fn: T): Off => (set.add(fn), () => void set.delete(fn));
  const hoverSubs = new Set<(event: { kind: RollButtonKind }) => void>();
  const highlightSubs = new Map<string, Set<(event: { kind: RollHighlight }) => void>>();
  let hovering: string | null = null;
  const rollButtons: Services["rollButtons"] = {
    hover(owner, kind) {
      if (!kind && hovering !== owner) return;
      hovering = kind ? owner : null;
      for (const fn of hoverSubs) fn({ kind });
    },
    highlight(kind) {
      if (hovering) highlightSubs.get(hovering)?.forEach((fn) => fn({ kind }));
      else vtt.dice.buttons.highlight(kind);
    },
    onHover: (fn) => sub(hoverSubs, fn),
    onHighlight(owner, fn) {
      if (!highlightSubs.has(owner)) highlightSubs.set(owner, new Set());
      return sub(highlightSubs.get(owner)!, fn);
    },
  };

  const config = new Config(settings, tabs, () => attempt("adapter.me", () => vtt.me().isGM, false));
  const services: Services = {
    vtt,
    bridge,
    settings,
    bar: new Bar(vtt),
    hooks: {
      intercept: new Hooks(
        (run) =>
          vtt.chat.setIntercept(
            run &&
              (async (m) => {
                const { value, stopped } = await run(m);
                return stopped ?? (value.text !== m.text ? { text: value.text } : null);
              }),
          ),
        (m, answer) => (answer && "drop" in answer ? { stop: true } : { value: { ...m, text: answer?.text ?? m.text } }),
      ),
      beforeSend: new Hooks(
        (run) =>
          vtt.chat.setBeforeSend(
            run &&
              (async (draft) => {
                const { value, stopped } = await run(draft);
                return stopped ?? { text: value.text, ...(value.visibility ? { visibility: value.visibility } : {}) };
              }),
          ),
        (draft, answer) => (answer && "cancel" in answer ? { stop: true } : { value: { ...draft, ...answer } }),
      ),
      decorate: new Hooks(
        (run) => vtt.chat.setDecorator(run && (async (m) => (await run(m)).stopped ?? null)),
        () => ({ stop: true }),
      ),
      dice: new Hooks(
        (run) =>
          vtt.dice.setIntercept(
            run &&
              (async (roll) => {
                const { value, stopped } = await run(roll);
                return stopped ?? (value.notation !== roll.notation ? { notation: value.notation } : null);
              }),
          ),
        (roll, answer) =>
          answer && "cancel" in answer ? { stop: true } : { value: { ...roll, notation: answer?.notation ?? roll.notation } },
      ),
    },
    env: (): Env => ({
      vtt: { id: vtt.id, name: vtt.name, version: attempt("adapter.version", () => vtt.version(), "") },
      page,
      origin: location.origin,
      me: vtt.me(),
      campaign: vtt.campaign().id,
      gameSystem: vtt.campaign().gameSystem,
      dark: theme.isDark(),
      reducedMotion: matchMedia("(prefers-reduced-motion: reduce)").matches,
      toolkitVersion: hello.version,
    }),
    onEnvChange: (fn) => sub(envSubs, fn),
    extensionUrl: () => hello.extensionUrl,
    modifiers: () => ({ ...modifiers }),
    onModifiers: (fn) => sub(modifierSubs, fn),
    rollButtons,
    addTab: (owner, spec, mount) => config.addTab(owner, spec, mount),
  };

  const loader = new Loader(settings, page, (def, scope) => makeApi(def, scope, services), notify);
  loader.register(features);
  const diagnostics = async (): Promise<Diagnostics> => {
    await loader.settled();
    // The raw adapter: the panel reading it isn't traced (it would redraw itself forever).
    const integrity = attempt("adapter.integrity", () => raw.integrity(), null);
    return {
      vtt: vtt.name,
      page,
      version: hello.version,
      features: loader.list(),
      missingMethods: missingMethods(),
      errors: [...recentErrors],
      integrity,
      adapter: implementations(raw),
    };
  };
  attempt(
    "adapter.ui.menu.add",
    () => vtt.ui.menu.add({ id: "nivel21:config", title: "Configuración", icon: "settings", order: 1 }, () => config.open()),
    () => {},
  );
  // Debug mode: hidden unless turned on from the console (O20.debug()); remembered in this browser.
  const debugOn = () => globalThis.localStorage?.getItem(DEBUG_MODE) === "1";
  const debugPanel = createDebugPanel(diagnostics, debugOn);
  let debugMenu: Off | null = null;
  const showDebugMenu = () => {
    debugMenu ??= attempt(
      "adapter.ui.menu.add",
      () => vtt.ui.menu.add({ id: "nivel21:debug", title: "Debug", icon: "tool", order: 2 }, () => debugPanel.open()),
      () => {},
    );
  };
  if (debugOn()) showDebugMenu();
  else if (tracer.recording) tracer.setRecording(false);
  const debug = (on = true) => {
    if (on) {
      globalThis.localStorage?.setItem(DEBUG_MODE, "1");
      showDebugMenu();
      debugPanel.open();
      return "Modo debug activado: Nivel21 › Debug. Para apagarlo: O20.debug(false)";
    }
    globalThis.localStorage?.removeItem(DEBUG_MODE);
    debugPanel.close();
    tracer.setRecording(false);
    debugMenu?.();
    debugMenu = null;
    return "Modo debug apagado.";
  };

  Object.defineProperty(window, "O20", {
    value: Object.freeze({
      /** What's running, what failed and what the adapter is missing. */
      diagnostics,
      /** The extension's base URL (npm run reload uses it). */
      extensionUrl: hello.extensionUrl,
      /** Turns debug mode on (the panel, in the "Nivel21" menu too) and opens it; debug(false) turns it off. */
      debug,
      config: () => config.open(),
    }),
  });
}
