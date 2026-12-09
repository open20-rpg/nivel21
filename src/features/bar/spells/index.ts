// Spells in the action bar: each spell a tile of the bar's Conjuros tab,
// with its level as a badge and its rolls (generate.ts reads them out of each
// spell; one castable with a higher slot opens first to its levels, with
// the dice scaled; cantrips scale with the character's level).
// Its "Lanzar" button announces it in the chat, as the character (a
// setting). Grouped by spell or by level; a spell with a single button can
// be that button.
//
// Still to come back: spending the slot, Concentración and keeping it
// active with its rounds.
import { defineFeature } from "../../../sdk/feature.ts";
import type { BarItem, BarItemState, CharacterEntry, SpellList } from "../../../sdk/types.ts";
import { buildSpellTiles, levelIconOf, SPELL_KEY, slotLevelsOf, type SpellMeta } from "./generate.ts";

const groupOf = (value: unknown) => (value === "level" || value === "tab" ? value : "spell");

export default defineFeature({
  id: "spells",
  settings: [
    {
      name: "spells",
      type: "boolean",
      label: "Conjuros en la barra",
      description: "Tus conjuros en la pestaña *Conjuros*, con sus tiradas calculadas para cada nivel.",
      tab: "barra",
      section: "Contenido de la barra",
      feature: true,
      default: true,
    },
    {
      name: "spells.groupBy",
      type: "select",
      label: "Agrupar los conjuros",
      description: "Cada conjuro con sus niveles, cada nivel (Trucos, Nivel 1…) con sus conjuros, o una pestaña de la barra por nivel.",
      tab: "barra",
      section: "Contenido de la barra",
      requires: "spells",
      default: "spell",
      options: [
        { value: "spell", label: "Por conjuro" },
        { value: "level", label: "Por nivel" },
        { value: "tab", label: "Una pestaña por nivel" },
      ],
    },
    {
      name: "spells.direct",
      type: "boolean",
      label: "Un clic para los conjuros de un solo botón",
      description: "Como *Luz*: se lanzan directo, sin abrir una carpeta.",
      tab: "barra",
      section: "Contenido de la barra",
      requires: "spells",
      default: false,
    },
    {
      name: "spells.announce",
      type: "boolean",
      label: "Anunciar en el chat los conjuros sin tirada",
      description: "*Lanzar* escribe «Lanza …» en el chat, con la privacidad elegida ahí.",
      tab: "barra",
      section: "Contenido de la barra",
      requires: "spells",
      default: true,
    },
  ],
  async start(api) {
    const roleIcons = api.characters.rollIcons().catch(() => ({}));
    // What a character's tiles are built from (read once); the tiles, on every render, as the settings say.
    const sources = new Map<string, Promise<[SpellList, CharacterEntry | null, Record<string, string>]>>();
    const sourcesOf = (charId: string) => {
      let got = sources.get(charId);
      if (!got) {
        got = Promise.all([
          api.characters.spells(charId),
          api.characters.get({ type: "character", id: charId, index: 0 }).catch(() => null),
          roleIcons,
        ]);
        got.catch(() => sources.delete(charId));
        sources.set(charId, got);
      }
      return got;
    };
    const tilesFor = async (charId: string) => {
      const [spells, entry, icons] = await sourcesOf(charId);
      return buildSpellTiles(spells, {
        slotLevels: slotLevelsOf(entry?.resources),
        roleIcons: icons,
        levelIcon: (level) => levelIconOf(entry?.resources, level),
        direct: api.settings.get("spells.direct") === true,
        groupBy: groupOf(api.settings.get("spells.groupBy")),
      }) as unknown as BarItem[];
    };
    await api.bar.provide({ id: "spells", order: 10, position: "start" }, (actor) =>
      actor?.type === "character" ? tilesFor(actor.id).catch(() => []) : [],
    );
    for (const name of ["spells.direct", "spells.groupBy"]) {
      let first = true;
      api.settings.watch(name, () => (first ? (first = false) : api.bar.invalidate()));
    }

    // Its "Lanzar" button announces it in the chat (its rolls are Nivel20's:
    // they roll and say themselves).
    api.bar.onAction(({ item, actor }) => {
      const meta = (item.meta ?? {}) as SpellMeta;
      if (
        item.kind === "folder" ||
        actor?.type !== "character" ||
        !meta.o20_cast ||
        !meta.o20_spell_name ||
        !item.key?.startsWith(SPELL_KEY)
      )
        return;
      const message = `Lanza ${meta.o20_spell_name}${meta.o20_concentration ? " (concentración)" : ""}`;
      const level = meta.o20_spell_level ?? 0;
      if (api.settings.get("spells.announce") !== true) return;
      void (async () => {
        // Like a roll of the bar: the spell's picture and, on its corner, its level's (the VTT's own).
        const entry = level > 0 ? await api.characters.get({ ...actor, index: 0 }).catch(() => null) : null;
        // Who sees it: what the user chose in the chat.
        await api.chat.send(message, { as: actor, icon: item.icon, badgeIcon: entry ? levelIconOf(entry.resources, level) : null });
      })();
    });

    // Each spell's tile in the board's bar shows its level (an empty square: a cantrip).
    api.bar.onItems(({ context, items }) => {
      if (context !== "board") return;
      const states: Record<string, BarItemState> = {};
      for (const tile of items)
        if (tile.key?.startsWith(SPELL_KEY)) states[tile.key] = { badge: (tile.meta as SpellMeta | undefined)?.o20_badge ?? null };
      api.bar.setItemStates(states);
    });
  },
});
