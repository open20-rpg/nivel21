import { describe, expect, it } from "vitest";
import type { ScopedStorage } from "../../src/sdk/bridge.ts";
import { Settings, coerce } from "../../src/sdk/settings.ts";

const memory = (): ScopedStorage => {
  const data = new Map<string, unknown>();
  return {
    get: async <T>(key: string) => (data.get(key) ?? null) as T | null,
    set: async (key, value) => void data.set(key, value),
    remove: async (key) => void data.delete(key),
  };
};

describe("ajustes", () => {
  it("coerce respeta el tipo y los límites", () => {
    expect(coerce({ name: "a", label: "A", type: "number", default: 1, min: 0, max: 5 }, "9")).toBe(5);
    expect(coerce({ name: "a", label: "A", type: "number", default: 1 }, "x")).toBe(1);
    expect(coerce({ name: "a", label: "A", type: "select", default: "x", options: [{ value: "y", label: "Y" }] }, "z")).toBe("x");
    expect(coerce({ name: "a", label: "A", type: "color", default: "#000000" }, "#ABCDEF")).toBe("#ABCDEF");
  });

  it("guarda, avisa a quien observa y no acepta ajustes sin declarar", async () => {
    const settings = new Settings(memory());
    settings.declare("f", [{ name: "f", label: "F", type: "boolean", default: false }], []);
    const seen: unknown[] = [];
    settings.watch("f", (v) => seen.push(v));
    await settings.set("f", true);
    expect(seen).toEqual([false, true]);
    expect(settings.get("f")).toBe(true);
    await expect(settings.set("otro", 1)).rejects.toThrow();
  });
});
