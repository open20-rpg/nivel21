// "Centrar cámara aquí" in the board's context menu (GM): the camera goes to
// the point clicked, the GM's and everyone else's.
import { defineFeature } from "../../../sdk/feature.ts";

export default defineFeature({
  id: "center-camera-here",
  settings: [
    {
      name: "center-camera-here",
      type: "boolean",
      label: "Centrar la cámara de todos",
      description: "*Centrar cámara aquí* en el menú del clic derecho: lleva la cámara de todos al punto tocado.",
      tab: "tablero",
      section: "Cámara",
      gmOnly: true,
      feature: true,
      default: true,
    },
  ],
  async start(api) {
    await api.ui.contextMenu.add(
      { id: "center", label: "Centrar cámara aquí", icon: "crosshair", showOn: "always", order: 40, gmOnly: true },
      ({ point }) => {
        if (point) void api.camera.centerOn(point.x, point.z, { everyone: true });
      },
    );
  },
});
