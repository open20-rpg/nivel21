/* Nivel20 adapter — overlay. */
import type { VttAdapter } from "../../sdk/adapter.ts";
import { notYet } from "../../sdk/implementation.ts";

export const overlay: VttAdapter["overlay"] = {
  draw: notYet("overlay.draw"),
  clear: notYet("overlay.clear"),
};
