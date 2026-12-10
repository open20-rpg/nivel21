/* Nivel20 adapter — camera: the user's own view, through the extensions API. */
import type { VttAdapter } from "../../sdk/adapter.ts";
import { api, page } from "../../sdk/implementation.ts";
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

const stateOf = (c: ExtensionCamera): CameraState => ({
  yaw: normalized(c.yaw),
  orthoHeight: c.orthoHeight,
  pivot: { x: c.pivotPoint.x, z: c.pivotPoint.z },
  rotationLocked: locks > 0,
  perspective: !c.force2D,
  straight: Math.abs(normalized(c.yaw)) < STRAIGHT,
});

export const camera: VttAdapter["camera"] = {
  get: api(["camera.get()"], async () => stateOf((await extensions()).camera.get())),
  straighten: api(["camera.get()", "camera.move({ yaw })"], async () => {
    const sdk = await extensions();
    // The nearest north, so it turns the short way (Nivel20 tweens from its own yaw).
    const yaw = sdk.camera.get().yaw;
    sdk.camera.move({ yaw: yaw - normalized(yaw) });
    return true;
  }),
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
  setPerspective: api(["camera.move({ force2D })"], async (on) => {
    (await extensions()).camera.move({ force2D: !on });
    return true;
  }),
  onModeChange: page(["#tabletop-toolbar .btn-camera-3d[aria-pressed]: Nivel20 lo marca en 3D (también si cambia por la API)"], (fn) => {
    const toolbar = document.getElementById("tabletop-toolbar");
    if (!toolbar) return () => {};
    const read = () => toolbar.querySelector(".btn-camera-3d")?.getAttribute("aria-pressed");
    let last = read();
    const observer = new MutationObserver(() => {
      const now = read();
      if (now == null || now === last) return;
      last = now;
      fn({ perspective: now === "true" });
    });
    observer.observe(toolbar, { subtree: true, childList: true, attributes: true, attributeFilter: ["aria-pressed"] });
    return () => observer.disconnect();
  }),
  centerOn: api(["camera.get()", "camera.move({ pivotPoint })", "camera.share() (solo el GM)"], async (x, z, everyone) => {
    const sdk = await extensions();
    const now = sdk.camera.get();
    const view = { ...now, pivotPoint: { x, y: now.pivotPoint.y, z } };
    sdk.camera.move(view);
    if (!everyone) return true;
    if (!sdk.permissions().shareCamera) return false;
    // The others get the whole view (yaw, zoom…), as the GM sees it.
    sdk.camera.share({ view, target: "others" });
    return true;
  }),
};
