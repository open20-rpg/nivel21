/*
 * The trace for the debug panel (debug.ts): what crosses each boundary.
 *
 *   feature → SDK      a feature calling its api
 *   SDK → adapter      every adapter method
 *   adapter → SDK      the events the adapter calls back (callbacks)
 *   adapter → mesa     what the adapter asks the VTT (it records it: tracer.vtt)
 *   error              what errors.ts reports
 *
 * Every call is counted, always (cheap). The detail (args and result as
 * short text) is kept only while recording, which the panel turns on and
 * this browser remembers ("nivel21.debug"). Nothing here may throw into
 * the code it watches, and nothing goes to the console.
 */

export type Layer = "feature" | "adapter" | "event" | "vtt" | "error";

export interface Entry {
  seq: number;
  time: number;
  layer: Layer;
  /** Who made the call: a feature's id, "sdk" or "adapter". */
  source: string;
  path: string;
  args: string;
  result: string;
  error: string | null;
  ms: number | null;
}

export interface Counter {
  calls: number;
  errors: number;
  ms: number;
}

const KEY = "nivel21.debug";
const MAX_ENTRIES = 3000;

/** Calls made on every frame or pointer move: hidden by default in the panel. */
const NOISY = [/^(page|isDark|me|players|version|campaign)$/, /^tokens\.get$/, /^board\.(view|pointer|onFrame)/, /^camera\.get$/];
export const isNoisy = (path: string) => NOISY.some((pattern) => pattern.test(path));

/** A short, safe text of any value (DOM nodes, functions, cycles…). */
export function preview(value: unknown, max = 240): string {
  if (value === undefined) return "";
  let text: string;
  try {
    const seen = new WeakSet<object>();
    text =
      JSON.stringify(value, (_key, v: unknown) => {
        if (typeof v === "function") return `ƒ ${(v as { name?: string }).name || "anon"}`;
        if (typeof Node !== "undefined" && v instanceof Node) return `<${v.nodeName.toLowerCase()}>`;
        if (v instanceof Error) return `${v.name}: ${v.message}`;
        if (v && typeof v === "object") {
          if (seen.has(v)) return "[ciclo]";
          seen.add(v);
        }
        return v;
      }) ?? String(value);
  } catch {
    text = String(value);
  }
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

class Tracer {
  recording = globalThis.localStorage?.getItem(KEY) === "1";
  paused = false;
  readonly entries: Entry[] = [];
  readonly counters = new Map<string, Counter>();
  private readonly listeners = new Set<() => void>();
  private readonly stack: string[] = [];
  private seq = 0;

  setRecording(on: boolean): void {
    this.recording = on;
    if (on) globalThis.localStorage?.setItem(KEY, "1");
    else globalThis.localStorage?.removeItem(KEY);
    this.changed();
  }

  /** Who is running now: the feature whose code is on the stack, or "sdk". */
  current(): string {
    return this.stack[this.stack.length - 1] ?? "sdk";
  }

  /** Runs fn as `who`: what it calls (synchronously) is attributed to it. */
  as<R>(who: string, fn: () => R): R {
    this.stack.push(who);
    try {
      return fn();
    } finally {
      this.stack.pop();
    }
  }

  record(
    layer: Layer,
    path: string,
    details: { source?: string; args?: unknown; result?: unknown; error?: unknown; ms?: number | null },
  ): void {
    const key = `${layer} ${path}`;
    const counter = this.counters.get(key) ?? { calls: 0, errors: 0, ms: 0 };
    counter.calls++;
    if (details.error !== undefined) counter.errors++;
    counter.ms += details.ms ?? 0;
    this.counters.set(key, counter);
    if (this.recording && !this.paused) {
      this.entries.push({
        seq: ++this.seq,
        time: Date.now(),
        layer,
        source: details.source ?? this.current(),
        path,
        args: preview(details.args),
        result: preview(details.result),
        error: details.error === undefined ? null : preview(details.error),
        ms: details.ms ?? null,
      });
      if (this.entries.length > MAX_ENTRIES) this.entries.splice(0, this.entries.length - MAX_ENTRIES);
    }
    this.changed();
  }

  /** The adapter asking the VTT for something (its extensions API, a request…). */
  vtt(path: string, args?: unknown, result?: unknown): void {
    this.record("vtt", path, { source: "adapter", args, result });
  }

  clear(): void {
    this.entries.length = 0;
    this.counters.clear();
    this.changed();
  }

  onChange(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  }

  private changed() {
    for (const fn of this.listeners) fn();
  }
}

export const tracer = new Tracer();

/**
 * The same object with every method traced at `layer` (nested objects too).
 * source: whose calls they are (a feature's api), else whoever is running.
 * events: functions passed in are traced when called back (adapter → SDK).
 */
export function traced<T extends object>(target: T, layer: Layer, options: { source?: string; events?: boolean } = {}, path = ""): T {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(target)) {
    const where = `${path}${key}`;
    if (typeof value === "function") out[key] = tracedFn(target, value as (...args: unknown[]) => unknown, layer, where, options);
    else if (value && typeof value === "object" && !Array.isArray(value)) out[key] = traced(value as object, layer, options, `${where}.`);
    else out[key] = value;
  }
  return out as T;
}

function tracedFn(
  self: object,
  fn: (...args: unknown[]) => unknown,
  layer: Layer,
  path: string,
  options: { source?: string; events?: boolean },
) {
  return (...args: unknown[]) => {
    const source = options.source ?? tracer.current();
    const passed = options.events
      ? args.map((arg) =>
          typeof arg === "function"
            ? (...back: unknown[]) => {
                tracer.record("event", path, { source: "adapter", args: back });
                return (arg as (...a: unknown[]) => unknown)(...back);
              }
            : arg,
        )
      : args;
    const start = performance.now();
    const run = () => fn.apply(self, passed);
    let result: unknown;
    try {
      result = options.source ? tracer.as(options.source, run) : run();
    } catch (error) {
      tracer.record(layer, path, { source, args, error, ms: performance.now() - start });
      throw error;
    }
    if (result instanceof Promise)
      void result.then(
        (value) => tracer.record(layer, path, { source, args, result: value, ms: performance.now() - start }),
        (error) => tracer.record(layer, path, { source, args, error, ms: performance.now() - start }),
      );
    else tracer.record(layer, path, { source, args, result, ms: performance.now() - start });
    return result;
  };
}
