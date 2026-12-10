/* Nivel20 adapter — board. */
import type { VttAdapter } from "../../sdk/adapter.ts";
import { local, notYet } from "../../sdk/implementation.ts";

export const board: VttAdapter["board"] = {
  view: notYet("board.view"),
  mapCorners: notYet("board.mapCorners"),
  onFrame: notYet("board.onFrame"),
  loadImage: local(async (url) => {
    const response = await fetch(new URL(url, location.href), { credentials: "same-origin" });
    if (!response.ok) throw new Error(`no se pudo cargar ${url}`);
    return createImageBitmap(await response.blob());
  }),
  setTool: notYet("board.setTool"),
  onPointer: notYet("board.onPointer"),
  pointer: notYet("board.pointer"),
};
