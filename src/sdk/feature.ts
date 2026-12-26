/*
 * How a feature is written: a module that exports
 *
 *   export default defineFeature({ id, settings, start(api) → stop? })
 *
 * with no effects when imported (ESLint checks it). Everything happens in
 * start(api): `api` is O20 under the feature's name; every callback given
 * to it runs isolated (an error is counted against this feature only, and
 * the others never notice), and when the feature stops everything it
 * registered through `api` is removed on its own. stop() is only for what
 * the feature keeps itself.
 *
 * This file is the one piece of src/sdk/ a feature imports (with
 * types.ts): it has to stay free of runtime code.
 */
import type {
  ActiveSpellList,
  Actor,
  BarActionEvent,
  BarEditorState,
  BarItem,
  BarItemState,
  BarPlace,
  BarItemsEvent,
  BarProvideOptions,
  BarProvider,
  BarRecord,
  BarTransformOptions,
  BarTransformer,
  BeforeSendDecision,
  BoardPoint,
  BoardPointerEvent,
  BoardView,
  TokenShape,
  CameraState,
  CharacterEntry,
  CharacterFeature,
  CharacterRef,
  ChatCommand,
  ChatDecoration,
  ChatDraft,
  ChatInterceptEvent,
  ChatMessageEvent,
  ChatSendOptionsApi,
  Coins,
  Condition,
  ContextMenuClickEvent,
  ContextMenuSpec,
  ControlEvent,
  ControlRegion,
  ControlSpecs,
  DecorateFn,
  DiceDecision,
  DiceInterceptEvent,
  DiceResult,
  DialogOptions,
  Distance,
  Dock,
  DockOptions,
  DragOptions,
  DynamicContextMenuSpec,
  EditorMount,
  Env,
  FormOptions,
  FormSlotHandle,
  FrameOptions,
  InterceptedContent,
  InventoryItem,
  KeyEvent,
  KeyOptions,
  LocalVisibility,
  RichTextEditor,
  RichTextEditorOptions,
  MeasureScene,
  MeasurementInfo,
  MenuSpec,
  Modifier,
  Modifiers,
  MoneyResult,
  Off,
  OverlayOptions,
  Page,
  Panel,
  PanelOptions,
  Player,
  PromptOptions,
  QuestionSpec,
  Rect,
  RegionName,
  RenderedMessageEvent,
  RollButtonKind,
  RollHighlight,
  RollOptions,
  RollVisibility,
  ScreenPoint,
  Sender,
  SettingSpec,
  SettingValue,
  SettingsTabSpec,
  Shape,
  SpellList,
  TextDecorator,
  TokenAction,
  TokenAttachment,
  TokenChange,
  TokenClickEvent,
  TokenDragEvent,
  TokenInfo,
  BoardPicture,
  BoardPictureOptions,
  ScreenPicture,
  ScreenPictureOptions,
  TokenDecal,
  TokenDecalDraw,
  TokenDecalOptions,
  ToolEvent,
  ToolOptions,
  ToolbarClick,
  ToolbarSpec,
} from "./types.ts";

export type Stop = () => void | Promise<void>;

export interface FeatureDefinition {
  /** Unique, [a-z0-9-]: also the name of its switch setting. */
  id: string;
  /** Pages it runs on (default: the board). */
  pages?: Page[];
  /** Its settings; the one named like its id is its switch (on while it's true and the one it `requires`). */
  settings?: SettingSpec[];
  /** Its "Mi estilo" questions (they may set any declared setting). */
  questions?: QuestionSpec[];
  start(api: FeatureApi): Stop | undefined | Promise<void> | Promise<Stop | undefined>;
}

export interface ToolbarButton {
  setActive(active: boolean): void;
  remove(): void;
}

/** A child for api.ui.h: nodes, text, nested lists; null/false are skipped. */
export type HChild = Node | string | number | null | undefined | false | readonly HChild[];
export type HProps = Record<string, unknown> & {
  class?: string;
  style?: string | Record<string, string | number | null | undefined>;
  dataset?: Record<string, string | number | boolean | null | undefined>;
};

/** A feature's data in this browser (JSON values); campaign: per campaign. */
export interface FeatureStorage {
  get<T = unknown>(key: string): Promise<T | null>;
  set(key: string, value: unknown): Promise<void>;
  remove(key: string): Promise<void>;
  campaign: {
    get<T = unknown>(key: string): Promise<T | null>;
    set(key: string, value: unknown): Promise<void>;
    remove(key: string): Promise<void>;
  };
  /** fn({ key, campaign }) after a key of this data changed on this page (whichever feature wrote it). */
  onChange(fn: (change: { key: string; campaign: boolean }) => void): Off;
}

