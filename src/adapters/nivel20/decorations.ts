/*
 * Nivel20 adapter — decorations as we proposed them for the next version of
 * Nivel20's extensions API (3D shapes, textures, anchors on the token),
 * emulated on Nivel20's PlayCanvas app until the API has them. Only on this
 * client: entities added to this client's scene, never to the room.
 *
 * The app: src/entries/playcanvas.ts leaves it on window[APP_KEY] while the
 * page loads; the first use takes it and deletes it from window, so only
 * this module ever holds it.
 *
 * Every decoration is placed again every frame (the API would do the same
 * inside the board): where its anchor is now (the token's base, the top of
 * its image or 3D piece, the front of the piece), hidden with the token
 * (fog, layers, restrictions: Nivel20's visibility handler) and fainter if
 * the token is translucent. Nothing is added under the tokens, so the
 * name label, selection and picking don't notice them.
 *
 * Nivel20 uses: the app's root, scene layers ("TokenParticles"), graphics
 * device and "update" event; the tokenManager script (entityManager
 * instances by the API's token id); each token's tokenInstance.imageEntity
 * (its material and texture class to copy), tokenVisibilityHandler and its
 * "Token 3D Model" child; the "Main Camera" entity.
 */
import type { DecorationImage, DecorationPatch, DecorationSpec } from "../../sdk/types.ts";
import { APP_KEY, type PlayCanvasApp } from "../../shared/playcanvas.ts";

/* ------------------------------ engine shapes ------------------------------ */

interface Vec3 {
  x: number;
  y: number;
  z: number;
}
type Vec3Ctor = new (x?: number, y?: number, z?: number) => Vec3;
interface Quat {
  setFromEulerAngles(x: number, y: number, z: number): Quat;
  mul2(a: Quat, b: Quat): Quat;
  copy(q: Quat): Quat;
}
type QuatCtor = new () => Quat;
interface Color {
  set(r: number, g: number, b: number, a?: number): void;
}
interface Texture {
  setSource(source: DecorationImage): void;
  upload?(): void;
  destroy?(): void;
  format?: number;
  minFilter?: number;
  magFilter?: number;
}
type TextureCtor = new (device: unknown, options: Record<string, unknown>) => Texture;
interface Material {
  clone(): Material;
  update(): void;
  destroy?(): void;
  name: string;
  diffuseMap: Texture | null;
  diffuse: Color;
  emissive: Color;
  emissiveMap: Texture | null;
  opacityMap: Texture | null;
  opacityMapChannel: string;
  useLighting: boolean;
  useMetalness?: boolean;
  metalness?: number;
  gloss?: number;
  alphaTest: number;
  blendType: number;
  depthTest: boolean;
  depthWrite: boolean;
  opacity: number;
  cull?: number;
}
interface Entity {
  name: string;
  enabled: boolean;
  script?: Record<string, unknown> & { tokenManager?: unknown };
  render?: {
    meshInstances?: { material: Material; mesh?: unknown; node?: Entity; visible?: boolean; drawOrder?: number }[];
    layers?: number[];
    enabled?: boolean;
  };
  children?: Entity[];
  parent?: Entity | null;
  find(fn: (e: Entity) => boolean): Entity[];
  findByName(name: string): Entity | null;
  addChild(e: Entity): void;
  reparent(parent: Entity): void;
  addComponent(type: string, data: Record<string, unknown>): unknown;
  getPosition(): Vec3;
  getRotation(): Quat;
  getEulerAngles(): Vec3;
  getLocalScale(): Vec3;
  getWorldTransform(): { transformPoint(v: Vec3, out?: Vec3): Vec3; data: ArrayLike<number> };
  setPosition(x: number, y: number, z: number): void;
  setRotation(q: Quat): void;
  setLocalScale(x: number, y: number, z: number): void;
  destroy(): void;
}
type EntityCtor = new (name: string, app: unknown) => Entity;
interface App extends PlayCanvasApp {
  root: Entity;
  graphicsDevice: unknown;
  scene: { layers: { getLayerByName(name: string): { id: number } | null } };
  on(event: string, fn: (dt: number) => void): void;
  off(event: string, fn: (dt: number) => void): void;
}

