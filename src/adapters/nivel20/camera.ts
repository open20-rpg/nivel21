/* Nivel20 adapter — camera. */
import type { VttAdapter } from "../../sdk/adapter.ts";
import { notYet } from "../../sdk/implementation.ts";

export const camera: VttAdapter["camera"] = {
  get: notYet("camera.get"),
  straighten: notYet("camera.straighten"),
  setRotationLock: notYet("camera.setRotationLock"),
  setPerspective: notYet("camera.setPerspective"),
  centerOn: notYet("camera.centerOn"),
};
