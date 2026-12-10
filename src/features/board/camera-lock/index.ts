// "Bloquear rotación de cámara" in the Nivel21 menu: an on/off item, like
// Nivel20's "Modo oscuro". While it's on, dragging (mouse or touch) doesn't
// turn this user's camera; moving and zooming still work. Remembered in
// this browser.
import { defineFeature } from "../../../sdk/feature.ts";

export default defineFeature({
  id: "camera-lock",
  settings: [
    {
      name: "camera-lock",
      type: "boolean",
      label: "Bloquear rotación de cámara",
      description: "*Bloquear rotación de cámara* en el menú de Nivel21: mientras está activo, la cámara no gira al arrastrar.",
      tab: "tablero",
      section: "Cámara",
      feature: true,
      default: true,
    },
  ],
  async start(api) {
    let locked = (await api.storage.get<boolean>("locked")) === true;
    const apply = async () => {
      await api.camera.setRotationLock(locked);
      api.ui.menu.setActive("lock", locked);
    };
    await api.ui.menu.add({ id: "lock", title: "Bloquear rotación", icon: "lock", order: 30, toggle: true, active: locked }, () => {
      locked = !locked;
      void api.storage.set("locked", locked);
      void apply();
    });
    await apply();
  },
});
