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
  /** Where a cone or line points, from the map's north, clockwise (degrees); a rectangle's length goes north. */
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
/** A line's widths. */
const WIDTHS = [1, 2, 3, 4];
const ANGLES = [53, 90];
/** The dial's step (degrees) and the arrow keys' one. */
const DIAL_STEP = 15;
const KEY_STEP = 45;

const COMPASS = ["Norte", "Noreste", "Este", "Sureste", "Sur", "Suroeste", "Oeste", "Noroeste"];
/** A direction from the map's north, in words. */
const directionName = (d: number) => (d % 45 === 0 ? COMPASS[d / 45]! : `${d}° desde el norte`);

/** Cells in the scene's units, as a number to show ("7,5"). */
const inUnits = (cells: number, scene: MeasureScene) => String(Math.round(cells * scene.unitScale * 100) / 100).replace(".", ",");
/** The scene's unit to show next to a number. */
const unitName = (scene: MeasureScene) => scene.units ?? "casillas";
const norm = (deg: number) => ((Math.round(deg) % 360) + 360) % 360;
/**
 * A decoration's rotation for a direction from the map's north (clockwise
 * seen from above): north is the board's -z, up on screen with the camera
 * straight. (The VTT doesn't tell where a token faces.)
 */
const onBoard = (direction: number) => norm(180 - direction);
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
.dial { flex: none; width: 104px; height: 104px; cursor: grab; touch-action: none; border-radius: 50%; outline: none; }
.dial:active { cursor: grabbing; }
.dial:focus-visible { box-shadow: 0 0 0 2px var(--o20-accent); }
.dial .ring { fill: var(--o20-surface); stroke: var(--o20-border); }
.dial .tick { stroke: var(--o20-muted); stroke-width: 1.5; }
.dial .body { fill: var(--o20-bg); stroke: var(--o20-fg); stroke-width: 2; opacity: .8; }
.dial .north { fill: var(--o20-muted); font: 600 9px system-ui, sans-serif; text-anchor: middle; }
.dial .knob { fill: var(--o20-accent); stroke: var(--o20-fg); stroke-width: 1.5; }
.angle { font-size: 14px; font-weight: 600; }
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
          /**
           * A value of its own (in the scene's units, or degrees), next to the
           * section's title. ↑/↓ change it a step (Shift: `big` steps), as a
           * number input; the field keeps the focus.
           */
          const field = (value: string, label: string, unit: string, step: number, big: number, parse: (text: string) => void) => [
            h("input", {
              type: "text",
              inputmode: "decimal",
              onFocus: (e: Event) => (e.target as HTMLInputElement).select(),
              class: "o20-input num",
              value,
              "aria-label": label,
              onChange: (e: Event) => parse((e.target as HTMLInputElement).value.replace(",", ".")),
              onKeydown: (e: KeyboardEvent) => {
                const sign = e.key === "ArrowUp" ? 1 : e.key === "ArrowDown" ? -1 : 0;
                if (!sign) return;
                e.preventDefault();
                const now = Number((e.target as HTMLInputElement).value.replace(",", ".")) || 0;
                const by = e.shiftKey ? big : step;
                // To the next whole step, as number inputs do.
                parse(String((Math.round(now / by) + sign) * by));
                const again = root.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`);
                again?.focus();
                again?.select();
              },
            }),
            h("span", { class: "unit" }, unit),
          ];
          const cellsField = (label: string, cells: number, set: (cells: number) => void) =>
            field(cells > 0 ? inUnits(cells, scene) : "", label, unitName(scene), scene.unitScale, scene.unitScale * 2, (text) => {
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

          /**
           * Where a cone or line points: a dial with the token in the middle
           * (the map's north up) and the shape on it. Drag or click around it; the
           * arrow keys turn it a step.
           */
          const dial = (a: Aura | null, shape: "cone" | "line") => {
            const NS = "http://www.w3.org/2000/svg";
            const el = (tag: string, attrs: Record<string, string | number>) => {
              const node = document.createElementNS(NS, tag);
              for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
              return node;
            };
            const color = COLORS[a?.c ?? "a"]!.color;
            const svg = el("svg", { viewBox: "-52 -52 104 104", class: "dial", tabindex: 0, role: "slider" });
            svg.setAttribute("aria-label", "Dirección");
            svg.append(el("circle", { class: "ring", r: 51 }));
            for (let deg = 0; deg < 360; deg += 45) {
              const rad = (deg * Math.PI) / 180;
              const [x, y] = [Math.sin(rad), -Math.cos(rad)];
              svg.append(el("line", { class: "tick", x1: x * 45, y1: y * 45, x2: x * 50, y2: y * 50 }));
            }
            const turned = el("g", {});
            const R = 40;
            if (shape === "cone") {
              const half = (Math.min(a?.a ?? 53, 359) / 2) * (Math.PI / 180);
              const [x, y] = [Math.sin(half) * R, -Math.cos(half) * R];
              turned.append(
                el("path", {
                  d: `M0 0 L${-x} ${y} A${R} ${R} 0 ${half > Math.PI / 2 ? 1 : 0} 1 ${x} ${y} Z`,
                  fill: color,
                  "fill-opacity": 0.45,
                  stroke: color,
                }),
              );
            } else {
              turned.append(el("rect", { x: -3, y: -R, width: 6, height: R, fill: color, "fill-opacity": 0.6, stroke: color }));
            }
            turned.append(el("circle", { class: "knob", cy: -R - 4, r: 5 }));
            svg.append(
              turned,
              el("circle", { class: "body", r: 12 }),
              Object.assign(el("text", { class: "north", y: -36 }), { textContent: "N" }),
            );
            const label = h("div", { class: "angle" });
            const show = (d: number) => {
              turned.setAttribute("transform", `rotate(${d})`);
              label.textContent = directionName(d);
              svg.setAttribute("aria-valuenow", String(d));
              svg.setAttribute("aria-valuetext", directionName(d));
            };
            show(a?.d ?? 0);
            // While dragging only the dial changes (a render would lose the pointer); the aura is saved as it goes.
            const point = (e: PointerEvent) => {
              const box = svg.getBoundingClientRect();
              const deg = (Math.atan2(e.clientX - box.left - box.width / 2, box.top + box.height / 2 - e.clientY) * 180) / Math.PI;
              const d = norm(Math.round(deg / DIAL_STEP) * DIAL_STEP);
              if (aura?.d === d) return;
              const base = aura ?? { s: shape, c: "a", ...DEFAULTS[shape], a: 53, d: 0 };
              aura = { ...base, d };
              save();
              show(d);
            };
            svg.addEventListener("pointerdown", (e) => {
              svg.setPointerCapture(e.pointerId);
              point(e);
            });
            svg.addEventListener("pointermove", (e) => {
              if (svg.hasPointerCapture(e.pointerId)) point(e);
            });
            svg.addEventListener("pointerup", () => render());
            svg.addEventListener("keydown", (e) => {
              const step =
                e.key === "ArrowRight" || e.key === "ArrowUp" ? KEY_STEP : e.key === "ArrowLeft" || e.key === "ArrowDown" ? -KEY_STEP : 0;
              if (!step) return;
              e.preventDefault();
              change({ d: norm((aura?.d ?? 0) + step) });
              root.querySelector<SVGElement>(".dial")?.focus();
            });
            return h(
              "div",
              { class: "dir" },
              svg,
              h(
                "div",
                null,
                label,
                h("div", { class: "hint" }, "Según el mapa: el norte es arriba con la cámara derecha. Arrastrá para girarla."),
              ),
            );
          };
          const render = () => {
            const a = aura;
            const shape = a?.s ?? "circle";
            const rangeLabel = shape === "circle" ? "Radio desde el borde" : shape === "rectangle" ? "Ancho" : "Largo";
            const range = a?.r ?? -1;
            const width = a?.w ?? (shape === "line" || shape === "rectangle" ? DEFAULTS[shape].w : 1);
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
                      cellsField(shape === "line" ? "Ancho" : "Largo", width, (w) => change({ w })),
                      seg(
                        (shape === "line" ? WIDTHS : RANGES).map((cells) => [
                          inUnits(cells, scene),
                          width === cells,
                          () => change({ w: cells }),
                        ]),
                      ),
                    )
                  : null,
                shape === "cone"
                  ? section(
                      "Apertura",
                      field(String(a?.a ?? 53), "Apertura en grados", "°", 1, 15, (text) => {
                        const deg = Number(text);
                        if (deg >= 1 && deg <= 360) change({ a: deg });
                      }),
                      seg(ANGLES.map((deg) => [`${deg}°`, a?.a === deg, () => change({ a: deg })])),
                    )
                  : null,
                shape === "cone" || shape === "line" ? section("Dirección", null, dial(a, shape)) : null,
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
                rotation: turn(onBoard(aura.d)),
                ...common,
              }
            : aura.s === "line"
              ? {
                  shape: "line" as const,
                  length: r + half,
                  width: w,
                  rotation: turn(onBoard(aura.d)),
                  ...common,
                }
              : {
                  shape: "rectangle" as const,
                  width: r,
                  length: w,
                  rotation: turn(onBoard(0)),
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
