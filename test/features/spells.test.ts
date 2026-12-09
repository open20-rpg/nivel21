// The pure parts of the Barra de acciones module: the rolls read out of a
// spell's text and slots.
import { describe, expect, it } from "vitest";
import {
  buildSpellTiles,
  levelBadge,
  levelIconOf,
  type TileOptions,
  rangeToCells,
  slotLevelsOf,
  type SpellItem,
} from "../../src/features/bar/spells/generate.ts";
import type { BarItem, Resource, Spell } from "../../src/sdk/types.ts";

const spell = (over: Partial<Spell> & Pick<Spell, "name" | "level">): Spell => ({
  id: null,
  school: null,
  castingTime: null,
  range: null,
  duration: null,
  components: null,
  concentration: false,
  ritual: false,
  available: true,
  attack: null,
  damage: null,
  ability: null,
  abilityModifier: null,
  attackBonus: null,
  saveDc: null,
  icon: null,
  url: null,
  summary: null,
  description: "",
  higherLevels: null,
  ...over,
});
const item = (over: Partial<BarItem> & Pick<BarItem, "name">): BarItem => ({
  id: null,
  key: null,
  label: null,
  icon: null,
  description: null,
  kind: "action",
  ...over,
});

describe("spells", () => {
  const list = {
    characterLevel: 5,
    spells: [
      spell({
        id: "1",
        name: "Rayo de fuego",
        level: 0,
        attack: "attack",
        damage: { notation: "1d10", type: "fuego" },
        attackBonus: 7,
        abilityModifier: 4,
        description:
          "Lanzas una mota de fuego.\n\n**Mejora de truco.** El daño aumenta en 1d10 cuando alcanzas los niveles 5 (2d10), 11 (3d10) y 17 (4d10).",
      }),
      spell({
        id: "2",
        name: "Bola de fuego",
        level: 3,
        attack: "save",
        damage: { notation: "8d6", type: "fuego" },
        description:
          "Una explosión.\n\n**Con un espacio de conjuro de nivel superior.** El daño aumenta en 1d6 por cada nivel por encima de 3.",
      }),
      spell({
        id: "3",
        name: "Curar heridas",
        level: 1,
        abilityModifier: 3,
        description: "Una criatura recupera una cantidad de puntos de golpe igual a 2d8 más tu modificador por aptitud mágica.",
      }),
      spell({ id: "4", name: "Llamarada", level: 1, description: "El objetivo sufre 1d6 puntos de daño extra por fuego." }),
      spell({ id: "5", name: "Oculto", level: 2, available: false, description: "No preparado." }),
      spell({ id: "6", name: "Escudo de fe", level: 1, concentration: true, description: "Un campo brillante." }),
    ],
  };
  const options: TileOptions = { slotLevels: [1, 3, 4], roleIcons: { attack: "https://x/a.png" }, levelIcon: (level) => `icon:${level}` };
  const tiles = buildSpellTiles(list, options);
  // "Conjuro > Botón": a spell's tile, then what's inside it.
  const byName = (path: string) => {
    const [first, ...rest] = path.split(" > ");
    return rest.reduce<SpellItem | undefined>(
      (at, name) => at?.items?.find((i) => i.name === name),
      tiles.find((t) => t.name === first),
    );
  };

  it("a tile per available spell in the Conjuros section, by level, keyed for its badge", () => {
    expect(tiles.map((t) => t.name)).toEqual(["Rayo de fuego", "Curar heridas", "Llamarada", "Escudo de fe", "Bola de fuego"]);
    expect(tiles.every((t) => t.section === "spells" && t.kind === "folder" && t.plainFolder)).toBe(true);
    // Opening one casts nothing: only its level (and name) in its meta.
    expect(tiles.map((t) => t.meta)).toEqual(
      ["Rayo de fuego", "Curar heridas", "Llamarada", "Escudo de fe", "Bola de fuego"].map((name, i) => ({
        o20_spell_level: [0, 1, 1, 1, 3][i],
        o20_spell_name: name,
        o20_badge: [":square:", "I", "I", "I", "III"][i],
      })),
    );
    expect(tiles.map((t) => t.key)).toEqual(["open20:spell:0", "open20:spell:1", "open20:spell:2", "open20:spell:3", "open20:spell:4"]);
    expect(byName("Llamarada")?.items?.every((i) => i.key?.startsWith("open20:spell:2:"))).toBe(true);
    expect([levelBadge(0), levelBadge(3)]).toEqual([":square:", "III"]);
  });
  it("a level's icon is the VTT's own for its slots (a pact slot's if that's all), never the extension's", () => {
    const slot = (kind: Resource["kind"], level: number, icon?: string): Resource => ({
      id: `${kind}${level}`,
      label: "",
      kind,
      level,
      max: 1,
      used: 0,
      icon,
    });
    const resources = [
      slot("pactSlot", 2, "/p2.jpg"),
      slot("spellSlot", 2, "/s2.jpg"),
      slot("pactSlot", 3, "/p3.jpg"),
      slot("spellSlot", 4),
    ];
    expect([1, 2, 3, 4].map((level) => levelIconOf(resources, level))).toEqual([null, "/s2.jpg", "/p3.jpg", null]);
  });

  it("with direct, a spell with a single button is that button, named as the spell", () => {
    const direct = buildSpellTiles(list, { ...options, direct: true });
    const shield = direct.find((t) => t.name === "Escudo de fe");
    expect([shield?.kind, shield?.meta.o20_cast, shield?.meta.o20_badge]).toEqual(["action", true, "I"]);
    // Several buttons, or levels to choose: still a folder.
    expect(direct.find((t) => t.name === "Bola de fuego")?.kind).toBe("folder");
  });

  it("by level: a tile per level with the spells castable at it, scaled to it", () => {
    const byLevel = buildSpellTiles(list, { ...options, groupBy: "level" });
    expect(byLevel.map((t) => `${t.name}: ${(t.items ?? []).map((i) => i.name).join(", ")}`)).toEqual([
      "Trucos: Rayo de fuego",
      "Nivel 1: Curar heridas, Llamarada, Escudo de fe",
      "Nivel 3: Bola de fuego",
      "Nivel 4: Bola de fuego",
    ]);
    // The VTT's picture of a level, else its badge (cantrips have none).
    expect(byLevel.map((t) => t.meta.o20_badge ?? t.icon)).toEqual([":square:", "icon:1", "icon:3", "icon:4"]);
    const fireball = byLevel[3]?.items?.find((i) => i.name === "Bola de fuego");
    expect(fireball?.items?.some((i) => i.roll?.notation.startsWith("9d6"))).toBe(true);
  });

  it("a tab per level: the spells castable at it as its tiles, each with its level's badge", () => {
    const tabbed = buildSpellTiles(list, { ...options, groupBy: "tab" });
    expect(tabbed.map((t) => `${t.tab?.label}: ${t.name} ${t.meta.o20_badge}`)).toEqual([
      "Trucos: Rayo de fuego :square:",
      "Nivel 1: Curar heridas I",
      "Nivel 1: Llamarada I",
      "Nivel 1: Escudo de fe I",
      "Nivel 3: Bola de fuego III",
      "Nivel 4: Bola de fuego IV",
    ]);
    expect(tabbed.every((t) => t.section === "spells" && t.tab?.id === `level-${t.meta.o20_spell_level}`)).toBe(true);
  });

  it("a spell's buttons say Lanzar unless they're an attack, damage or healing (a die it adds too)", () => {
    const [guide] = buildSpellTiles({
      characterLevel: 1,
      spells: [spell({ name: "Guía", level: 0, description: "El objetivo puede tirar 1d4 y sumar el resultado a una prueba." })],
    });
    expect(guide?.items?.map((i) => `${i.name}:${i.roll?.notation ?? i.kind}`)).toEqual(["Lanzar:1d4"]);
  });

  it("attack rolls (with advantage, normal, with disadvantage) and the cantrip's dice by the character's level", () => {
    expect(byName("Rayo de fuego > Daño")?.roll?.notation).toBe("2d10");
    expect(byName("Rayo de fuego > Crítico")?.roll?.notation).toBe("4d10");
    expect(byName("Rayo de fuego > Ataque con ventaja")?.roll?.notation).toBe("max(1d20,1d20)+7");
    expect(byName("Rayo de fuego > Ataque con desventaja")?.roll?.notation).toBe("min(1d20,1d20)+7");
    expect(byName("Rayo de fuego > Ataque")).toMatchObject({
      icon: "https://x/a.png",
      roll: { notation: "1d20 + 7", type: "attack", name: "Rayo de fuego" },
    });
  });
  it("healing adds the modifier; the D&D 2014 damage wording", () => {
    expect(byName("Curar heridas")?.items?.map((i) => i.name)).toEqual(["Curación"]);
    expect(byName("Curar heridas > Curación")).toMatchObject({
      roll: { notation: "2d8 + 3", type: "healing" },
    });
    expect(byName("Llamarada > Daño")?.roll?.notation).toBe("1d6");
    expect(byName("Llamarada > Lanzar")?.meta.o20_cast).toBe(true);
  });
  it("a spell with nothing to roll opens to «Lanzar» (concentration noted)", () => {
    expect(byName("Escudo de fe")?.items?.map((i) => i.name)).toEqual(["Lanzar"]);
    expect(byName("Escudo de fe > Lanzar")).toMatchObject({
      kind: "action",
      meta: { o20_cast: true, o20_concentration: true, o20_spell_level: 1 },
    });
  });
  it("one castable with a higher slot opens to the levels with slots, its dice scaled at each", () => {
    expect(byName("Bola de fuego")).toMatchObject({ kind: "folder", plainFolder: true, meta: { o20_spell_level: 3 } });
    expect(byName("Bola de fuego")?.items?.map((i) => [i.name, i.icon, i.meta.o20_spell_level])).toEqual([
      ["Nivel 3", "icon:3", 3],
      ["Nivel 4", "icon:4", 4],
    ]);
    expect(byName("Bola de fuego > Nivel 3 > Daño")?.roll?.notation).toBe("8d6");
    const up = byName("Bola de fuego > Nivel 4 > Daño");
    expect(up?.roll?.notation).toBe("9d6");
    expect(up?.description).toMatch(/Dados calculados/);
    expect(byName("Bola de fuego > Nivel 4 > Lanzar")?.meta.o20_spell_level).toBe(4);
  });
  it("a spell with several buttons opens to them, named without the spell's name", () => {
    expect(byName("Rayo de fuego")).toMatchObject({ kind: "folder" });
    expect(byName("Rayo de fuego")?.items?.map((i) => i.name)).toEqual([
      "Ataque con ventaja",
      "Ataque",
      "Ataque con desventaja",
      "Daño",
      "Crítico",
    ]);
    expect(tiles.some((t) => t.items?.some((i) => i.name.includes(" > ")))).toBe(false);
  });
  it("the levels a character has slots of (regular or pact)", () => {
    const slots: Resource[] = [
      { id: "s1", label: "", kind: "spellSlot", level: 1, max: 2, used: 2 },
      { id: "p3", label: "", kind: "pactSlot", level: 3, max: 1, used: 0 },
    ];
    expect(slotLevelsOf([...slots, { id: "x", label: "Ki", kind: "other", level: null, max: 3, used: 0 }])).toEqual([1, 3]);
  });
  it("ranges in cells", () => {
    expect(rangeToCells("120 pies")).toBe("24 casillas");
    expect(rangeToCells("5 pies")).toBe("1 casilla");
    expect(rangeToCells("Toque")).toBe("Toque");
  });
});
