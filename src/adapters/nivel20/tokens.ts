/* Nivel20 adapter — tokens. */
import type { VttAdapter } from "../../sdk/adapter.ts";
import { api, notYet } from "../../sdk/implementation.ts";
import type { TokenChange, TokenInfo } from "../../sdk/types.ts";
import { extensions, type ExtensionToken } from "./extensions.ts";

const infoOf = (t: ExtensionToken): TokenInfo => ({
  id: t.id,
  name: t.name,
  position: { x: t.position.x, z: t.position.z },
  size: { x: Math.abs(t.scale.x) || 1, z: Math.abs(t.scale.z) || 1 },
  image: null,
  canMove: false,
  hidden: t.visibility !== "visible",
  nameHidden: false,
  description: "",
  meta: {},
  border: { shape: "round", color: null },
});

export const tokens: VttAdapter["tokens"] = {
  list: api(["tokens.list()"], async () => (await extensions()).tokens.list().map(infoOf)),
  get: api(["tokens.list()"], async (id) => {
    const token = (await extensions()).tokens.list().find((t) => t.id === id);
    return token ? infoOf(token) : null;
  }),
  selection: notYet("tokens.selection"),
  onChange: api(["evento tokens.changed"], (fn) => {
    let off: (() => void) | null = null;
    let stopped = false;
    void extensions().then((sdk) => {
      if (stopped) return;
      // Snapshots: what came, went or changed since the last one.
      let last = new Map(sdk.tokens.list().map((t) => [t.id, JSON.stringify(t)]));
      off = sdk.on<{ tokens: ExtensionToken[] }>("tokens.changed", ({ tokens: now }) => {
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
    });
    return () => {
      stopped = true;
      off?.();
    };
  }),
  onSelection: notYet("tokens.onSelection"),
  onClick: notYet("tokens.onClick"),
  onDrag: notYet("tokens.onDrag"),
  moveAlongPath: notYet("tokens.moveAlongPath"),
  action: notYet("tokens.action"),
  setDragOptions: notYet("tokens.setDragOptions"),
  meta: {
    get: notYet("tokens.meta.get"),
    set: notYet("tokens.meta.set"),
    remove: notYet("tokens.meta.remove"),
  },
  local: {
    setVisibility: notYet("tokens.local.setVisibility"),
    setSelectable: notYet("tokens.local.setSelectable"),
    setDepth: notYet("tokens.local.setDepth"),
    attach: notYet("tokens.local.attach"),
    hideWhenCondition: notYet("tokens.local.hideWhenCondition"),
  },
};