const BLEND_NORMAL = 2;
const ADDRESS_CLAMP = 1;
/** Frames between measures of a token's 3D piece (Nivel20 builds it a little after switching). */
const PIECE_EVERY = 20;
/** How faint a translucent token's decorations are (as the API's flat decorations). */
const TRANSLUCENT = 0.5;

/* ---------------------------------- app ---------------------------------- */

let app: App | null = null;
let appTaken: Promise<App | null> | null = null;

/** The app (taken from window once; null if it wasn't caught). */
function takeApp(): Promise<App | null> {
  appTaken ??= (async () => {
    const holder = window as unknown as Record<symbol, Promise<PlayCanvasApp | null> | undefined>;
    const found = await holder[APP_KEY];
    delete holder[APP_KEY];
    app = (found as App | null) ?? null;
    return app;
  })();
  return appTaken;
}

function tokenEntity(id: string): Entity | null {
  const manager = app?.root.find((e) => !!e.script?.tokenManager)[0]?.script?.tokenManager as
    { entityManager?: { instances?: Map<string, Entity> } } | undefined;
  return manager?.entityManager?.instances?.get(id) ?? null;
}

/** The token's flat image: the plane Nivel20 draws it on (2D), off when its 3D piece shows. */
/**
 * Which way the token faces, in degrees around Y (0 = +Z, the world's
 * south): Nivel20 turns its "Rotation Container", not the token itself.
 */
function yawOf(token: Entity): number {
  const turned = token.findByName("Rotation Container") ?? token;
  const m = turned.getWorldTransform().data;
  return (Math.atan2(m[8] ?? 0, m[10] ?? 1) * 180) / Math.PI;
}

function imageOf(token: Entity): Entity | null {
  const instance = token.script?.tokenInstance as { imageEntity?: Entity | null } | undefined;
  return instance?.imageEntity ?? token.findByName("Image");
}

function visibilityOf(token: Entity): { hidden: boolean; translucent: boolean } {
  const handler = token.script?.tokenVisibilityHandler as { visibility?: { hidden?: boolean; seeThrough?: boolean } } | undefined;
  return { hidden: !!handler?.visibility?.hidden, translucent: !!handler?.visibility?.seeThrough };
}

/** A token's 3D piece, relative to its position: how high it goes, how far south it reaches, its lowest point. */
/** The piece's sizes, per unit of the token's scale. */
interface Piece {
  top: number;
  bottom: number;
  south: number;
  /** Its stand ("Token Base Container"): how high its top is, how far south it reaches. */
  standTop: number | null;
  standSouth: number | null;
}
const meshPoints = new WeakMap<object, number[]>();

