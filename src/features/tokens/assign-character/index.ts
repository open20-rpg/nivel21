// "Asignar a personaje": the GM ties a token to an entry of the combat
// tracker from the board's context menu (a creature group: each of its
// creatures). Then a click on the token, by anyone, selects that entry in
// the tracker, if they see it.
import { defineFeature } from "../../../sdk/feature.ts";
import type { ContextMenuAnswer } from "../../../sdk/types.ts";

type Item = NonNullable<ContextMenuAnswer["items"]>[number];
import type { CharacterRef } from "../../../sdk/types.ts";

const CLEAR = "clear";
const NONE = "none";
const keyOf = (ref: CharacterRef) => `${ref.type}-${ref.id}-${ref.index}`;
const same = (a: CharacterRef | undefined, b: CharacterRef) => !!a && keyOf(a) === keyOf(b);

export default defineFeature({
  id: "assign-character",
  settings: [
    {
      name: "assign-character",
      type: "boolean",
      label: "Asignar tokens a personajes",
      description:
        "El GM asigna un token a un personaje o criatura del registro de combate con *Asignar a personaje* en el menú del clic derecho. Un clic en el token selecciona su personaje.",
      tab: "tablero",
      section: "Tokens",
      feature: true,
      default: true,
    },
  ],
  async start(api) {
    await api.ui.contextMenu.add(
      {
        id: "assign",
        label: "Asignar a personaje",
        icon: "shield",
        showOn: "token",
        order: 61,
        gmOnly: true,
        singleSelectionOnly: true,
        hasItems: true,
        resolve: async ({ tokenId }) => {
          if (!tokenId) return { visible: false };
          const [entries, links] = await Promise.all([api.characters.list(), api.characters.forTokens([tokenId])]);
          const linked = links[tokenId];
          // A group ("3 x Goblin"): one per creature, numbered.
          const items: Item[] = entries.map((e) => ({
            id: keyOf(e),
            label: e.instanceCount > 1 ? `${e.name.replace(/^\s*\d+\s*x\s*/i, "")} ${e.index + 1}` : e.name,
            image: e.imageUrl,
            checked: same(linked, e),
          }));
          if (linked) items.push({ id: CLEAR, label: "Quitar asignación", icon: "x", checked: false });
          if (!items.length) items.push({ id: NONE, label: "No hay nadie en el registro de combate", checked: false });
          return { items };
        },
      },
      async ({ tokenId, itemId }) => {
        if (!tokenId || !itemId || itemId === NONE) return;
        if (itemId === CLEAR) {
          await api.characters.linkToken(tokenId, null);
          return;
        }
        const entry = (await api.characters.list()).find((e) => keyOf(e) === itemId);
        if (entry) await api.characters.linkToken(tokenId, { type: entry.type, id: entry.id, index: entry.index });
      },
    );

    api.tokens.onClick(async ({ id }) => {
      const ref = (await api.characters.forTokens([id]))[id];
      if (ref) await api.characters.select(ref);
    });
  },
});
