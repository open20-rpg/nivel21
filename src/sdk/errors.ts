/*
 * The toolkit's errors. A feature's own error counts against it (loader.ts);
 * these two don't:
 * - UsageError: the feature called the api wrong (bad argument).
 * - NotImplementedError: the adapter doesn't do that yet for this VTT.
 * Reported errors go to the debug panel (trace.ts), never to the console.
 */
import { tracer } from "./trace.ts";

export class UsageError extends Error {
  override name = "UsageError";
}

export class NotImplementedError extends Error {
  override name = "NotImplementedError";
  constructor(readonly method: string) {
    super(`${method}: todavía no implementado en esta mesa`);
  }
}

export interface ErrorRecord {
  at: number;
  where: string;
  message: string;
}

/** The last errors, for O20.diagnostics(). */
export const recentErrors: ErrorRecord[] = [];
const notImplemented = new Set<string>();

/** Keeps an error for the debug panel (a missing adapter method, once). */
export function report(where: string, error: unknown): void {
  const message = error instanceof Error ? error.message : String(error);
  if (error instanceof NotImplementedError) {
    if (notImplemented.has(error.method)) return;
    notImplemented.add(error.method);
  }
  recentErrors.push({ at: Date.now(), where, message });
  if (recentErrors.length > 50) recentErrors.shift();
  tracer.record("error", where, { error });
}

/** The adapter methods asked for and not implemented yet (on this page). */
export const missingMethods = (): string[] => [...notImplemented].sort();
