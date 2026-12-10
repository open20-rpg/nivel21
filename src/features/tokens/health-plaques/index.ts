// Hit points and conditions on the tokens, in the VTT's scene, for each
// token of a character or creature the user sees in the combat tracker.
// In 3D: a plaque with "current/max" leaning on the front of the piece's
// stand, and the conditions' icons standing upright on the stand above it.
// In 2D: the bar lying on the token near its bottom, the icons just above
// it. Built only with api.scene.decorations, as we proposed them for
// Nivel20's extensions API.
import { defineFeature } from "../../../sdk/feature.ts";
import type { CharacterEntry, DecorationSpec } from "../../../sdk/types.ts";
import { drawConditions, drawPlaque, GAP_PX, ICON_PX } from "./draw.ts";

/**
 * The plaque's face, in cells, and how far it leans back from lying flat
 * (degrees): its bottom edge stands on the ground just in front of the
 * stand and its top leans on the stand's edge (Nivel20's stands are ~0.094
 * cells high: about LENGTH × sin(TILT)).
 */
const WIDTH = 0.46;
const LENGTH = 0.115;
const TILT = 55;
const LIFT = 0.02;
const OUT = 0.02;
/**
 * The slabs behind the face, each a box rounded like the pill: a thin
 * charcoal metal backing. Border around
 * the face, thickness, in cells.
 */
const SLABS = [{ color: "#1a1a1c", border: 0.006, depth: 0.012 }];
/** How far the face stands off its backing (less and they flicker into each other). */
const FACE_GAP = 0.008;
/** In 2D: the bar lying on the token near its bottom edge, smaller than the 3D plaque. */
const FLAT_WIDTH = 0.672;
const FLAT_LENGTH = 0.168;
// Its bottom edge on the token's bottom edge.
const FLAT_Z = 0.5 - FLAT_LENGTH / 2;
/**
 * The conditions: a row of icons above the bar, lined up to its left edge.
 * In 3D they lie on the top of the piece's stand, ICON_BACK behind
 * its front edge (the plaque leans on that edge), or on the plaque if the
 * piece has no stand; in 2D they lie on the
 * token, FLAT_ICON_GAP above the bar. Icon sizes in cells.
 */
const ICON = 0.1;
const ICON_BACK = 0.14;
/** Without a stand: how far above the plaque's top edge, along it. */
const ICON_GAP = 0.02;
const FLAT_ICON = 0.132;
const FLAT_ICON_GAP = 0.018;

interface Shown {
  /** The 3D plaque's face and its slabs, and the 2D bar. */
  face: string;
  slabs: string[];
  flat: string;
  texture: string;
  canvas: HTMLCanvasElement;
  drawn: string;
  icons: {
    /** The 3D rows: lying on the stand, and on the plaque for a piece without one. */
    rows: string[];
    flat: string;
    /** In 3D, a black slab under each icon. */
    slabs: string[];
    texture: string;
    canvas: HTMLCanvasElement;
    drawn: string;
  } | null;
}

