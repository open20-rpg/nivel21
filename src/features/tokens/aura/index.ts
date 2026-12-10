// "Aura": the GM gives a token an aura from the board's context menu, in a
// submenu of its own (color, shape, range, direction), and everybody with
// Nivel21 sees it. Each change shows right away. Kept in the token's shared
// data.
import { defineFeature } from "../../../sdk/feature.ts";
import type { MeasureScene, Token } from "../../../sdk/types.ts";

/** The token's shared data: an Aura as JSON. */
const KEY = "aura";
const SAVE_DELAY = 250;

type Shape = "circle" | "cone" | "line" | "rectangle";
interface Aura {
  /** Shape. */
  s: Shape;
  /** Color (a key of COLORS). */
  c: string;
  /** Cells: the radius (from the token's edge), a cone or line's length, a rectangle's width. */
  r: number;
  /** Cells: a line's width, a rectangle's length. */
  w: number;
  /** A cone's opening, degrees. */
  a: number;
  /** Where a cone or line points, or a rectangle's length goes (to the grid): the board's rotation, degrees (0: +z). */
  d: number;
}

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
const SHAPES: { id: Shape; label: string }[] = [
  { id: "circle", label: "Círculo" },
  { id: "cone", label: "Cono" },
  { id: "line", label: "Línea" },
  { id: "rectangle", label: "Rectángulo" },
];
/** What each shape starts with (cells). */
const DEFAULTS: Record<Shape, Pick<Aura, "r" | "w">> = {
  circle: { r: 2, w: 1 },
  cone: { r: 3, w: 1 },
  line: { r: 6, w: 1 },
  rectangle: { r: 2, w: 2 },
};
const RANGES = [1, 2, 3, 4, 6, 12];
const ANGLES = [53, 90];
/** The 3×3 arrows, clockwise from up on the screen (null: the middle). */
const ARROWS: [string, number | null][] = [
  ["↖", 315],
  ["↑", 0],
  ["↗", 45],
  ["←", 270],
  ["", null],
  ["→", 90],
  ["↙", 225],
  ["↓", 180],
  ["↘", 135],
];

/** Cells in the scene's units, as a number to show ("7,5"). */
const inUnits = (cells: number, scene: MeasureScene) => String(Math.round(cells * scene.unitScale * 100) / 100).replace(".", ",");
/** The scene's unit to show next to a number. */
const unitName = (scene: MeasureScene) => scene.units ?? "casillas";
const norm = (deg: number) => ((Math.round(deg) % 360) + 360) % 360;
/** The board's rotation that points to a direction on the screen (clockwise from up) with the camera's yaw. */
const toBoard = (screen: number, yaw: number) => norm(180 + yaw - screen);
const toScreen = (board: number, yaw: number) => norm(180 + yaw - board);
/** Degrees as decorations take them (−180–180). */
const turn = (deg: number) => (deg > 180 ? deg - 360 : deg);

function parse(value: string | undefined): Aura | null {
  try {
    const a = JSON.parse(value ?? "") as Partial<Aura>;
    if (!SHAPES.some((s) => s.id === a.s) || !(Number(a.r) > 0)) return null;
    const shape = a.s as Shape;
    return {
      s: shape,
      c: a.c && COLORS[a.c] ? a.c : "a",
      r: Number(a.r),
      w: Number(a.w) > 0 ? Number(a.w) : DEFAULTS[shape].w,
      a: Number(a.a) >= 1 && Number(a.a) <= 360 ? Number(a.a) : 53,
      d: norm(Number(a.d) || 0),
    };
  } catch {
    return null;
  }
}

/** Until the board says (a scene measuring in cells of 1 board unit). */
const CELLS: MeasureScene = { units: null, unitScale: 1, cellSize: 1, distanceMode: null };

const PANEL_CSS = `
.aura { display: grid; gap: 10px; padding: 10px; width: 236px; font-size: 13px; }
.label { font-size: 11px; text-transform: uppercase; letter-spacing: .04em; opacity: .65; margin-bottom: 4px; }
.row { display: flex; flex-wrap: wrap; gap: 4px; align-items: center; }
.swatch { width: 22px; height: 22px; border-radius: 5px; border: 1px solid rgba(127,127,127,.6); cursor: pointer; padding: 0; }
.swatch.on { outline: 2px solid var(--o20-accent); outline-offset: 1px; }
.chip { min-width: 0; padding: 3px 7px; border-radius: 5px; border: 1px solid var(--o20-border); background: transparent; color: inherit;
  font: inherit; cursor: pointer; }
.chip:hover { background: var(--o20-surface-2); }
.chip.on { background: var(--o20-accent); border-color: var(--o20-accent); color: #fff; }
.shape { display: grid; place-items: center; width: 50px; height: 34px; padding: 0; }
.fig { background: currentColor; opacity: .85; }
.fig.circle { width: 18px; height: 18px; border-radius: 50%; }
.fig.cone { width: 22px; height: 20px; clip-path: polygon(50% 100%, 0 0, 100% 0); }
.fig.line { width: 5px; height: 22px; border-radius: 1px; }
.fig.rectangle { width: 24px; height: 14px; border-radius: 2px; }
.o20-input.num { width: 64px; flex: none; padding: 3px 5px; }
.arrows { display: grid; grid-template-columns: repeat(3, 28px); gap: 3px; }
.arrows .chip { padding: 2px 0; }
.remove { justify-self: start; }
`;

