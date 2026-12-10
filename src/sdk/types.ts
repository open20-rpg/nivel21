/*
 * Public types of the SDK: what features see through their `api`. Every
 * shape is the toolkit's own, never a VTT's (the adapter translates).
 *
 * Coordinates: the board is a plane; points on it are { x, z } in grid
 * cells (1 = one square). Screen points are { x, y } in CSS pixels relative
 * to the board element.
 */

export type Off = () => void;

export interface BoardPoint {
  x: number;
  z: number;
}

export interface ScreenPoint {
  x: number;
  y: number;
}

export interface Me {
  id: string;
  name: string;
  isGM: boolean;
}

export interface Player extends Me {
  connected: boolean;
}

/** Who sent a broadcast: isGM comes from the VTT's player list, never from the message. */
export interface Sender {
  id: string | null;
  name: string | null;
  isGM: boolean;
}

export interface Token {
  id: string;
  /** "" when the VTT hides the name from this user. */
  name: string;
  position: BoardPoint | null;
  size: BoardPoint;
  image: string | null;
  canMove: boolean;
  hidden: boolean;
  /** The VTT hides its name from players (then a player gets name ""). */
  nameHidden: boolean;
}

export type Page = "board" | "characterSheet" | "barEditor" | "other";

export interface Env {
  vtt: { id: string; name: string; version: string };
  page: Page;
  /** The VTT page's origin (its relative URLs: icons, links). */
  origin: string;
  me: Me;
  /** The campaign's id and game system, as far as the VTT says. */
  campaign: string | null;
  gameSystem: string | null;
  dark: boolean;
  reducedMotion: boolean;
  toolkitVersion: string | null;
}

export interface CameraState {
  yaw: number;
  orthoHeight: number;
  pivot: BoardPoint;
  rotationLocked: boolean;
  straight: boolean;
}

/* ------------------------------ tokens ------------------------------ */

/** The token's frame: "none" is a bare (square) picture. color: the frame's, when the VTT gives it one. */
export interface TokenBorder {
  shape: "round" | "square" | "none";
  color: string | null;
}

export type TokenChangeKind = "metadata" | "visibility" | "added" | "removed";

/** The selected-token toolbar's actions (they act on the selection). */
export type TokenAction = "toggleVisibility" | "toggleLock" | "remove" | "edit" | "duplicate";

/** This client's own override of how a token shows (null: as the VTT says). */
export type LocalVisibility = "hidden" | "translucent" | null;

/** A board shape attached to a token: it moves with it and keeps its world size (cells). */
export interface TokenAttachment {
  shape: "circle" | "rect" | "cone" | "line";
  /** radius (circle, cone), side (rect) or length (line), in cells */
  size: number;
  width?: number;
  height?: number;
  /** degrees (cone) */
  angle?: number;
  /** degrees */
  direction?: number;
  /** [r, g, b, a], each 0–1. */
  border: [number, number, number, number];
  fill: [number, number, number, number];
}

/** Who speaks, rolls or owns a bar. */
export interface Actor {
  type: "character" | "creature";
  id: string;
}

/** An entry of the combat tracker: an actor and which creature of its group (0-based). */
export interface CharacterRef extends Actor {
  index: number;
}

export interface Resource {
  /** The VTT's own id, opaque. */
  id: string;
  label: string;
  kind: "spellSlot" | "pactSlot" | "other";
  /** The slot's level (spell slots). */
  level: number | null;
  max: number;
  used: number;
  /** Its own image in the VTT (https or a path of its site), if it has one. */
  icon?: string | null;
}

export interface Condition {
  id: string;
  name: string;
  icon: string | null;
  summary: string;
}

/** What the combat tracker shows of a character or creature. */
export interface CharacterEntry extends CharacterRef {
  /** "<type>:<id>:<index>" */
  key: string;
  name: string;
  subtitle: string;
  imageUrl: string | null;
  sheetUrl: string | null;
  /** Whether the user may edit it (HP, resources, conditions). */
  editable: boolean;
  instanceCount: number;
  currentHp: number;
  maxHp: number;
  tempHp: number;
  ac: string | null;
  /** The tracker's initiative (null: not rolled or set). */
  initiative: number | null;
  resources: Resource[];
  conditions: Condition[];
  /** Its own maximum, not the sheet's (setMaxHp). */
  maxHpCustom: boolean;
  /** Its notes in the VTT; null if the user can't edit it (they may be the GM's). */
  notes: string | null;
  /** Spells it's casting or affected by, as the VTT keeps them (turns left, going down each round). */
  activeSpells: ActiveSpell[];
  /** An edit of this user's waits to be saved. */
  pending: boolean;
}