/**
 * O20 as a feature sees it. Everything that asks the VTT for something is
 * async (env, settings.get, ui.icon, ui.h, ui.richText and geom are local).
 * on*(fn) returns a function that unsubscribes; everything registered is
 * also removed when the feature stops. Every callback runs isolated.
 */
export interface FeatureApi {
  readonly id: string;
  env(): Env;
  /** fn(env) when it changes (the VTT's theme…). */
  onEnvChange(fn: (env: Env) => void): Off;
  /** A URL of a file shipped with the extension (videos, images, fonts). */
  assetUrl(path: string): string;
  /** A short plain-text notice to the user. */
  notify(text: string): void;

  settings: {
    get<T extends SettingValue = SettingValue>(name: string): T | undefined;
    set(name: string, value: SettingValue): Promise<void>;
    /** fn(value) now and on every change. */
    watch<T extends SettingValue = SettingValue>(name: string, fn: (value: T) => void): Off;
    /** A tab of its own in the configuration while it runs: mount(root) draws it (and returns its cleanup). */
    addTab(spec: SettingsTabSpec, mount: (root: ShadowRoot) => unknown): Off;
  };

  /** This feature's data in this browser (JSON values); campaign: per campaign. */
  storage: FeatureStorage & {
    /** Another feature's data, to read or change what it keeps (the character frame spends the boxes creature-resources keeps). */
    of(featureId: string): FeatureStorage;
  };

  players: {
    list(): Promise<Player[]>;
  };

  /** Ephemeral state between players (pings, effects, turns): small JSON, never the chat. */
  broadcast: {
    send(channel: string, data: unknown): Promise<void>;
    onMessage<T = unknown>(channel: string, fn: (data: T, sender: Sender) => void): Off;
  };

  ui: {
    /** Dialogs (plain text). */
    confirm(text: string, options?: DialogOptions): Promise<boolean>;
    alert(text: string, options?: DialogOptions): Promise<void>;
    /** The typed text, or null if cancelled. */
    prompt(text: string, options?: PromptOptions): Promise<string | null>;
    panel: {
      /** A panel (the VTT's own floating one when it has them): its root is a themed Shadow DOM. */
      open(options: PanelOptions): Promise<Panel>;
      close(id: string): void;
    };
    dock: {
      open(options: DockOptions): Promise<Dock>;
      update(id: string, changes: { width?: number; height?: number; hidden?: boolean }): void;
      close(id: string): void;
    };
    toolbar: {
      add(spec: ToolbarSpec, onClick: (click: ToolbarClick) => void): Promise<ToolbarButton>;
      setActive(id: string, active: boolean): void;
      remove(id: string): void;
    };
    menu: {
      add(spec: MenuSpec, onClick: () => void): Promise<void>;
      remove(id: string): void;
      /** A toggle's state (toggle: true in its spec). */
      setActive(id: string, active: boolean): void;
    };
    contextMenu: {
      add(spec: ContextMenuSpec | DynamicContextMenuSpec, onClick: (click: ContextMenuClickEvent) => void): Promise<void>;
      remove(id: string): void;
    };
    region: {
      hide(name: RegionName): void;
      show(name: RegionName): void;
      rect(name: RegionName): Rect | null;
    };
    controls: {
      set<R extends ControlRegion>(region: R, spec: ControlSpecs[R], onEvent?: (event: ControlEvent) => void): void;
      remove(region: ControlRegion, id: string): void;
    };
    /** Replaces text of the VTT's page with rich text (fn → null leaves it). */
    decorateText(decorator: TextDecorator, fn: DecorateFn): Off;
    removeDecorator(id: string): void;
    /** While `modifier` is held, content the user opens in the VTT comes here instead (null: stop). */
    interceptContent(modifier: Modifier | null, fn?: (content: InterceptedContent) => void): Off;
    form: {
      /** mount(slot) for every form of that kind (now and when one opens); it may return its cleanup. */
      inject(options: FormOptions, mount: (slot: FormSlotHandle) => unknown): Off;
      remove(kind: FormSlotHandle["kind"]): void;
    };
    /** An icon of the toolkit's set (1em, the text's color). */
    icon(name: string, size?: number | string): SVGSVGElement;
    /** Builds DOM for the feature's roots (text is always text; handlers run isolated). */
    h<K extends keyof HTMLElementTagNameMap>(tag: K, props?: HProps | null, ...children: HChild[]): HTMLElementTagNameMap[K];
    /** Rich text → nodes. */
    richText(text: string): DocumentFragment;
    /**
     * fn() on every press (pointerdown) outside `inside` — an element or a
     * root of the feature's, the board's canvas included — to close what it
     * has open; until the returned function or the feature stops.
     */
    onPressOutside(inside: Node, fn: () => void): Off;
    /** A rich text editor (formats as it's written: bold, italic, lists) appended to `parent`, an element inside one of its roots; it keeps rich text. */
    richTextEditor(parent: HTMLElement, options?: RichTextEditorOptions): RichTextEditor;
  };

