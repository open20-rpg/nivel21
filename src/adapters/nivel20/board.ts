/* Nivel20 adapter — board. */
import type { VttAdapter } from "../../sdk/adapter.ts";
import { notYet } from "../../sdk/implementation.ts";

export const board: VttAdapter["board"] = {
  view: notYet("board.view"),
  mapCorners: notYet("board.mapCorners"),
  onFrame: notYet("board.onFrame"),
  loadImage: notYet("board.loadImage"),
  setTool: notYet("board.setTool"),
  onPointer: notYet("board.onPointer"),
  pointer: notYet("board.pointer"),
};
