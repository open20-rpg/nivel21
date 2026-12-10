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
  /** Where a cone or line points, from the token's front, clockwise (degrees); a rectangle's length goes to its front. */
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
/** The 3×3 arrows, clockwise from the token's front (null: the middle). */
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
/**
 * The board's rotation of a direction from a token's front (clockwise),
 * the token turned `facing`: its front is the board's -z when it's 0.
 */
const onBoard = (facing: number, direction: number) => norm(180 + facing - direction);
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
.aura { display: grid; gap: 12px; padding: 12px; width: 244px; font-size: 13px; }
.head { display: flex; align-items: center; gap: 6px; min-height: 24px; margin-bottom: 6px; }
.label { flex: 1; font-size: 12px; font-weight: 600; color: var(--o20-muted); }
.unit { color: var(--o20-muted); font-size: 12px; }
.swatches { display: flex; justify-content: space-between; }
.swatch { width: 22px; height: 22px; border-radius: 50%; border: 1px solid rgba(127,127,127,.55); cursor: pointer; padding: 0;
  transition: transform .1s; }
.swatch:hover { transform: scale(1.12); }
.swatch.on { box-shadow: 0 0 0 2px var(--o20-bg), 0 0 0 4px var(--o20-fg); }
.seg { display: grid; grid-auto-flow: column; grid-auto-columns: 1fr; border: 1px solid var(--o20-border);
  border-radius: var(--o20-radius-sm); overflow: hidden; }
.seg > button { border: 0; border-radius: 0; background: transparent; color: inherit; font: inherit; cursor: pointer; padding: 5px 0; }
.seg > button + button { border-left: 1px solid var(--o20-border); }
.seg > button:hover { background: var(--o20-surface-2); }
.seg > button.on { background: var(--o20-accent); color: var(--o20-accent-fg); }
.seg > button.shape { display: grid; justify-items: center; gap: 4px; padding: 7px 0 5px; font-size: 11px; }
.fig { display: block; background: currentColor; opacity: .9; }
.fig.circle { width: 16px; height: 16px; border-radius: 50%; }
.fig.cone { width: 18px; height: 16px; clip-path: polygon(50% 100%, 0 0, 100% 0); }
.fig.line { width: 4px; height: 16px; border-radius: 1px; }
.fig.rectangle { width: 20px; height: 12px; border-radius: 2px; }
.o20-input.num { width: 52px; flex: none; padding: 2px 6px; height: 24px; text-align: right; }
.dir { display: flex; gap: 12px; align-items: center; }
.rose { display: grid; grid-template-columns: repeat(3, 26px); grid-template-rows: repeat(3, 26px); gap: 2px; flex: none; }
.rose button { border: 0; border-radius: 50%; background: transparent; color: var(--o20-muted); cursor: pointer;
  font: 14px/1 system-ui, sans-serif; padding: 0; }
.rose button:hover { background: var(--o20-surface-2); color: var(--o20-fg); }
.rose button.on { background: var(--o20-accent); color: var(--o20-accent-fg); }
.token { place-self: center; width: 16px; height: 16px; border-radius: 50%; border: 2px solid var(--o20-fg); opacity: .6;
  position: relative; }
.token::after { content: ""; position: absolute; left: 50%; top: -6px; width: 2px; height: 5px; margin-left: -1px; background: var(--o20-fg); }
.hint { font-size: 12px; color: var(--o20-muted); line-height: 1.35; }
.foot { border-top: 1px solid var(--o20-border); padding-top: 8px; margin-top: -2px; }
.remove { display: inline-flex; align-items: center; gap: 6px; border: 0; background: transparent; color: var(--o20-danger);
  font: inherit; cursor: pointer; padding: 4px 6px; margin-left: -6px; border-radius: var(--o20-radius-sm); }
