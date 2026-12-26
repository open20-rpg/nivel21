/*
 * The api a feature gets in start(api). Most of it goes straight to the
 * adapter; the SDK adds three things on the way:
 *
 * - every callback runs isolated (scope.wrap: its errors are the feature's);
 * - every id is prefixed with the feature's (two features never collide);
 * - everything registered is undone when the feature stops (scope.add with
 *   the Off the adapter returns).
 */
import type { ContextMenuEntrySpec, VttAdapter } from "./adapter.ts";
import type { Bar } from "./bar.ts";
import type { Bridge } from "./bridge.ts";
import { scopedStorage, type ScopedStorage } from "./bridge.ts";
import { createH } from "./dom.ts";
import { UsageError } from "./errors.ts";
import type { FeatureApi, FeatureDefinition, FeatureStorage, ToolbarButton } from "./feature.ts";
import { affineAt, pxPerCell, project, unproject } from "./geom.ts";
import type { Hooks } from "./hooks.ts";
import { iconSvg } from "./icons.ts";
import { richTextNodes } from "./richtext.ts";
import type { Scope } from "./scope.ts";
import type { Settings } from "./settings.ts";
import type {
  BeforeSendDecision,
  ChatDecoration,
  ChatDraft,
  ChatInterceptEvent,
  DiceDecision,
  DiceInterceptEvent,
  Env,
  KeyEvent,
  Modifiers,
  Off,
  RenderedMessageEvent,
  RollButtonKind,
  RollHighlight,
  SettingValue,
} from "./types.ts";
import { closePanel, dialogs, forgetRoot, richTextEditor, notify, onPressOutside, openPanel, themedRoot } from "./ui.ts";

/** What the SDK shares between features (sdk.ts builds it). */
export interface Services {
  vtt: VttAdapter;
  bridge: Bridge;
  settings: Settings;
  bar: Bar;
  hooks: {
    intercept: Hooks<ChatInterceptEvent, { drop: true } | { text: string } | null | undefined>;
    beforeSend: Hooks<ChatDraft, BeforeSendDecision>;
    decorate: Hooks<RenderedMessageEvent, ChatDecoration | null | undefined>;
    dice: Hooks<DiceInterceptEvent, DiceDecision>;
  };
  env(): Env;
  onEnvChange(fn: () => void): Off;
  extensionUrl(): string;
  modifiers(): Modifiers;
  onModifiers(fn: (m: Modifiers) => void): Off;
  /**
   * Features' own roll buttons, like the VTT's: while the pointer is on one
   * (hover), onHover hears it and highlight() lights that feature's buttons
   * (onHighlight) instead of the VTT's.
   */
  rollButtons: {
    hover(owner: string, kind: RollButtonKind): void;
    highlight(kind: RollHighlight): void;
    onHover(fn: (event: { kind: RollButtonKind }) => void): Off;
    onHighlight(owner: string, fn: (event: { kind: RollHighlight }) => void): Off;
  };
  /** Custom tabs of the configuration (settings.addTab). */
  addTab(owner: string, spec: { id: string; label: string; icon?: string }, mount: (root: ShadowRoot) => unknown): Off;
}

const ID = /^[\w-]{1,60}$/;

