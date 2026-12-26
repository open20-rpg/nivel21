/*
 * The contract between the SDK and a VTT: everything the SDK needs from the
 * page. It follows the areas of the features' api, with three rules:
 *
 * - Whatever a feature registers or changes in the VTT returns the
 *   function that undoes it (Off): the SDK keeps it and runs it when the
 *   feature stops. Ids arrive already prefixed with the feature's id.
 * - Callbacks arrive already isolated by the SDK: the adapter just calls them.
 * - Anti-cheat: nothing returns what the user can't see in the VTT (hidden
 *   tokens, names, rows, conditions, GM notes, other people's whispers).
 *
 * Where the adapter gives a place to draw (a dock, a spot in the bar, a
 * form slot) it gives a host element: the SDK attaches the themed Shadow
 * DOM root to it.
 */
import type {
  ActiveSpellList,
  Actor,
  BarEditorState,
  BarItem,
  BarItemState,
  BarPlace,
  BarRecord,
  BoardPoint,
  BoardPointerEvent,
  BoardPicture,
  BoardPictureOptions,
  BoardView,
  TokenShape,
  CameraState,
  Campaign,
  CharacterEntry,
  CharacterFeature,
  CharacterRef,
  ChatCommand,
  ChatData,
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
  Distance,
  DockOptions,
  DragOptions,
  DynamicContextMenuSpec,
  ContextMenuContext,
  FormKind,
  FrameOptions,
  InterceptedContent,
  InventoryItem,
  LocalVisibility,
  Me,
  MeasureScene,
  MeasurementInfo,
  MenuSpec,
  Modifier,
  MoneyResult,
  Off,
  OverlayOptions,
  Page,
  Player,
  Rect,
  RegionName,
  RenderedMessageEvent,
  RollButtonKind,
  RollHighlight,
  RollOptions,
  RollVisibility,
  ScreenPicture,
  ScreenPictureOptions,
  Shape,
  BeforeSendDecision,
  Sender,
  SpellList,
  TextDecorator,
  TokenAction,
  TokenAttachment,
  TokenChange,
  TokenClickEvent,
  TokenDecal,
  TokenDecalDraw,
  TokenDecalOptions,
  TokenDragEvent,
  TokenInfo,
  ToolEvent,
  ToolOptions,
  ToolbarClick,
  ToolbarSpec,
} from "./types.ts";

/** One sign of tampering the VTT itself looks for on the page. */
/** A dynamic context menu entry as the adapter gets it: its panel draws in a host element. */
export type ContextMenuEntrySpec = Omit<DynamicContextMenuSpec, "panel"> & {
  panel?(host: HTMLElement, context: ContextMenuContext, close: () => void): (() => void) | void;
};

export interface IntegritySignal {
  /** The VTT's own name for it ("intrinsic-modified"…). */
  id: string;
  detail: string;
  /** Who did it, when the adapter can tell; null: unknown. */
  cause: string | null;
}

/** The VTT's own tamper checks, repeated read-only: whether the toolkit (or anything else) trips them. */
export interface IntegrityReport {
  checked: number;
  status: "clean" | "signals" | "unknown";
  signals: IntegritySignal[];
  /** The VTT's own functions the adapter wraps (none, ideally). */
  patches: string[];
}

/** A place the adapter gives to draw in: the SDK puts its themed root on `host`. */
export interface Mount {
  host: HTMLElement;
  remove(): void;
}

/** A form of the VTT with a slot for a feature (money forms…). */
export interface FormSlot {
  host: HTMLElement;
  get(): Coins;
  set(value: Coins): void;
  onChange(fn: () => void): Off;
}

export interface VttAdapter {
  readonly id: string;
  readonly name: string;

  /* ------------------------------ the page ----------------------------- */

  page(): Page;
  /** Resolves when the VTT can be used (its app and the user are loaded). */
  ready(): Promise<void>;
  version(): string;
  campaign(): Campaign;
  me(): Me;
  players(): Player[];
  isDark(): boolean;
  onThemeChange(fn: (dark: boolean) => void): Off;
  /** CSS for the SDK's roots so they look like the VTT (written for a page: :root, .o20-page). */
  themeCss(): string;
  integrity(): IntegrityReport;

  /** Ephemeral state between players (never the chat). Who sent it comes from the VTT, never the message. */
  broadcast: {
    send(channel: string, data: unknown): Promise<void>;
    onMessage(fn: (channel: string, data: unknown, sender: Sender) => void): Off;
  };

