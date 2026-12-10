/*
 * Nivel20's PlayCanvas app: its bundle never exposes it (no `pc`, no
 * global), so src/entries/playcanvas.ts catches it while the page loads
 * (document_start, MAIN world) and leaves it under APP_KEY on window, as a
 * promise, for the adapter. Only the adapter uses it, and only to draw in
 * this client's own scene.
 *
 * How: Function.prototype.call is wrapped. The engine's event emitter calls
 * `callback.call(scope, …)` and the scope (or an argument) is an engine
 * object that leads to the app (appNear); the first one found keeps it and
 * every patch is undone right away.
 *
 * The catch: Nivel20's runtime hardens the page — it reads each intrinsic
 * with Object.getOwnPropertyDescriptor, checks it's native with
 * `Function.prototype.toString`, and locks it with Object.defineProperty
 * (writable:false, configurable:false). Left alone it would replace our
 * `call` with a fresh native and freeze it, so the hunt would die after a
 * few hundred ms. So we also wrap, before the runtime, the very tools it
 * hardens with — defineProperty, getOwnPropertyDescriptor and freeze — so
 * that, only for our own patched slots and only while hunting:
 *
 * - defineProperty/freeze pretend to lock them but don't: our wrappers stay
 *   in place and still configurable, so we can undo them later.
 * - getOwnPropertyDescriptor reports them as already locked, and every
 *   wrapper's toString says `[native code]`, so the runtime's integrity
 *   check sees untouched natives.
 *
 * Everything else passes straight through to the real primitive. Once the
 * app is found (or GIVE_UP_MS passes), every slot is restored to its native
 * and the lock the runtime asked for is finally applied, leaving the page
 * exactly as the runtime intended.
 */

/** window[APP_KEY]: Promise<the app | null> (non-enumerable). */
export const APP_KEY = Symbol.for("open20.nivel21.playcanvas-app");

const GIVE_UP_MS = 15_000;

