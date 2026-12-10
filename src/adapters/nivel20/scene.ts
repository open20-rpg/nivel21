/* Nivel20 adapter — scene. */
import type { VttAdapter } from "../../sdk/adapter.ts";
import { notYet, page } from "../../sdk/implementation.ts";
import { createDecoration, createTexture, removeDecoration, removeTexture, updateDecoration, updateTexture } from "./decorations.ts";

// The decorations we proposed for Nivel20's extensions API, emulated on its PlayCanvas app (decorations.ts).
const USES = ["la app de PlayCanvas de Nivel20 (emulación de decorations 3D, nuestra propuesta para la API)"];

export const scene: VttAdapter["scene"] = {
  tokenDecal: notYet("scene.tokenDecal"),
  boardPicture: notYet("scene.boardPicture"),
  screenPicture: notYet("scene.screenPicture"),
  decorations: {
    create: page(USES, createDecoration),
    update: page(USES, updateDecoration),
    remove: page(USES, removeDecoration),
  },
  textures: {
    create: page(USES, createTexture),
    update: page(USES, updateTexture),
    remove: page(USES, removeTexture),
  },
};
