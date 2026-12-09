/* Nivel20 adapter — dice. */
import type { VttAdapter } from "../../sdk/adapter.ts";
import { notYet } from "../../sdk/implementation.ts";

export const dice: VttAdapter["dice"] = {
  roll: notYet("dice.roll"),
  setIntercept: notYet("dice.setIntercept"),
  setVisibility: notYet("dice.setVisibility"),
  onResult: notYet("dice.onResult"),
  buttons: {
    onHover: notYet("dice.buttons.onHover"),
    highlight: notYet("dice.buttons.highlight"),
  },
};
