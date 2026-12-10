// "Aura": the GM gives a token an aura (a circle around it, measured from
// its edge) from the board's context menu, and everybody with Nivel21 sees
// it. Kept in the token's shared data.
import { defineFeature } from "../../../sdk/feature.ts";
import type { Token } from "../../../sdk/types.ts";

/** The token's shared data: "<cells>:<color>", e.g. "2:a". */
const AURA = "aura";
const NONE = "none";

/** Cells from the token's edge (a cell is 1,5 m). */
const SIZES = [1, 2, 3, 4, 6, 12];
const COLORS: Record<string, { label: string; color: string; opacity: number }> = {
  a: { label: "Azul", color: "#3080ff", opacity: 0.25 },
  r: { label: "Rojo", color: "#ff3030", opacity: 0.25 },
  g: { label: "Verde", color: "#30d050", opacity: 0.2 },
  y: { label: "Amarillo", color: "#ffd030", opacity: 0.25 },
  o: { label: "Naranja", color: "#ff8020", opacity: 0.25 },
  p: { label: "Púrpura", color: "#9040ff", opacity: 0.25 },
  w: { label: "Blanco", color: "#ffffff", opacity: 0.2 },
  b: { label: "Negro", color: "#000000", opacity: 0.35 },
};
const DEFAULT_COLOR = "a";

const meters = (cells: number) => `${String(cells * 1.5).replace(".", ",")} m`;

function parse(value: string | undefined): { cells: number; color: string } | null {
  const [cells, color] = (value ?? "").split(":");
  const n = Number(cells);
  if (!SIZES.includes(n)) return null;
  return { cells: n, color: color && COLORS[color] ? color : DEFAULT_COLOR };
}

export default defineFeature({
  id: "aura",
  settings: [
    {
      name: "aura",
      type: "boolean",
      label: "Auras en los tokens",
      description: "El GM pone un aura alrededor de un token con *Aura* en el menú del clic derecho. La ven todos los que usan Nivel21.",
      tab: "tablero",
      section: "Tokens",
      feature: true,
      default: true,
    },
  ],
  async start(api) {
    const auraOf = async (tokenId: string) => parse((await api.tokens.meta.get(tokenId).catch(() => ({}) as Record<string, string>))[AURA]);

    await api.ui.contextMenu.add(
      {
        id: "size",
        label: "Aura",
        showOn: "token",
        order: 70,
        gmOnly: true,
        singleSelectionOnly: true,
        hasItems: true,
        resolve: async ({ tokenId }) => {
          if (!tokenId) return { visible: false };
          const aura = await auraOf(tokenId);
          return {
            items: [
              ...SIZES.map((cells) => ({ id: String(cells), label: meters(cells), checked: aura?.cells === cells })),
              ...(aura ? [{ id: NONE, label: "Quitar aura", checked: false }] : []),
            ],
          };
        },
      },
      async ({ tokenId, itemId }) => {
        if (!tokenId || !itemId) return;
        if (itemId === NONE) return void (await api.tokens.meta.remove(tokenId, AURA));
        const aura = await auraOf(tokenId);
        await api.tokens.meta.set(tokenId, AURA, `${itemId}:${aura?.color ?? DEFAULT_COLOR}`);
      },
    );

    await api.ui.contextMenu.add(
      {
        id: "color",
        label: "Color del aura",
        showOn: "token",
        order: 71,
        gmOnly: true,
        singleSelectionOnly: true,
        hasItems: true,
        resolve: async ({ tokenId }) => {
          const aura = tokenId ? await auraOf(tokenId) : null;
          if (!aura) return { visible: false };
          return { items: Object.entries(COLORS).map(([id, c]) => ({ id, label: c.label, checked: aura.color === id })) };
        },
      },
      async ({ tokenId, itemId }) => {
        if (!tokenId || !itemId) return;
        const aura = await auraOf(tokenId);
        if (aura) await api.tokens.meta.set(tokenId, AURA, `${aura.cells}:${itemId}`);
      },
    );

    // Everybody: draw the auras.
    const drawn = new Map<string, string>();
    const sync = async (token: Token | null, id: string) => {
      const aura = token ? await auraOf(id) : null;
      const style = aura && COLORS[aura.color];
      if (!token || !aura || !style) {
        if (drawn.delete(id)) api.scene.tokenShapes("aura", id, []);
        return;
      }
      // From its edge: its footprint's half more.
      const radius = aura.cells + Math.max(token.size.x, token.size.z) / 2;
      const key = `${radius}:${aura.color}`;
      if (drawn.get(id) === key) return;
      drawn.set(id, key);
      api.scene.tokenShapes("aura", id, [{ shape: "circle", radius, color: style.color, opacity: style.opacity }]);
    };
    api.tokens.onChange(({ id, kind }) => {
      if (kind === "removed") void sync(null, id);
      else void api.tokens.get(id).then((token) => sync(token, id));
    });
    for (const token of await api.tokens.list()) void sync(token, token.id);
  },
});