export function makeApi(def: FeatureDefinition, scope: Scope, s: Services): FeatureApi {
  const { vtt } = s;
  const owner = def.id;
  /** The feature's id prefixed (checked). */
  const pid = (id: unknown) => {
    if (typeof id !== "string" || !ID.test(id)) throw new UsageError(`id inválido: ${String(id)}`);
    return `${owner}:${id}`;
  };
  const wrap = <A extends unknown[], R>(where: string, fn: (...args: A) => R) => {
    if (typeof fn !== "function") throw new UsageError(`${where}: falta la función`);
    return scope.wrap(where, fn) as (...args: A) => R;
  };
  /** Keeps an Off until the feature stops (and returns it). */
  const keep = (off: Off) => scope.add(off);
  /** Offs by prefixed id, for the methods that remove by id. */
  const byId = new Map<string, Off>();
  const keepId = (id: string, off: Off) => {
    byId.get(id)?.();
    const once = keep(() => {
      byId.delete(id);
      off();
    });
    byId.set(id, once);
    return once;
  };
  const dropId = (id: string) => byId.get(id)?.();
  const docks = new Map<string, ReturnType<VttAdapter["ui"]["dock"]>>();

  const storage = (featureId: string): FeatureStorage => {
    const own = scopedStorage(s.bridge, `feature:${featureId}`);
    const campaignKey = (key: string) => `c.${vtt.campaign().id ?? "-"}.${key}`;
    const changed = (key: string, campaign: boolean) =>
      document.dispatchEvent(new CustomEvent(`n21-storage:${featureId}`, { detail: { key, campaign } }));
    const write = (store: ScopedStorage, key: string, campaign: boolean) => ({
      set: async (k: string, value: unknown) => {
        await store.set(campaign ? campaignKey(k) : k, value);
        changed(key || k, campaign);
      },
      remove: async (k: string) => {
        await store.remove(campaign ? campaignKey(k) : k);
        changed(key || k, campaign);
      },
    });
    return {
      get: (key) => own.get(key),
      ...write(own, "", false),
      campaign: { get: (key) => own.get(campaignKey(key)), ...write(own, "", true) },
      onChange(fn) {
        const listener = (e: Event) => fn((e as CustomEvent<{ key: string; campaign: boolean }>).detail);
        const safe = wrap("storage.onChange", listener);
        document.addEventListener(`n21-storage:${featureId}`, safe);
        return keep(() => document.removeEventListener(`n21-storage:${featureId}`, safe));
      },
    };
  };

  const h = createH((where, fn) => wrap(where, fn));

  const api: FeatureApi = {
    id: owner,
    env: () => s.env(),
    onEnvChange: (fn) => keep(s.onEnvChange(wrap("onEnvChange", () => fn(s.env())))),
    assetUrl: (path) => {
      if (typeof path !== "string" || path.includes("..")) throw new UsageError("ruta inválida");
      return `${s.extensionUrl()}${path.replace(/^\//, "")}`;
    },
    notify: (text) => notify(`${String(text)}`),

    settings: {
      get: <T extends SettingValue>(name: string) => s.settings.get(name) as T | undefined,
      set: (name, value) => s.settings.set(name, value),
      watch: <T extends SettingValue>(name: string, fn: (value: T) => void) =>
        keep(s.settings.watch(name, wrap(`settings.watch(${name})`, fn as (v: SettingValue) => void))),
      addTab: (spec, mount) => keep(s.addTab(owner, spec, wrap("settings.addTab", mount))),
    },

    storage: { ...storage(owner), of: (featureId) => storage(featureId) },

    players: { list: async () => vtt.players() },

    broadcast: {
      send: (channel, data) => vtt.broadcast.send(pid(channel), data),
      onMessage: (channel, fn) => {
        const id = pid(channel);
        const safe = wrap(`broadcast.onMessage(${channel})`, fn as (data: unknown, sender: never) => void);
        return keep(vtt.broadcast.onMessage((ch, data, sender) => ch === id && safe(data, sender as never)));
      },
    },

    ui: {
      confirm: (text, options) => dialogs.confirm(String(text), options),
      alert: (text, options) => dialogs.alert(String(text), options),
      prompt: (text, options) => dialogs.prompt(String(text), options),
      panel: {
        open: async (options) => {
          const panel = openPanel({ ...options, id: pid(options.id) });
          if (panel.created) keepId(panel.id, panel.close);
          return {
            ...panel,
            onClosed: (fn) => keep(panel.onClosed(wrap("panel.onClosed", fn))),
            onResized: (fn) => keep(panel.onResized(wrap("panel.onResized", fn))),
          };
        },
        close: (id) => closePanel(pid(id)),
      },
      dock: {
        open: async (options) => {
          const id = pid(options.id);
          const mount = vtt.ui.dock({ ...options, id });
          docks.set(id, mount);
          keepId(`dock:${id}`, () => {
            docks.delete(id);
            mount.remove();
          });
          return {
            id: options.id,
            root: themedRoot(mount.host),
            update: (changes) => mount.update(changes),
            onPressOutside: (fn) => keep(onPressOutside(mount.host, wrap("dock.onPressOutside", fn))),
            close: () => dropId(`dock:${id}`),
          };
        },
        update: (id, changes) => docks.get(pid(id))?.update(changes),
        close: (id) => dropId(`dock:${pid(id)}`),
      },
      toolbar: {
        add: async (spec, onClick): Promise<ToolbarButton> => {
          const id = pid(spec.id);
          keepId(`toolbar:${id}`, vtt.ui.toolbar.add({ ...spec, id }, wrap("toolbar.onClick", onClick)));
          return { setActive: (active) => vtt.ui.toolbar.setActive(id, active), remove: () => dropId(`toolbar:${id}`) };
        },
        setActive: (id, active) => vtt.ui.toolbar.setActive(pid(id), active),
        remove: (id) => dropId(`toolbar:${pid(id)}`),
      },
      menu: {
        add: async (spec, onClick) =>
          void keepId(`menu:${pid(spec.id)}`, vtt.ui.menu.add({ ...spec, id: pid(spec.id) }, wrap("menu.onClick", onClick))),
        remove: (id) => dropId(`menu:${pid(id)}`),
        setActive: (id, active) => vtt.ui.menu.setActive(pid(id), active),
      },
      contextMenu: {
        add: async (spec, onClick) => {
          const id = pid(spec.id);
          if (!("resolve" in spec))
            return void keepId(`context:${id}`, vtt.ui.contextMenu.add({ ...spec, id }, wrap("contextMenu.onClick", onClick)));
          const draw = spec.panel && wrap("contextMenu.panel", spec.panel);
          const panel: ContextMenuEntrySpec["panel"] = draw
            ? (host, context, close) => {
                const cleanup = draw(themedRoot(host), context, close);
                return () => {
                  forgetRoot(host);
                  if (typeof cleanup === "function") wrap("contextMenu.panel.close", cleanup)();
                };
              }
            : undefined;
          keepId(
            `context:${id}`,
            vtt.ui.contextMenu.add(
              { ...spec, id, resolve: wrap("contextMenu.resolve", spec.resolve), panel },
              wrap("contextMenu.onClick", onClick),
            ),
          );
        },
        remove: (id) => dropId(`context:${pid(id)}`),
      },
      region: {
        hide: (name) => void keepId(`region:${owner}:${name}`, vtt.ui.region.hide(name)),
        show: (name) => dropId(`region:${owner}:${name}`),
        rect: (name) => vtt.ui.region.rect(name),
      },
      controls: {
        set: (region, spec, onEvent) =>
          void keepId(
            `controls:${region}:${pid(spec.id)}`,
            vtt.ui.controls.set(region, { ...spec, id: pid(spec.id) }, wrap("controls.onEvent", onEvent ?? (() => {}))),
          ),
        remove: (region, id) => dropId(`controls:${region}:${pid(id)}`),
      },
      decorateText: (decorator, fn) =>
        keepId(`decorator:${pid(decorator.id)}`, vtt.ui.decorateText({ ...decorator, id: pid(decorator.id) }, wrap("decorateText", fn))),
      removeDecorator: (id) => dropId(`decorator:${pid(id)}`),
      interceptContent: (modifier, fn) =>
        modifier && fn
          ? keepId(`content:${owner}`, vtt.ui.interceptContent(modifier, wrap("interceptContent", fn)))
          : (dropId(`content:${owner}`), () => {}),
      form: {
        inject: (options, mount) =>
          keepId(
            `form:${owner}:${options.kind}`,
            vtt.ui.form(options.kind, options.height ?? null, (slot) => {
              const root = themedRoot(slot.host);
              return wrap(
                "form.inject",
                mount,
              )({
                kind: options.kind,
                root,
                get: () => slot.get(),
                set: (value) => slot.set(value),
                onChange: (fn) => keep(slot.onChange(wrap("form.onChange", fn))),
              });
            }),
          ),
        remove: (kind) => dropId(`form:${owner}:${kind}`),
      },
      icon: (name, size) => iconSvg(name, size),
      h,
      richText: (text) => richTextNodes(text),
      onPressOutside: (inside, fn) => keep(onPressOutside(inside, wrap("onPressOutside", fn))),
      richTextEditor: (parent, options) => richTextEditor(parent, options),
    },

    vtt: { openContent: (url, options) => vtt.ui.openContent(String(url), options?.title ?? null) },

    tokens: {
      list: () => vtt.tokens.list(),
      get: (id) => vtt.tokens.get(id),
      selection: () => vtt.tokens.selection(),
      onChange: (fn) => keep(vtt.tokens.onChange(wrap("tokens.onChange", fn))),
      onSelection: (fn) => keep(vtt.tokens.onSelection(wrap("tokens.onSelection", fn))),
      onClick: (fn) => keep(vtt.tokens.onClick(wrap("tokens.onClick", fn))),
      onDrag: (fn, options) => keep(vtt.tokens.onDrag(wrap("tokens.onDrag", fn), options ?? {})),
      moveAlongPath: (id, points, options) => vtt.tokens.moveAlongPath(id, points, options ?? {}),
      action: (name) => vtt.tokens.action(name),
      setDragOptions: (options) => void keepId(`drag:${owner}`, vtt.tokens.setDragOptions(options)),
      meta: {
        get: (id) => vtt.tokens.meta.get(id),
        set: (id, key, value) => vtt.tokens.meta.set(id, key, value),
        remove: (id, key) => vtt.tokens.meta.remove(id, key),
      },
      local: {
        setVisibility: (id, mode) => void keepId(`visibility:${id}`, vtt.tokens.local.setVisibility(id, mode)),
        setSelectable: (id, selectable) => void keepId(`selectable:${id}`, vtt.tokens.local.setSelectable(id, selectable)),
        setDepth: async (id, layer) => {
          const off = await vtt.tokens.local.setDepth(id, layer);
          if (off) keepId(`depth:${id}`, off);
          return !!off;
        },
        attach: async (id, attachmentId, spec) => {
          const off = await vtt.tokens.local.attach(id, pid(attachmentId), spec);
          if (off) keepId(`attach:${id}:${attachmentId}`, off);
          return !!off;
        },
        detach: (id, attachmentId) => dropId(`attach:${id}:${attachmentId}`),
        badge: (id) => {
          const host = document.createElement("div");
          const root = themedRoot(host);
          const off = vtt.tokens.local.badge(id, host);
          const remove = keepId(`badge:${id}`, () => {
            off();
            forgetRoot(host);
          });
          return { root, remove };
        },
        hideWhenCondition: (name) =>
          name ? void keepId(`hide:${owner}`, vtt.tokens.local.hideWhenCondition(name)) : dropId(`hide:${owner}`),
      },
    },

    board: {
      view: () => vtt.board.view(),
      mapCorners: () => vtt.board.mapCorners(),
      onFrame: (fn, options) => keep(vtt.board.onFrame(wrap("board.onFrame", fn), options ?? {})),
      loadImage: (url) => vtt.board.loadImage(url),
      setTool: (options, fn) => void keepId(`tool:${owner}`, vtt.board.setTool(options, wrap("board.tool", fn))),
      clearTool: () => dropId(`tool:${owner}`),
    },

    scene: {
      tokenDecal: async (id, options, draw) => {
        const decal = await vtt.scene.tokenDecal(pid(id), options, wrap("scene.tokenDecal", draw));
        keepId(`decal:${id}`, () => decal.remove());
        return { redraw: () => decal.redraw(), remove: () => dropId(`decal:${id}`) };
      },
      tokenShapes: (id, tokenId, shapes) => {
        if (shapes.length) keepId(`shapes:${id}:${tokenId}`, vtt.scene.tokenShapes(pid(id), tokenId, shapes));
        else dropId(`shapes:${id}:${tokenId}`);
      },
      boardPicture: async (id, options) => {
        const picture = await vtt.scene.boardPicture(pid(id), options ?? null);
        keepId(`board-picture:${id}`, () => picture.remove());
        return picture;
      },
      screenPicture: async (id, options) => {
        const picture = await vtt.scene.screenPicture(pid(id), options ?? null);
        keepId(`screen-picture:${id}`, () => picture.remove());
        return picture;
      },
    },

    overlay: {
      draw: (layer, shapes, options) => {
        const id = pid(layer);
        vtt.overlay.draw(id, shapes, options ?? {});
        if (!byId.has(`overlay:${id}`)) keepId(`overlay:${id}`, () => vtt.overlay.clear(id));
      },
      clear: (layer) => dropId(`overlay:${pid(layer)}`),
    },

    camera: {
      get: () => vtt.camera.get(),
      straighten: () => vtt.camera.straighten(),
      setRotationLock: async (locked) => {
        if (locked) keepId(`rotation-lock:${owner}`, vtt.camera.lockRotation());
        else dropId(`rotation-lock:${owner}`);
        return true;
      },
      setPerspective: (on) => vtt.camera.setPerspective(on),
      onModeChange: (fn) => keep(vtt.camera.onModeChange(wrap("camera.onModeChange", fn))),
      centerOn: (x, z, options) => vtt.camera.centerOn(x, z, !!options?.everyone),
    },

    measure: {
      scene: () => vtt.measure.scene(),
      distance: (points) => vtt.measure.distance(points),
      list: () => vtt.measure.list(),
      remove: (id) => vtt.measure.remove(id),
      keep: (on) => vtt.measure.keep(on),
      isActive: () => vtt.measure.isActive(),
      onMode: (fn) => keep(vtt.measure.onMode(wrap("measure.onMode", fn))),
    },

    input: {
      onKey: (keys, fn, options) => keep(onKey(keys, wrap("input.onKey", fn), options ?? {}, s)),
      onPointer: (fn) => keep(vtt.board.onPointer(wrap("input.onPointer", fn))),
      modifiers: () => s.modifiers(),
      onModifiers: (fn) => keep(s.onModifiers(wrap("input.onModifiers", fn))),
    },

    geom: {
      project: (H, x, z) => project(H, x, z),
      unproject: (H, sx, sy) => unproject(H, sx, sy),
      affineAt: (H, x, z, dpr) => affineAt(H, x, z, dpr),
      pxPerCell: (H, x, z) => pxPerCell(H, x, z),
    },

    characters: {
      ...vtt.characters,
      onChange: (fn) => keep(vtt.characters.onChange(wrap("characters.onChange", fn))),
      onInventoryChange: (fn) => keep(vtt.characters.onInventoryChange(wrap("characters.onInventoryChange", fn))),
      forTokens: (tokenIds) => vtt.characters.forTokens(tokenIds ?? null),
      money: {
        get: (charId) => vtt.characters.money.get(charId),
        set: (charId, coins, expected) => vtt.characters.money.set(charId, coins, expected ?? null),
      },
    },

    bar: {
      provide: async (options, fn) =>
        void keep(
          s.bar.add({
            owner,
            id: options.id,
            order: options.order ?? 0,
            position: options.position ?? "end",
            fn: wrap("bar.provide", (_items, actor, ctx) => fn(actor, ctx)),
          }),
        ),
      transform: async (options, fn) =>
        void keep(s.bar.add({ owner, id: options.id, order: options.order ?? 0, position: "transform", fn: wrap("bar.transform", fn) })),
      remove: (id) => s.bar.remove(owner, id),
      invalidate: () => s.bar.invalidate(owner),
      setNativeOptions: (options) => {
        s.bar.setNested(owner, !!options.nested);
        keep(() => s.bar.setNested(owner, false));
      },
      items: async (actor) => {
        const who = actor ?? (await vtt.bar.current());
        return who ? s.bar.items(who) : null;
      },
      current: () => vtt.bar.current(),
      execute: (actor, item) => vtt.bar.execute(actor, item),
      onAction: (fn) => keep(vtt.bar.onAction(wrap("bar.onAction", (item, actor) => fn({ item, actor })))),
      onItems: (fn) => keep(s.bar.onItems(wrap("bar.onItems", fn))),
      setItemStates: (states) => {
        s.bar.setStates(owner, states);
        keep(() => s.bar.setStates(owner, null));
      },
      mount: (options, mount) => {
        const spot = vtt.bar.mount(options.place, options.order ?? 0);
        const cleanup = wrap("bar.mount", mount)(themedRoot(spot.host));
        return keepId(`bar:${pid(options.id)}`, () => {
          if (typeof cleanup === "function") (cleanup as () => void)();
          spot.remove();
        });
      },
      editor: {
        available: () => vtt.bar.editor.available(),
        load: () => vtt.bar.editor.load(),
        write: (records, hiddenDefaults) => vtt.bar.editor.write(records, hiddenDefaults ?? []),
        pickIcon: () => vtt.bar.editor.pickIcon(),
        mount: async (options) => {
          const spot = await vtt.bar.editor.mount(options?.height ?? null);
          keep(() => spot.remove());
          return { root: themedRoot(spot.host), setHeight: (height) => spot.setHeight(height) };
        },
      },
    },

    chat: {
      send: (text, options) => {
        // The message is kept by the VTT and seen by everyone: no image only the extension can load.
        for (const url of [options?.icon, options?.badgeIcon])
          if (url != null && !/^(https:\/\/|\/(?!\/))/.test(url))
            throw new UsageError("ícono del mensaje: solo https o una ruta del sitio");
        return vtt.chat.send(String(text).slice(0, 1000), options ?? {});
      },
      sendData: (key, payload, options) => {
        if (!/^[\w.:-]{1,64}$/.test(key)) throw new UsageError("key inválida");
        return vtt.chat.sendData(
          { key: `${owner}.${key}`, payload: payload as never },
          { as: options?.as ?? null, icon: options?.icon ?? null },
        );
      },
      speakAs: () => vtt.chat.speakAs(),
      history: () => vtt.chat.history(),
      onMessage: (fn) => keep(vtt.chat.onMessage(wrap("chat.onMessage", fn))),
      onRendered: (fn) => keep(vtt.chat.onRendered(wrap("chat.onRendered", fn))),
      intercept: (fn) => keep(s.hooks.intercept.add(wrap("chat.intercept", fn))),
      onBeforeSend: (fn) => keep(s.hooks.beforeSend.add(wrap("chat.onBeforeSend", fn))),
      decorate: (fn) => keep(s.hooks.decorate.add(wrap("chat.decorate", fn))),
      commands: {
        register: (command) => void keepId(`command:${command.name}`, vtt.chat.commands.register(command)),
        setSuggestions: (name, index, suggestions) => vtt.chat.commands.setSuggestions(name, index, suggestions),
        unregister: (name) => dropId(`command:${name}`),
      },
    },

    dice: {
      roll: (notation, options) => vtt.dice.roll(notation, options ?? {}),
      intercept: (fn) => keep(s.hooks.dice.add(wrap("dice.intercept", fn))),
      setVisibility: (visibility) => {
        vtt.dice.setVisibility(visibility);
        keep(() => vtt.dice.setVisibility(null));
      },
      onResult: (fn) => keep(vtt.dice.onResult(wrap("dice.onResult", fn))),
      buttons: {
        onHover: (fn) => {
          const safe = wrap("dice.buttons.onHover", fn);
          keep(s.rollButtons.onHover(safe));
          return keep(vtt.dice.buttons.onHover(safe));
        },
        highlight: (kind) => s.rollButtons.highlight(kind),
        hover: (kind) => s.rollButtons.hover(owner, kind),
        onHighlight: (fn) => keep(s.rollButtons.onHighlight(owner, wrap("dice.buttons.onHighlight", fn))),
      },
    },
  };
  return api;
}

