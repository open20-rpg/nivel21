/*
 * The configuration window: one tab per module (the features' `tab`) plus
 * the tabs features add while they run (settings.addTab). Each tab lists
 * its features' switches and their other settings; "Mi estilo" shows the
 * features' questions.
 */
import { h } from "./dom.ts";
import { iconSvg } from "./icons.ts";
import { richTextNodes } from "./richtext.ts";
import type { Settings } from "./settings.ts";
import type { Off, SettingSpec, SettingsTab } from "./types.ts";
import { openPanel } from "./ui.ts";

const CSS = `
.config { display: grid; grid-template-rows: auto 1fr; height: 100%; font: 13px var(--o20-font); color: var(--o20-fg); }
.o20-tabs { display: flex; gap: 4px; padding: 8px; border-bottom: 1px solid var(--o20-border); flex-wrap: wrap; }
.content { overflow: auto; padding: 12px; display: grid; gap: 10px; align-content: start; }
.card { border: 1px solid var(--o20-border); border-radius: var(--o20-radius); background: var(--o20-surface); }
.setting { display: grid; grid-template-columns: 1fr auto; align-items: center; gap: 4px 16px; padding: 10px 12px; }
.setting + .setting { border-top: 1px solid var(--o20-border); }
.setting .text { display: grid; gap: 2px; min-width: 0; }
.setting .name { font-weight: 600; }
.setting.feature .name { font-size: 14px; }
.setting .o20-muted { font-size: 12px; line-height: 1.4; }
.setting .o20-select { width: auto; min-width: 140px; }
.setting .o20-input { width: 160px; }
.options { border-top: 1px solid var(--o20-border); background: rgba(0, 0, 0, 0.12); border-radius: 0 0 var(--o20-radius) var(--o20-radius); }
.switch { appearance: none; position: relative; width: 34px; height: 20px; margin: 0; border-radius: 10px; cursor: pointer;
  background: var(--o20-border); transition: background 0.15s; }
.switch::after { content: ""; position: absolute; top: 3px; left: 3px; width: 14px; height: 14px; border-radius: 50%;
  background: #fff; transition: transform 0.15s; }
.switch:checked { background: var(--o20-accent); }
.switch:checked::after { transform: translateX(14px); }
.switch:focus-visible { outline: 2px solid var(--o20-accent); outline-offset: 2px; }
.question { display: grid; gap: 6px; padding: 10px 12px; }
.question > label { display: flex; align-items: center; gap: 8px; font-weight: 600; }
.choices { display: flex; gap: 6px; flex-wrap: wrap; }`;

interface CustomTab {
  owner: string;
  id: string;
  label: string;
  mount: (root: ShadowRoot) => unknown;
}

export class Config {
  private readonly custom: CustomTab[] = [];
  private redraw: (() => void) | null = null;

  constructor(
    private readonly settings: Settings,
    private readonly tabs: readonly SettingsTab[],
    private readonly isGM: () => boolean,
  ) {}

  addTab(owner: string, spec: { id: string; label: string }, mount: (root: ShadowRoot) => unknown): Off {
    const tab = { owner, id: `${owner}:${spec.id}`, label: String(spec.label).slice(0, 40), mount };
    this.custom.push(tab);
    this.redraw?.();
    return () => {
      this.custom.splice(this.custom.indexOf(tab), 1);
      this.redraw?.();
    };
  }

  open(): void {
    const panel = openPanel({ id: "nivel21:config", title: "Nivel21", icon: "settings", width: 520, height: 560 });
    if (!panel.created) return;
    const style = new CSSStyleSheet();
    style.replaceSync(CSS);
    panel.root.adoptedStyleSheets = [...panel.root.adoptedStyleSheets, style];
    let current = "";
    const draw = () => {
      const tabs = this.visibleTabs();
      if (!tabs.some((t) => t.id === current)) current = tabs[0]?.id ?? "";
      const content = h("div", { class: "content" });
      const custom = this.custom.find((t) => t.id === current);
      if (!tabs.length) content.append(h("p", { class: "o20-muted" }, "Todavía no hay funciones para configurar."));
      else if (custom) {
        const host = h("div");
        content.append(host);
        custom.mount(host.attachShadow({ mode: "open" }));
      } else if (current === "estilo") content.append(...this.questions());
      else content.append(...this.tabContent(current));
      panel.root.replaceChildren(
        h(
          "div",
          { class: "config" },
          h(
            "div",
            { class: "o20-tabs", hidden: !tabs.length },
            tabs.map((t) =>
              h("button", { class: `o20-tab${t.id === current ? " active" : ""}`, onClick: () => ((current = t.id), draw()) }, t.label),
            ),
          ),
          content,
        ),
      );
    };
    this.redraw = draw;
    panel.onClosed(() => (this.redraw = null));
    draw();
  }