  vtt: {
    /** Opens the VTT's own content (a spell, a rule) in its panel: only read-only routes; nothing comes back. */
    openContent(url: string, options?: { title?: string | null }): void;
  };

  tokens: {
    /** Only the tokens the user sees. */
    list(): Promise<TokenInfo[]>;
    get(id: string): Promise<TokenInfo | null>;
    selection(): Promise<string[]>;
    onChange(fn: (change: TokenChange) => void): Off;
    onSelection(fn: (event: { ids: string[] }) => void): Off;
    onClick(fn: (click: TokenClickEvent) => void): Off;
    /** The user's drags; captureRightClick: a right click while dragging is the feature's. */
    onDrag(fn: (event: TokenDragEvent) => void, options?: { captureRightClick?: boolean }): Off;
    /** As if the user dragged it (only tokens they may move). */
    moveAlongPath(id: string, points: BoardPoint[], options?: { speed?: number }): Promise<void>;
    /** The VTT's action on the selected tokens. */
    action(name: TokenAction): Promise<boolean>;
    setDragOptions(options: DragOptions): void;
    meta: {
      get(id: string): Promise<Record<string, string>>;
      /** GM only: shared with everyone. Keys [a-z][\w-]{0,23}, values up to 200 chars. */
      set(id: string, key: string, value: string): Promise<boolean>;
      remove(id: string, key: string): Promise<boolean>;
    };
    /** Only on this screen. */
    local: {
      setVisibility(id: string, mode: LocalVisibility): void;
      setSelectable(id: string, selectable: boolean): void;
      setDepth(id: string, layer: number): Promise<boolean>;
      attach(id: string, attachmentId: string, spec: TokenAttachment): Promise<boolean>;
      detach(id: string, attachmentId: string): void;
      /**
       * A small themed root over the token's bottom edge, that follows it
       * while it's seen (clicks go through). --token-width: how wide the
       * token looks, in px.
       */
      badge(id: string): { root: ShadowRoot; remove(): void };
      /** Tokens of characters with that condition hidden (translucent for whoever sees the character); the feature never learns which. null: stop. */
      hideWhenCondition(name: string | null): void;
    };
  };

  board: {
    view(): Promise<BoardView | null>;
    mapCorners(): Promise<BoardPoint[] | null>;
    /** fn(view) on every frame where something changed (a new onFrame starts with the last frame). */
    onFrame(fn: (view: BoardView) => void, options?: FrameOptions): Off;
    /** An image to draw on a picture (cached by URL). */
    loadImage(url: string): Promise<ImageBitmap>;
    /** Takes the board's clicks (the VTT doesn't see them) until clearTool(); the last feature to ask has them, and when it lets go the one before gets them back. */
    setTool(options: ToolOptions, fn: (event: ToolEvent) => void): void;
    clearTool(): void;
  };

  /** What the feature draws in the VTT's own scene, only on this client (it follows the tokens and the camera by itself). */
  scene: {
    /** draw(ctx, token, area) once per token the user sees, again on redraw() or when the token changes; laid on the token. */
    tokenDecal(id: string, options: TokenDecalOptions | null, draw: TokenDecalDraw): Promise<TokenDecal>;
    /** Flat shapes around a token (an aura) on this client, following it; [] takes them away. One set per id and token. */
    tokenShapes(id: string, tokenId: string, shapes: TokenShape[]): void;
    /** A picture lying on an area of the board (setArea), drawn with its H, shown on commit(); over the map and the tokens. */
    boardPicture(id: string, options?: BoardPictureOptions | null): Promise<BoardPicture>;
    /** A picture facing the camera over the whole board's view (fit(), draw in CSS px × scale, commit()). */
    screenPicture(id: string, options?: ScreenPictureOptions | null): Promise<ScreenPicture>;
  };

  /** Retained shapes drawn over the board, following the camera. */
  overlay: {
    draw(layer: string, shapes: Shape[], options?: OverlayOptions): void;
    clear(layer: string): void;
  };