/** Whose spell: one it's casting, or one cast on it. */
export type ActiveSpellList = "casting" | "affected";

export interface ActiveSpell {
  list: ActiveSpellList;
  /** The VTT's spell id (the same as a sheet's spell). */
  id: string;
  name: string;
  icon: string | null;
  /** Rounds left (0: no count). */
  rounds: number;
  /** The VTT takes one off each round. */
  perRound: boolean;
}

export type Ability = "str" | "dex" | "con" | "int" | "wis" | "cha";

export interface DiceDamage {
  notation: string;
  type: string | null;
}

/** A spell of a character's sheet (descriptions are rich text). */
export interface Spell {
  id: string | null;
  name: string;
  level: number;
  school: string | null;
  castingTime: string | null;
  range: string | null;
  duration: string | null;
  components: string | null;
  concentration: boolean;
  ritual: boolean;
  /** Prepared, or always granted. */
  available: boolean;
  attack: "attack" | "save" | null;
  damage: DiceDamage | null;
  ability: Ability | null;
  abilityModifier: number | null;
  attackBonus: number | null;
  saveDc: number | null;
  icon: string | null;
  /** Its page (a path of the VTT's content). */
  url: string | null;
  summary: string | null;
  description: string;
  higherLevels: string | null;
}

export interface SpellList {
  characterLevel: number;
  spells: Spell[];
}

/** A trait, feat or other feature of a sheet (descriptions are rich text). */
export interface CharacterFeature {
  id: string | null;
  name: string;
  group: string | null;
  kind: "class" | "species" | "feat" | "other";
  icon: string | null;
  url: string | null;
  summary: string | null;
  description: string | null;
}

export interface Coins {
  pp: number;
  gp: number;
  ep: number;
  sp: number;
  cp: number;
}

export interface MoneyResult {
  ok: boolean;
  reason: "conflict" | "tooLong" | null;
}

export interface InventoryItem {
  key: string;
  name: string;
  iconUrl: string | null;
  /** Rich text. */
  description: string;
  summary: string | null;
  group: string | null;
  location: string | null;
  quantity: number;
  canSetQuantity: boolean;
  canDelete: boolean;
}

export type RollType = "attack" | "damage" | "healing" | "save" | "check" | "other";

/** Who sees a message: the toolkit's names (each adapter maps its VTT's). */
export type ChatVisibility = "everyone" | "gm" | "gmAndMe" | "me";
/** Who sees a roll ("nobody": not even the user). */
export type RollVisibility = ChatVisibility | "nobody";

/** A roll's notation is the toolkit's: "2d6+3", "max(1d20,1d20)+5" (advantage), "min(…)" (disadvantage). */
export interface RollOptions {
  name?: string | null;
  type?: RollType | null;
  as?: Actor | null;
  /** An image URL shown with the roll. */
  icon?: string | null;
}

/** A roll about to happen (a button of the VTT's page). */
export interface RollRequest {
  notation: string;
  name: string | null;
  type: RollType | null;
  as: Actor | null;
}

/** What the pointer is on: a roll button, a button that opens a panel, or neither. */
export type RollButtonKind = "roll" | "panel" | null;
export type RollHighlight = "advantage" | "disadvantage" | "share" | null;

/* ------------------------------- chat -------------------------------- */

/** A player a message is for (id null: the VTT only gave the name). */
export interface Recipient {
  id: string | null;
  name: string;
}

export interface ChatDraft {
  text: string;
  visibility: ChatVisibility | null;
}

/** Structured data in a chat message: payload values are strings. */
export interface ChatData {
  key: string;
  payload: Record<string, string>;
}

export interface BarRoll {
  notation: string;
  type: RollType;
  name: string | null;
}

/** An item of an action bar (the VTT's own ones too). description: rich text. */
export interface BarItem {
  id: string | null;
  key: string | null;
  name: string;
  /** Short text on the tile. */
  label: string | null;
  icon: string | null;
  description: string | null;
  kind: "roll" | "folder" | "action" | "none";
  roll?: BarRoll;
  /** A folder's. */
  items?: BarItem[];
  hidden?: boolean;
  order?: number;
  owner?: string;
  meta?: Record<string, unknown>;
  /** Which of the bar's sections it goes in (the VTT's filters); a folder's items without one take the folder's. */
  section?: BarSection;
  /** A folder shown as a plain tile, without the VTT's folder mark (a spell that opens to its buttons). */
  plainFolder?: boolean;
  /**
   * A tab of its own for a top-level item (Trucos, Nivel 1…), shown like
   * the VTT's, after its section's tab; what's inside a folder goes with
   * it. Its id is the feature's (the SDK prefixes it).
   */
  tab?: BarTab;
}

