// "Enderezar cámara" in the board's context menu: turns the camera back to
// north. Only while it's turned.
import { defineFeature } from "../../../sdk/feature.ts";

export default defineFeature({
  id: "straighten-camera",
  settings: [
    {
      name: "straighten-camera",
      type: "boolean",
      label: "Enderezar la cámara",
      description: "*Enderezar cámara* en el menú del clic derecho, mientras la cámara está girada.",
      tab: "tablero",
      section: "Cámara",
      feature: true,
      default: true,
    },
  ],
  async start(api) {
    await api.ui.contextMenu.add(
      {
        id: "straighten",
        label: "Enderezar cámara",
        icon: "rotate-ccw",
        showOn: "always",
        order: 41,
        resolve: ({ camera }) => ({ visible: !!camera && !camera.straight }),
      },
      () => void api.camera.straighten(),
    );
  },
});
