/*
 * Runs each feature while its switch (the setting named like its id, and
 * the one it `requires`) is on, starting and stopping it live, each in its
 * own Scope. A feature that throws MAX_ERRORS times within a minute (or
 * whose start throws) is turned off until the page reloads. Errors that
 * aren't its fault (NotImplementedError, UsageError) are reported, not
 * counted.
 */
import { NotImplementedError, UsageError, report } from "./errors.ts";
import type { FeatureApi, FeatureDefinition, Stop } from "./feature.ts";
import { Scope } from "./scope.ts";
import { traced, tracer } from "./trace.ts";
import type { Settings } from "./settings.ts";
import type { Page } from "./types.ts";

const MAX_ERRORS = 3;
const WINDOW_MS = 60_000;

export type FeatureState = "stopped" | "running" | "unsupported" | "failed";

interface Entry {
  def: FeatureDefinition;
  state: FeatureState;
  reason: string | null;
  errors: number[];
  scope: Scope | null;
  stop: Stop | null;
  queue: Promise<void>;
}

export class Loader {
  private readonly entries = new Map<string, Entry>();

  constructor(
    private readonly settings: Settings,
    private readonly page: Page,
    private readonly makeApi: (def: FeatureDefinition, scope: Scope) => FeatureApi,
    private readonly notify: (text: string) => void,
  ) {}

  register(defs: readonly FeatureDefinition[]): void {
    for (const def of defs) this.settings.declare(def.id, def.settings ?? [], def.questions ?? []);
    for (const def of defs) {
      const entry: Entry = { def, state: "stopped", reason: null, errors: [], scope: null, stop: null, queue: Promise.resolve() };
      this.entries.set(def.id, entry);
      if (!(def.pages ?? ["board"]).includes(this.page)) continue;
      const switches = [def.id, this.settings.specs.get(def.id)?.requires].filter((n): n is string => !!n && this.settings.specs.has(n));
      if (!switches.length) {
        this.toggle(entry, true);
        continue;
      }
      for (const name of switches)
        this.settings.watch(name, () =>
          this.toggle(
            entry,
            switches.every((n) => this.settings.get(n) === true),
          ),
        );
    }
  }

  private toggle(entry: Entry, on: boolean) {
    // One change at a time, in order.
    entry.queue = entry.queue.then(() => (on ? this.start(entry) : this.halt(entry)));
  }

  private async start(entry: Entry) {
    if (entry.state === "running" || entry.state === "failed") return;
    const scope = new Scope((where, error) => this.failure(entry, where, error), entry.def.id);
    entry.scope = scope;
    entry.state = "running";
    entry.reason = null;
    try {
      const api = traced(this.makeApi(entry.def, scope), "feature", { source: entry.def.id });
      const stop = await tracer.as(entry.def.id, () => entry.def.start(api));
      entry.stop = typeof stop === "function" ? stop : null;
    } catch (error) {
      report(`${entry.def.id}.start`, error);
      await this.halt(entry);
      entry.reason = error instanceof Error ? error.message : String(error);
      if (error instanceof NotImplementedError) entry.state = "unsupported";
      else {
        entry.state = "failed";
        this.notify(`«${entry.def.id}» no pudo arrancar y quedó desactivada hasta que recargues la página.`);
      }
    }
  }

  private async halt(entry: Entry) {
    const { scope, stop } = entry;
    entry.scope = entry.stop = null;
    if (entry.state === "running") entry.state = "stopped";
    try {
      await stop?.();
    } catch (error) {
      report(`${entry.def.id}.stop`, error);
    }
    scope?.dispose();
  }

  private failure(entry: Entry, where: string, error: unknown) {
    report(`${entry.def.id}: ${where}`, error);
    if (error instanceof NotImplementedError || error instanceof UsageError) return;
    const now = Date.now();
    entry.errors = [...entry.errors.filter((t) => now - t < WINDOW_MS), now];
    if (entry.errors.length < MAX_ERRORS || entry.state !== "running") return;
    entry.state = "failed";
    entry.reason = `falló ${MAX_ERRORS} veces seguidas`;
    entry.queue = entry.queue.then(() => this.halt(entry));
    this.notify(`«${entry.def.id}» falló varias veces y se desactivó hasta que recargues la página.`);
  }

  /** Resolves once every pending start/stop has run. */
  async settled(): Promise<void> {
    await Promise.all([...this.entries.values()].map((e) => e.queue));
  }

  list(): { id: string; state: FeatureState; reason: string | null }[] {
    return [...this.entries.values()].map((e) => ({ id: e.def.id, state: e.state, reason: e.reason }));
  }
}