export interface BarTab {
  id: string;
  /** Plain text. */
  label: string;
}

/**
 * Spots of the board's action bar the toolkit puts its own UI in: a row
 * along its bottom (start and end sides), the character's area (under its
 * hit points), over the character's portrait (a corner of it), after its
 * conditions and above its tabs (over the actions, outside the bar).
 */
/**
 * Spots of the action bar for a feature's own UI: its footer (start, end),
 * the character's area (participant), over its portrait, over its hit points
 * (health: covers them), after its conditions (one more of them), above the
 * bar (resting on its top edge) and in its toolbar (after the navigation).
 */
export type BarPlace = "footerStart" | "footerEnd" | "participant" | "portrait" | "health" | "conditions" | "above" | "toolbar";

/** The sections of an action bar (a VTT shows them as filters or tabs). */
export type BarSection = "attacks" | "actions" | "traits" | "equipment" | "spells" | "resources";

export interface BarItemState {
  dimmed?: boolean;
  /** A corner mark on the tile: short rich text (":square:" for an icon). */
  badge?: string | null;
}

/** A record of the page where a character's own bar is edited. */
export interface BarRecord {
  /** Stable while the page lives; a new uid is a new record. */
  uid: string;
  id: string | null;
  name: string;
  label: string | null;
  iconId: string | null;
  iconUrl: string | null;
  description: string;
  kind: "roll" | "folder" | "action" | "none";
  roll?: BarRoll;
  items?: BarRecord[];
}

/** What the VTT shows in a bar that isn't one of the character's records (its default folders, the equipment's attacks). */
export interface BarOther {
  id: string;
  name: string;
  icon: string | null;
  kind: BarItem["kind"];
  isDefault: boolean;
  hidden: boolean;
}

export interface BarEditorState {
  charId: string | null;
  records: BarRecord[];
  others: BarOther[];
  /** The sheet couldn't be read (icons may be missing). */
  problems: boolean;
  options: { kinds: { value: string; label: string }[]; rollTypes: { value: string; label: string }[] };
}

/* --------------------------- measurements ---------------------------- */

export interface Campaign {
  id: string | null;
  /** The VTT's game system id ("dnd-2024"). */
  gameSystem: string | null;
}

/* ------------------------------- input ------------------------------- */

export type KeyEvent =
  | { type: "down"; key: string; combo: string; repeat: boolean; shift: boolean; pointer: BoardPoint | null }
  | { type: "up"; key: string }
  | { type: "blur" };

export interface KeyOptions {
  /** Only while the cursor is over the board. */
  requirePointer?: boolean;
  /** Only while some token is selected. */
  requireSelection?: boolean;
  preventDefault?: boolean;
}

export interface BoardPointerEvent {
  type: "down" | "up";
  button: number;
  point: BoardPoint | null;
  tokenId: string | null;
  shift: boolean;
}

/* --------------------------------- ui -------------------------------- */

export interface ContextMenuItem {
  id: string;
  label: string;
}

export interface ContextMenuSpec {
  id: string;
  label: string;
  showOn: "map" | "token" | "always";
  order?: number;
  gmOnly?: boolean;
  items?: ContextMenuItem[];
}

export interface ContextMenuClick {
  point: BoardPoint | null;
  tokenId: string | null;
  itemId: string | null;
}

export interface ToolbarSpec {
  id: string;
  /** A name from the toolkit's icon set. */
  icon: string;
  title: string;
  order?: number;
  toggle?: boolean;
  active?: boolean;
}

export interface MenuSpec {
  id: string;
  title: string;
  icon: string;
  order?: number;
}