/** What the adapter sees of the app (the PlayCanvas AppBase). */
export interface PlayCanvasApp {
  root: object;
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;

/** The app, if `value` (an engine object: entity, component, system…) leads to it. */
export function appNear(value: unknown): PlayCanvasApp | null {
  if (!isObject(value)) return null;
  const at = (o: unknown, key: string): unknown => (isObject(o) ? o[key] : undefined);
  for (const candidate of [value._app, at(value.entity, "_app"), at(value.system, "app"), at(value.root, "_app"), at(value.xr, "app")]) {
    if (isObject(candidate) && isObject(candidate.root)) return candidate as unknown as PlayCanvasApp;
  }
  return null;
}

type AnyFn = (...args: never[]) => unknown;
type Desc = PropertyDescriptor;

interface Slot {
  host: object;
  key: string;
  wrapper: AnyFn;
  original: Desc; // the native descriptor, captured before patching
  lock: Desc | null; // what the runtime asked to redefine it to (merged), null if untouched
}

/** Starts the hunt on `win` (once). Returns window[APP_KEY]. */
export function captureApp(win: Window & typeof globalThis = window): Promise<PlayCanvasApp | null> {
  const existing = (win as unknown as Record<symbol, Promise<PlayCanvasApp | null> | undefined>)[APP_KEY];
  if (existing) return existing;

  const FnProto = win.Function.prototype;
  const ObjectCtor = win.Object;
  // Saved natives: the patches route through these, never through the live slots.
  const native = {
    defineProperty: ObjectCtor.defineProperty,
    getOwnPropertyDescriptor: ObjectCtor.getOwnPropertyDescriptor,
    freeze: ObjectCtor.freeze,
    toString: FnProto.toString,
    apply: win.Reflect.apply,
    setTimeout: win.setTimeout.bind(win),
    clearTimeout: win.clearTimeout.bind(win),
  };

  let resolve!: (app: PlayCanvasApp | null) => void;
  const found = new win.Promise<PlayCanvasApp | null>((r) => (resolve = r));
  // Configurable: the adapter takes it and deletes it.
  native.defineProperty(win, APP_KEY, { value: found, configurable: true });

  let hunting = true;
  let checking = false; // a getter or Proxy trap that calls .call while we look

  const slots = new win.Map<object, Map<string, Slot>>();
  const names = new win.Map<AnyFn, string>();
  const slotOf = (host: unknown, key: unknown): Slot | undefined =>
    typeof key === "string" ? slots.get(host as object)?.get(key) : undefined;

  // The patches. Their real name is overwritten by toString below, so the
  // shorthand names here don't matter.
  const patches = {
    call(this: AnyFn, thisArg: unknown, ...args: unknown[]): unknown {
      if (hunting && !checking) {
        checking = true;
        try {
          let app = appNear(thisArg);
          for (let i = 0; !app && i < args.length; i++) app = appNear(args[i]);
          if (app) finish(app);
        } catch {
          // a getter that throws: not the app
        } finally {
          checking = false;
        }
      }
      return native.apply(this, thisArg, args);
    },
    toString(this: unknown): string {
      const name = names.get(this as AnyFn);
      return name !== undefined ? `function ${name}() { [native code] }` : (native.apply(native.toString, this, []) as string);
    },
    defineProperty(target: object, key: PropertyKey, desc: Desc): object {
      const slot = hunting ? slotOf(target, key) : undefined;
      if (slot) {
        slot.lock = { ...(slot.lock ?? {}), ...desc }; // remember it, but don't really touch our patch
        return target;
      }
      return native.defineProperty(target, key, desc);
    },
    getOwnPropertyDescriptor(target: object, key: PropertyKey): Desc | undefined {
      const base = native.getOwnPropertyDescriptor(target, key);
      const slot = hunting ? slotOf(target, key) : undefined;
      if (base && slot?.lock) {
        if ("writable" in slot.lock) base.writable = slot.lock.writable;
        if ("configurable" in slot.lock) base.configurable = slot.lock.configurable;
      }
      return base; // base.value is our wrapper, whose toString reads native
    },
    freeze<T extends object>(target: T): T {
      const host = hunting ? slots.get(target) : undefined;
      if (host) {
        host.forEach((slot) => (slot.lock = { ...(slot.lock ?? {}), writable: false, configurable: false }));
        return target; // pretend to freeze; finish() does it for real at the end
      }
      return native.freeze(target);
    },
  };

  const define = (host: object, key: keyof typeof patches, display: string) => {
    const wrapper = patches[key] as AnyFn;
    names.set(wrapper, display);
    const original = native.getOwnPropertyDescriptor(host, key) as Desc;
    let byHost = slots.get(host);
    if (!byHost) slots.set(host, (byHost = new win.Map<string, Slot>()));
    byHost.set(key, { host, key, wrapper, original, lock: null });
    native.defineProperty(host, key, { value: wrapper, writable: true, enumerable: false, configurable: true });
  };

  const timer = native.setTimeout(() => finish(null), GIVE_UP_MS);

  function finish(app: PlayCanvasApp | null) {
    if (!hunting) return;
    hunting = false;
    native.clearTimeout(timer);
    slots.forEach((byHost) =>
      byHost.forEach((slot) => {
        const desc: Desc = { ...slot.original }; // the native value, with its original attributes
        if (slot.lock) {
          if ("writable" in slot.lock) desc.writable = slot.lock.writable;
          if ("configurable" in slot.lock) desc.configurable = slot.lock.configurable;
        }
        native.defineProperty(slot.host, slot.key, desc);
      }),
    );
    resolve(app);
  }

  // Patch toString first so, while the rest install, they already read native.
  define(FnProto, "toString", "toString");
  define(FnProto, "call", "call");
  define(ObjectCtor, "getOwnPropertyDescriptor", "getOwnPropertyDescriptor");
  define(ObjectCtor, "freeze", "freeze");
  define(ObjectCtor, "defineProperty", "defineProperty");
  return found;
}
