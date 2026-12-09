/*
 * The Nivel20 adapter implements the whole contract: every method of
 * VttAdapter is there (tsc checks the shapes: `npm run check`), each one
 * declares how it's implemented (src/sdk/implementation.ts), and the ones
 * still pending throw NotImplementedError.
 */
import { describe, expect, it } from "vitest";
import { createNivel20Adapter } from "../../../src/adapters/nivel20/index.ts";
import type { VttAdapter } from "../../../src/sdk/adapter.ts";
import { NotImplementedError } from "../../../src/sdk/errors.ts";
import { implementations } from "../../../src/sdk/implementation.ts";

const adapter: VttAdapter = createNivel20Adapter("https://nivel20.com/tabletop/ABC")!;
const all = implementations(adapter);
const methodAt = (path: string) =>
  path.split(".").reduce<unknown>((node, key) => (node as Record<string, unknown>)[key], adapter) as () => unknown;

describe("adapter de Nivel20", () => {
  it("solo en las páginas de Nivel20", () => {
    expect(createNivel20Adapter("https://example.com/tabletop/ABC")).toBeNull();
    expect(createNivel20Adapter("https://nivel20.com/characters/123")).not.toBeNull();
  });

  it("tiene todos los métodos del contrato", () => {
    expect(all.length).toBeGreaterThan(100);
  });

  it.each(all.map((m) => m.method))("%s declara cómo está implementado", (method) => {
    expect(all.find((m) => m.method === method)!.implementation).not.toBeNull();
  });

  it.each(all.filter((m) => m.implementation?.kind === "pending").map((m) => m.method))(
    "%s lanza NotImplementedError mientras falta",
    (method) => {
      expect(() => methodAt(method)()).toThrow(NotImplementedError);
    },
  );
});