  camera: {
    get(): Promise<CameraState | null>;
    straighten(): Promise<boolean>;
    /** Stops the user from turning their camera (mouse, touch); false unlocks it (also when the feature stops). */
    setRotationLock(locked: boolean): Promise<boolean>;
    /** This user's camera in perspective (3D) or flat from above (2D); false if the VTT has no such mode. */
    setPerspective(on: boolean): Promise<boolean>;
    /** When this user's camera switches between perspective (3D) and flat (2D). */
    onModeChange(fn: (event: { perspective: boolean }) => void): Off;
    /** This user's camera (or everyone's, GM only) to a board point. */
    centerOn(x: number, z: number, options?: { everyone?: boolean }): Promise<boolean>;
  };

  measure: {
    scene(): Promise<MeasureScene>;
    /** A path's length by the VTT's rules. */
    distance(points: BoardPoint[]): Promise<Distance>;
    list(): Promise<MeasurementInfo[]>;
    /** One of the user's own. */
    remove(id: string): Promise<boolean>;
    keep(on: boolean): Promise<boolean>;
    isActive(): Promise<boolean>;
    onMode(fn: (event: { active: boolean }) => void): Off;
  };

  input: {
    /** Keys ("f", "ArrowUp") or combos ("ctrl+h"); never while typing in a field. */
    onKey(keys: string[], fn: (event: KeyEvent) => void, options?: KeyOptions): Off;
    /** Mouse buttons on the board. */
    onPointer(fn: (event: BoardPointerEvent) => void): Off;
    modifiers(): Modifiers;
    onModifiers(fn: (modifiers: Modifiers) => void): Off;
  };

  /** Board ↔ screen math for a view's H (local). */
  geom: {
    project(H: number[], x: number, z: number): ScreenPoint | null;
    unproject(H: number[], sx: number, sy: number): BoardPoint | null;
    affineAt(H: number[], x: number, z: number, dpr?: number): [number, number, number, number, number, number] | null;
    pxPerCell(H: number[], x: number, z: number): number;
  };

  characters: {
    list(): Promise<CharacterEntry[]>;
    get(ref: CharacterRef): Promise<CharacterEntry | null>;
    selected(): Promise<Actor | null>;
    select(ref: CharacterRef): Promise<void>;
    isVisible(ref: Actor): Promise<boolean>;
    onChange(fn: () => void): Off;
    onInventoryChange(fn: (event: { charId: string }) => void): Off;
    /** Token id → its character, for visible tokens linked to one the user sees. */
    forTokens(tokenIds?: string[]): Promise<Record<string, CharacterRef>>;
    /** GM only (shared with everyone). */
    linkToken(tokenId: string, ref: CharacterRef | null): Promise<boolean>;
    damage(ref: CharacterRef, amount: number): Promise<void>;
    heal(ref: CharacterRef, amount: number): Promise<void>;
    setTempHp(ref: CharacterRef, value: number): Promise<void>;
    setResourceUsed(ref: CharacterRef, resourceId: string, used: number): Promise<void>;
    addCondition(ref: CharacterRef, conditionId: string): Promise<void>;
    removeCondition(ref: CharacterRef, conditionId: string): Promise<void>;
    /** A spell it's casting or affected by (the VTT's spell id: a sheet spell's), `rounds` left (0: no count), going down each round. */
    setActiveSpell(
      ref: CharacterRef,
      spell: { list: ActiveSpellList; id: string; name: string; rounds?: number; perRound?: boolean },
    ): Promise<void>;
    removeActiveSpell(ref: CharacterRef, list: ActiveSpellList, spellId: string): Promise<void>;
    /** Its own maximum hit points, or null: back to the sheet's. */
    setMaxHp(ref: CharacterRef, value: number | null): Promise<void>;
    /** Its notes in the VTT (only one the user can edit). */
    setNotes(ref: CharacterRef, notes: string): Promise<void>;
    searchConditions(query: string): Promise<Condition[]>;
    saveBonus(ref: CharacterRef, ability: "str" | "dex" | "con" | "int" | "wis" | "cha"): Promise<number | null>;
    initiativeRoll(ref: CharacterRef): Promise<{ notation: string; name: string } | null>;
    openSheet(ref: CharacterRef): Promise<void>;
    openResources(charId: string): Promise<void>;
    isPlaceholderImage(url: string): Promise<boolean>;
    rollIcons(): Promise<Record<string, string>>;
    spells(charId: string): Promise<SpellList>;
    features(charId: string): Promise<CharacterFeature[]>;
    money: {
      get(charId: string): Promise<Coins>;
      /** Only if it still is `expected`. */
      set(charId: string, coins: Coins, expected?: Coins | null): Promise<MoneyResult>;
    };
    inventory: {
      canEdit(charId: string): Promise<boolean>;
      list(charId: string): Promise<InventoryItem[]>;
      setQuantity(charId: string, key: string, quantity: number): Promise<boolean>;
      remove(charId: string, key: string): Promise<boolean>;
      refresh(charId: string): Promise<void>;
      /** Where the user edits its equipment (a page for a new tab), or null. */
      editUrl(charId: string): Promise<string | null>;
    };
  };

