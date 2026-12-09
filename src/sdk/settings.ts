/*
 * Settings: what each feature declares (SettingSpec) with the user's
 * values, kept as one record in the toolkit's storage. A setting nobody
 * declared can't be read or written.
 */
import type { ScopedStorage } from "./bridge.ts";
import { UsageError } from "./errors.ts";
import type { Off, QuestionSpec, SettingSpec, SettingValue } from "./types.ts";

const NAME = /^[\w.-]{1,48}$/;

export class Settings {
  readonly specs = new Map<string, SettingSpec>();
  readonly questions: { owner: string; question: QuestionSpec }[] = [];
  private values: Record<string, SettingValue> = {};
  private readonly watchers = new Map<string, Set<(value: SettingValue) => void>>();
  private saving: Promise<void> = Promise.resolve();

  constructor(private readonly storage: ScopedStorage) {}

  async load(): Promise<void> {
    const stored = await this.storage.get<Record<string, SettingValue>>("settings");
    this.values = stored && typeof stored === "object" ? stored : {};
  }

  declare(owner: string, specs: readonly SettingSpec[], questions: readonly QuestionSpec[]): void {
    for (const spec of specs) {
      if (!NAME.test(spec.name)) throw new UsageError(`${owner}: nombre de ajuste inválido: ${spec.name}`);
      if (this.specs.has(spec.name)) throw new UsageError(`${owner}: el ajuste ${spec.name} ya está declarado`);
      this.specs.set(spec.name, spec);
    }
    for (const question of questions) this.questions.push({ owner, question });
  }

  get(name: string): SettingValue | undefined {
    const spec = this.specs.get(name);
    if (!spec) return undefined;
    const value = this.values[name];
    return value !== undefined && coerce(spec, value) === value ? value : spec.default;
  }

  /** Sets a value as the user typed it (coerced to the setting's type). */
  async set(name: string, value: unknown): Promise<void> {
    const spec = this.specs.get(name);
    if (!spec) throw new UsageError(`ajuste no declarado: ${name}`);
    const next = coerce(spec, value);
    if (this.get(name) === next) return;
    this.values = { ...this.values, [name]: next };
    for (const fn of this.watchers.get(name) ?? []) fn(next);
    // One write at a time, in order: the last one wins.
    this.saving = this.saving.then(() => this.storage.set("settings", this.values)).catch(() => {});
    await this.saving;
  }

  /** fn(value) now and on every change. */
  watch(name: string, fn: (value: SettingValue) => void): Off {
    if (!this.specs.has(name)) throw new UsageError(`ajuste no declarado: ${name}`);
    let set = this.watchers.get(name);
    if (!set) this.watchers.set(name, (set = new Set()));
    set.add(fn);
    fn(this.get(name) as SettingValue);
    return () => void set.delete(fn);
  }
}

/** A value as if the user set it: the setting's type and bounds (the default when it can't be). */
export function coerce(spec: SettingSpec, value: unknown): SettingValue {
  if (value === null || value === undefined) return spec.default;
  switch (spec.type) {
    case "boolean":
      return typeof value === "boolean" ? value : value === "true";
    case "number": {
      let n = Number(value);
      if (!Number.isFinite(n)) return spec.default;
      if (spec.min !== undefined) n = Math.max(spec.min, n);
      if (spec.max !== undefined) n = Math.min(spec.max, n);
      return n;
    }
    case "select":
      return spec.options.some((o) => o.value === value) ? (value as string) : spec.default;
    case "color":
      return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value : spec.default;
    default:
      return String(value).slice(0, 200);
  }
}