/** The piece's size; "south" here is towards the token's front (`yaw`). */
function pieceOf(token: Entity, Vec: Vec3Ctor, yaw: number): Piece | null {
  const fx = Math.sin((yaw * Math.PI) / 180);
  const fz = Math.cos((yaw * Math.PI) / 180);
  const model = token.findByName("Token 3D Model");
  if (!model?.enabled) return null;
  const p = token.getPosition();
  let top = -Infinity;
  let bottom = Infinity;
  let south = -Infinity;
  let standTop = -Infinity;
  let standSouth = -Infinity;
  const point = new Vec();
  const out = new Vec();
  const stand = model.findByName("Token Base Container");
  const inStand = new Set(stand ? stand.find((x) => !!x.render) : []);
  for (const e of model.find((x) => !!x.render)) {
    if (!e.enabled || !e.render || e.render.enabled === false) continue;
    for (const mi of e.render.meshInstances ?? []) {
      const mesh = mi.mesh as { getPositions?(out: number[]): number } | undefined;
      if (mi.visible === false || !mesh || !mi.node) continue;
      let local = meshPoints.get(mesh);
      if (!local) {
        local = [];
        mesh.getPositions?.(local);
        meshPoints.set(mesh, local);
      }
      const world = mi.node.getWorldTransform();
      for (let i = 0; i + 2 < local.length; i += 3) {
        point.x = local[i] ?? 0;
        point.y = local[i + 1] ?? 0;
        point.z = local[i + 2] ?? 0;
        const v = world.transformPoint(point, out);
        top = Math.max(top, v.y - p.y);
        bottom = Math.min(bottom, v.y - p.y);
        south = Math.max(south, (v.x - p.x) * fx + (v.z - p.z) * fz);
        if (inStand.has(e)) {
          standTop = Math.max(standTop, v.y - p.y);
          standSouth = Math.max(standSouth, (v.x - p.x) * fx + (v.z - p.z) * fz);
        }
      }
    }
  }
  // Per unit of the token's scale: while it is being scaled, the sizes follow it every frame.
  const k = Math.abs(token.getLocalScale().x) || 1;
  const standOf = (n: number) => (Number.isFinite(n) ? n / k : null);
  return top > 0
    ? { top: top / k, bottom: bottom / k, south: south / k, standTop: standOf(standTop), standSouth: standOf(standSouth) }
    : null;
}

/* ------------------------------- decorations ------------------------------- */

interface Deco {
  spec: Required<Omit<DecorationSpec, "tokenId" | "position" | "texture" | "offset">> & {
    offset: Vec3;
    tokenId: string | null;
    position: Vec3 | null;
    texture: string | null;
  };
  entity: Entity;
  material: Material;
  /** A box with rounded corners: its own mesh, in its real size (made for these sizes). */
  rounded: string | null;
}

interface TokenState {
  piece: Piece | null;
  in3d: boolean;
  frame: number;
}

const decos = new Map<string, Deco>();
const textures = new Map<string, Texture>();
const tokenStates = new Map<string, TokenState>();
let nextHandle = 1;
let frame = 0;
let hooked = false;

const DEFAULTS: Deco["spec"] = {
  tokenId: null,
  position: null,
  shape: "plane",
  width: 1,
  length: 1,
  height: 1,
  radius: 0.5,
  cornerRadius: 0,
  offset: { x: 0, y: 0, z: 0 },
  rotation: 0,
  tilt: 0,
  follow: "position",
  anchor: "base",
  facing: "world",
  texture: null,
  color: "#ffffff",
  opacity: 1,
  lit: false,
  depthTest: true,
  mode: "both",
  stand: null,
};

