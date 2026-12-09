import { describe, expect, it } from "vitest";
import { Hooks, type HookResult } from "../../src/sdk/hooks.ts";

describe("hooks encadenados", () => {
  it("se instala solo mientras hay alguno; cambios en cadena, el que corta gana", async () => {
    let run: ((v: { text: string }) => Promise<HookResult<{ text: string }, { text: string } | { drop: true }>>) | null = null;
    const hooks = new Hooks<{ text: string }, { text: string } | { drop: true }>(
      (fn) => (run = fn),
      (v, answer) => ("drop" in answer ? { stop: true } : { value: { text: answer.text } }),
    );
    const offA = hooks.add((v) => ({ text: `${v.text}!` }));
    const offB = hooks.add((v) => (v.text === "hola!" ? { drop: true } : { text: v.text }));
    expect(await run!({ text: "chau" })).toEqual({ value: { text: "chau!" }, stopped: null });
    expect(await run!({ text: "hola" })).toEqual({ value: { text: "hola!" }, stopped: { drop: true } });
    offA();
    offB();
    expect(run).toBeNull();
  });
});
