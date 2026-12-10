/*
 * Nivel20 adapter — measure.
 *
 * Nivel20 uses: the extensions API's measurements.config(), the scene's
 * settings from its map ("Tamaño de la rejilla": a cell's size and unit,
 * blank to measure in cells) and its grid (a cell's side in board units).
 */
import type { VttAdapter } from "../../sdk/adapter.ts";
import { api, notYet } from "../../sdk/implementation.ts";
import { extensions } from "./extensions.ts";

export const measure: VttAdapter["measure"] = {
  scene: api(["measurements.config()"], async () => {
    const config = (await extensions()).measurements.config();
    const units = config.units?.trim() || null;
    const scale = Number(config.unitScale);
    const basis = config.grid?.basisU;
    const cell = basis ? Math.hypot(basis.x, basis.z) : 1;
    return {
      units,
      unitScale: units && scale > 0 ? scale : 1,
      cellSize: cell > 0 ? cell : 1,
      distanceMode: config.distanceMode ?? null,
    };
  }),
  distance: notYet("measure.distance"),
  list: notYet("measure.list"),
  remove: notYet("measure.remove"),
  keep: notYet("measure.keep"),
  isActive: notYet("measure.isActive"),
  onMode: notYet("measure.onMode"),
};
