/*
 * The action bars: every bar the VTT renders goes through the features'
 * providers (items added at the start or the end) and then their
 * transformers (each on the previous list), in order. The VTT renders
 * synchronously: an answer that is a promise renders the last known list
 * and re-renders when it arrives.
 */
import type { VttAdapter } from "./adapter.ts";
import type { Actor, BarItem, BarItemState } from "./types.ts";

type Context = "board" | "panel";
type Answer = BarItem[] | Promise<BarItem[]> | null | undefined;

interface Step {
  owner: string;
  id: string;
  order: number;
  position: "start" | "end" | "transform";
  fn: (items: BarItem[], actor: Actor | null, context: Context) => Answer;
}

export class Bar {
  private steps: Step[] = [];
  private readonly answers = new Map<string, BarItem[]>();
  private readonly last = new Map<string, BarItem[]>();
  private readonly itemSubs = new Set<(event: { actor: Actor | null; context: Context; items: BarItem[] }) => void>();
  private readonly states = new Map<string, Record<string, BarItemState>>();
  private readonly nested = new Set<string>();

  constructor(private readonly vtt: VttAdapter) {}

  add(step: Step): () => void {
    this.remove(step.owner, step.id);
    this.steps = [...this.steps, step].sort((a, b) => a.order - b.order);
    this.refresh();
    return () => this.remove(step.owner, step.id);
  }

  remove(owner: string, id: string): void {
    const before = this.steps.length;
    this.steps = this.steps.filter((s) => !(s.owner === owner && s.id === id));
    if (this.steps.length !== before) this.refresh();
  }

  /** Forgets an owner's answers: the next render asks again. */
  invalidate(owner: string): void {
    for (const key of [...this.answers.keys()]) if (key.startsWith(`${owner}/`)) this.answers.delete(key);
    this.vtt.bar.rerender();
  }

  onItems(fn: (event: { actor: Actor | null; context: Context; items: BarItem[] }) => void): () => void {
    this.itemSubs.add(fn);
    this.refresh();
    return () => {
      this.itemSubs.delete(fn);
      this.refresh();
    };
  }

  /** The last list shown for an actor. */
  items(actor: Actor): BarItem[] | null {
    return structuredClone(this.last.get(`${actor.type}:${actor.id}`) ?? null);
  }

  setStates(owner: string, states: Record<string, BarItemState> | null): void {
    if (states) this.states.set(owner, states);
    else this.states.delete(owner);
    const merged = new Map<string, BarItemState>();
    for (const map of this.states.values()) for (const [k, v] of Object.entries(map)) merged.set(k, { ...merged.get(k), ...v });
    this.vtt.bar.setStates(merged);
  }

  setNested(owner: string, on: boolean): void {
    if (on) this.nested.add(owner);
    else this.nested.delete(owner);
    this.vtt.bar.setNested(this.nested.size > 0);
  }

  dropOwner(owner: string): void {
    this.steps = this.steps.filter((s) => s.owner !== owner);
    if (this.states.has(owner)) this.setStates(owner, null);
    if (this.nested.has(owner)) this.setNested(owner, false);
    this.refresh();
  }

  /** The builder is set only while someone needs it. */
  private refresh() {
    const wanted = this.steps.length > 0 || this.itemSubs.size > 0;
    this.vtt.bar.setBuilder(wanted ? (items, actor, context) => this.build(items, actor, context) : null);
    if (wanted) this.vtt.bar.rerender();
  }

  private build(vttItems: BarItem[], actor: Actor | null, context: Context): BarItem[] {
    const who = actor ? `${actor.type}:${actor.id}` : "-";
    const start: BarItem[] = [];
    const end: BarItem[] = [];
    let list = vttItems;
    for (const step of this.steps.filter((s) => s.position !== "transform")) {
      const items = this.answer(`${step.owner}/${step.id}/${who}/${context}`, () => step.fn([], actor, context));
      // A feature's tabs are its own: prefixed like its ids.
      const owned = (items ?? []).map((i) =>
        i.tab ? { ...i, tab: { id: `${step.owner}:${String(i.tab.id)}`, label: String(i.tab.label).slice(0, 40) } } : i,
      );
      (step.position === "start" ? start : end).push(...owned);
    }
    list = [...start, ...list, ...end];
    for (const step of this.steps.filter((s) => s.position === "transform")) {
      const input = list;
      list = this.answer(`${step.owner}/${step.id}/${who}/${context}`, () => step.fn(structuredClone(input), actor, context)) ?? list;
    }
    if (actor) this.last.set(who, list);
    for (const fn of this.itemSubs) fn({ actor, context, items: structuredClone(list) });
    return list;
  }

  /** A step's answer now: a promise renders what was known and re-renders when it resolves. */
  private answer(key: string, run: () => Answer): BarItem[] | null {
    const result = run();
    if (!(result instanceof Promise)) return result ?? null;
    void result.then((items) => {
      if (JSON.stringify(items) === JSON.stringify(this.answers.get(key))) return;
      this.answers.set(key, items ?? []);
      this.vtt.bar.rerender();
    });
    return this.answers.get(key) ?? null;
  }
}
