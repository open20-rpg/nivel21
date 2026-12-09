// The pure helpers the features share: dice modes, text.
import { describe, expect, it } from "vitest";
import { hasMode, withMode } from "../../src/shared/dice.ts";
import { norm, plain } from "../../src/shared/text.ts";

describe("dice modes", () => {
  it("advantage and disadvantage in the toolkit's notation", () => {
    expect(withMode("1d20+5", "advantage")).toBe("max(1d20,1d20)+5");
    expect(withMode("1d20 - 1", "disadvantage")).toBe("min(1d20,1d20)-1");
    expect(withMode("2d6+1d4", "advantage")).toBe("max(2d6+1d4,2d6+1d4)");
    expect(withMode("1d20", null)).toBe("1d20");
    expect(withMode("1d20", "normal")).toBe("1d20");
  });
  it("a roll with a mode keeps it", () => {
    expect(withMode("MAX(1d20, 1d20)", "disadvantage")).toBe("MAX(1d20, 1d20)");
    expect(hasMode("MIN(1d20,1d20)")).toBe(true);
    expect(hasMode("1d20+max")).toBe(false);
  });
});

describe("text", () => {
  it("names compared without accents, case or extra spaces", () => {
    expect(norm("  Concentración  Máxima ")).toBe("concentracion maxima");
  });
  it("rich text as plain text", () => {
    expect(plain("**Daño** de [fuego](https://x/y) *extra*")).toBe("Daño de fuego extra");
  });
});
