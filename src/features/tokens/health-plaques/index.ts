// Hit points and conditions on the tokens, in the VTT's scene, for each
// token of a character or creature the user sees in the combat tracker.
// In 3D: a plaque with "current/max" standing in front of the piece, and
// the conditions' icons above it, facing the camera. In 2D: the bar lying
// on the token near its bottom, and the icons on its top-right corner. Built only with
// api.scene.decorations, as we proposed them for Nivel20's extensions API.
import { defineFeature } from "../../../sdk/feature.ts";
import type { CharacterEntry } from "../../../sdk/types.ts";
import { drawConditions, drawPlaque, ICON_PX } from "./draw.ts";

/** The plaque's face, in cells, and how far it leans back from lying flat (degrees). */
const WIDTH = 0.7;
const LENGTH = 0.18;
const TILT = 55;
const LIFT = 0.03;
/**
 * The slabs behind the face, each shaped like the pill (a box between two
 * cylinders): a charcoal metal backing, then a crimson rim. Border around
 * the face, thickness, in cells.
 */
const SLABS = [
  { color: "#1a1a1c", border: 0.012, depth: 0.025 },
  { color: "#a70909", border: 0.026, depth: 0.015 },
];
/** How far the face stands off its backing (less and they flicker into each other). */
const FACE_GAP = 0.008;
/** In 2D: the bar lying on the token near its bottom edge, smaller than the 3D plaque. */
const FLAT_WIDTH = 0.56;
const FLAT_LENGTH = 0.14;
const FLAT_Z = 0.3;
/** One condition icon, in cells; in 3D how high above the piece, in 2D the top-right corner they line up to. */
const ICON = 0.2;
const ICONS_ABOVE = 0.2;
const FLAT_ICON = 0.16;
const FLAT_RIGHT = 0.42;
const FLAT_TOP = -0.42;

interface Shown {
  /** The 3D plaque's face and its slabs, and the 2D bar. */
  face: string;
  slabs: string[];
  flat: string;
  texture: string;
  canvas: HTMLCanvasElement;
  drawn: string;
  icons: { deco: string; flat: string; texture: string; canvas: HTMLCanvasElement; drawn: string } | null;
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
    const face = { x: 0, y: LIFT + (LENGTH / 2) * Math.sin(rad), z: (LENGTH / 2) * Math.cos(rad) + 0.02 };
    /** A point `d` behind the face's center (along its back), `x` to the side. */
    const behindFace = (d: number, x = 0) => ({ x, y: face.y - normal.y * d, z: face.z - normal.z * d });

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
          const straight = WIDTH - LENGTH;
          const look = { color: slab.color, lit: true } as const;
          const parts = [
            { shape: "box", width: straight, length: radius * 2, height: slab.depth, offset: behindFace(center) },
            { shape: "cylinder", radius, height: slab.depth, offset: behindFace(center, -straight / 2) },
            { shape: "cylinder", radius, height: slab.depth, offset: behindFace(center, straight / 2) },
          ] as const;
          for (const part of parts) {
            const id = await api.scene.decorations.create({ ...common, ...look, ...part });
            if (id) slabs.push(id);
          }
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
        if (s.icons) {
          api.scene.decorations.remove(s.icons.deco);
          api.scene.decorations.remove(s.icons.flat);
          api.scene.textures.remove(s.icons.texture);
          s.icons = null;
        }
        return;
      }
      if (s.icons?.drawn === drawn) return;
      const canvas = s.icons?.canvas ?? document.createElement("canvas");
      drawConditions(canvas, bitmaps);
      const width = (canvas.width / ICON_PX) * ICON;
      const flatWidth = (canvas.width / ICON_PX) * FLAT_ICON;
      // 2D: lined up to the token's top-right corner, growing to the left.
      const flatOffset = { x: FLAT_RIGHT - flatWidth / 2, y: 0.001, z: FLAT_TOP + FLAT_ICON / 2 };
      if (s.icons) {
        api.scene.textures.update(s.icons.texture, canvas);
        api.scene.decorations.update(s.icons.deco, { width });
        api.scene.decorations.update(s.icons.flat, { width: flatWidth, offset: flatOffset });
        s.icons.drawn = drawn;
        return;
      }
      const texture = await api.scene.textures.create(canvas);
      if (!texture) return;
      const deco = await api.scene.decorations.create({
        tokenId,
        anchor: "top",
        follow: "token",
        facing: "camera",
        mode: "3d",
        shape: "plane",
        width,
        length: ICON,
        offset: { x: 0, y: ICONS_ABOVE, z: -0.3 },
        texture,
      });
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
      if (deco) s.icons = { deco, flat: flat ?? "", texture, canvas, drawn };
    }

    function hide(tokenId: string) {
      const s = shown.get(tokenId);
      if (!s) return;
      shown.delete(tokenId);
      api.scene.decorations.remove(s.face);
      api.scene.decorations.remove(s.flat);
      for (const slab of s.slabs) api.scene.decorations.remove(slab);
      api.scene.textures.remove(s.texture);
      if (s.icons) {
        api.scene.decorations.remove(s.icons.deco);
        api.scene.decorations.remove(s.icons.flat);
        api.scene.textures.remove(s.icons.texture);
      }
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
          for (const [tokenId, ref] of Object.entries(links)) {
            const entry = await api.characters.get(ref);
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
