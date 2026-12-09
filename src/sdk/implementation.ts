/*
 * How each adapter method is implemented, declared where it's written:
 *
 *   api      only the VTT's extensions API
 *   page     the VTT's page itself (DOM, classes, globals), nothing patched
 *   patch    wraps one of the VTT's own functions
 *   local    doesn't touch the VTT (the toolkit's own CSS…)
 *   pending  not implemented yet: throws NotImplementedError
 *
 * `uses` says what of the VTT it relies on. The debug panel lists it per
 * method: what's not "api" is what the VTT's extensions API could offer.
 * Every method of an adapter is declared (the contract test checks it).
 */
import { NotImplementedError } from "./errors.ts";

export type Kind = "api" | "page" | "patch" | "local" | "pending";

export interface Implementation {
  kind: Kind;
  uses: string[];
}

const HOW = Symbol("implementation");

function declare<F extends (...args: never[]) => unknown>(kind: Kind, uses: string[], fn: F): F {
  return Object.assign(fn, { [HOW]: { kind, uses } satisfies Implementation });
}

/** Only the VTT's extensions API (`uses`: its methods). */
export const api = <F extends (...args: never[]) => unknown>(uses: string[], fn: F): F => declare("api", uses, fn);
/** The VTT's page: DOM, classes, globals (`uses`: what of it). */
export const page = <F extends (...args: never[]) => unknown>(uses: string[], fn: F): F => declare("page", uses, fn);
/** Wraps one of the VTT's functions (`uses`: which, and what else). */
export const patch = <F extends (...args: never[]) => unknown>(uses: string[], fn: F): F => declare("patch", uses, fn);
/** Doesn't touch the VTT. */
export const local = <F extends (...args: never[]) => unknown>(fn: F): F => declare("local", [], fn);

/** A method not implemented yet (it throws NotImplementedError). */
export function notYet(method: string): never {
  return declare("pending", [], () => {
    throw new NotImplementedError(method);
  }) as never;
}

export function implementationOf(fn: unknown): Implementation | null {
  return typeof fn === "function" ? ((fn as { [HOW]?: Implementation })[HOW] ?? null) : null;
}

/** Every method of an adapter ("tokens.meta.get") with how it's implemented (null: not declared). */
export function implementations(adapter: object, path = ""): { method: string; implementation: Implementation | null }[] {
  return Object.entries(adapter).flatMap(([key, value]) => {
    if (typeof value === "function") return [{ method: `${path}${key}`, implementation: implementationOf(value) }];
    if (value && typeof value === "object" && !Array.isArray(value)) return implementations(value as object, `${path}${key}.`);
    return [];
  });
}
