// The basic actions of the campaign's game system (Carrera, Esconderse…
// in D&D; Zancada, Paso… in Pathfinder 2) in a folder of their own, in the
// action bar's Acciones tab. Universal has none: no folder.
import { defineFeature } from "../../../sdk/feature.ts";
import type { BarItem } from "../../../sdk/types.ts";
import { ACTIONS_BY_SYSTEM } from "./data.ts";

export default defineFeature({
  id: "actions",
  pages: ["board", "characterSheet"],
  settings: [
    {
      name: "actions",
      type: "boolean",
      label: "Acciones estándar en la barra",
      description:
        "Una carpeta *Acciones* en la pestaña *Acciones* con las acciones comunes del sistema de juego (D&D 2024, D&D 5e, D&D 3.5, Pathfinder 2, El Resurgir del Dragón).",
      tab: "barra",
      section: "Contenido de la barra",
      feature: true,
      default: true,
    },
  ],
  async start(api) {
    const icon = (file: string) => api.assetUrl(`assets/actions/${file}`);
    const folder = (): BarItem[] => {
      const actions = ACTIONS_BY_SYSTEM[api.env().gameSystem ?? ""] ?? [];
      if (!actions.length) return [];
      return [
        {
          id: null,
          key: "o20-actions",
          name: "Acciones",
          label: null,
          icon: icon("acciones.png"),
          description: null,
          kind: "folder",
          section: "actions",
          items: actions.map(([name, file, description]) => ({
            id: null,
            key: null,
            name,
            label: null,
            icon: icon(file),
            description,
            kind: "none",
          })),
        },
      ];
    };
    await api.bar.provide({ id: "actions", order: 20, position: "end" }, (actor) => (actor?.type === "character" ? folder() : []));
  },
});
