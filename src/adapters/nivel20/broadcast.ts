/* Nivel20 adapter — broadcast. */
import type { VttAdapter } from "../../sdk/adapter.ts";
import { notYet } from "../../sdk/implementation.ts";

export const broadcast: VttAdapter["broadcast"] = {
  send: notYet("broadcast.send"),
  onMessage: notYet("broadcast.onMessage"),
};
