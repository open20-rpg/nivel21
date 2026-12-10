/* Nivel20 adapter — camera: the user's own view, through the extensions API. */
import type { VttAdapter } from "../../sdk/adapter.ts";
import { api, notYet, page } from "../../sdk/implementation.ts";
import type { CameraState } from "../../sdk/types.ts";
import { extensions, type ExtensionCamera } from "./extensions.ts";

/** Nivel20 keeps the yaw as it turns (361.6 after a whole turn and a bit): in (-180, 180]. */
const normalized = (yaw: number) => {
  const turn = (((yaw % 360) + 360) % 360) as number;
  return turn > 180 ? turn - 360 : turn;
};

/** The rotation locks held (the camera turns again when none is). */
let locks = 0;

/** Less than this off north counts as straight (degrees). */
const STRAIGHT = 0.5;

/** How long straightening takes (ms). */
const STRAIGHTEN_MS = 350;

/**
 * Nivel20's camera keeps every turn in its yaw (-1440 after four) and tweens
 * a move from there to the API's normalized yaw: straightening could spin the
 * camera several times. Without animation (as when the user prefers reduced
 * motion) it goes to the nearest equivalent angle instead, so we animate it
 * ourselves, in steps that each take no time.
 */
function instantly(move: () => void) {
  const matchMedia = window.matchMedia;
  window.matchMedia = (query: string) =>
    query.replace(/\s+/g, " ") === "(prefers-reduced-motion: reduce)"
      ? ({ matches: true, media: query } as MediaQueryList)
      : matchMedia.call(window, query);
  try {
    move();
  } finally {
    window.matchMedia = matchMedia;
  }
}

/** The straightening running (a new one stops it). */
let straightening = 0;

const stateOf = (c: ExtensionCamera): CameraState => ({
  yaw: normalized(c.yaw),
  orthoHeight: c.orthoHeight,
  pivot: { x: c.pivotPoint.x, z: c.pivotPoint.z },
  rotationLocked: locks > 0,
  straight: Math.abs(normalized(c.yaw)) < STRAIGHT,
});

export const camera: VttAdapter["camera"] = {
  get: api(["camera.get()"], async () => stateOf((await extensions()).camera.get())),
  straighten: page(
    [
      "camera.get()",
      "camera.move({ yaw }) en pasos sin animación",
      "matchMedia('(prefers-reduced-motion: reduce)') durante cada paso: así Nivel20 no anima desde su yaw acumulado",
    ],
    async () => {
      const sdk = await extensions();
      const from = normalized(sdk.camera.get().yaw);
      if (Math.abs(from) < STRAIGHT) return true;
      const run = ++straightening;
      const start = performance.now();
      for (;;) {
        await new Promise((resolve) => requestAnimationFrame(resolve));
        if (run !== straightening) return true;
        const t = Math.min(1, (performance.now() - start) / STRAIGHTEN_MS);
        const eased = 1 - (1 - t) ** 3;
        try {
          instantly(() => sdk.camera.move({ yaw: from * (1 - eased) }));
        } catch {
          // Over the API's allowance of moves: skip the step (the last one lands it).
        }
        if (t >= 1) return true;
      }
    },
  ),
  lockRotation: api(["camera.lockRotation()", "release()"], () => {
    let lock: { release(): void } | null = null;
    let released = false;
    locks++;
    void extensions().then((sdk) => {
      if (!released) lock = sdk.camera.lockRotation();
    });
    return () => {
      if (released) return;
      released = true;
      locks--;
      lock?.release();
    };
  }),
  setPerspective: notYet("camera.setPerspective"),
  centerOn: api(["camera.get()", "camera.move({ pivotPoint })", "camera.share() (solo el GM)"], async (x, z, everyone) => {
    const sdk = await extensions();
    const now = sdk.camera.get();
    const pivotPoint = { x, y: now.pivotPoint.y, z };
    // Only the pivot: with the yaw too, Nivel20 would tween from its accumulated one (several turns).
    sdk.camera.move({ pivotPoint });
    if (!everyone) return true;
    if (!sdk.permissions().shareCamera) return false;
    // The others get the whole view (yaw, zoom…), as the GM sees it.
    sdk.camera.share({ view: { ...now, yaw: normalized(now.yaw), pivotPoint }, target: "others" });
    return true;
  }),
};