  ui: {
    /** An entry in the VTT's main menu. */
    menu: { add(spec: MenuSpec, onClick: () => void): Off; setActive(id: string, active: boolean): void };
    toolbar: {
      add(spec: ToolbarSpec, onClick: (click: ToolbarClick) => void): Off;
      setActive(id: string, active: boolean): void;
    };
    contextMenu: {
      /** A panel gets its host element: the SDK puts the themed root on it. */
      add(spec: ContextMenuSpec | ContextMenuEntrySpec, onClick: (click: ContextMenuClickEvent) => void): Off;
    };
    region: {
      hide(name: RegionName): Off;
      rect(name: RegionName): Rect | null;
    };
    controls: {
      set<R extends ControlRegion>(region: R, spec: ControlSpecs[R], onEvent: (event: ControlEvent) => void): Off;
    };
    /** A spot over the board for a feature's root. */
    dock(options: DockOptions): Mount & { update(changes: { width?: number; height?: number; hidden?: boolean }): void };
    /** Replaces text of the VTT's page with rich text (fn → null leaves it). */
    decorateText(decorator: TextDecorator, fn: DecorateFn): Off;
    /** While `modifier` is held, content the user opens in the VTT goes to fn instead. */
    interceptContent(modifier: Modifier, fn: (content: InterceptedContent) => void): Off;
    /** mount(slot) for every form of that kind (now and when one opens); it may return its cleanup. */
    form(kind: FormKind, height: number | null, mount: (slot: FormSlot) => unknown): Off;
    /** The VTT's own content (a spell, a rule) in its panel: read-only routes only. */
    openContent(url: string, title: string | null): void;
  };

  tokens: {
    list(): Promise<TokenInfo[]>;
    get(id: string): Promise<TokenInfo | null>;
    selection(): Promise<string[]>;
    onChange(fn: (change: TokenChange) => void): Off;
    onSelection(fn: (event: { ids: string[] }) => void): Off;
    onClick(fn: (click: TokenClickEvent) => void): Off;
    onDrag(fn: (event: TokenDragEvent) => void, options: { captureRightClick?: boolean }): Off;
    /** Only tokens the user may move. */
    moveAlongPath(id: string, points: BoardPoint[], options: { speed?: number }): Promise<void>;
    action(name: TokenAction): Promise<boolean>;
    setDragOptions(options: DragOptions): Off;
    meta: {
      get(id: string): Promise<Record<string, string>>;
      set(id: string, key: string, value: string): Promise<boolean>;
      remove(id: string, key: string): Promise<boolean>;
    };
    /** Only on this screen. */
    local: {
      setVisibility(id: string, mode: LocalVisibility): Off;
      setSelectable(id: string, selectable: boolean): Off;
      setDepth(id: string, layer: number): Promise<Off | null>;
      attach(id: string, attachmentId: string, spec: TokenAttachment): Promise<Off | null>;
      /** `host` over the token's bottom edge while it's seen; --token-width: how wide the token looks (px). */
      badge(id: string, host: HTMLElement): Off;
      /** Tokens of characters with that condition hidden; the feature never learns which. */
      hideWhenCondition(name: string): Off;
    };
  };

  board: {
    view(): Promise<BoardView | null>;
    mapCorners(): Promise<BoardPoint[] | null>;
    onFrame(fn: (view: BoardView) => void, options: FrameOptions): Off;
    loadImage(url: string): Promise<ImageBitmap>;
    /** Takes the board's clicks until Off. */
    setTool(options: ToolOptions, fn: (event: ToolEvent) => void): Off;
    /** Mouse buttons on the board. */
    onPointer(fn: (event: BoardPointerEvent) => void): Off;
    /** Where the pointer is on the board, if it is. */
    pointer(): BoardPoint | null;
  };

  /** Retained shapes over the board, following the camera, only on this client. */
  overlay: {
    draw(layer: string, shapes: Shape[], options: OverlayOptions): void;
    clear(layer: string): void;
  };

  /** Drawn in the VTT's own scene, only on this client. */
  scene: {
    tokenDecal(id: string, options: TokenDecalOptions | null, draw: TokenDecalDraw): Promise<TokenDecal>;
    /** Shapes around a token while it's seen (also after the scene reloads), until the Off. */
    tokenShapes(id: string, tokenId: string, shapes: TokenShape[]): Off;
    boardPicture(id: string, options: BoardPictureOptions | null): Promise<BoardPicture>;
    screenPicture(id: string, options: ScreenPictureOptions | null): Promise<ScreenPicture>;
  };

  camera: {
    get(): Promise<CameraState | null>;
    straighten(): Promise<boolean>;
    /** Stops the user from turning their camera (mouse, touch) until the Off. */
    lockRotation(): Off;
    setPerspective(on: boolean): Promise<boolean>;
    /** When this user's camera switches between perspective (3D) and flat (2D). */
    onModeChange(fn: (event: { perspective: boolean }) => void): Off;
    centerOn(x: number, z: number, everyone: boolean): Promise<boolean>;
  };