/** Named parts of the VTT's page (to hide them or place things by them). */
export type RegionName = "actionBar" | "toolbar" | "menu" | "chat" | "diceInput" | "combat";

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Native-looking controls in known spots of the VTT's page, by region. */
export interface ControlSpecs {
  /** A toggle in the measuring mode's panel. */
  measureMode: { id: string; title: string; icon: string; active: boolean };
  /** A dropdown by the dice input. */
  diceInput: { id: string; title: string; header?: string; value: string; items: { value: string; label: string; icon: string }[] };
  /** A label on one of the selected token's buttons. */
  tokenPanel: { id: string; target: "visibility" | "lock" | "remove" | "edit" | "duplicate"; text: string };
  /** A button with a menu by the action bar (several features' side by side). */
  actionBar: { id: string; title: string; icon: string; items: { id: string; label: string }[] };
}
export type ControlRegion = keyof ControlSpecs;

export interface ControlEvent {
  type: "click" | "change";
  value?: string;
}

export interface PanelResize {
  /** [x, y] page px */
  step: [number, number];
  min: [number, number];
  max: [number, number];
}

export type Modifier = "shift" | "ctrl" | "alt";

/** Content of the VTT the user opened with a modifier held (instead of opening it). */
export interface InterceptedContent {
  kind: "page" | "text";
  /** Plain text. */
  title: string;
  url: string | null;
  /** Rich text. */
  text: string | null;
  image: string | null;
  as: Actor | null;
}

/** A place in one of the VTT's forms a feature sits in, with the kind's value ("money": Coins). */
export interface FormSlot {
  form: HTMLElement;
  anchor(): HTMLElement | null;
  getValue(): Coins;
  setValue(value: Coins): void;
  onChange(callback: () => void): void;
}

export type FormKind = "money";

/** A board point, or a token (the shape follows it; nothing is drawn on a token the user doesn't see). */
export type Anchor = BoardPoint | { token: string };

export interface AnimFrame {
  scale?: number;
  opacity?: number;
  /** px up/down (text). */
  y?: number;
}

export interface Animation {
  duration: number;
  delay?: number;
  from?: AnimFrame;
  to?: AnimFrame;
  keyframes?: (AnimFrame & { at: number })[];
  /** "out" (cubic, default), "linear" or "ease-out" (CSS's). */
  easing?: "out" | "linear" | "ease-out";
}

interface ShapeBase {
  opacity?: number;
  anim?: Animation;
}

export interface CircleShape extends ShapeBase {
  type: "circle";
  at: Anchor;
  /** cells */
  radius: number;
  fill?: string | null;
  stroke?: string | null;
  /** cells, or px with lineUnit "px" */
  lineWidth?: number;
  lineUnit?: "cells" | "px";
}

export interface PathShape extends ShapeBase {
  type: "path";
  points: Anchor[];
  color?: string;
  /** px */
  width?: number;
  outline?: string | null;
  outlineWidth?: number;
  startCap?: "none" | "circle";
  endCap?: "none" | "arrow";
  dash?: number[] | null;
}

export interface TextShape extends ShapeBase {
  type: "text";
  at: Anchor;
  text: string | string[];
  /** px, or cells with sizeInCells */
  size?: number;
  sizeInCells?: boolean;
  color?: string;
  outline?: string | null;
  weight?: "normal" | "bold";
  offset?: ScreenPoint;
  place?: "center" | "below" | "above";
  radius?: number;
  /** With a tilted 3D camera it stands on its point facing the camera (seen from above it lies on it, centered). */
  stand?: boolean;
}

export type Shape = CircleShape | PathShape | TextShape;

export interface OverlayOptions {
  /** ms until the layer is removed (0: until cleared). */
  ttl?: number;
  order?: number;
}

/* ------------------------------ settings ----------------------------- */

export type SettingValue = boolean | number | string;

interface SettingBase {
  /** Global name: "<feature id>" is the feature's switch, "<feature id>.<x>" its other settings. */
  name: string;
  label: string;
  /** Rich text. */
  description?: string;
  tab?: string;
  section?: string;
  gmOnly?: boolean;
  /** The name of another boolean switch this one needs. */
  requires?: string;
  /** The feature's switch: shown under "Funciones". */
  feature?: boolean;
  /** A looping clip (path inside the extension) shown as the feature's thumbnail. */
  video?: string;
  /** Rich text: how the feature is used (the first-run guide shows it). */
  howTo?: string;
}

export type SettingSpec =
  | (SettingBase & { type: "boolean"; default: boolean })
  | (SettingBase & { type: "number"; default: number; min?: number; max?: number; step?: number })
  | (SettingBase & { type: "string" | "color" | "hotkey"; default: string })
  | (SettingBase & { type: "select"; default: string; options: { value: string; label: string }[] });

