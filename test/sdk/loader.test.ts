import { describe, expect, it } from "vitest";
import type { ScopedStorage } from "../../src/sdk/bridge.ts";
import { NotImplementedError } from "../../src/sdk/errors.ts";
import { defineFeature, type FeatureApi } from "../../src/sdk/feature.ts";
import { Loader } from "../../src/sdk/loader.ts";
import type { Scope } from "../../src/sdk/scope.ts";
import { Settings } from "../../src/sdk/settings.ts";

const storage: ScopedStorage = { get: async () => null, set: async () => {}, remove: async () => {} };
const toggle = (id: string) => [{ name: id, label: id, type: "boolean" as const, default: false, feature: true }];

function setup() {
  const settings = new Settings(storage);
  const scopes: Scope[] = [];
  const notices: string[] = [];
  const loader = new Loader(
    settings,
    "board",
    (_def, scope) => (scopes.push(scope), {} as FeatureApi),
    (t) => notices.push(t),
  );
  return { settings, loader, scopes, notices };
}

describe("cargador de features", () => {
  it("arranca y detiene con su interruptor, y limpia lo registrado", async () => {
    const { settings, loader, scopes } = setup();
    const log: string[] = [];
    loader.register([defineFeature({ id: "a", settings: toggle("a"), start: () => (log.push("start"), () => void log.push("stop")) })]);
    await settings.set("a", true);
    await loader.settled();
    scopes[0]!.add(() => log.push("off"));
    await settings.set("a", false);
    await loader.settled();
    expect(log).toEqual(["start", "stop", "off"]);
  });

  it("un método que falta en el adapter la deja «unsupported», sin culparla", async () => {
    const { settings, loader, notices } = setup();
    loader.register([
      defineFeature({
        id: "b",
        settings: toggle("b"),
        start: () => {
          throw new NotImplementedError("tokens.list");
        },
      }),
    ]);
    await settings.set("b", true);
    await loader.settled();
    expect(loader.list()[0]).toMatchObject({ id: "b", state: "unsupported" });
    expect(notices).toEqual([]);
  });

  it("tres errores seguidos la desactivan", async () => {
    const { settings, loader, scopes, notices } = setup();
    loader.register([defineFeature({ id: "c", settings: toggle("c"), start: () => undefined })]);
    await settings.set("c", true);
    await loader.settled();
    const boom = scopes[0]!.wrap("callback", () => {
      throw new Error("boom");
    });
    boom();
    boom();
    boom();
    await loader.settled();
    expect(loader.list()[0]!.state).toBe("failed");
    expect(notices).toHaveLength(1);
  });
});