/** Keys and combos ("f", "ctrl+h"), never while the user types in a field. */
function onKey(
  keys: string[],
  fn: (event: KeyEvent) => void,
  options: { requirePointer?: boolean; preventDefault?: boolean },
  s: Services,
): Off {
  const wanted = new Set(keys.map((k) => k.toLowerCase()));
  const typing = (e: KeyboardEvent) => {
    const el = e.composedPath()[0] as HTMLElement | undefined;
    return !!el && (el.isContentEditable || /^(input|textarea|select)$/i.test(el.tagName));
  };
  const comboOf = (e: KeyboardEvent) =>
    [e.ctrlKey || e.metaKey ? "ctrl" : "", e.altKey ? "alt" : "", e.shiftKey ? "shift" : "", e.key.toLowerCase()].filter(Boolean).join("+");
  const down = (e: KeyboardEvent) => {
    if (typing(e)) return;
    const combo = comboOf(e);
    const key = e.key.toLowerCase();
    if (!wanted.has(combo) && !wanted.has(key)) return;
    const pointer = s.vtt.board.pointer();
    if (options.requirePointer && !pointer) return;
    if (options.preventDefault) e.preventDefault();
    fn({ type: "down", key, combo, repeat: e.repeat, shift: e.shiftKey, pointer });
  };
  const up = (e: KeyboardEvent) => wanted.has(e.key.toLowerCase()) && fn({ type: "up", key: e.key.toLowerCase() });
  const blur = () => fn({ type: "blur" });
  addEventListener("keydown", down, true);
  addEventListener("keyup", up, true);
  addEventListener("blur", blur);
  return () => {
    removeEventListener("keydown", down, true);
    removeEventListener("keyup", up, true);
    removeEventListener("blur", blur);
  };
}