/* ---------------------------------------------------------------------- */
/*                 The feature api's own shapes (feature.ts)              */
/* ---------------------------------------------------------------------- */

/* ------------------------------ tokens ------------------------------ */

/** A token as a feature sees it: only tokens the user sees, with what the VTT shows them of it. */
export interface TokenInfo extends Token {
  /** The VTT's notes on it ("" for a player). */
  description: string;
  /** Data shared by everyone at the table (see tokens.meta). */
  meta: Record<string, string>;
  border: TokenBorder;
}

export interface TokenChange {
  id: string;
  kind: TokenChangeKind;
}

export interface TokenClickEvent {
  id: string;
  shift: boolean;
  ctrl: boolean;
  alt: boolean;
}

/** The user's token drags: start, every move, end (cancelled: Escape or focus lost), rightclick (captureRightClick). */
export interface TokenDragEvent {
  phase: "start" | "move" | "end" | "rightclick";
  tokenId: string;
  tokenIds: string[];
  start: BoardPoint | null;
  position: BoardPoint | null;
  /** Where the token would be (with preview it stays where it was). */
  target: BoardPoint | null;
  cancelled?: boolean;
}

export interface DragOptions {
  /** The token stays put during the drag (drags report target). */
  preview?: boolean;
  /** Snap to whole cells within this many cells (not with Shift); null: off. */
  softSnap?: number | null;
  /** The drag animation's largest step, in cells. */
  maxStep?: number;
}

/* ------------------------------- board ------------------------------- */

/** A visible token in a frame: center and footprint in cells. */
export interface FrameToken {
  id: string;
  x: number;
  z: number;
  sx: number;
  sz: number;
  hidden: boolean;
  translucent: boolean;
}

/** The board's view: its size (CSS px), dpr and H (board → screen, see api.geom). */
export interface BoardView {
  width: number;
  height: number;
  dpr: number;
  H: number[];
  /**
   * Board point y cells up → screen (3 × 4, rows; (x, y, z, 1) → (u·w, v·w,
   * w)): H with height. Seen straight down, height doesn't move a point.
   */
  P: number[];
  camera: CameraState | null;
  time: number;
  /** With onFrame's map: true. */
  mapCorners?: BoardPoint[] | null;
  /** With onFrame's tokens: true. */
  tokens?: FrameToken[];
}

export interface FrameOptions {
  /** At most this many frames a second (1–60, 30). */
  fps?: number;
  /** Also when the tokens change (frame.tokens). */
  tokens?: boolean;
  /** Also when the map changes (frame.mapCorners). */
  map?: boolean;
  /** Every frame (animations), not only when something changed. */
  animate?: boolean;
}

/* ------------------------------- scene ------------------------------- */

/*
 * Decorations: shapes in the VTT's scene, only on this client, as we proposed
 * them for Nivel20's extensions API (its decorations, with 3D shapes,
 * textures and anchors). Sizes and offsets in cells.
 */
export type DecorationShape = "plane" | "box" | "cylinder" | "sphere";

export interface DecorationSpec {
  /** On a token (it follows it and hides with it)… */
  tokenId?: string;
  /** …or on a board point. */
  position?: { x: number; y: number; z: number };
  shape: DecorationShape;
  width?: number;
  length?: number;
  height?: number;
  radius?: number;
  /** box: rounds its corners (seen from above), in cells; up to half its width or length (a pill). */
  cornerRadius?: number;
  /** From the anchor (y: up). */
  offset?: { x?: number; y?: number; z?: number };
  /** Turn around the vertical axis (degrees). */
  rotation?: number;
  /** Lean from lying flat towards standing up facing south (degrees, 90: upright). Only in 3D: in 2D everything lies flat. */
  tilt?: number;
  /** "token": turns and scales with the token (offset in its axes). */
  follow?: "position" | "token";
  /**
   * base: the token's base; top: on its image or 3D piece; front: the ground
   * in front of its piece; stand: the front edge of the top of its stand
   * (the base a 3D piece stands on).
   */
  anchor?: "base" | "top" | "front" | "stand";
  /** "camera": a plane always facing the camera. */
  facing?: "world" | "camera";
  /** A texture's id (scene.textures). */
  texture?: string | null;
  color?: string;
  opacity?: number;
  /** Lit by the scene's lights (volume reads as an object); else emissive. */
  lit?: boolean;
  depthTest?: boolean;
  /** Only while the token shows flat (2d) or as its 3D piece (3d); both by default. */
  mode?: "2d" | "3d" | "both";
  /** In 3D, only on a piece with a stand (true) or without one (false); either by default. */
  stand?: boolean | null;
}

