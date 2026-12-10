// "Vista 2D" / "Vista 3D" in the board's context menu: switches this user's
// camera between flat from above and perspective.
import { defineFeature } from "../../../sdk/feature.ts";

export default defineFeature({
  id: "camera-mode",
  settings: [
    {
      name: "camera-mode",
      type: "boolean",
      label: "Cambiar entre 2D y 3D",
      description: "*Vista 2D* o *Vista 3D* en el menú del clic derecho, para cambiar la cámara de modo.",
      tab: "tablero",
      section: "Cámara",
      feature: true,
      default: true,
    },
  ],
  async start(api) {
    // One option or the other: the mode the camera isn't in.
    for (const perspective of [false, true]) {
      await api.ui.contextMenu.add(
        {
          id: perspective ? "3d" : "2d",
          label: perspective ? "Vista 3D" : "Vista 2D",
          showOn: "always",
          icon: perspective ? "cube" : "square",
          order: 10,
          resolve: ({ camera }) => ({ visible: !!camera && camera.perspective !== perspective }),
        },
        () => void api.camera.setPerspective(perspective),
      );
    }
  },
});
