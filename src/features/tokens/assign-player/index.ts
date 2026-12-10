// "Asignar a jugador": the GM gives a token to a connected player from the
// board's context menu, and the other players can't select it (only on
// their screens: Nivel20 still lets them, without Nivel21 or with this
// off). The GM always can.
import { defineFeature } from "../../../sdk/feature.ts";
import type { ContextMenuAnswer } from "../../../sdk/types.ts";

type Item = NonNullable<ContextMenuAnswer["items"]>[number];

/** The token's shared data: whose it is (the player's id) and their name, to show it while they're away. */
const USER = "user";
const USER_NAME = "user-name";
const CLEAR = "clear";
const NONE = "none";

export default defineFeature({
  id: "assign-player",
  settings: [
    {
      name: "assign-player",
      type: "boolean",
      label: "Asignar tokens a jugadores",
      description:
        "El GM asigna un token a un jugador con *Asignar a jugador* en el menú del clic derecho. Los demás jugadores no pueden seleccionarlo.",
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
        label: "Asignar a jugador",
        icon: "user",
        showOn: "token",
        order: 60,
        gmOnly: true,
        singleSelectionOnly: true,
        hasItems: true,
        resolve: async ({ tokenId }) => {
          if (!tokenId) return { visible: false };
          const [meta, players] = await Promise.all([api.tokens.meta.get(tokenId), api.players.list()]);
          const items: Item[] = players
            .filter((p) => !p.isGM)
            .map((p) => ({ id: p.id, label: p.name, image: null, checked: meta[USER] === p.id }));
          // Their player, also while they're away.
          if (meta[USER] && !items.some((i) => i.checked))
            items.push({ id: meta[USER], label: meta[USER_NAME] || "Jugador", image: null, checked: true });
          if (meta[USER]) items.push({ id: CLEAR, label: "Quitar asignación", icon: "x", checked: false });
          if (!items.length) items.push({ id: NONE, label: "Sin jugadores conectados", checked: false });
          return { items };
        },
      },
      async ({ tokenId, itemId }) => {
        if (!tokenId || !itemId || itemId === NONE) return;
        if (itemId === CLEAR) {
          await api.tokens.meta.remove(tokenId, USER);
          await api.tokens.meta.remove(tokenId, USER_NAME);
          return;
        }
        const player = (await api.players.list()).find((p) => p.id === itemId);
        if (!player) return;
        await api.tokens.meta.set(tokenId, USER, player.id);
        await api.tokens.meta.set(tokenId, USER_NAME, player.name.slice(0, 200));
      },
    );

    // The players: another player's tokens can't be selected here.
    const tokens = await api.tokens.list(); // (after it, the board has said who the user is)
    const me = api.env().me;
    if (me.isGM) return;
    const blocked = new Set<string>();
    /** again: put it back even if it was (a token that came back: the scene reloading drops them). */
    const sync = async (tokenId: string, again: boolean) => {
      const owner = (await api.tokens.meta.get(tokenId).catch(() => ({}) as Record<string, string>))[USER];
      const theirs = !!owner && owner !== me.id;
      if (theirs && (again || !blocked.has(tokenId))) {
        api.tokens.local.setSelectable(tokenId, false);
        blocked.add(tokenId);
      } else if (!theirs && blocked.delete(tokenId)) {
        api.tokens.local.setSelectable(tokenId, true);
      }
    };
    api.tokens.onChange(({ id, kind }) => {
      if (kind === "removed") blocked.delete(id);
      else void sync(id, kind === "added");
    });
    for (const token of tokens) void sync(token.id, true);
  },
});