.remove:hover { background: var(--o20-surface-2); }
.empty { font-size: 12px; color: var(--o20-muted); }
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
        icon: "sun",
        showOn: "token",
        order: 70,
        gmOnly: true,
        singleSelectionOnly: true,
        resolve: async ({ tokenId }) => {
          if (!tokenId) return { visible: false };
          scene = await api.measure.scene().catch(() => scene);
          return {};
        },
        panel: (root, { tokenId }) => {
          if (!tokenId) return;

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
            const base = aura ?? { s: "circle" as Shape, c: "a", ...DEFAULTS.circle, a: 53, d: 0 };
            aura = { ...base, ...patch };
            save();
            render();
          };
          /** A value of its own (in the scene's units, or degrees), next to the section's title. */
          const field = (value: string, label: string, unit: string, parse: (text: string) => void) => [
            h("input", {
              type: "text",
              inputmode: "decimal",
              onFocus: (e: Event) => (e.target as HTMLInputElement).select(),
              class: "o20-input num",
              value,
              "aria-label": label,
              onChange: (e: Event) => parse((e.target as HTMLInputElement).value.replace(",", ".")),
            }),
            h("span", { class: "unit" }, unit),
          ];
          const cellsField = (label: string, cells: number, set: (cells: number) => void) =>
            field(cells > 0 ? inUnits(cells, scene) : "", label, unitName(scene), (text) => {
              const value = Number(text);
              if (value > 0) set(Math.min(value / scene.unitScale, 26));
            });
          const section = (label: string, extra: Node[] | null, ...children: (Node | null)[]) =>
            h("div", null, h("div", { class: "head" }, h("span", { class: "label" }, label), ...(extra ?? [])), ...children);
          const seg = (options: [string, boolean, () => void][]) =>
            h(
              "div",
              { class: "seg" },
              ...options.map(([label, on, onClick]) => h("button", { type: "button", class: on ? "on" : undefined, onClick }, label)),
            );
          const box = h("div", { class: "aura" });
          root.append(h("style", null, PANEL_CSS), box);

          const render = () => {
            const a = aura;
            const shape = a?.s ?? "circle";
            const rangeLabel = shape === "circle" ? "Radio desde el borde" : shape === "rectangle" ? "Ancho" : "Largo";
            const range = a?.r ?? -1;
            box.replaceChildren(
              ...[
                a ? null : h("div", { class: "empty" }, "Elegí un color, una forma o un rango para ponerle un aura."),
                section(
                  "Color",
                  null,
                  h(
                    "div",
                    { class: "swatches" },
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
                  null,
                  h(
                    "div",
                    { class: "seg" },
                    ...SHAPES.map((s) =>
                      h(
                        "button",
                        {
                          type: "button",
                          class: a && shape === s.id ? "shape on" : "shape",
                          title: s.label,
                          onClick: () => change({ s: s.id, ...(a?.s === s.id ? {} : DEFAULTS[s.id]) }),
                        },
                        h("span", { class: `fig ${s.id}` }),
                        s.id === "rectangle" ? "Rect." : s.label,
                      ),
                    ),
                  ),
                ),
                section(
                  rangeLabel,
                  cellsField(rangeLabel, range, (r) => change({ r })),
                  seg(RANGES.map((cells) => [inUnits(cells, scene), range === cells, () => change({ r: cells })])),
                ),
                shape === "line" || shape === "rectangle"
                  ? section(
                      shape === "line" ? "Ancho" : "Largo",
                      cellsField(shape === "line" ? "Ancho" : "Largo", a?.w ?? DEFAULTS[shape].w, (w) => change({ w })),
                    )
                  : null,
                shape === "cone"
                  ? section(
                      "Apertura",
                      field(String(a?.a ?? 53), "Apertura en grados", "°", (text) => {
                        const deg = Number(text);
                        if (deg >= 1 && deg <= 360) change({ a: deg });
                      }),
                      seg(ANGLES.map((deg) => [`${deg}°`, a?.a === deg, () => change({ a: deg })])),
                    )
                  : null,
                shape === "cone" || shape === "line"
                  ? section(
                      "Dirección",
                      null,
                      h(
                        "div",
                        { class: "dir" },
                        h(
                          "div",
                          { class: "rose" },
                          ...ARROWS.map(([arrow, direction]) =>
                            direction === null
                              ? h("span", { class: "token", title: "El token: la rayita es su frente" })
                              : h(
                                  "button",
                                  {
                                    type: "button",
                                    class: a && a.d === direction ? "on" : undefined,
                                    "aria-label": `Hacia ${arrow}`,
                                    onClick: () => change({ d: direction }),
                                  },
                                  arrow,
                                ),
                          ),
                        ),
                        h("div", { class: "hint" }, "Según hacia dónde mira el token: ↑ es su frente, y gira con él."),
                      ),
                    )
                  : null,
                a
                  ? h(
                      "div",
                      { class: "foot" },
                      h(
                        "button",
                        {
                          type: "button",
                          class: "remove",
                          onClick: () => {
                            aura = null;
                            save();
                            render();
                          },
                        },
                        api.ui.icon("trash-2", 14),
                        "Quitar aura",
                      ),
                    )
                  : null,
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
                rotation: turn(onBoard(token.rotation, aura.d)),
                ...common,
              }
            : aura.s === "line"
              ? {
                  shape: "line" as const,
                  length: r + half,
                  width: w,
                  rotation: turn(onBoard(token.rotation, aura.d)),
                  ...common,
                }
              : {
                  shape: "rectangle" as const,
                  width: r,
                  length: w,
                  rotation: turn(onBoard(token.rotation, 0)),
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
