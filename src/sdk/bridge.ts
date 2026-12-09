/*
 * The page's side of the bridge (src/shared/bridge-protocol.ts): calls into
 * the extension's isolated world, and the storage built on it.
 */
import {
  BRIDGE_REQUEST,
  BRIDGE_RESPONSE,
  KEY,
  type BridgeMethod,
  type BridgeMethods,
  type BridgeResponse,
} from "../shared/bridge-protocol.ts";
import { UsageError } from "./errors.ts";

const TIMEOUT_MS = 5000;

export interface Bridge {
  call<M extends BridgeMethod>(method: M, params: BridgeMethods[M]["params"]): Promise<BridgeMethods[M]["result"]>;
}

export function domBridge(doc: Document): Bridge {
  let seq = 0;
  const pending = new Map<
    number,
    { resolve: (value: unknown) => void; reject: (error: Error) => void; timer: ReturnType<typeof setTimeout> }
  >();
  doc.addEventListener(BRIDGE_RESPONSE, (event) => {
    let response: BridgeResponse;
    try {
      response = JSON.parse(String((event as CustomEvent).detail)) as BridgeResponse;
    } catch {
      return;
    }
    const entry = pending.get(response.id);
    if (!entry) return;
    pending.delete(response.id);
    clearTimeout(entry.timer);
    if (response.ok) entry.resolve(response.result);
    else entry.reject(new Error(response.error));
  });
  return {
    call(method, params) {
      const id = ++seq;
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          pending.delete(id);
          reject(new Error(`el puente de la extensión no respondió (${method})`));
        }, TIMEOUT_MS);
        pending.set(id, { resolve: resolve as (value: unknown) => void, reject, timer });
        doc.dispatchEvent(new CustomEvent(BRIDGE_REQUEST, { detail: JSON.stringify({ id, method, params }) }));
      });
    },
  };
}

export interface ScopedStorage {
  get<T = unknown>(key: string): Promise<T | null>;
  set(key: string, value: unknown): Promise<void>;
  remove(key: string): Promise<void>;
}

const MAX_VALUE_CHARS = 100_000;

export function scopedStorage(bridge: Bridge, scope: string): ScopedStorage {
  const checkKey = (key: string) => {
    if (typeof key !== "string" || !KEY.test(key)) throw new UsageError(`clave inválida: ${String(key)}`);
  };
  return {
    async get<T>(key: string) {
      checkKey(key);
      return ((await bridge.call("storageGet", { scope, key })) ?? null) as T | null;
    },
    async set(key, value) {
      checkKey(key);
      const json = JSON.stringify(value ?? null);
      if (json.length > MAX_VALUE_CHARS) throw new UsageError("valor demasiado grande");
      await bridge.call("storageSet", { scope, key, value: JSON.parse(json) as unknown });
    },
    async remove(key) {
      checkKey(key);
      await bridge.call("storageRemove", { scope, key });
    },
  };
}