export type DecorationPatch = Partial<Omit<DecorationSpec, "tokenId" | "shape">>;

export type DecorationImage = HTMLCanvasElement | ImageBitmap;

export interface TokenDecalOptions {
  /** Above other decals of the same token (0–50; 0). */
  order?: number;
  /** Cells around the token's footprint it may draw in (0.6). */
  margin?: number;
  /** Its picture's px per cell (64–512; 256): more for small text a 3D view may show up close (a plaque). */
  resolution?: number;
}

/** A token as a decal's drawing sees it. */
export interface DecalToken {
  id: string;
  /** Footprint in cells. */
  sx: number;
  sz: number;
  hidden: boolean;
  translucent: boolean;
}

/** Where the token's footprint is on the decal's picture, in its px, and how many px a cell is. */
export interface DecalArea {
  x: number;
  y: number;
  w: number;
  h: number;
  px: number;
}

/**
 * draw(ctx, token, area): ctx on the decal's picture (top-down, north up).
 * Returns true if it drew something, or { plaque: Rect }: the part of the
 * picture (px) a 3D view may show standing on the token like a small plaque.
 */
export type TokenDecalDraw = (ctx: CanvasRenderingContext2D, token: DecalToken, area: DecalArea) => unknown;

/** An area of the board, in cells: from (x, z) (its north-west corner) on. */
export interface SceneArea {
  x: number;
  z: number;
  width: number;
  height: number;
}

/** How a scene picture mixes with what's under it (transparent pixels leave it as it is). */
export type SceneBlend = "normal" | "multiply" | "screen" | "add";

export interface BoardPictureOptions {
  /** Above other board pictures (0–50; 0). */
  order?: number;
  /** Its picture's px per cell (8–256; 64); less if the area is big. */
  resolution?: number;
  blend?: SceneBlend;
}

/**
 * A picture lying on an area of the board in the VTT's scene, only on this
 * client, drawn over the map and the tokens; the VTT moves it with the
 * camera (draw again only when what it shows changes).
 */
export interface BoardPicture {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  /** Board → its picture's px, for the current area (as a view's H: api.geom works with it); null without an area. */
  H: number[] | null;
  /** Its picture's px per cell now. */
  px: number;
  /** The area it covers (null: none, nothing shows): its picture is cleared and resized. */
  setArea(area: SceneArea | null): void;
  /** Shows what's drawn on it now. */
  commit(): void;
  remove(): void;
}

export interface ScreenPictureOptions {
  /** Above other screen pictures (0–50; 0). */
  order?: number;
  blend?: SceneBlend;
}

/**
 * A picture always facing the camera and covering the board's view, in the
 * VTT's scene, only on this client (over the board: weather, a tint).
 */
export interface ScreenPicture {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  /** The view it covers (CSS px) and its picture's px per CSS px, since the last fit(). */
  width: number;
  height: number;
  scale: number;
  /** Fits its picture to the board's view now (resolution: 0.1–1 of the screen's px; 1) and clears it. */
  fit(resolution?: number): void;
  /** Shows what's drawn on it now. */
  commit(): void;
  /** Hides it until the next commit(). */
  hide(): void;
  remove(): void;
}

export interface TokenDecal {
  /** Draw every token again (what the feature draws changed). */
  redraw(): void;
  remove(): void;
}

export interface ToolOptions {
  cursor?: "crosshair" | "pointer" | "cell" | "copy" | "move" | "none" | "inherit";
  /** The buttons it takes (0 left, 1 middle, 2 right): [0]. */
  buttons?: number[];
}

export type ToolEvent =
  | { type: "cancel" }
  | {
      type: "down" | "move" | "up";
      button: number;
      buttons: number;
      screen: ScreenPoint;
      point: BoardPoint | null;
      shift: boolean;
      ctrl: boolean;
      alt: boolean;
    };

/* ---------------------------- measurements --------------------------- */

export interface MeasureScene {
  units: string | null;
  unitScale: number;
}

export interface Distance {
  squares: number;
  /** In the scene's units. */
  value: number;
  units: string | null;
}

export interface MeasurementInfo {
  id: string;
  owner: string | null;
  shape: string;
  showShape: boolean;
  color: string | null;
  start: BoardPoint;
  end: BoardPoint;
}

