/*
 * A running feature's scope: its callbacks run isolated (what they throw
 * goes to onError, never to the VTT or to other features) and everything
 * it registered is undone when it stops.
 */
import { tracer } from "./trace.ts";
import type { Off } from "./types.ts";

export class Scope {
  private offs: Off[] = [];
  active = true;

  constructor(
    private readonly onError: (where: string, error: unknown) => void,
    /** Whose scope it is (a feature's id): what its callbacks do is attributed to it in the debug panel. */
    private readonly owner = "sdk",
  ) {}

  /** fn isolated: its errors (thrown or rejected) go to onError; nothing runs once stopped. */
  wrap<A extends unknown[], R>(where: string, fn: (...args: A) => R): (...args: A) => R | undefined {
    return (...args: A) => {
      if (!this.active) return undefined;
      try {
        const result = tracer.as(this.owner, () => fn(...args));
        if (result instanceof Promise) return result.catch((error: unknown) => this.onError(where, error)) as R;
        return result;
      } catch (error) {
        this.onError(where, error);
        return undefined;
      }
    };
  }

  /** Keeps `off` to run when the feature stops; returns it (run once, whoever runs it first). */
  add(off: Off): Off {
    let done = false;
    const once = () => {
      if (done) return;
      done = true;
      this.offs = this.offs.filter((o) => o !== once);
      try {
        off();
      } catch (error) {
        this.onError("limpieza", error);
      }
    };
    if (!this.active) once();
    else this.offs.push(once);
    return once;
  }

  dispose(): void {
    this.active = false;
    for (const off of this.offs.splice(0).reverse()) off();
  }
}