export default defineFeature({
  id: "aura",
  settings: [
    {
      name: "aura",
      type: "boolean",
      label: "Auras en los tokens",
      description:
        "El GM pone un aura alrededor de un token (círculo, cono, línea o rectángulo) con *Aura* en el menú del clic derecho. La ven todos los que usan Nivel21.",
      tab: "tablero",
      section: "Tokens",
      feature: true,
      default: true,
    },
  ],
  async start(api) {
    const { h } = api.ui;
    let scene = await api.measure.scene().catch(() => CELLS);
    const auraOf = async (tokenId: string) => parse((await api.tokens.meta.get(tokenId).catch(() => ({}) as Record<string, string>))[KEY]);

    await api.ui.contextMenu.add(
      {
        id: "aura",
        label: "Aura",
        showOn: "token",
        order: 70,
        gmOnly: true,
        singleSelectionOnly: true,
        resolve: async ({ tokenId }) => {
          if (!tokenId) return { visible: false };
          scene = await api.measure.scene().catch(() => scene);
          return {};
        },
        panel: (root, { tokenId, camera }) => {
          if (!tokenId) return;
          const yaw = camera?.yaw ?? 0;
          let aura: Aura | null = null;
          let timer: number | null = null;
          const save = () => {
            if (timer !== null) clearTimeout(timer);
            const value = aura;
            timer = window.setTimeout(() => {
              timer = null;
              void (value ? api.tokens.meta.set(tokenId, KEY, JSON.stringify(value)) : api.tokens.meta.remove(tokenId, KEY));
            }, SAVE_DELAY);
          };
          /** Changes it (making one if it had none) and shows it. */
          const change = (patch: Partial<Aura>) => {
            const base = aura ?? { s: "circle" as Shape, c: "a", ...DEFAULTS.circle, a: 53, d: toBoard(0, yaw) };
            aura = { ...base, ...patch };
            save();
            render();
          };
          const chip = (label: string, on: boolean, onClick: () => void, title?: string) =>
            h("button", { type: "button", class: on ? "chip on" : "chip", title: title ?? null, onClick }, label);
          const number = (cells: number, set: (cells: number) => void) =>
            h("input", {
              type: "text",
              inputmode: "decimal",
              onFocus: (e: Event) => (e.target as HTMLInputElement).select(),
              class: "o20-input num",
              value: cells > 0 ? inUnits(cells, scene) : "",
              "aria-label": unitName(scene),
              onChange: (e: Event) => {
                const value = Number((e.target as HTMLInputElement).value.replace(",", "."));
                if (value > 0) set(Math.min(value / scene.unitScale, 26));
              },
            });
          const section = (label: string, ...children: (Node | null)[]) => h("div", null, h("div", { class: "label" }, label), ...children);
          const ranges = (current: number, set: (cells: number) => void) =>
            h(
              "div",
              { class: "row" },
              ...RANGES.map((cells) => chip(inUnits(cells, scene), current === cells, () => set(cells))),
              number(current, set),
              h("span", null, unitName(scene)),
            );
          const box = h("div", { class: "aura" });
          root.append(h("style", null, PANEL_CSS), box);

          const render = () => {
            const a = aura;
            const shape = a?.s ?? "circle";
            const rangeLabel = shape === "circle" ? "Radio (desde el borde)" : shape === "rectangle" ? "Ancho" : "Largo";
            box.replaceChildren(
              ...[
                section(
                  "Color",
                  h(
                    "div",
                    { class: "row" },
                    ...Object.entries(COLORS).map(([id, c]) =>
                      h("button", {
                        type: "button",
                        class: a?.c === id ? "swatch on" : "swatch",
                        title: c.label,
                        "aria-label": c.label,
                        style: { background: c.color },
                        onClick: () => change({ c: id }),
                      }),
                    ),
                  ),
                ),
                section(
                  "Forma",
                  h(
                    "div",
                    { class: "row" },
                    ...SHAPES.map((s) =>
                      h(
                        "button",
                        {
                          type: "button",
                          class: a && shape === s.id ? "chip shape on" : "chip shape",
                          title: s.label,
                          "aria-label": s.label,
                          onClick: () =>
                            change({
                              s: s.id,
                              ...(a?.s === s.id
                                ? {}
                                : { ...DEFAULTS[s.id], d: s.id === "rectangle" ? toBoard(0, yaw) : (a?.d ?? toBoard(0, yaw)) }),
                            }),
                        },
                        h("span", { class: `fig ${s.id}` }),
                      ),
                    ),
                  ),
                ),
                section(
                  rangeLabel,
                  ranges(a?.r ?? -1, (r) => change({ r })),
                ),
                shape === "line" || shape === "rectangle"
                  ? section(
                      shape === "line" ? "Ancho" : "Largo",
                      h(
                        "div",
                        { class: "row" },
                        number(a?.w ?? DEFAULTS[shape].w, (w) => change({ w })),
                        h("span", null, unitName(scene)),
                      ),
                    )
                  : null,
                shape === "cone"
                  ? section(
                      "Apertura",
                      h(
                        "div",
                        { class: "row" },
                        ...ANGLES.map((deg) => chip(`${deg}°`, a?.a === deg, () => change({ a: deg }))),
                        h("input", {
                          type: "text",
                          inputmode: "numeric",
                          onFocus: (e: Event) => (e.target as HTMLInputElement).select(),
                          class: "o20-input num",
                          value: String(a?.a ?? 53),
                          "aria-label": "Grados",
                          onChange: (e: Event) => {
                            const deg = Number((e.target as HTMLInputElement).value);
                            if (deg >= 1 && deg <= 360) change({ a: deg });
                          },
                        }),
                        h("span", null, "°"),
                      ),
                    )
                  : null,
                shape === "cone" || shape === "line"
                  ? section(
                      "Dirección",
                      h(
                        "div",
                        { class: "arrows" },
                        ...ARROWS.map(([arrow, screen]) =>
                          screen === null
                            ? h("span")
                            : chip(arrow, !!a && Math.round(toScreen(a.d, yaw) / 45) % 8 === screen / 45, () =>
                                change({ d: toBoard(screen, yaw) }),
                              ),
                        ),
                      ),
                    )
                  : null,
                a
                  ? h(
                      "button",
                      {
                        type: "button",
                        class: "o20-btn danger remove",
                        onClick: () => {
                          aura = null;
                          save();
                          render();
                        },
                      },
                      "Quitar aura",
                    )
                  : h("div", { class: "o20-muted" }, "Elige un color, una forma o un rango para ponerla."),
              ].filter((node) => node !== null),
            );
          };
          render();
          void auraOf(tokenId).then((stored) => {
            if (aura === null && timer === null) {
              aura = stored;
              render();
            }
          });
          return () => {
            if (timer !== null) {
              clearTimeout(timer);
              void (aura ? api.tokens.meta.set(tokenId, KEY, JSON.stringify(aura)) : api.tokens.meta.remove(tokenId, KEY));
            }
          };
        },
      },
      () => {},
    );

    // Everybody: draw the auras.
    const drawn = new Map<string, string>();
    const sync = async (token: Token | null, id: string) => {
      const aura = token ? await auraOf(id) : null;
      const style = aura && COLORS[aura.c];
      if (!token || !aura || !style) {
        if (drawn.delete(id)) api.scene.tokenShapes("aura", id, []);
        return;
      }
      // From the token's center, measured from its edge: half its footprint more.
      const { cellSize } = await api.measure.scene().catch(() => CELLS);
      const half = (Math.max(token.size.x, token.size.z) / 2) * cellSize;
      const r = aura.r * cellSize;
      const w = aura.w * cellSize;
      const common = { color: style.color, opacity: style.opacity };
      const shape =
        aura.s === "circle"
          ? { shape: "circle" as const, radius: r + half, ...common }
          : aura.s === "cone"
            ? {
                shape: "cone" as const,
                radius: r + half,
                angle: aura.a,
                rotation: turn(aura.d),
                ...common,
              }
            : aura.s === "line"
              ? {
                  shape: "line" as const,
                  length: r + half,
                  width: w,
                  rotation: turn(aura.d),
                  ...common,
                }
              : {
                  shape: "rectangle" as const,
                  width: r,
                  length: w,
                  rotation: turn(norm(Math.round(aura.d / 90) * 90)),
                  ...common,
                };
      const key = JSON.stringify(shape);
      if (drawn.get(id) === key) return;
      drawn.set(id, key);
      api.scene.tokenShapes("aura", id, [shape]);
    };
    api.tokens.onChange(({ id, kind }) => {
      if (kind === "removed") void sync(null, id);
      else void api.tokens.get(id).then((token) => sync(token, id));
    });
    for (const token of await api.tokens.list()) void sync(token, token.id);
  },
});
