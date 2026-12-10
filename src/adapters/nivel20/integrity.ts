/*
 * Nivel20 adapter — integrity: the same checks Nivel20's board runs on the
 * page to detect tampering (its runtime reports them to its server as
 * "runtime:integrity"), repeated here read-only so the debug panel can show
 * whether the toolkit trips any of them. Nothing here changes anything.
 *
 * Nivel20 locks (non-writable, non-configurable) a list of intrinsics and
 * checks they're still native; it also checks WebSocket and looks for
 * accessors on Object.prototype with the names it uses for its app. Its
 * signals: intrinsic-modified, intrinsic-lock-failed, transport-modified,
 * prototype-accessor.
 */
import { patches } from "./globals.ts";
import type { IntegrityReport, IntegritySignal } from "../../sdk/adapter.ts";

// What Nivel20's board locks and checks (its runtime, v3.10.9).
const LOCKED: [label: string, target: () => object | undefined, keys: (string | symbol)[]][] = [
  ["Function.prototype", () => Function.prototype, ["call", "apply", "bind", "toString"]],
  ["Reflect", () => Reflect, ["apply", "construct", "get", "set", "defineProperty", "setPrototypeOf"]],
  [
    "Object",
    () => Object,
    [
      "defineProperty",
      "defineProperties",
      "getOwnPropertyDescriptor",
      "getOwnPropertyDescriptors",
      "getPrototypeOf",
      "setPrototypeOf",
      "assign",
      "keys",
      "values",
      "entries",
      "freeze",
    ],
  ],
  ["JSON", () => JSON, ["parse", "stringify"]],
  ["globalThis", () => globalThis, ["Map", "WeakMap", "Set", "WeakSet", "Array", "Promise", "Object", "Function"]],
  ["Map.prototype", () => Map.prototype, ["set", "get", "has", "delete", "clear", "forEach", "entries", "keys", "values", Symbol.iterator]],
  ["WeakMap.prototype", () => WeakMap.prototype, ["set", "get", "has", "delete"]],
  ["Set.prototype", () => Set.prototype, ["add", "has", "delete", "clear", "forEach", "values", "entries", Symbol.iterator]],
  ["WeakSet.prototype", () => WeakSet.prototype, ["add", "has", "delete"]],
  [
    "Array.prototype",
    () => Array.prototype,
    [
      "push",
      "pop",
      "shift",
      "unshift",
      "splice",
      "slice",
      "map",
      "filter",
      "forEach",
      "find",
      "some",
      "every",
      "reduce",
      "concat",
      "values",
      "entries",
      Symbol.iterator,
    ],
  ],
  ["Promise.prototype", () => Promise.prototype, ["then", "catch", "finally"]],
];
const ACCESSOR_NAMES = ["app", "_app", "root", "entity", "room", "state"];
const NATIVE = /^function\s*[^{}]*\{\s*\[native code]\s*}$/;

const toSource = Function.prototype.toString;
const isNative = (fn: unknown) => {
  if (typeof fn !== "function") return false;
  try {
    return NATIVE.test(Reflect.apply(toSource, fn, []) as string);
  } catch {
    return false;
  }
};

/** Who replaced a function, when it says so: New Relic's agent (loaded by Nivel20's own page) keeps the original under "nr@original:…". */
function causeOf(fn: unknown): string | null {
  if (typeof fn !== "function") return null;
  try {
    if (Object.getOwnPropertyNames(fn).some((name) => name.startsWith("nr@original")))
      return "el agente de New Relic que carga la propia página de Nivel20 (no es Nivel21)";
    if (Reflect.apply(toSource, fn, []).includes("nivel21")) return "Nivel21";
  } catch {
    return null;
  }
  return null;
}

export function integrityReport(): IntegrityReport {
  const signals: IntegritySignal[] = [];
  // Before the board's runtime runs, nothing is locked yet: only on the board it means something.
  const boardLoaded = !!(window as unknown as { extensions?: unknown }).extensions;
  for (const [label, target, keys] of LOCKED) {
    const object = target();
    if (!object) continue;
    for (const key of keys) {
      const name = `${label}.${String(key)}`;
      const descriptor = Object.getOwnPropertyDescriptor(object, key);
      if (!descriptor || !("value" in descriptor)) {
        signals.push({ id: "intrinsic-lock-failed", detail: `${name} no es un valor`, cause: null });
        continue;
      }
      if (!isNative(descriptor.value))
        signals.push({ id: "intrinsic-modified", detail: `${name} no es la función nativa`, cause: causeOf(descriptor.value) });
      if (boardLoaded && (descriptor.writable || descriptor.configurable))
        signals.push({ id: "intrinsic-lock-failed", detail: `${name} no quedó bloqueado`, cause: null });
    }
  }
  if (typeof WebSocket !== "undefined")
    for (const [name, fn] of [
      ["WebSocket", WebSocket],
      ["WebSocket.prototype.send", WebSocket.prototype?.send],
      ["WebSocket.prototype.addEventListener", WebSocket.prototype?.addEventListener],
    ] as const)
      if (!isNative(fn)) signals.push({ id: "transport-modified", detail: `${name} no es nativo`, cause: causeOf(fn) });
  for (const name of ACCESSOR_NAMES) {
    const descriptor = Object.getOwnPropertyDescriptor(Object.prototype, name);
    if (descriptor && (descriptor.get || descriptor.set))
      signals.push({
        id: "prototype-accessor",
        detail: `Object.prototype.${name} tiene getter/setter`,
        cause: causeOf(descriptor.get ?? descriptor.set),
      });
  }
  return {
    checked: Date.now(),
    status: boardLoaded ? (signals.length ? "signals" : "clean") : "unknown",
    signals,
    patches: patches(),
  };
}
