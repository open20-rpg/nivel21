// "Bloquear rotación 2D" in the Nivel21 menu: an on/off item, like Nivel20's
// "Modo oscuro" (on unless the user turned it off). While it's on and the
// camera is in 2D, dragging (mouse or touch) doesn't turn it, and entering
// 2D straightens it; moving and zooming still work, and 3D turns freely.
// Remembered in this browser.
import { defineFeature } from "../../../sdk/feature.ts";

export default defineFeature({
  id: "camera-lock",
  settings: [
    {
      name: "camera-lock",
      type: "boolean",
      label: "Bloquear rotación 2D",
      description:
        "*Bloquear rotación 2D* en el menú de Nivel21: mientras está activo, en 2D la cámara queda derecha y no gira al arrastrar.",
      tab: "tablero",
      section: "Cámara",
      feature: true,
      default: true,
    },
  ],
  async start(api) {
    let enabled = (await api.storage.get<boolean>("locked2d")) !== false;
    let flat = false;
    let locked = false;

    // Locked while on and in 2D; straight when it starts being so.
    const update = async (entered: boolean) => {
      const lock = enabled && flat;
      if (lock && entered) void api.camera.straighten();
      if (lock !== locked) await api.camera.setRotationLock((locked = lock));
    };

    await api.ui.menu.add({ id: "lock", title: "Bloquear rotación 2D", icon: "lock", order: 30, toggle: true, active: enabled }, () => {
      enabled = !enabled;
      void api.storage.set("locked2d", enabled);
      api.ui.menu.setActive("lock", enabled);
      void update(true);
    });

    const camera = await api.camera.get();
    flat = !!camera && !camera.perspective;
    await update(true);
    api.camera.onModeChange(({ perspective }) => {
      flat = !perspective;
      void update(flat);
    });
  },
});