  /** Every action bar goes through providers and transformers (in order). */
  bar: {
    provide(options: BarProvideOptions, fn: BarProvider): Promise<void>;
    transform(options: BarTransformOptions, fn: BarTransformer): Promise<void>;
    remove(id: string): void;
    /** Ask this feature's providers and transformers again. */
    invalidate(): void;
    setNativeOptions(options: { nested?: boolean }): void;
    /** The final list of an actor's bar (default: the one on the board). */
    items(actor?: Actor | null): Promise<BarItem[] | null>;
    current(): Promise<Actor | null>;
    /** Runs an item as if its tile was clicked (every onAction hears it). */
    execute(actor: Actor | null, item: BarItem): Promise<boolean>;
    onAction(fn: (event: BarActionEvent) => void): Off;
    onItems(fn: (event: BarItemsEvent) => void): Off;
    setItemStates(states: Record<string, BarItemState>): void;
    /**
     * A spot of the feature in the board's bar (a BarPlace: its footer row's
     * start or end, the character's area), in order: mount(root) draws it in
     * its Shadow DOM root (and returns its cleanup). It stays while the
     * feature runs.
     */
    mount(options: { id: string; place: BarPlace; order?: number }, mount: (root: ShadowRoot) => unknown): Off;
    editor: {
      available(): Promise<boolean>;
      load(): Promise<BarEditorState>;
      write(records: BarRecord[], hiddenDefaults?: string[]): Promise<void>;
      pickIcon(): Promise<{ iconId: string; iconUrl: string | null } | null>;
      /** The feature's editor where the VTT's was. */
      mount(options?: { height?: number }): Promise<EditorMount>;
    };
  };

  chat: {
    send(text: string, options?: ChatSendOptionsApi): Promise<void>;
    /** Structured data in a chat line (values arrive as text). */
    sendData(key: string, payload: Record<string, unknown>, options?: { as?: Actor | null; icon?: string | null }): Promise<void>;
    speakAs(): Promise<Actor | null>;
    history(): Promise<RenderedMessageEvent[]>;
    onMessage(fn: (message: ChatMessageEvent) => void): Off;
    onRendered(fn: (message: RenderedMessageEvent) => void): Off;
    /** Each incoming message the user sees, before it's shown (answer fast). */
    intercept(
      fn: (
        message: ChatInterceptEvent,
      ) => { drop: true } | { text: string } | null | undefined | Promise<{ drop: true } | { text: string } | null | undefined>,
    ): Off;
    onBeforeSend(fn: (draft: ChatDraft) => BeforeSendDecision | Promise<BeforeSendDecision>): Off;
    /** How a message is shown (the first answer wins). */
    decorate(fn: (message: RenderedMessageEvent) => ChatDecoration | null | undefined | Promise<ChatDecoration | null | undefined>): Off;
    commands: {
      register(command: ChatCommand): void;
      setSuggestions(name: string, index: number, suggestions: string[]): void;
      unregister(name: string): void;
    };
  };

  dice: {
    roll(notation: string, options?: RollOptions): Promise<boolean>;
    /** Every roll of the VTT's buttons before it's made (answer fast). */
    intercept(fn: (roll: DiceInterceptEvent) => DiceDecision | Promise<DiceDecision>): Off;
    /** Who sees the user's rolls (null: the chat's selector). */
    setVisibility(visibility: RollVisibility | null): void;
    onResult(fn: (result: DiceResult) => void): Off;
    buttons: {
      onHover(fn: (event: { kind: RollButtonKind }) => void): Off;
      highlight(kind: RollHighlight): void;
      /** The feature's own roll buttons: the pointer is on one, or left (null). */
      hover(kind: RollButtonKind): void;
      onHighlight(fn: (event: { kind: RollHighlight }) => void): Off;
    };
  };
}

const ID = /^[a-z0-9][a-z0-9-]{0,40}$/;

/** Declares a feature (checked here, run by the loader). */
export function defineFeature(definition: FeatureDefinition): FeatureDefinition {
  if (!ID.test(definition.id)) throw new Error(`id de feature inválido: ${definition.id}`);
  return Object.freeze({ ...definition });
}
