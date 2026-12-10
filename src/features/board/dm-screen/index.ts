// "Pantalla de DM" in the Nivel21 menu (GM): reference cards (CD, cobertura,
// CA de objetos…) in a panel, to add, edit, delete and reorder by dragging.
// Kept in the GM's browser; it starts with D&D's (defaults.ts).
import { defineFeature } from "../../../sdk/feature.ts";
import { DEFAULT_CARDS, type Card } from "./defaults.ts";

/** Where the old Nivel21 kept them (Nivel20's localStorage): brought over once. */
const LEGACY_KEY = "n21.dm-screen.cards";
const NEW = "__new__";

const CSS = `
.screen { display: flex; flex-direction: column; gap: 8px; height: 100%; padding: 8px; box-sizing: border-box; }
.grid { flex: 1; overflow-y: auto; display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 10px; align-items: start; align-content: start; }
.card { margin: 0; padding: 8px 10px; border: 1px solid var(--o20-border); border-radius: 8px;
  background: var(--o20-surface); position: relative; }
.card[draggable="true"] { cursor: grab; }
.card.dragging { opacity: 0.4; }
.card.before { box-shadow: inset 3px 0 0 var(--o20-accent); }
.card.after { box-shadow: inset -3px 0 0 var(--o20-accent); }
.title { font-weight: 700; margin: 0 52px 6px 0; }
.actions { position: absolute; top: 6px; right: 6px; display: flex; gap: 2px; opacity: 0.4; }
.card:hover .actions { opacity: 1; }
.icon-btn { border: 0; background: transparent; color: inherit; cursor: pointer; padding: 3px; border-radius: 4px; display: flex; }
.icon-btn:hover { background: var(--o20-surface-2); }
.body { line-height: 1.4; overflow-wrap: anywhere; }
.body ul { margin: 2px 0; padding-left: 18px; }
.edit input { width: 100%; box-sizing: border-box; margin-bottom: 6px; }
`;

const valid = (value: unknown): value is Card[] =>
  Array.isArray(value) && value.every((c) => c && typeof c === "object" && typeof c.id === "string");

