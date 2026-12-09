/*
 * Bridge (the extension's isolated world): the only code with chrome.*.
 * The runtime in the page asks through DOM events (src/shared/bridge-
 * protocol.ts). The page's own scripts can send those events too, so
 * every method here only touches the toolkit's own keys.
 */
import {
  BRIDGE_REQUEST,
  BRIDGE_RESPONSE,
  KEY,
  SCOPE,
  storageKey,
  type BridgeRequest,
  type BridgeResponse,
} from "../shared/bridge-protocol.ts";

const MAX_VALUE_CHARS = 100_000;

function scoped(params: unknown): { scope: string; key: string; value?: unknown } {
  const p = (params ?? {}) as { scope?: unknown; key?: unknown; value?: unknown };
  if (typeof p.scope !== "string" || !SCOPE.test(p.scope)) throw new Error("scope inválido");
  if (typeof p.key !== "string" || !KEY.test(p.key)) throw new Error("clave inválida");
  return { scope: p.scope, key: p.key, value: p.value };
}

const METHODS: Record<string, (params: unknown) => Promise<unknown>> = {
  async hello() {
    return { extensionUrl: chrome.runtime.getURL(""), version: chrome.runtime.getManifest().version };
  },
  async storageGet(params) {
    const { scope, key } = scoped(params);
    const k = storageKey(scope, key);
    return (await chrome.storage.local.get(k))[k] ?? null;
  },
  async storageSet(params) {
    const { scope, key, value } = scoped(params);
    if (JSON.stringify(value ?? null).length > MAX_VALUE_CHARS) throw new Error("valor demasiado grande");
    await chrome.storage.local.set({ [storageKey(scope, key)]: value ?? null });
    return true;
  },
  async storageRemove(params) {
    const { scope, key } = scoped(params);
    await chrome.storage.local.remove(storageKey(scope, key));
    return true;
  },
};

document.addEventListener(BRIDGE_REQUEST, async (event) => {
  let request: BridgeRequest;
  try {
    request = JSON.parse(String((event as CustomEvent).detail)) as BridgeRequest;
  } catch {
    return;
  }
  if (typeof request?.id !== "number") return;
  let response: BridgeResponse;
  try {
    const method = Object.hasOwn(METHODS, request.method) ? METHODS[request.method] : undefined;
    if (!method) throw new Error("método desconocido");
    response = { id: request.id, ok: true, result: await method(request.params) };
  } catch (error) {
    response = { id: request.id, ok: false, error: String((error as Error)?.message ?? error) };
  }
  document.dispatchEvent(new CustomEvent(BRIDGE_RESPONSE, { detail: JSON.stringify(response) }));
});
