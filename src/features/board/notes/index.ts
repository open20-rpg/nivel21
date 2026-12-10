// "Notas" in the Nivel21 menu: a panel with the user's own notes (rich text),
// kept in this browser. Nobody else sees them.
import { defineFeature } from "../../../sdk/feature.ts";

/** Where the old Nivel21 kept them (Nivel20's localStorage): brought over once. */
const LEGACY_KEY = "n21.notes";
const SAVE_DELAY = 400;

export default defineFeature({
  id: "notes",
  settings: [
    {
      name: "notes",
      type: "boolean",
      label: "Notas",
      description: "*Notas* en el menú de Nivel21: un panel para tus notas, guardadas en este navegador.",
      tab: "tablero",
      section: "Paneles",
      feature: true,
      default: true,
    },
  ],
  async start(api) {
    if ((await api.storage.get<string>("text")) === null) {
      const legacy = localStorage.getItem(LEGACY_KEY);
      if (legacy) await api.storage.set("text", legacy);
    }

    await api.ui.menu.add({ id: "open", title: "Notas", icon: "notes", order: 20 }, async () => {
      const panel = await api.ui.panel.open({ id: "notes", title: "Notas", icon: "notes", width: 380, height: 360 });
      if (!panel.created) return;
      // The editor fills the panel.
      const box = api.ui.h("div", {
        style: { padding: "8px", height: "100%", boxSizing: "border-box", display: "flex", flexDirection: "column" },
      });
      panel.root.append(box);
      let timer: number | null = null;
      const editor = api.ui.richTextEditor(box, {
        value: (await api.storage.get<string>("text")) ?? "",
        label: "Notas",
        placeholder: "Escribe tus notas…",
        onChange: (text) => {
          if (timer !== null) clearTimeout(timer);
          timer = window.setTimeout(() => void api.storage.set("text", text), SAVE_DELAY);
        },
      });
      panel.onClosed(() => {
        if (timer !== null) clearTimeout(timer);
        void api.storage.set("text", editor.value());
      });
      editor.focus();
    });
  },
});