export default defineFeature({
  id: "dm-screen",
  settings: [
    {
      name: "dm-screen",
      type: "boolean",
      label: "Pantalla de DM",
      description: "*Pantalla de DM* en el menú de Nivel21: tarjetas de consulta (CD, cobertura, CA de objetos…) que puedes editar.",
      tab: "tablero",
      section: "Paneles",
      gmOnly: true,
      feature: true,
      default: true,
    },
  ],
  async start(api) {
    await api.tokens.list(); // (after it, the board has said who the user is)
    if (!api.env().me.isGM) return;

    const load = async (): Promise<Card[]> => {
      const stored = await api.storage.get<Card[]>("cards");
      if (valid(stored)) return stored;
      let legacy: unknown = null;
      try {
        legacy = JSON.parse(localStorage.getItem(LEGACY_KEY) ?? "null");
      } catch {
        // not JSON: start over
      }
      const first = valid(legacy) ? legacy : DEFAULT_CARDS.map((c) => ({ ...c }));
      await api.storage.set("cards", first);
      return first;
    };
    const save = (cards: Card[]) => api.storage.set("cards", cards);
    const { h } = api.ui;

    await api.ui.menu.add({ id: "open", title: "Pantalla de DM", icon: "book-open", order: 21 }, async () => {
      const panel = await api.ui.panel.open({ id: "screen", title: "Pantalla de DM", icon: "book-open", width: 980, height: 620 });
      if (!panel.created) return;
      let cards = await load();
      let editing: string | null = null;
      let editor: ReturnType<typeof api.ui.markdownEditor> | null = null;
      let dragged: string | null = null;

      const grid = h("div", { class: "grid" });
      const toolbar = h(
        "div",
        { class: "o20-row" },
        h("button", { class: "o20-btn primary", onClick: () => ((editing = NEW), render()) }, "Agregar tarjeta"),
        h("div", { class: "o20-grow" }),
        h(
          "button",
          {
            class: "o20-btn",
            onClick: async () => {
              const ok = await api.ui.confirm("¿Restaurar las tarjetas predeterminadas? Se pierden los cambios y las tarjetas propias.");
              if (!ok) return;
              cards = DEFAULT_CARDS.map((c) => ({ ...c }));
              editing = null;
              await save(cards);
              render();
            },
          },
          "Restaurar predeterminadas",
        ),
      );
      panel.root.append(h("style", null, CSS), h("div", { class: "screen" }, toolbar, grid));

      const editForm = (card: Card) => {
        const title = h("input", { class: "o20-input", type: "text", placeholder: "Título", value: card.title });
        const box = h("div");
        const form = h(
          "div",
          { class: "card edit" },
          title,
          box,
          h(
            "div",
            { class: "o20-row", style: { marginTop: "6px" } },
            h(
              "button",
              {
                class: "o20-btn primary",
                onClick: async () => {
                  const next = { title: title.value.trim(), content: editor?.value() ?? "" };
                  if (next.title || next.content.trim()) {
                    const named = { ...next, title: next.title || "Sin título" };
                    if (card.id === NEW) cards.push({ id: crypto.randomUUID(), ...named });
                    else cards = cards.map((c) => (c.id === card.id ? { ...c, ...named } : c));
                    await save(cards);
                  }
                  editing = null;
                  render();
                },
              },
              "Guardar",
            ),
            h("button", { class: "o20-btn", onClick: () => ((editing = null), render()) }, "Cancelar"),
          ),
        );
        editor = api.ui.markdownEditor(box, { value: card.content, label: "Contenido" });
        queueMicrotask(() => title.focus());
        return form;
      };

      const readCard = (card: Card) => {
        const el = h(
          "div",
          {
            class: "card",
            draggable: "true",
            dataset: { id: card.id },
            onDragstart: (e: Event) => {
              dragged = card.id;
              el.classList.add("dragging");
              (e as DragEvent).dataTransfer?.setData("text/plain", card.id);
            },
            onDragend: () => {
              dragged = null;
              for (const c of grid.querySelectorAll(".card")) c.classList.remove("dragging", "before", "after");
            },
            onDragover: (e: Event) => {
              if (!dragged || dragged === card.id) return;
              e.preventDefault();
              const after = (e as DragEvent).clientX > el.getBoundingClientRect().left + el.offsetWidth / 2;
              el.classList.toggle("after", after);
              el.classList.toggle("before", !after);
            },
            onDragleave: () => el.classList.remove("before", "after"),
            onDrop: async (e: Event) => {
              e.preventDefault();
              const from = dragged;
              if (!from || from === card.id) return;
              const after = el.classList.contains("after");
              const moved = cards.find((c) => c.id === from);
              if (!moved) return;
              cards = cards.filter((c) => c.id !== from);
              const at = cards.findIndex((c) => c.id === card.id);
              cards.splice(after ? at + 1 : at, 0, moved);
              await save(cards);
              render();
            },
          },
          h(
            "div",
            { class: "actions" },
            h("button", { class: "icon-btn", title: "Editar", onClick: () => ((editing = card.id), render()) }, api.ui.icon("edit-2", 14)),
            h(
              "button",
              {
                class: "icon-btn",
                title: "Borrar",
                onClick: async () => {
                  if (!(await api.ui.confirm(`¿Borrar «${card.title || "esta tarjeta"}»?`))) return;
                  cards = cards.filter((c) => c.id !== card.id);
                  await save(cards);
                  render();
                },
              },
              api.ui.icon("trash-2", 14),
            ),
          ),
          h("div", { class: "title" }, card.title),
          h("div", { class: "body" }, api.ui.richText(card.content)),
        );
        return el;
      };

      const render = () => {
        editor?.destroy();
        editor = null;
        const shown = cards.map((card) => (card.id === editing ? editForm(card) : readCard(card)));
        if (editing === NEW) shown.push(editForm({ id: NEW, title: "", content: "" }));
        grid.replaceChildren(...shown);
        if (!cards.length && editing !== NEW)
          grid.append(h("p", { class: "o20-muted" }, "No hay tarjetas. Agrega una o restaura las predeterminadas."));
      };
      render();
    });
  },
});
