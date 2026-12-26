/* The tracker's rows, with the page's part faked: Nivel20 gives each creature of a group its own id (data-row-index), not its position. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { trackerEntries, trackerEntry } from "../../../src/adapters/nivel20/tracker.ts";

const bar = (rowIndex: number, currentHp: number) => ({
  data: { rowIndex, currentHp, maxHp: 10, name: "Goblin" },
  classList: { contains: () => true },
});
let bars: ReturnType<typeof bar>[];

beforeEach(() => {
  bars = [bar(2916, 10), bar(146206, 5), bar(146207, 7)];
  const row = { dataset: { rowType: "creature", rowId: "g1" }, querySelector: () => null, querySelectorAll: () => [] };
  vi.stubGlobal("CSS", { escape: (s: string) => s });
  vi.stubGlobal("document", {
    querySelector: () => row,
    querySelectorAll: (selector: string) => (selector.includes(".health-bar") ? bars : [row]),
  });
  const jQuery = (el: { data: Record<string, unknown> }) => ({ data: (key?: string) => (key ? el.data[key] : el.data) });
  vi.stubGlobal("window", { jQuery, $: jQuery });
  vi.stubGlobal("jQuery", jQuery);
});
afterEach(() => vi.unstubAllGlobals());

const at = (index: number) => trackerEntry({ type: "creature", id: "g1", index });

describe("registro de combate: grupos de criaturas", () => {
  it("da cada criatura del grupo, con su id", () => {
    expect(trackerEntries().map((e) => [e.index, e.currentHp])).toEqual([
      [2916, 10],
      [146206, 5],
      [146207, 7],
    ]);
  });
  it("una asignación vieja (índice 0) es la primera", () => {
    expect(at(0)).toMatchObject({ index: 2916, currentHp: 10 });
  });
  it("si se quita una, las demás siguen siendo ellas y la quitada no es nadie", () => {
    bars.splice(1, 1);
    expect(at(146207)?.currentHp).toBe(7);
    expect(at(146206)).toBeNull();
  });
});
