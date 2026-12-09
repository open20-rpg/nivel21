/*
 * Nivel20 adapter — what it uses of Nivel20's page globals, and the one way
 * it wraps a Nivel20 function (patch): every wrap is listed in the
 * integrity report (debug panel › Integridad).
 */
import { tracer } from "../../sdk/trace.ts";

/** A jQuery collection, as far as the adapter uses it. */
export interface JQ {
  readonly length: number;
  readonly [index: number]: Element;
  data(key?: string): unknown;
}

interface Nivel20Globals {
  jQuery?: (target: Element | string) => JQ;
  createBar?: (element: JQ, items: unknown, ...rest: unknown[]) => unknown;
  sendChatMessage?: (text: string, options: Record<string, string>) => unknown;
}

export const nivel20 = () => window as unknown as Nivel20Globals;

/** jQuery's data of an element (Nivel20 keeps its state there). */
export function dataOf(element: Element, key?: string): unknown {
  const $ = nivel20().jQuery;
  if (!$) throw new Error("Nivel20 no cargó jQuery");
  return $(element).data(key);
}

const wrapped = new Set<string>();
/** The Nivel20 functions wrapped now. */
export const patches = (): string[] => [...wrapped].map((name) => `window.${name}`);

/**
 * Wraps Nivel20's window[name] once (wrap gets the original). Only Nivel20's
 * own functions: never anything its integrity checks watch.
 */
export function patch<K extends keyof Nivel20Globals>(
  name: K,
  wrap: (original: NonNullable<Nivel20Globals[K]>) => NonNullable<Nivel20Globals[K]>,
): void {
  if (wrapped.has(name)) return;
  const original = nivel20()[name];
  if (typeof original !== "function") throw new Error(`Nivel20 no tiene ${name}`);
  nivel20()[name] = wrap(original as NonNullable<Nivel20Globals[K]>);
  wrapped.add(name);
  tracer.vtt(`patch ${name}`, [], null);
}
