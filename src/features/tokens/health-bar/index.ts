// The hit points ("current/max") on each token assigned to a character or
// creature (assign-character), at its bottom edge. Each user only sees the
// ones they see in their own combat tracker; nothing is sent.
import { defineFeature } from "../../../sdk/feature.ts";
import type { CharacterEntry } from "../../../sdk/types.ts";

/** Changes come in bursts (a token moving): once for all of them (ms). */
const REFRESH_DELAY = 100;

const CSS = `
.hp { position: relative; overflow: hidden; border-radius: 99px; padding: 0 0.8em; background: rgba(15, 16, 18, 0.78);
  color: #f2f0ea; font: 700 clamp(9px, calc(var(--token-width) * 0.15), 16px) / 1.35 sans-serif; white-space: nowrap; text-align: center; }
.fill { position: absolute; inset: 0 auto 0 0; background: rgba(170, 28, 22, 0.85); }
.text { position: relative; }
.temp { color: #9cc9f5; }
.down { color: #ff8a80; }
`;

export default defineFeature({
  id: "health-bar",
  settings: [
    {
      name: "health-bar",
      type: "boolean",
      label: "Vida en los tokens",
      description:
        "Los puntos de golpe en cada token asignado con *Asignar a personaje*. Cada uno ve solo los de los personajes y criaturas que ve en su registro de combate.",
      tab: "tablero",
      section: "Tokens",
      feature: true,
      default: true,
    },
  ],
  async start(api) {
    const { h } = api.ui;
    const shown = new Map<string, { drawn: string; body: HTMLElement; remove(): void }>();

    const draw = (tokenId: string, entry: CharacterEntry) => {
      const { currentHp, maxHp, tempHp } = entry;
      const drawn = `${currentHp}+${tempHp}/${maxHp}`;
      let bar = shown.get(tokenId);
      if (bar?.drawn === drawn) return;
      if (!bar) {
        const badge = api.tokens.local.badge(tokenId);
        const body = h("div", { class: "hp" });
        badge.root.append(h("style", null, CSS), body);
        bar = { drawn, body, remove: badge.remove };
        shown.set(tokenId, bar);
      }
      bar.drawn = drawn;
      const filled = Math.max(0, Math.min(1, currentHp / maxHp)) * 100;
      bar.body.replaceChildren(
        h("div", { class: "fill", style: { width: `${filled}%` } }),
        h(
          "span",
          { class: "text" },
          h("span", { class: currentHp <= 0 ? "down" : "" }, currentHp),
          tempHp > 0 ? h("span", { class: "temp" }, `+${tempHp}`) : null,
          `/${maxHp}`,
        ),
      );
    };

    const refresh = async () => {
      const links = await api.characters.forTokens();
      const entries = await Promise.all(Object.entries(links).map(async ([id, ref]) => [id, await api.characters.get(ref)] as const));
      const seen = new Set<string>();
      for (const [tokenId, entry] of entries) {
        if (!entry || entry.maxHp <= 0) continue;
        seen.add(tokenId);
        draw(tokenId, entry);
      }
      for (const [tokenId, bar] of shown) {
        if (seen.has(tokenId)) continue;
        shown.delete(tokenId);
        bar.remove();
      }
    };

    let timer = 0;
    const schedule = () => {
      timer ||= window.setTimeout(() => {
        timer = 0;
        void refresh();
      }, REFRESH_DELAY);
    };
    api.tokens.onChange(schedule);
    api.characters.onChange(schedule);
    await refresh();
    return () => clearTimeout(timer);
  },
});