/* ------------------------------- input ------------------------------- */

export interface Modifiers {
  shift: boolean;
  ctrl: boolean;
  alt: boolean;
}

/* --------------------------------- ui -------------------------------- */

export interface DialogOptions {
  /** Plain text. */
  title?: string;
  okLabel?: string;
  cancelLabel?: string;
}

export interface PromptOptions extends DialogOptions {
  value?: string;
  placeholder?: string;
}

/** A context menu option with items resolved when the menu opens. */
export interface DynamicContextMenuSpec extends Omit<ContextMenuSpec, "items"> {
  singleSelectionOnly?: boolean;
  /** Its items come from resolve(). */
  hasItems?: boolean;
  /**
   * camera: the camera as the menu opens (null without one). It may answer
   * async (it's asked as the right button goes down, the menu shows the
   * answer: answer fast); a sync answer is asked again as the menu opens.
   */
  resolve(context: {
    tokenId: string | null;
    point: BoardPoint | null;
    selection: string[];
    camera: CameraState | null;
  }): ContextMenuAnswer | null | Promise<ContextMenuAnswer | null>;
}

export interface ContextMenuAnswer {
  visible?: boolean;
  items?: (ContextMenuItem & { checked?: boolean })[];
}

export interface ContextMenuClickEvent extends ContextMenuClick {
  id: string;
  selection: string[];
}

export interface ToolbarClick {
  id: string;
  active: boolean;
}

export interface PanelOptions {
  /** Unique within the feature: an open panel with this id is reused. */
  id: string;
  /** Plain text (the feature's name if none). */
  title?: string;
  icon?: string | null;
  color?: string | null;
  /** The content's size, px. */
  width?: number;
  height?: number;
  /** false: a fixed size; { step, min, max } snaps the user's resizing; absent: free. */
  resize?: PanelResize | false;
}

/** An open panel: root is its content (a Shadow DOM root with the kit and the VTT's theme). */
/** A markdown editor mounted in a feature's root (api.ui.markdownEditor). */
export interface MarkdownEditorOptions {
  value?: string;
  placeholder?: string;
  /** Its textarea's accessible name. */
  label?: string;
  /** fn(text) after every change. */
  onChange?(text: string): void;
  /** The preview of a text: the feature's nodes (built with its h). */
  preview?(text: string): Node | Node[];
}

export interface MarkdownEditor {
  value(): string;
  setValue(text: string): void;
  focus(): void;
  /** Measures again (after its box was hidden or resized). */
  refresh(): void;
  /** Takes it out (it goes on its own when the feature stops). */
  destroy(): void;
}

export interface Panel {
  readonly id: string;
  readonly root: ShadowRoot;
  /** false: the panel was already open (the same one). */
  readonly created: boolean;
  close(): void;
  /** overflow: px of the content drawn past the panel's bottom edge (a dropdown). */
  resize(size: { width?: number; height?: number; overflow?: number }): void;
  onClosed(fn: () => void): Off;
  onResized(fn: (size: { width: number; height: number }) => void): Off;
}

export type DockAnchor = "top-left" | "top-center" | "top-right" | "bottom-left" | "bottom-center" | "bottom-right";

export interface DockOptions {
  id: string;
  anchor?: DockAnchor;
  width?: number;
  height?: number;
  offset?: { x?: number; y?: number };
  /** Regions it keeps clear of (at the board's bottom right). */
  avoid?: RegionName[];
  hidden?: boolean;
}

/** Content over the board at a spot (a bar…): root as a panel's. */
export interface Dock {
  readonly id: string;
  readonly root: ShadowRoot;
  update(changes: { width?: number; height?: number; hidden?: boolean }): void;
  /** fn() when the user presses anywhere outside the dock (the board, the VTT's UI): to close a dropdown. */
  onPressOutside(fn: () => void): Off;
  close(): void;
}

/** A decorator of the page's text: a RegExp of the feature's, or a format the VTT writes ("money"). */
export type TextDecorator = { id: string; pattern: RegExp } | { id: string; format: FormKind };

/** fn(match, value) → rich text in place of the match (null: leave it). value: the format's (money: Coins). */
export type DecorateFn = (match: string, value: Coins | null) => string | null;

/** A place in a VTT's form of a kind ("money": Coins), with the feature's root in it. */
export interface FormSlotHandle {
  readonly kind: FormKind;
  readonly root: ShadowRoot;
  get(): Coins;
  set(value: Coins): void;
  onChange(fn: () => void): Off;
}