  measure: {
    scene(): Promise<MeasureScene>;
    distance(points: BoardPoint[]): Promise<Distance>;
    list(): Promise<MeasurementInfo[]>;
    remove(id: string): Promise<boolean>;
    keep(on: boolean): Promise<boolean>;
    isActive(): Promise<boolean>;
    onMode(fn: (event: { active: boolean }) => void): Off;
  };

  characters: {
    list(): Promise<CharacterEntry[]>;
    get(ref: CharacterRef): Promise<CharacterEntry | null>;
    selected(): Promise<Actor | null>;
    select(ref: CharacterRef): Promise<void>;
    isVisible(ref: Actor): Promise<boolean>;
    onChange(fn: () => void): Off;
    onInventoryChange(fn: (event: { charId: string }) => void): Off;
    forTokens(tokenIds: string[] | null): Promise<Record<string, CharacterRef>>;
    linkToken(tokenId: string, ref: CharacterRef | null): Promise<boolean>;
    damage(ref: CharacterRef, amount: number): Promise<void>;
    heal(ref: CharacterRef, amount: number): Promise<void>;
    setTempHp(ref: CharacterRef, value: number): Promise<void>;
    setResourceUsed(ref: CharacterRef, resourceId: string, used: number): Promise<void>;
    addCondition(ref: CharacterRef, conditionId: string): Promise<void>;
    removeCondition(ref: CharacterRef, conditionId: string): Promise<void>;
    setActiveSpell(
      ref: CharacterRef,
      spell: { list: ActiveSpellList; id: string; name: string; rounds?: number; perRound?: boolean },
    ): Promise<void>;
    removeActiveSpell(ref: CharacterRef, list: ActiveSpellList, spellId: string): Promise<void>;
    setMaxHp(ref: CharacterRef, value: number | null): Promise<void>;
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
      set(charId: string, coins: Coins, expected: Coins | null): Promise<MoneyResult>;
    };
    inventory: {
      canEdit(charId: string): Promise<boolean>;
      list(charId: string): Promise<InventoryItem[]>;
      setQuantity(charId: string, key: string, quantity: number): Promise<boolean>;
      remove(charId: string, key: string): Promise<boolean>;
      refresh(charId: string): Promise<void>;
      editUrl(charId: string): Promise<string | null>;
    };
  };

  /** The VTT's action bars. The SDK builds the list (features' providers and transformers); the adapter shows it. */
  bar: {
    /** build(items, actor, context) on every render: what the bar shows (null: the VTT's own). */
    setBuilder(build: ((items: BarItem[], actor: Actor | null, context: "board" | "panel") => BarItem[]) | null): void;
    rerender(): void;
    current(): Promise<Actor | null>;
    execute(actor: Actor | null, item: BarItem): Promise<boolean>;
    onAction(fn: (item: BarItem, actor: Actor | null) => void): Off;
    setStates(states: Map<string, BarItemState>): void;
    setNested(nested: boolean): void;
    /** A spot in the board's bar. */
    mount(place: BarPlace, order: number): Mount;
    editor: {
      available(): Promise<boolean>;
      load(): Promise<BarEditorState>;
      write(records: BarRecord[], hiddenDefaults: string[]): Promise<void>;
      pickIcon(): Promise<{ iconId: string; iconUrl: string | null } | null>;
      mount(height: number | null): Promise<Mount & { setHeight(height: number): void }>;
    };
  };

  /** The SDK chains the features' hooks; the adapter holds one of each (null: none). */
  chat: {
    send(text: string, options: ChatSendOptionsApi): Promise<void>;
    sendData(data: ChatData, options: { as: Actor | null; icon: string | null }): Promise<void>;
    speakAs(): Promise<Actor | null>;
    history(): Promise<RenderedMessageEvent[]>;
    onMessage(fn: (message: ChatMessageEvent) => void): Off;
    onRendered(fn: (message: RenderedMessageEvent) => void): Off;
    setIntercept(fn: ((message: ChatInterceptEvent) => Promise<{ drop: true } | { text: string } | null>) | null): void;
    setBeforeSend(fn: ((draft: ChatDraft) => Promise<BeforeSendDecision>) | null): void;
    setDecorator(fn: ((message: RenderedMessageEvent) => Promise<ChatDecoration | null>) | null): void;
    commands: {
      register(command: ChatCommand): Off;
      setSuggestions(name: string, index: number, suggestions: string[]): void;
    };
  };

  dice: {
    roll(notation: string, options: RollOptions): Promise<boolean>;
    setIntercept(fn: ((roll: DiceInterceptEvent) => Promise<DiceDecision>) | null): void;
    setVisibility(visibility: RollVisibility | null): void;
    onResult(fn: (result: DiceResult) => void): Off;
    buttons: {
      onHover(fn: (event: { kind: RollButtonKind }) => void): Off;
      highlight(kind: RollHighlight): void;
    };
  };
}