export default defineFeature({
  id: "health-plaques",
  settings: [
    {
      name: "health-plaques",
      type: "boolean",
      label: "Vida y estados en los tokens (3D)",
      description: "Una placa con los puntos de golpe delante de cada token, y los iconos de sus estados encima.",
      tab: "personajes",
      section: "En los tokens",
      feature: true,
      default: true,
    },
  ],
  async start(api) {
    const shown = new Map<string, Shown>();
    const images = new Map<string, ImageBitmap | null>();
    let stopped = false;

    // Where the face's center goes so its bottom edge stands just in front of the piece and its top leans on it.
    const rad = (TILT * Math.PI) / 180;
    const normal = { y: Math.cos(rad), z: Math.sin(rad) };
    // Its bottom edge on the ground (LIFT keeps the backing out of it) just
    // in front of the stand, OUT; from there it leans back onto the stand.
    const face = { x: 0, y: LIFT + (LENGTH / 2) * Math.sin(rad), z: OUT - (LENGTH / 2) * Math.cos(rad) };
    /** A point `d` behind the face's center (along its back), `x` to the side. */
    /** A point `d` up the plaque's plane from its bottom edge. */
    const alongPlaque = (d: number) => ({ y: LIFT + d * Math.sin(rad), z: OUT - d * Math.cos(rad) });
    /** A point `d` behind another one on the plaque's plane (along its back). */
    const behind = (at: { y: number; z: number }, d: number) => ({ y: at.y - normal.y * d, z: at.z - normal.z * d });
    const behindFace = (d: number, x = 0) => ({ x, ...behind(face, d) });

    const icon = (url: string) => {
      if (!images.has(url)) {
        images.set(url, null);
        api.board.loadImage(url).then(
          (bitmap) => {
            images.set(url, bitmap);
            if (!stopped) void refresh();
          },
          () => {},
        );
      }
      return images.get(url) ?? null;
    };

    async function show(tokenId: string, entry: CharacterEntry) {
      let s = shown.get(tokenId);
      const label = `${entry.currentHp}/${entry.maxHp}/${entry.tempHp}`;
      if (!s) {
        const canvas = document.createElement("canvas");
        drawPlaque(canvas, entry);
        const texture = await api.scene.textures.create(canvas);
        if (!texture) return;
        const common = { tokenId, anchor: "front", follow: "token", tilt: TILT, mode: "3d" } as const;
        const faceId = await api.scene.decorations.create({
          ...common,
          shape: "plane",
          width: WIDTH,
          length: LENGTH,
          offset: face,
          texture,
        });
        if (!faceId) return;
        const slabs: string[] = [];
        let behind = FACE_GAP;
        for (const slab of SLABS) {
          const center = behind + slab.depth / 2;
          const radius = LENGTH / 2 + slab.border;
          // One rounded box, pill-shaped like the face.
          const id = await api.scene.decorations.create({
            ...common,
            shape: "box",
            width: WIDTH + slab.border * 2,
            length: radius * 2,
            height: slab.depth,
            cornerRadius: radius,
            color: slab.color,
            lit: true,
            offset: behindFace(center),
          });
          if (id) slabs.push(id);
          behind += slab.depth;
        }
        // 2D: only the picture, lying on the token.
        const flat = await api.scene.decorations.create({
          tokenId,
          anchor: "top",
          follow: "token",
          mode: "2d",
          shape: "plane",
          width: FLAT_WIDTH,
          length: FLAT_LENGTH,
          offset: { x: 0, y: 0, z: FLAT_Z },
          texture,
        });
        s = { face: faceId, slabs, flat: flat ?? "", texture, canvas, drawn: label, icons: null };
        shown.set(tokenId, s);
      } else if (s.drawn !== label) {
        drawPlaque(s.canvas, entry);
        api.scene.textures.update(s.texture, s.canvas);
        s.drawn = label;
      }
      await showIcons(tokenId, s, entry);
    }

    async function showIcons(tokenId: string, s: Shown, entry: CharacterEntry) {
      const urls = entry.conditions.map((c) => c.icon ?? "").filter((u) => /^(https?:|\/)/.test(u));
      const bitmaps = urls.map(icon);
      const drawn = urls.map((u, i) => (bitmaps[i] ? u : `${u}…`)).join(" ");
      if (!urls.length) {
        if (s.icons) removeIcons(s.icons);
        s.icons = null;
        return;
      }
      if (s.icons?.drawn === drawn) return;
      const canvas = s.icons?.canvas ?? document.createElement("canvas");
      drawConditions(canvas, bitmaps);
      const width = (canvas.width / ICON_PX) * ICON;
      const flatWidth = (canvas.width / ICON_PX) * FLAT_ICON;
      const rows = iconRows(tokenId, bitmaps.length, width);
      const flatOffset = {
        x: -FLAT_WIDTH / 2 + flatWidth / 2,
        y: 0.001,
        z: FLAT_Z - FLAT_LENGTH / 2 - FLAT_ICON_GAP - FLAT_ICON / 2,
      };
      const makeSlabs = async () => {
        const ids: string[] = [];
        for (const row of rows)
          for (const spec of row.slabs) {
            const id = await api.scene.decorations.create(spec);
            if (id) ids.push(id);
          }
        return ids;
      };
      if (s.icons) {
        api.scene.textures.update(s.icons.texture, canvas);
        rows.forEach((row, i) => {
          const id = s.icons?.rows[i];
          if (id) api.scene.decorations.update(id, { width: row.icons.width, offset: row.icons.offset });
        });
        api.scene.decorations.update(s.icons.flat, { width: flatWidth, offset: flatOffset });
        s.icons.drawn = drawn;
        const old = s.icons.slabs;
        s.icons.slabs = [];
        for (const id of old) api.scene.decorations.remove(id);
        s.icons.slabs = await makeSlabs();
        return;
      }
      const texture = await api.scene.textures.create(canvas);
      if (!texture) return;
      const ids: string[] = [];
      for (const row of rows) {
        const id = await api.scene.decorations.create({ ...row.icons, texture });
        if (id) ids.push(id);
      }
      const flat = await api.scene.decorations.create({
        tokenId,
        anchor: "top",
        follow: "token",
        mode: "2d",
        shape: "plane",
        width: flatWidth,
        length: FLAT_ICON,
        offset: flatOffset,
        texture,
      });
      if (ids.length) s.icons = { rows: ids, flat: flat ?? "", slabs: await makeSlabs(), texture, canvas, drawn };
    }

    /**
     * The conditions in 3D, lined up to the plaque's left edge, each icon on a
     * black slab. On a piece with a stand they lie on the stand behind the
     * plaque; without one (nothing to lie on, and the plaque would cover them
     * on the ground) they go on top of the plaque, on its leaning plane.
     */
    function iconRows(tokenId: string, count: number, width: number): { icons: DecorationSpec; slabs: DecorationSpec[] }[] {
      const base = SLABS[0] ?? { color: "#1a1a1c", border: 0.006, depth: 0.012 };
      const step = ICON + (GAP_PX / ICON_PX) * ICON;
      const left = -WIDTH / 2;
      const common = { tokenId, follow: "token", mode: "3d", shape: "plane", length: ICON, width } as const;
      const slab = { tokenId, follow: "token", mode: "3d", shape: "box", color: base.color, lit: true } as const;
      const size = { width: ICON + base.border * 2, length: ICON + base.border * 2, height: base.depth };
      // On the stand: lying flat.
      const z = -ICON_BACK - ICON / 2;
      const onStand = {
        icons: { ...common, stand: true, anchor: "stand" as const, tilt: 0, offset: { x: left + width / 2, y: base.depth + 0.002, z } },
        slabs: Array.from({ length: count }, (_, i) => ({
          ...slab,
          ...size,
          stand: true,
          anchor: "stand" as const,
          tilt: 0,
          offset: { x: left + ICON / 2 + i * step, y: base.depth / 2 + 0.001, z },
        })),
      };
      // Without a stand: on the plaque's plane, ICON_GAP above its top edge, standing off it like the face.
      const at = alongPlaque(LENGTH + ICON_GAP + ICON / 2);
      const bare = {
        icons: { ...common, stand: false, anchor: "front" as const, tilt: TILT, offset: { x: left + width / 2, ...at } },
        slabs: Array.from({ length: count }, (_, i) => ({
          ...slab,
          ...size,
          stand: false,
          anchor: "front" as const,
          tilt: TILT,
          offset: { x: left + ICON / 2 + i * step, ...behind(at, FACE_GAP + base.depth / 2) },
        })),
      };
      return [onStand, bare];
    }

    function removeIcons(icons: NonNullable<Shown["icons"]>) {
      for (const id of icons.rows) api.scene.decorations.remove(id);
      api.scene.decorations.remove(icons.flat);
      for (const id of icons.slabs) api.scene.decorations.remove(id);
      api.scene.textures.remove(icons.texture);
    }

    function hide(tokenId: string) {
      const s = shown.get(tokenId);
      if (!s) return;
      shown.delete(tokenId);
      api.scene.decorations.remove(s.face);
      api.scene.decorations.remove(s.flat);
      for (const slab of s.slabs) api.scene.decorations.remove(slab);
      api.scene.textures.remove(s.texture);
      if (s.icons) removeIcons(s.icons);
    }

    let running = false;
    let again = false;
    async function refresh() {
      if (running) {
        again = true;
        return;
      }
      running = true;
      try {
        do {
          again = false;
          const links = await api.characters.forTokens();
          const seen = new Set<string>();
          const entries = await Promise.all(
            Object.entries(links).map(async ([tokenId, ref]) => [tokenId, await api.characters.get(ref)] as const),
          );
          // DEMO (temporal): sin estados, los de quien tenga.
          const demo = entries.find(([, e]) => e?.conditions.length)?.[1]?.conditions ?? [];
          for (const [tokenId, found] of entries) {
            const entry = found && !found.conditions.length ? { ...found, conditions: demo } : found;
            if (stopped) return;
            if (!entry || entry.maxHp <= 0) continue;
            seen.add(tokenId);
            await show(tokenId, entry);
          }
          for (const tokenId of [...shown.keys()]) if (!seen.has(tokenId)) hide(tokenId);
        } while (again && !stopped);
      } finally {
        running = false;
      }
    }

    api.tokens.onChange(() => void refresh());
    api.characters.onChange(() => void refresh());
    await refresh();
    return () => {
      stopped = true;
    };
  },
});