export interface FormOptions {
  kind: FormKind;
  /** The slot's height, px (80). */
  height?: number;
}

/** Where a feature's bar editor goes (page "barEditor"). */
export interface EditorMount {
  readonly root: ShadowRoot;
  setHeight(height: number): void;
}

/** A tab of the configuration a running feature adds (its own UI in root). */
export interface SettingsTabSpec {
  id: string;
  label: string;
  icon?: string;
}

/* ---------------------------- characters ----------------------------- */

export interface BarProvideOptions {
  id: string;
  order?: number;
  position?: "start" | "end";
}

export interface BarTransformOptions {
  id: string;
  order?: number;
}

export type BarProvider = (actor: Actor | null, context: "board" | "panel") => BarItem[] | Promise<BarItem[]> | null | undefined;
export type BarTransformer = (
  items: BarItem[],
  actor: Actor | null,
  context: "board" | "panel",
) => BarItem[] | Promise<BarItem[]> | null | undefined;

export interface BarActionEvent {
  item: BarItem;
  actor: Actor | null;
}

export interface BarItemsEvent {
  actor: Actor | null;
  context: "board" | "panel";
  items: BarItem[];
}

/* ------------------------------- chat -------------------------------- */

export interface ChatSender {
  id: string | null;
  name: string | null;
  isGM: boolean;
}

/** A live message the user sees. data: structured data in it (sendData), or null. */
export interface ChatMessageEvent {
  text: string;
  data: ChatData | null;
  sender: ChatSender;
  to: Recipient[] | null;
}

export interface ChatInterceptEvent extends ChatMessageEvent {
  visibility: ChatVisibility;
}

export interface RenderedMessageEvent {
  id: string | null;
  text: string;
  data: ChatData | null;
  sender: { name: string | null; isGM: boolean };
  to: Recipient[] | null;
  roll: { name: string; total: number } | null;
}

export interface ChatSendOptionsApi {
  /** Who sees it; left out, what the user chose in the VTT's chat. */
  visibility?: ChatVisibility;
  as?: Actor | null;
  /**
   * The message's picture and a small one on its corner (a spell and its
   * level), as the VTT's rolls show them. Only images every player can load:
   * https or a path of the VTT's site, never the extension's.
   */
  icon?: string | null;
  badgeIcon?: string | null;
  /** Player ids: only they (and the user) see it. */
  to?: string[] | null;
}

export type BeforeSendDecision =
  { cancel: true; shake?: boolean } | { text?: string; visibility?: ChatVisibility; to?: string[] } | null | undefined;

export interface ChatDecoration {
  /** Rich text in place of the message's. */
  text?: string;
  sender?: string;
  style?: "private";
  /** With title or image: a card. */
  title?: string;
  image?: { url: string; shape?: "round" | "square"; border?: string };
}

export interface ChatCommand {
  name: string;
  description?: string;
  /** suggestions: a list, or the players at the table ("players", "playersExceptMe"). */
  params?: { name: string; suggestions?: string[] | "players" | "playersExceptMe" }[];
}

/* ------------------------------- dice -------------------------------- */

export interface DiceInterceptEvent extends RollRequest {
  modifiers: Modifiers;
}

export type DiceDecision = { cancel: true } | { notation: string } | null | undefined;

export interface DiceResult {
  name: string;
  total: number;
  sender: { name: string | null; isGM: boolean };
}

/* ----------------------------- questions ----------------------------- */

/** A "Mi estilo" question (also asked by the first-run guide). */
export interface QuestionSpec {
  id: string;
  /** Where it goes in "Mi estilo" (lower first; without one, after those that have it, as declared). */
  order?: number;
  title: string;
  /** Rich text. */
  description?: string;
  icon?: string;
  /** A switch it needs (shown off while it's off). */
  requires?: string;
  gmOnly?: boolean;
  /** Pick one: each sets several settings at once (any declared ones). */
  /** Each choice shows a looping clip (video) or a picture (image), both paths in the extension's assets, or else its icon. */
  choices?: {
    id: string;
    label: string;
    description?: string;
    icon?: string;
    video?: string;
    image?: string;
    values: Record<string, SettingValue>;
  }[];
  /** Settings (boolean or select) shown as they are. */
  settings?: string[];
}

/** A tab of the configuration's settings (Funciones groups, Avanzado categories). */
export interface SettingsTab {
  id: string;
  label: string;
}
