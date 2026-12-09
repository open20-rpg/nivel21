/* Nivel20 adapter — tokens. */
import type { VttAdapter } from "../../sdk/adapter.ts";
import { notYet } from "../../sdk/implementation.ts";

export const tokens: VttAdapter["tokens"] = {
  list: notYet("tokens.list"),
  get: notYet("tokens.get"),
  selection: notYet("tokens.selection"),
  onChange: notYet("tokens.onChange"),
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
