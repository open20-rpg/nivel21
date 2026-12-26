/*
 * Nivel20 adapter — tokens: the visible ones, through the extensions API
 * (it never lists hidden tokens). Their shared data lives in the room data
 * (roomdata.ts).
 */
import type { VttAdapter } from "../../sdk/adapter.ts";
import { api, notYet } from "../../sdk/implementation.ts";
import type { TokenChange, TokenInfo } from "../../sdk/types.ts";
import { addBadge } from "./badges.ts";
import { extensions, type ExtensionsSession, type ExtensionToken } from "./extensions.ts";
import { loadRoomData, metaOf, onMetaChange, writeMeta } from "./roomdata.ts";

const infoOf = (t: ExtensionToken): TokenInfo => ({
  id: t.id,
  name: t.name ?? "",
  position: { x: t.position.x, z: t.position.z },
  size: { x: Math.abs(t.scale.x) || 1, z: Math.abs(t.scale.z) || 1 },
  image: null,
  canMove: false,
  hidden: t.visibility !== "visible",
  nameHidden: t.name === undefined,
  description: "",
  meta: metaOf(t.instanceId),
  border: { shape: "round", color: null },
});

/** The session with the room data loaded. */
export async function withRoomData(): Promise<ExtensionsSession> {
  const sdk = await extensions();
  await loadRoomData(sdk);
  return sdk;
}

/** Runs start once the session is open, unless it's stopped first; returns the Off of both. */
function whenOpen(start: (sdk: ExtensionsSession) => (() => void) | void): () => void {
  let off: (() => void) | void;
  let stopped = false;
  void withRoomData().then((sdk) => {
    if (!stopped) off = start(sdk);
  });
  return () => {
    stopped = true;
    off?.();
  };
}

export const tokens: VttAdapter["tokens"] = {
  list: api(["tokens.list()", "data.get()"], async () => (await withRoomData()).tokens.list().map(infoOf)),
  get: api(["tokens.get()", "data.get()"], async (id) => {
    const token = (await withRoomData()).tokens.get(id);
    return token ? infoOf(token) : null;
  }),
  selection: api(["tokens.selected()"], async () => (await extensions()).tokens.selected().map((t) => t.id)),
  onChange: api(["evento tokens.changed", "evento data.changed"], (fn) =>
    whenOpen((sdk) => {
      // Snapshots: what came, went or changed since the last one.
      let last = new Map(sdk.tokens.list().map((t) => [t.id, JSON.stringify(t)]));
      const offTokens = sdk.on<{ tokens: ExtensionToken[] }>("tokens.changed", ({ tokens: now }) => {
        const next = new Map(now.map((t) => [t.id, JSON.stringify(t)]));
        const changes: TokenChange[] = [];
        for (const [id, json] of next) {
          const before = last.get(id);
          if (before === undefined) changes.push({ id, kind: "added" });
          else if (before !== json) changes.push({ id, kind: "metadata" });
        }
        for (const id of last.keys()) if (!next.has(id)) changes.push({ id, kind: "removed" });
        last = next;
        for (const change of changes) fn(change);
      });
      // Their shared data.
      const offMeta = onMetaChange((instanceIds) => {
        for (const t of sdk.tokens.list()) if (instanceIds.includes(t.instanceId)) fn({ id: t.id, kind: "metadata" });
      });
      return () => {
        offTokens();
        offMeta();
      };
    }),
  ),
  onSelection: api(["evento selection.changed"], (fn) =>
    whenOpen((sdk) => sdk.on<{ tokenIds: string[] }>("selection.changed", ({ tokenIds }) => fn({ ids: tokenIds }))),
  ),
  onClick: api(["evento token.click (clics nativos en tokens seleccionables)"], (fn) =>
    whenOpen((sdk) =>
      sdk.on<{ tokenId: string; button: number; modifiers: { alt: boolean; ctrl: boolean; meta: boolean; shift: boolean } }>(
        "token.click",
        ({ tokenId, button, modifiers }) => {
          if (button === 0) fn({ id: tokenId, shift: modifiers.shift, ctrl: modifiers.ctrl || modifiers.meta, alt: modifiers.alt });
        },
      ),
    ),
  ),
  onDrag: notYet("tokens.onDrag"),
  moveAlongPath: notYet("tokens.moveAlongPath"),
  action: notYet("tokens.action"),
  setDragOptions: notYet("tokens.setDragOptions"),
  meta: {
    get: api(["tokens.get()", "data.get()"], async (id) => {
      const token = (await withRoomData()).tokens.get(id);
      return token ? metaOf(token.instanceId) : {};
    }),
    set: api(["tokens.get()", "data.get()", "data.set() (solo el GM)"], async (id, key, value) => {
      const sdk = await withRoomData();
      const token = sdk.tokens.get(id);
      return token ? writeMeta(sdk, token.instanceId, key, value) : false;
    }),
    remove: api(["tokens.get()", "data.get()", "data.set() (solo el GM)"], async (id, key) => {
      const sdk = await withRoomData();
      const token = sdk.tokens.get(id);
      return token ? writeMeta(sdk, token.instanceId, key, null) : false;
    }),
  },
  local: {
    setVisibility: notYet("tokens.local.setVisibility"),
    setSelectable: api(["restrictions.create({ unselectable })", "restrictions.remove()"], (id, selectable) => {
      if (selectable) return () => {};
      return whenOpen((sdk) => {
        let handle: string | null = null;
        try {
          handle = sdk.restrictions.create({ tokenId: id, unselectable: true });
        } catch {
          // hidden or gone meanwhile
        }
        return () => {
          if (handle) sdk.restrictions.remove(handle);
        };
      });
    }),
    setDepth: notYet("tokens.local.setDepth"),
    attach: notYet("tokens.local.attach"),
    badge: api(["tokens.get()", "board.worldToScreen()", "#application-canvas (la capa va justo encima)"], (id, host) =>
      whenOpen((sdk) => addBadge(sdk, id, host)),
    ),
    hideWhenCondition: notYet("tokens.local.hideWhenCondition"),
  },
};