function rgb(hex: string): [number, number, number] {
  const n = /^#([0-9a-f]{6})$/i.exec(hex) ? parseInt(hex.slice(1), 16) : 0xffffff;
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

/** A material for the spec, copied from any token image's (the engine's material class, without importing it). */
function sourceMaterial(): { material: Material; Texture: TextureCtor } | null {
  for (const token of app?.root.find((e) => !!e.script?.tokenInstance) ?? []) {
    const material = imageOf(token)?.render?.meshInstances?.[0]?.material;
    const texture = material?.diffuseMap ?? material?.opacityMap;
    if (material && texture) return { material, Texture: texture.constructor as TextureCtor };
  }
  return null;
}

function paint(material: Material, spec: Deco["spec"]) {
  const texture = spec.texture ? (textures.get(spec.texture) ?? null) : null;
  const [r, g, b] = rgb(spec.color);
  material.diffuseMap = null;
  material.emissiveMap = null;
  material.opacityMap = null;
  if (texture) {
    // Unlit: the picture as it is (its alpha as the shape's).
    material.useLighting = false;
    material.diffuse.set(0, 0, 0);
    material.emissive.set(1, 1, 1);
    material.emissiveMap = texture;
    material.opacityMap = texture;
    material.opacityMapChannel = "a";
  } else if (spec.lit) {
    material.useLighting = true;
    material.useMetalness = true;
    material.metalness = 0.5;
    material.gloss = 0.5;
    material.diffuse.set(r, g, b);
    material.emissive.set(0, 0, 0);
  } else {
    material.useLighting = false;
    material.diffuse.set(0, 0, 0);
    material.emissive.set(r, g, b);
  }
  // A texture's see-through pixels are dropped, so the rest can write depth like a solid shape.
  material.alphaTest = texture ? 0.5 : 0;
  material.opacity = spec.opacity;
  // Always blended: the layer they go in (TokenParticles) only draws its transparent part.
  material.blendType = BLEND_NORMAL;
  material.depthWrite = spec.opacity >= 1;
  material.depthTest = spec.depthTest;
  material.cull = 0;
  material.update();
}

function place(deco: Deco, Vec: Vec3Ctor, Q: QuatCtor) {
  const { spec, entity } = deco;
  // On a flat token: the token's center, where it counts as being for Nivel20's ordering.
  let sortAt: Vec3 | null = null;
  let x: number;
  let y: number;
  let z: number;
  let scale = 1;
  let yaw = spec.rotation;
  let flat = false;
  let alpha = spec.opacity;
  if (spec.tokenId) {
    const token = tokenEntity(spec.tokenId);
    const seen = token ? visibilityOf(token) : null;
    if (!token || !seen || (seen.hidden && !seen.translucent)) {
      entity.enabled = false;
      return;
    }
    if (seen.translucent) alpha *= TRANSLUCENT;
    let state = tokenStates.get(spec.tokenId);
    const image = imageOf(token);
    // 3D: the token shows as a piece (its base, a 3D model or a standee: Nivel20 turns its flat image off).
    // One set to a flat image stays 2D, also with the 3D camera.
    const in3d = image?.enabled === false;
    const facing = yawOf(token);
    if (!state || state.in3d !== in3d || frame - state.frame >= PIECE_EVERY) {
      state = { in3d, piece: in3d ? pieceOf(token, Vec, facing) : null, frame };
      tokenStates.set(spec.tokenId, state);
    }
    const p = token.getPosition();
    const ground = image ? image.getPosition().y - p.y : 0;
    if (spec.follow === "token") {
      scale = Math.abs(token.getLocalScale().x) || 1;
      // A flat image does not turn with the token (Nivel20 keeps it upright): only a piece does.
      if (in3d) yaw += facing;
    }
    // 2D: flat on the token. 3D: where the anchor says, on the piece.
    flat = !state.in3d;
    const withStand = state.piece?.standTop != null;
    if ((spec.mode === "2d" && !flat) || (spec.mode === "3d" && flat) || (!flat && spec.stand !== null && spec.stand !== withStand)) {
      entity.enabled = false;
      return;
    }
    settle(deco, flat ? flatHome(image) : null, image?.render?.meshInstances?.[0]?.drawOrder);
    if (flat && image) sortAt = image.getPosition();
    // The piece's sizes at the token's scale now.
    const k = Math.abs(token.getLocalScale().x) || 1;
    const unit = state.piece;
    const piece = unit && {
      top: unit.top * k,
      bottom: unit.bottom * k,
      south: unit.south * k,
      standTop: unit.standTop === null ? null : unit.standTop * k,
      standSouth: unit.standSouth === null ? null : unit.standSouth * k,
    };
    const half = (Math.abs(token.getLocalScale().z) || 1) / 2;
    let ay = ground;
    let az = 0;
    if (spec.anchor === "top") ay = piece ? piece.top : ground;
    if (spec.anchor === "front") {
      ay = piece ? piece.bottom : ground;
      az = piece ? Math.max(piece.south, half * 0.6) : half;
    }
    if (spec.anchor === "stand") {
      // Without a stand: the ground at the front of the token.
      ay = piece?.standTop ?? ground;
      az = piece?.standSouth ?? half;
    }
    const o = spec.offset;
    const rad = (yaw * Math.PI) / 180;
    const ox = (o.x * Math.cos(rad) + o.z * Math.sin(rad)) * scale;
    const oz = (-o.x * Math.sin(rad) + o.z * Math.cos(rad)) * scale;
    x = p.x + ox + az * Math.sin(rad);
    y = p.y + ay + (flat ? 0.002 : o.y * scale);
    z = p.z + oz + az * Math.cos(rad);
  } else if (spec.position) {
    x = spec.position.x + spec.offset.x;
    y = spec.position.y + spec.offset.y;
    z = spec.position.z + spec.offset.z;
  } else {
    entity.enabled = false;
    return;
  }
  entity.setPosition(x, y, z);
  const q = new Q();
  if (spec.facing === "camera" && !flat) {
    const camera = app?.root.findByName("Main Camera");
    if (camera) q.mul2(camera.getRotation(), new Q().setFromEulerAngles(90, 0, 0));
  } else {
    q.setFromEulerAngles(0, yaw, 0);
    if (!flat && spec.tilt) q.mul2(q, new Q().setFromEulerAngles(spec.tilt, 0, 0));
  }
  entity.setRotation(q);
  scale /= parentScale(entity);
  const w = spec.width * scale;
  const l = spec.length * scale;
  const h = spec.height * scale;
  const d = spec.radius * 2 * scale;
  if (spec.shape === "plane") entity.setLocalScale(w, 1, l);
  else if (spec.shape === "box" && deco.rounded) entity.setLocalScale(scale, scale, scale);
  else if (spec.shape === "box") entity.setLocalScale(w, h, l);
  else if (spec.shape === "cylinder") entity.setLocalScale(d, h, d);
  else entity.setLocalScale(d, d, d);
  if (deco.material.opacity !== alpha) {
    deco.material.opacity = alpha;
    deco.material.update();
  }
  if (sortAt) sortWithToken(deco, sortAt, Vec);
  else (entity.render?.meshInstances?.[0] as { setCustomAabb?(aabb: null): void } | undefined)?.setCustomAabb?.(null);
  entity.enabled = true;
}

/**
 * Nivel20 orders a token's parts by how far their centers are from the
 * camera. Seen at an angle, a bar on the token's edge can be farther than
 * its border and go under it: its bounds are centered on the token's
 * center instead, a hair above, so it always comes right after the border.
 */
function sortWithToken(deco: Deco, center: Vec3, Vec: Vec3Ctor) {
  const mi = deco.entity.render?.meshInstances?.[0] as { aabb?: { constructor: unknown }; setCustomAabb?(aabb: unknown): void } | undefined;
  if (!mi?.aabb || !mi.setCustomAabb) return;
  const world = deco.entity.getWorldTransform() as unknown as {
    clone(): { invert(): { transformPoint(v: Vec3, out?: Vec3): Vec3 } };
  };
  const local = world
    .clone()
    .invert()
    .transformPoint(new Vec(center.x, center.y + 0.002, center.z), new Vec());
  const Aabb = mi.aabb.constructor as new (center: Vec3, half: Vec3) => unknown;
  // Just big enough to still hold the decoration itself (its mesh spans ±0.5 in local units), so it
  // isn't culled while it shows; no bigger, or it would grow the token's selection frame.
  const half = new Vec(Math.abs(local.x) + 0.5, Math.abs(local.y) + 0.5, Math.abs(local.z) + 0.5);
  mi.setCustomAabb(new Aabb(local, half));
}

/**
 * Where a decoration lives in the scene graph. Lying on a flat token, it is a
 * child of the token's border or image on Nivel20's "Token Images" layer: that layer
 * sorts each token's parts together, so a token on top of another one also
 * covers the other one's decorations. Otherwise, on the root, in front of
 * the pieces ("TokenParticles").
 */
function settle(deco: Deco, image: Entity | null, order: number | undefined) {
  // `image`: the flat token's part to hang from (see flatHome), or null for the root.
  const pc = app as App;
  const home = image ?? pc.root;
  const entity = deco.entity;
  if (entity.parent === home) return;
  entity.reparent(home);
  const layer = pc.scene.layers.getLayerByName(image ? "Token Images" : "TokenParticles");
  if (layer && entity.render) entity.render.layers = [layer.id];
  for (const mi of entity.render?.meshInstances ?? []) if (order !== undefined) mi.drawOrder = order;
  writeDepth(deco);
}

/**
 * Whether it writes depth: an opaque one in front of the pieces does (so
 * its own parts don't show through each other). On a flat token it doesn't,
 * like the token images: there the layer's order decides what covers what,
 * and a token drawn later (on top) must not fail the depth test against it.
 */
function writeDepth(deco: Deco) {
  const write = deco.entity.parent === app?.root && deco.spec.opacity >= 1;
  if (deco.material.depthWrite === write) return;
  deco.material.depthWrite = write;
  deco.material.update();
}

/**
 * On a flat token, the part its decorations hang from: its border (Nivel20
 * draws a token's parts in order and the border goes last, so under it they
 * cover the border too), or its image if it shows no border.
 */
function flatHome(image: Entity | null): Entity | null {
  const border = image?.parent?.findByName("Border");
  return border?.enabled ? border : image;
}

/** How much a parent scales its children (its world scale, on X). */
function parentScale(entity: Entity): number {
  const parent = entity.parent;
  if (!parent || parent === app?.root) return 1;
  const m = parent.getWorldTransform().data;
  return Math.hypot(m[0] ?? 1, m[1] ?? 0, m[2] ?? 0) || 1;
}

function onFrame() {
  frame++;
  const root = app?.root;
  if (!root) return;
  const p = root.getPosition();
  const Vec = p.constructor as Vec3Ctor;
  const Q = root.getRotation().constructor as QuatCtor;
  for (const deco of decos.values()) {
    // Nivel20 tore the scene down (it loads one when joining the room, or another scene): made again.
    if (!deco.entity.render || !deco.entity.parent) {
      deco.entity = entityFor(app as App, deco.spec.shape, deco.material);
      deco.rounded = null;
      shape(deco);
    }
    place(deco, Vec, Q);
  }
}

function normalized(spec: DecorationSpec | DecorationPatch, base: Deco["spec"]): Deco["spec"] {
  const num = (v: unknown, fallback: number) => (typeof v === "number" && Number.isFinite(v) ? v : fallback);
  return {
    ...base,
    ...spec,
    tokenId: "tokenId" in spec ? (spec.tokenId ?? null) : base.tokenId,
    position:
      "position" in spec && spec.position
        ? { x: num(spec.position.x, 0), y: num(spec.position.y, 0), z: num(spec.position.z, 0) }
        : base.position,
    width: num(spec.width, base.width),
    length: num(spec.length, base.length),
    height: num(spec.height, base.height),
    radius: num(spec.radius, base.radius),
    cornerRadius: num(spec.cornerRadius, base.cornerRadius),
    rotation: num(spec.rotation, base.rotation),
    tilt: num(spec.tilt, base.tilt),
    opacity: Math.min(1, Math.max(0, num(spec.opacity, base.opacity))),
    offset: { x: num(spec.offset?.x, base.offset.x), y: num(spec.offset?.y, base.offset.y), z: num(spec.offset?.z, base.offset.z) },
    texture: spec.texture === undefined ? base.texture : spec.texture,
  };
}

/**
 * A box with rounded corners, as one mesh (so a translucent one doesn't show
 * its parts): the rounded rectangle w × l (corners r) on XZ, h high.
 */
function roundedMesh(pc: App, like: { constructor: unknown }, w: number, l: number, h: number, r: number): unknown {
  const Mesh = like.constructor as new (device: unknown) => {
    setPositions(p: number[]): void;
    setNormals(n: number[]): void;
    setUvs(channel: number, uv: number[]): void;
    setIndices(i: number[]): void;
    update(): void;
  };
  r = Math.max(0.0001, Math.min(r, w / 2, l / 2));
  const SEG = 10;
  const ring: [number, number, number, number][] = []; // x, z, normal x, normal z
  const corners: [number, number, number][] = [
    [w / 2 - r, l / 2 - r, 0],
    [-(w / 2 - r), l / 2 - r, 90],
    [-(w / 2 - r), -(l / 2 - r), 180],
    [w / 2 - r, -(l / 2 - r), 270],
  ];
  for (const [cx, cz, start] of corners)
    for (let i = 0; i <= SEG; i++) {
      const a = ((start + (90 * i) / SEG) * Math.PI) / 180;
      ring.push([cx + r * Math.cos(a), cz + r * Math.sin(a), Math.cos(a), Math.sin(a)]);
    }
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const vert = (x: number, y: number, z: number, nx: number, ny: number, nz: number) => {
    pos.push(x, y, z);
    nor.push(nx, ny, nz);
    uv.push(x / w + 0.5, z / l + 0.5);
    return pos.length / 3 - 1;
  };
  for (const [y, ny] of [
    [h / 2, 1],
    [-h / 2, -1],
  ] as const) {
    const center = vert(0, y, 0, 0, ny, 0);
    const first = pos.length / 3;
    for (const [x, z] of ring) vert(x, y, z, 0, ny, 0);
    for (let i = 0; i < ring.length; i++) {
      const a = first + i;
      const b = first + ((i + 1) % ring.length);
      if (ny > 0) idx.push(center, b, a);
      else idx.push(center, a, b);
    }
  }
  const side = pos.length / 3;
  for (const [x, z, nx, nz] of ring) {
    vert(x, h / 2, z, nx, 0, nz);
    vert(x, -h / 2, z, nx, 0, nz);
  }
  for (let i = 0; i < ring.length; i++) {
    const a = side + i * 2;
    const b = side + ((i + 1) % ring.length) * 2;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  const mesh = new Mesh(pc.graphicsDevice);
  mesh.setPositions(pos);
  mesh.setNormals(nor);
  mesh.setUvs(0, uv);
  mesh.setIndices(idx);
  mesh.update();
  return mesh;
}

/** The size a rounded box's mesh is made for, or null if it isn't one. */
function roundedKey(spec: Deco["spec"]): string | null {
  return spec.shape === "box" && spec.cornerRadius > 0 ? `${spec.width} ${spec.length} ${spec.height} ${spec.cornerRadius}` : null;
}

/** Gives a rounded box its mesh (again, if its size changed). */
function shape(deco: Deco) {
  const key = roundedKey(deco.spec);
  const mi = deco.entity.render?.meshInstances?.[0];
  if (!key || !mi?.mesh || !app || deco.rounded === key) return;
  const { width, length, height, cornerRadius } = deco.spec;
  mi.mesh = roundedMesh(app as App, mi.mesh as { constructor: unknown }, width, length, height, cornerRadius);
  deco.rounded = key;
}

/** Creates a decoration (the handle), or null without the app. */
/** The shape's entity in the scene, hidden until placed. */
function entityFor(pc: App, shape: string, material: Material): Entity {
  const Entity = pc.root.constructor as EntityCtor;
  const entity = new Entity("N21Decoration", pc);
  entity.addComponent("render", { type: shape, material, castShadows: false, receiveShadows: false });
  const layer = pc.scene.layers.getLayerByName("TokenParticles");
  if (layer && entity.render) entity.render.layers = [layer.id];
  entity.enabled = false;
  pc.root.addChild(entity);
  return entity;
}

export async function createDecoration(spec: DecorationSpec): Promise<string | null> {
  const pc = await takeApp();
  const source = pc ? sourceMaterial() : null;
  if (!pc || !source) return null;
  const full = normalized(spec, DEFAULTS);
  const material = source.material.clone();
  material.name = "n21-decoration";
  paint(material, full);
  const entity = entityFor(pc, full.shape, material);
  const handle = `n21-deco-${nextHandle++}`;
  const deco: Deco = { spec: full, entity, material, rounded: null };
  shape(deco);
  decos.set(handle, deco);
  if (!hooked) {
    hooked = true;
    pc.on("update", onFrame);
  }
  return handle;
}

export function updateDecoration(handle: string, patch: DecorationPatch): void {
  const deco = decos.get(handle);
  if (!deco) return;
  const before = deco.spec;
  deco.spec = normalized(patch, before);
  if (
    deco.spec.texture !== before.texture ||
    deco.spec.color !== before.color ||
    deco.spec.lit !== before.lit ||
    deco.spec.depthTest !== before.depthTest
  )
    paint(deco.material, deco.spec);
  writeDepth(deco);
  shape(deco);
}

export function removeDecoration(handle: string): void {
  const deco = decos.get(handle);
  if (!deco) return;
  decos.delete(handle);
  deco.entity.destroy();
  deco.material.destroy?.();
}

/* ------------------------------ token links ------------------------------ */

/**
 * The character or creature a token is of (its "tokenizable" in Nivel20's
 * metadata), what we asked the API to give: { type, id }, or null.
 *
 * Nivel20 drops the tokenizable when the token is customized (its 3D model,
 * a standee, a flat image): then the character's portrait it still shows
 * (/characters/<id>/portrait) says whose it is. A stopgap for this test:
 * the link should be kept by Nivel21 (or given by the API).
 */
export async function tokenLink(id: string): Promise<{ type: string; id: string } | null> {
  if (!(await takeApp())) return null;
  const hud = tokenEntity(id)?.script?.tokenCombatHUD as { schema?: { metadata?: string } } | undefined;
  try {
    const meta = JSON.parse(hud?.schema?.metadata || "{}") as {
      tokenizable_type?: string | null;
      tokenizable_id?: number | null;
      images?: { main?: { url?: { thumb?: string } } };
    };
    if (meta.tokenizable_type && meta.tokenizable_id != null)
      return { type: meta.tokenizable_type.toLowerCase(), id: String(meta.tokenizable_id) };
    const portrait = /^\/characters\/(\d+)\/portrait/.exec(meta.images?.main?.url?.thumb ?? "");
    return portrait?.[1] ? { type: "character", id: portrait[1] } : null;
  } catch {
    return null;
  }
}

/* -------------------------------- textures -------------------------------- */

export async function createTexture(image: DecorationImage): Promise<string | null> {
  const pc = await takeApp();
  const source = pc ? sourceMaterial() : null;
  if (!pc || !source) return null;
  const device = pc.graphicsDevice as { maxAnisotropy?: number };
  const texture = new source.Texture(device, {
    width: image.width,
    height: image.height,
    format: 7, // RGBA8
    mipmaps: true,
    addressU: ADDRESS_CLAMP,
    addressV: ADDRESS_CLAMP,
    anisotropy: device.maxAnisotropy ?? 1,
    name: "n21-decoration",
  });
  texture.setSource(image);
  const id = `n21-tex-${nextHandle++}`;
  textures.set(id, texture);
  return id;
}

export function updateTexture(id: string, image: DecorationImage): void {
  const texture = textures.get(id);
  if (!texture) return;
  texture.setSource(image);
  texture.upload?.();
}

export function removeTexture(id: string): void {
  const texture = textures.get(id);
  if (!texture) return;
  textures.delete(id);
  for (const [handle, deco] of decos) if (deco.spec.texture === id) updateDecoration(handle, { texture: null });
  texture.destroy?.();
}
