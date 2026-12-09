/*
 * The bridge between the page (MAIN world: runtime and plugin) and the
 * extension's isolated world (src/entries/bridge.ts), the only code that
 * touches chrome.*. Requests and responses are DOM events with JSON
 * strings as detail (objects don't cross worlds).
 */
export const BRIDGE_REQUEST = "nivel21:bridge-request";
export const BRIDGE_RESPONSE = "nivel21:bridge-response";

export interface BridgeMethods {
  /** What the page can't know by itself. */
  hello: { params: Record<string, never>; result: { extensionUrl: string; version: string } };
  storageGet: { params: { scope: string; key: string }; result: unknown };
  storageSet: { params: { scope: string; key: string; value: unknown }; result: true };
  storageRemove: { params: { scope: string; key: string }; result: true };
}

export type BridgeMethod = keyof BridgeMethods;

export interface BridgeRequest {
  id: number;
  method: string;
  params?: unknown;
}

export type BridgeResponse = { id: number; ok: true; result: unknown } | { id: number; ok: false; error: string };

/** Scopes: "feature:<id>" (a feature's data) or "#toolkit" (the runtime's: settings…). Keys: [\w.:-]. */
export const SCOPE = /^(feature:[a-z0-9-]{1,41}|#toolkit)$/;
export const KEY = /^[\w.:-]{1,120}$/;

/** chrome.storage.local key of a scope's key; "|" is in no scope nor key, so they never collide. */
export const storageKey = (scope: string, key: string) => `nivel21.data.${scope}|${key}`;
