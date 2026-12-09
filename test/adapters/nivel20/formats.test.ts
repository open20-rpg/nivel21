// Nivel20's formats → the toolkit's shapes (pure functions).
import { describe, expect, it } from "vitest";
import * as F from "../../../src/adapters/nivel20/formats.ts";
import type { BarItem } from "../../../src/sdk/types.ts";

describe("formatos de Nivel20", () => {
  it("data-actor-key → actor", () => {
    expect(F.actorOfKey("character:2111310")).toEqual({ type: "character", id: "2111310" });
    expect(F.actorOfKey("creature:g1067")).toEqual({ type: "creature", id: "g1067" });
    expect(F.actorOfKey("embedded")).toBeNull();
    expect(F.actorOfKey(null)).toBeNull();
  });

  it("HTML → rich text; markdown passes", () => {
    const rich = F.richFromHtml(
      '<p>Tira <span data-dice-roll="5d8">5d8</span> de <strong>daño</strong> &amp; <em>más</em>.</p><ul><li>uno</li><li>dos</li></ul><a href="/games/dnd/spells/x">ver</a><script>alert(1)</script><i class="fa fa-x"></i>',
      "https://nivel20.com",
    );
    expect(rich).toBe("Tira 5d8 de **daño** & *más*.\n\n- uno\n- dos\n\n[ver](https://nivel20.com/games/dnd/spells/x)");
    expect(F.richFromHtml("### Título\nTexto *markdown*")).toBe("**Título**\nTexto *markdown*");
    expect(F.richFromHtml(null)).toBe("");
  });

  it("bar items both ways", () => {
    const memo = F.barMemo();
    const native: F.NativeBarItem[] = [
      {
        id: 11,
        name: "Espada",
        text: "Esp",
        icon: "/i.png",
        description: "<p>Una <b>espada</b></p>",
        action_type: "dice_roll",
        dice_roll: "MAX(1d20, 1d20) + 5",
        roll_options: { roll_name: "Espada", roll_type: "attack", parent_icon: "/p.png" },
        source_name: "Elara",
        owned: true,
      },
      {
        id: 12,
        name: "Magia",
        action_type: "folder",
        elements: [{ id: 13, name: "Curar", action_type: "dice_roll", dice_roll: "1d8", roll_options: { roll_type: "healing" } }],
      },
    ];
    const generic = native.map((n) => F.itemFromNative(n, memo, "https://nivel20.com"));
    expect(generic[0]).toEqual({
      id: "11",
      key: null,
      name: "Espada",
      label: "Esp",
      icon: "/i.png",
      kind: "roll",
      description: "Una **espada**",
      roll: { notation: "MAX(1d20, 1d20) + 5", type: "attack", name: "Espada" },
    });
    expect(generic[1]?.kind).toBe("folder");
    expect(generic[1]?.items?.[0]?.roll?.type).toBe("healing");

    const toHtml = (text: string) => `<rich>${text}</rich>`;
    const back = generic.map((g) => F.itemToNative(g, memo, toHtml));
    expect(back[0]?.description).toBe(native[0]?.description);
    expect(back[0]?.dice_roll).toBe("MAX(1d20, 1d20) + 5");
    expect(back[0]?.roll_options?.parent_icon).toBe("/p.png");
    expect(back[0]?.roll_options?.roll_type).toBe("attack");
    expect(back[0]?.source_name).toBe("Elara");
    expect(back[1]?.elements?.[0]?.roll_options?.roll_type).toBe("healing");

    const pluginItem: BarItem = {
      id: "o20-p-1",
      name: "Lanzar",
      label: null,
      icon: null,
      kind: "action",
      description: "**Bola**",
      key: "k",
      owner: "p",
      meta: { a: 1 },
    };
    const plugin = F.itemToNative(pluginItem, memo, toHtml);
    const roll = F.itemToNative(
      {
        id: "o20-p-2",
        key: null,
        name: "Salvación",
        label: null,
        icon: null,
        kind: "roll",
        description: null,
        roll: { notation: "min(1d20,1d20)+3", type: "save", name: null },
      },
      memo,
      toHtml,
    );
    expect(plugin?.action_type).toBe("action");
    expect(plugin?.description).toBe("<rich>**Bola**</rich>");
    expect(plugin?.key).toBe("k");
    expect(plugin?.owner).toBe("p");
    expect(plugin && "dice_roll" in plugin).toBe(false);
    expect(roll?.action_type).toBe("dice_roll");
    expect(roll?.dice_roll).toBe("min(1d20,1d20)+3");
    expect(roll?.roll_options?.roll_type).toBe("save");

    const clicked = F.itemFromNative(JSON.parse(JSON.stringify(plugin)), memo);
    expect(clicked?.kind).toBe("action");
    expect(clicked?.owner).toBe("p");
    expect(clicked?.key).toBe("k");
    expect(clicked?.meta).toEqual({ a: 1 });
    expect(memo.natives.has("o20-p-1")).toBe(false);
    expect(plugin?.category).toBe("actions");
    const spellTile = F.itemToNative(
      { ...pluginItem, section: "spells", kind: "folder", items: [{ ...pluginItem, id: "x" }] },
      memo,
      toHtml,
    );
    expect(spellTile?.category).toBe("spells");
    expect(spellTile?.elements?.[0]?.category).toBe("spells");
  });

  it("los conjuros de una hoja", () => {
    const sheet: F.CharacterSheet = {
      info: { name: "Elara", level: 5 },
      spell_books: [
        {
          spell_ability_slug: "int",
          spell_ability_mod: 4,
          spell_attack_bonus: 7,
          spells: [
            [
              0,
              [
                {
                  id: 1,
                  name: "Rayo de fuego",
                  level: 0,
                  spell_school_name: "Evocación",
                  casting_time: "1 acción",
                  short_casting_time: "1A",
                  range: "36 m",
                  duration: "Instantáneo",
                  attack: "Ataque de conjuro a distancia 1d10 fuego",
                  description: "<p>Un rayo.</p><p><strong>Mejora de truco.</strong> 2d10 a nivel 5.</p>",
                  included: true,
                  icon_url: "https://x/r.png",
                },
              ],
            ],
            [
              3,
              [
                {
                  id: 2,
                  name: "Bola de fuego",
                  level: 3,
                  duration: "Instantáneo",
                  attack: "Salvación de DES 8d6 fuego",
                  description: "Explota. Con un espacio de conjuro de nivel superior. +1d6.",
                  included: false,
                  prepared: false,
                },
                { id: 3, name: "Hablar", level: 3, duration: "Concentración, hasta 10 min", description: "x", included: false },
              ],
            ],
          ],
        },
      ],
    };
    const { characterLevel, spells } = F.spellsOf(sheet, { gameSystem: "dnd-2024" });
    const [ray, ball, talk] = spells;
    expect(characterLevel).toBe(5);
    expect(spells).toHaveLength(3);
    expect(ray?.attack).toBe("attack");
    expect(ray?.damage).toEqual({ notation: "1d10", type: "fuego" });
    expect(ray?.ability).toBe("int");
    expect(ray?.attackBonus).toBe(7);
    expect(ray?.castingTime).toBe("1A");
    expect(ray?.available).toBe(true);
    expect(ray?.higherLevels).toBe("**Mejora de truco.** 2d10 a nivel 5.");
    expect(ray?.description.startsWith("Un rayo.")).toBe(true);
    expect(ball?.attack).toBe("save");
    expect(ball?.damage?.notation).toBe("8d6");
    expect(ball?.available).toBe(false);
    expect(ball?.higherLevels?.startsWith("Con un espacio")).toBe(true);
    expect(talk?.concentration).toBe(true);
    expect(talk?.available).toBe(true);
    expect(talk?.higherLevels).toBeNull();
  });

  it("una pestaña propia: su categoría (también lo de adentro de su carpeta), su nombre y la sección que sigue", () => {
    const folder: BarItem = {
      id: null,
      key: "k",
      name: "Bendición",
      label: null,
      icon: null,
      description: null,
      kind: "folder",
      section: "spells",
      tab: { id: "spells:level-1", label: "Nivel 1" },
      items: [
        {
          id: null,
          key: "k:0",
          name: "Lanzar",
          label: null,
          icon: null,
          description: null,
          kind: "roll",
          roll: { notation: "1d4", type: "other", name: null },
        },
      ],
    };
    const native = F.itemToNative(folder, null, (s) => s);
    expect([native?.category, native?.o20_tab, native?.o20_tab_after, native?.elements?.[0]?.category]).toEqual([
      "o20-tab:spells:level-1",
      "Nivel 1",
      "spells",
      "o20-tab:spells:level-1",
    ]);
    const back = F.itemFromNative(native, null, "https://x");
    expect([back?.tab, back?.section]).toEqual([{ id: "spells:level-1", label: "Nivel 1" }, "spells"]);
  });

  it("las opciones de un mensaje del chat: visibilidad (sin ella, la del chat), quién habla e íconos", () => {
    expect(F.sendOptionsOf({ as: { type: "character", id: "7" } })).toEqual({ sender_info: "Character-7" });
    expect(F.sendOptionsOf({ visibility: "everyone", icon: "https://x/s.png", badgeIcon: "/l2.jpg" })).toEqual({
      visibility: "public",
      icon: "https://x/s.png",
      parent_icon: "/l2.jpg",
    });
    expect(F.sendOptionsOf({ visibility: "gm", as: { type: "creature", id: "g12" } })).toEqual({
      visibility: "master_only",
      sender_info: "Creature-g12",
    });
    expect(F.sendOptionsOf({ visibility: "me", as: { type: "character", id: "<x>" } })).toEqual({ visibility: "private" });
  });

  it("los recursos de una fila: sus pools, lo gastado según el estado", () => {
    const resources = {
      pools: [
        { id: 2551, name: "Canalizar Divinidad", category: "manual", max_value: 2, spent: 0, icon_url: null },
        { id: 2552, name: "1", category: "spell_slots", max_value: 4, spent: 0, icon_url: "/assets/icons/spell_level/1.jpg" },
        { id: 2553, name: "2", category: "pact_spell_slots", max_value: 1, spent: 0 },
        { id: 9, name: "Vacío", category: "manual", max_value: 0 },
      ],
      other: [],
    };
    expect(F.resourcesOf(resources, { resources: { pools: { "2552": 3, "2553": 5 } } })).toEqual([
      { id: "manual:2551", label: "Canalizar Divinidad", kind: "other", level: null, max: 2, used: 0 },
      {
        id: "spell_slots:2552",
        label: "Conjuros de nivel 1",
        kind: "spellSlot",
        level: 1,
        max: 4,
        used: 3,
        icon: "/assets/icons/spell_level/1.jpg",
      },
      { id: "pact_spell_slots:2553", label: "Magia de pacto, nivel 2", kind: "pactSlot", level: 2, max: 1, used: 1 },
    ]);
    expect(F.resourcesOf(null, null)).toEqual([]);
  });

  it("una fila del registro de combate; las notas solo para quien la edita", () => {
    const row: F.TrackerRow = {
      type: "character",
      id: "7",
      index: 0,
      data: {
        name: "Caelum",
        currentHp: 40,
        maxHp: 55,
        tempHp: 3,
        resources: { pools: [] },
        status: {
          conditions: [
            { id: 12, name: "Envenenado" },
            { id: 3, name: "Concentración", icon: "/c.png" },
          ],
          notes: "secreto",
          casting_spells: [{ id: 5, name: "Bendecir", value: 10, reduce_each_round: true }],
        },
      },
      name: "Caelum",
      subtitle: "Aasimar Clérigo 5",
      imageUrl: null,
      sheetUrl: "/characters/7",
      editable: true,
      instanceCount: 1,
      ac: "15",
      initiative: "",
    };
    const entry = F.entryOf(row);
    expect(entry).toMatchObject({
      key: "character:7:0",
      currentHp: 40,
      maxHp: 55,
      tempHp: 3,
      ac: "15",
      initiative: null,
      notes: "secreto",
    });
    expect(entry.conditions.map((c) => c.name)).toEqual(["Concentración", "Envenenado"]);
    expect(entry.activeSpells).toEqual([{ list: "casting", id: "5", name: "Bendecir", icon: null, rounds: 10, perRound: true }]);
    expect(F.entryOf({ ...row, editable: false }).notes).toBeNull();
  });
});
