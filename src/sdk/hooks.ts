/*
 * Hooks several features can hold at once (chat intercept, before send,
 * decorate, dice intercept): the adapter holds one function, set only while
 * some feature has a hook, that asks them in order. `step` says what one
 * answer does: change the value the next one sees, or stop there (a drop,
 * a cancel, the first decoration).
 */
import type { Off } from "./types.ts";

export interface HookResult<A, R> {
  /** The value after every change. */
  value: A;
  /** The answer that stopped the chain, if one did. */
  stopped: R | null;
}

export class Hooks<A, R> {
  private list: { fn: (value: A) => R | Promise<R> }[] = [];

  constructor(
    private readonly install: (run: ((value: A) => Promise<HookResult<A, R>>) | null) => void,
    private readonly step: (value: A, answer: R) => { value: A } | { stop: true },
  ) {}

  add(fn: (value: A) => R | Promise<R>): Off {
    const hook = { fn };
    this.list.push(hook);
    if (this.list.length === 1) this.install((value) => this.run(value));
    return () => {
      this.list = this.list.filter((h) => h !== hook);
      if (!this.list.length) this.install(null);
    };
  }

  private async run(value: A): Promise<HookResult<A, R>> {
    for (const { fn } of [...this.list]) {
      const answer = await fn(structuredClone(value));
      if (answer == null) continue;
      const next = this.step(value, answer);
      if ("stop" in next) return { value, stopped: answer };
      value = next.value;
    }
    return { value, stopped: null };
  }
}