  /** Only tabs with something in them: modules with settings, "Mi estilo" with questions, the features' own. */
  private visibleTabs(): SettingsTab[] {
    const tabOf = (spec: SettingSpec) => (this.tabs.some((t) => t.id === spec.tab) ? spec.tab : "general");
    const used = new Set([...this.settings.specs.values()].filter((s) => this.visible(s)).map(tabOf));
    return [
      ...this.tabs.filter((t) => used.has(t.id)),
      ...(used.has("general") ? [{ id: "general", label: "General" }] : []),
      ...(this.questionList().length ? [{ id: "estilo", label: "Mi estilo" }] : []),
      ...this.custom.map((t) => ({ id: t.id, label: t.label })),
    ];
  }

  private questionList() {
    return this.settings.questions.filter(({ question }) => !question.gmOnly || this.isGM());
  }

  private visible(spec: SettingSpec) {
    return !spec.gmOnly || this.isGM();
  }

  /** A card per feature: its switch, and under it (while it's on) its options; settings of no feature, a card each. */
  private tabContent(tab: string): HTMLElement[] {
    const tabOf = (spec: SettingSpec) => (this.tabs.some((t) => t.id === spec.tab) ? spec.tab : "general");
    const specs = [...this.settings.specs.values()].filter((s) => tabOf(s) === tab && this.visible(s));
    const owned = (spec: SettingSpec) => !!spec.requires && specs.some((s) => s.name === spec.requires && s.feature);
    return specs
      .filter((spec) => !owned(spec))
      .map((spec) => {
        const options = specs.filter((s) => s.requires === spec.name && spec.feature);
        const on = this.settings.get(spec.name) === true;
        return h(
          "div",
          { class: "card" },
          this.row(spec),
          options.length && on
            ? h(
                "div",
                { class: "options" },
                options.map((o) => this.row(o)),
              )
            : null,
        );
      });
  }

  private row(spec: SettingSpec): HTMLElement {
    const value = this.settings.get(spec.name);
    const set = (v: unknown) => void this.settings.set(spec.name, v).then(() => this.redraw?.());
    let control: HTMLElement;
    if (spec.type === "boolean")
      control = h("input", {
        type: "checkbox",
        class: "switch",
        role: "switch",
        "aria-label": spec.label,
        checked: value === true,
        onChange: (e: Event) => set((e.target as HTMLInputElement).checked),
      });
    else if (spec.type === "select")
      control = h(
        "select",
        { class: "o20-select", "aria-label": spec.label, onChange: (e: Event) => set((e.target as HTMLSelectElement).value) },
        spec.options.map((o) => h("option", { value: o.value, selected: o.value === value }, o.label)),
      );
    else
      control = h("input", {
        class: "o20-input",
        "aria-label": spec.label,
        type: spec.type === "number" ? "number" : spec.type === "color" ? "color" : "text",
        value: String(value ?? ""),
        onChange: (e: Event) => set((e.target as HTMLInputElement).value),
      });
    return h(
      "div",
      { class: `setting${spec.feature ? " feature" : ""}` },
      h(
        "div",
        { class: "text" },
        h("span", { class: "name" }, spec.label),
        spec.description ? h("div", { class: "o20-muted" }, richTextNodes(spec.description)) : null,
      ),
      control,
    );
  }

  private questions(): HTMLElement[] {
    return this.questionList().map(({ question }) =>
      h(
        "div",
        { class: "card question" },
        h("label", null, question.icon ? iconSvg(question.icon) : null, question.title),
        question.description ? h("div", { class: "o20-muted" }, richTextNodes(question.description)) : null,
        h(
          "div",
          { class: "choices" },
          (question.choices ?? []).map((choice) =>
            h(
              "button",
              {
                class: "o20-btn",
                title: choice.description ?? "",
                onClick: async () => {
                  for (const [name, value] of Object.entries(choice.values)) await this.settings.set(name, value);
                  this.redraw?.();
                },
              },
              choice.label,
            ),
          ),
        ),
        (question.settings ?? []).flatMap((name) => {
          const spec = this.settings.specs.get(name);
          return spec ? [this.row(spec)] : [];
        }),
      ),
    );
  }
}
