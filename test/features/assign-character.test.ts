import { describe, expect, it } from "vitest";
import { labelOf } from "../../src/features/tokens/assign-character/index.ts";
import type { CharacterEntry } from "../../src/sdk/types.ts";

const entry = (id: string, index: number, name: string, instanceCount: number) =>
  ({ type: "creature", id, index, name, instanceCount }) as CharacterEntry;

describe("asignar a personaje: el nombre de cada uno", () => {
  it("numera las criaturas de un grupo por su lugar, no por su id", () => {
    const group = [2916, 146206, 146207].map((index) => entry("g1", index, "3 x Goblin", 3));
    expect(group.map((e) => labelOf(e, group))).toEqual(["Goblin 1", "Goblin 2", "Goblin 3"]);
  });
  it("no repite el número si la mesa ya lo puso", () => {
    const group = [2916, 146206].map((index, i) => entry("g1", index, `Goblin ${i + 1}`, 2));
    expect(group.map((e) => labelOf(e, group))).toEqual(["Goblin 1", "Goblin 2"]);
  });
  it("deja como está a quien no es de un grupo", () => {
    const one = entry("g2", 2917, "Goblin", 1);
    expect(labelOf(one, [one])).toBe("Goblin");
  });
});
