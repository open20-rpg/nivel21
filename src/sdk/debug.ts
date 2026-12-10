/*
 * The debug panel: the trace (trace.ts) live — features ↔ SDK ↔ adapter ↔
 * VTT —, how many calls of each kind, the VTT's own tamper checks (the
 * adapter's integrity report), how each adapter method is implemented
 * (implementation.ts: what could move to the VTT's extensions API) and the
 * state of the features.
 *
 * Hidden unless debug mode is on: O20.debug() in the console turns it on
 * (and the "Nivel21" menu shows it), O20.debug(false) off. Opening
 * it turns recording on (remembered in this browser until it's turned off
 * here). While it's closed nothing renders; open, it renders at most once
 * per frame, and the integrity tab checks again every 3 s.
 */
import type { IntegrityReport } from "./adapter.ts";
import { h } from "./dom.ts";
import type { Implementation, Kind } from "./implementation.ts";
import { isNoisy, tracer, type Entry, type Layer } from "./trace.ts";
import type { Panel } from "./types.ts";
import { openPanel } from "./ui.ts";

export interface Diagnostics {
  vtt: string;
  page: string;
  version: string;
  features: { id: string; state: string; reason: string | null }[];
  missingMethods: string[];
  errors: { at: number; where: string; message: string }[];
  integrity: IntegrityReport | null;
  /** Every adapter method and how it's implemented. */
  adapter: { method: string; implementation: Implementation | null }[];
}

const KINDS: Record<Kind, { label: string; help: string; class: string }> = {
  api: { label: "API de extensiones", help: "solo la API de extensiones de la mesa", class: "ok" },
  page: { label: "Página", help: "el DOM y los globales de la página, sin parches", class: "warn" },
  patch: { label: "Parche", help: "envuelve una función de la mesa", class: "err" },
  local: { label: "Propio", help: "no toca la mesa", class: "muted" },
  pending: { label: "Sin implementar", help: "lanza NotImplementedError", class: "muted" },
};

const LAYERS: Record<Layer, string> = {
  feature: "feature → SDK",
  adapter: "SDK → adapter",
  event: "adapter → SDK",
  vtt: "adapter → mesa",
  error: "error",
};

const SIGNAL_HELP: Record<string, string> = {
  "intrinsic-modified": "Una función nativa que la mesa protege fue reemplazada.",
  "intrinsic-lock-failed": "Una función nativa que la mesa bloquea quedó modificable.",
  "transport-modified": "WebSocket fue reemplazado o envuelto.",
  "prototype-accessor": "Hay un getter/setter en Object.prototype con un nombre que la mesa vigila.",
};

const CSS = `
.debug { display: grid; grid-template-rows: auto auto 1fr; height: 100%; font: 12px/1.4 var(--o20-font); color: var(--o20-fg); }
.tabs, .bar { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; padding: 6px 10px; border-bottom: 1px solid var(--o20-border); }
.tabs .sum { margin-left: auto; color: var(--o20-muted); }
button, select, input { font: inherit; color: inherit; background: var(--o20-surface); border: 1px solid var(--o20-border); border-radius: 4px; padding: 2px 8px; }
button { cursor: pointer; } button.on { background: var(--o20-accent); color: var(--o20-accent-fg); border-color: transparent; }
input[type=search] { flex: 1; min-width: 120px; }
label { display: inline-flex; gap: 4px; align-items: center; }
.body { overflow: auto; }
table { width: 100%; border-collapse: collapse; }
td, th { padding: 2px 6px; border-bottom: 1px solid var(--o20-surface); vertical-align: top; text-align: left; }
th { position: sticky; top: 0; background: var(--o20-bg); color: var(--o20-muted); }
tr.row { cursor: pointer; } tr.row:hover { background: var(--o20-surface); }
.mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11px; }
.muted { color: var(--o20-muted); } .err { color: var(--o20-danger); } .ok { color: var(--o20-success); } .warn { color: var(--o20-warning); }
.chip { display: inline-block; padding: 0 6px; border-radius: 9px; font-size: 10px; white-space: nowrap; background: var(--o20-surface-2); }
.cut { max-width: 320px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.detail { white-space: pre-wrap; word-break: break-all; background: var(--o20-surface); padding: 6px 8px; }
.section { padding: 10px 12px; } h3 { margin: 10px 0 4px; font-size: 13px; }
.status { font-size: 15px; font-weight: 700; }
.areas { display: flex; flex-wrap: wrap; gap: 6px; padding: 10px 12px 0; }
.area { padding: 4px 10px; border-radius: 6px; background: var(--o20-surface); } .area b { font-size: 14px; }
ul { margin: 4px 0; padding-left: 18px; }`;

type Tab = "log" | "counters" | "adapter" | "integrity" | "state";

const time = (t: number) => {
  const d = new Date(t);
  return `${d.toLocaleTimeString("es", { hour12: false })}.${String(d.getMilliseconds()).padStart(3, "0")}`;
};

function copyButton(label: string, text: () => string): HTMLButtonElement {
  const button = h("button", null, label);
  button.addEventListener("click", () => {
    void navigator.clipboard?.writeText(text());
    button.textContent = "¡Copiado!";
    setTimeout(() => (button.textContent = label), 1200);
  });
  return button;
}

/** For whoever maintains the VTT's extensions API: what the adapter does without it, and with what. */
function apiReport(list: Diagnostics["adapter"]): string {
  const of = (kind: Kind) => list.filter((m) => m.implementation?.kind === kind);
  const lines = (kind: Kind) => of(kind).map((m) => `- \`${m.method}\`: ${m.implementation!.uses.join("; ") || "—"}`);
  return [
    "# Nivel21: lo que el adapter hace sin la API de extensiones",
    "",
    `Métodos: ${list.length} · API de extensiones: ${of("api").length} · página: ${of("page").length} · parches: ${of("patch").length} · sin implementar: ${of("pending").length}`,
    "",
    "## Parches (envuelven funciones de Nivel20)",
    ...(lines("patch").length ? lines("patch") : ["Ninguno."]),
    "",
    "## Página (DOM y globales de Nivel20)",
    ...(lines("page").length ? lines("page") : ["Ninguno."]),
  ].join("\n");
}

/** enabled(): debug mode is on (the shortcut does nothing otherwise). */
export function createDebugPanel(diagnostics: () => Promise<Diagnostics>, enabled: () => boolean) {
  let panel: Panel | null = null;
  let tab: Tab = "log";
  let frame: number | null = null;
  let timer: ReturnType<typeof setInterval> | null = null;
  const expanded = new Set<number>();
  const filter = { layer: "", source: "", search: "", hideNoisy: true, kind: "" };
  let lastAdapter: Diagnostics["adapter"] = [];
  const toolbar = h("div", { class: "bar" });
  const body = h("div", { class: "body" });
  const summary = h("span", { class: "sum" });
  const tabs = h("div", { class: "tabs" });

  const schedule = () => {
    if (panel && frame === null) frame = requestAnimationFrame(() => void render());
  };

  const visible = (): Entry[] => {
    const search = filter.search.toLowerCase();
    return tracer.entries.filter(
      (e) =>
        (!filter.layer || e.layer === filter.layer) &&
        (!filter.source || e.source === filter.source) &&
        (!filter.hideNoisy || !isNoisy(e.path)) &&
        (!search || `${e.path} ${e.args} ${e.result} ${e.error ?? ""} ${e.source}`.toLowerCase().includes(search)),
    );
  };

  function renderToolbar() {
    if (tab !== "log") {
      toolbar.replaceChildren(
        h(
          "div",
          { class: "bar", style: { padding: "0", border: "0" } },
          h("button", { onClick: schedule }, "Actualizar"),
          tab === "integrity" ? h("span", { class: "muted" }, "Se vuelve a comprobar cada 3 s mientras esta pestaña está abierta.") : null,
          tab === "counters" ? h("button", { onClick: () => tracer.clear() }, "Poner en cero") : null,
          tab === "adapter"
            ? [
                h(
                  "select",
                  { onChange: (e: Event) => ((filter.kind = (e.target as HTMLSelectElement).value), schedule()) },
                  h("option", { value: "" }, "Todas las formas"),
                  Object.entries(KINDS).map(([id, k]) => h("option", { value: id, selected: filter.kind === id }, k.label)),
                ),
                copyButton("Copiar informe", () => apiReport(lastAdapter)),
              ]
            : null,
        ),
      );
      return;
    }
    const layer = h(
      "select",
      { onChange: (e: Event) => ((filter.layer = (e.target as HTMLSelectElement).value), schedule()) },
      h("option", { value: "" }, "Todas las capas"),
      Object.entries(LAYERS).map(([id, label]) => h("option", { value: id, selected: filter.layer === id }, label)),
    );
    const sources = [...new Set(tracer.entries.map((e) => e.source))].sort();
    const source = h(
      "select",
      { onChange: (e: Event) => ((filter.source = (e.target as HTMLSelectElement).value), schedule()) },
      h("option", { value: "" }, "Todos los orígenes"),
      sources.map((s) => h("option", { value: s, selected: filter.source === s }, s)),
    );
    const search = h("input", { type: "search", placeholder: "Buscar (ruta, datos, error)…", value: filter.search });
    search.addEventListener("input", () => ((filter.search = search.value), schedule()));
    const noisy = h("input", { type: "checkbox", checked: filter.hideNoisy });
    noisy.addEventListener("change", () => ((filter.hideNoisy = noisy.checked), schedule()));
    const copy = copyButton("Copiar JSON", () => JSON.stringify(visible(), null, 2));
    toolbar.replaceChildren(
      h(
        "button",
        { class: tracer.recording ? "on" : "", onClick: () => (tracer.setRecording(!tracer.recording), renderToolbar()) },
        tracer.recording ? "Grabando" : "Grabar",
      ),
      h(
        "button",
        { class: tracer.paused ? "on" : "", onClick: () => ((tracer.paused = !tracer.paused), renderToolbar(), schedule()) },
        tracer.paused ? "Reanudar" : "Pausar",
      ),
      layer,
      source,
      search,
      h("label", null, noisy, "Ocultar ruidosos"),
      h("button", { onClick: () => (expanded.clear(), tracer.clear()) }, "Limpiar"),
      copy,
    );
  }

  function log(): Node {
    const entries = visible().slice(-600).reverse();
    if (!entries.length)
      return h(
        "div",
        { class: "section muted" },
        tracer.recording ? "Todavía no hay registros con estos filtros." : "El registro está apagado: tocá «Grabar».",
      );
    return h(
      "table",
      null,
      h(
        "tr",
        null,
        ["Hora", "Capa", "Origen", "Llamada", "Datos → resultado", "ms"].map((t) => h("th", null, t)),
      ),
      entries.map((e) => {
        const row = h(
          "tr",
          { class: "row", onClick: () => (expanded.has(e.seq) ? expanded.delete(e.seq) : expanded.add(e.seq), schedule()) },
          h("td", { class: "mono muted" }, time(e.time)),
          h("td", null, h("span", { class: "chip" }, LAYERS[e.layer])),
          h("td", { class: "mono" }, e.source),
          h("td", { class: "mono" }, e.path),
          h(
            "td",
            { class: "mono cut" },
            e.args,
            " ",
            e.error ? h("span", { class: "err" }, `✖ ${e.error}`) : h("span", { class: "muted" }, e.result ? `→ ${e.result}` : ""),
          ),
          h("td", { class: "mono muted" }, e.ms === null ? "" : e.ms.toFixed(1)),
        );
        return expanded.has(e.seq)
          ? [
              row,
              h(
                "tr",
                null,
                h(
                  "td",
                  { colspan: "6", class: "detail mono" },
                  `${e.path}\norigen: ${e.source}\ndatos: ${e.args || "—"}\n${e.error ? `error: ${e.error}` : `resultado: ${e.result || "—"}`}`,
                ),
              ),
            ]
          : row;
      }),
    );
  }

  /** Calls by kind: totals per area (broadcast, chat, tokens…) and per call. */
  function counters(): Node[] {
    const rows = [...tracer.counters].map(([key, c]) => {
      const [layer, path] = [key.slice(0, key.indexOf(" ")) as Layer, key.slice(key.indexOf(" ") + 1)];
      return { layer, path, area: layer === "error" ? "errores" : (path.split(".")[0] ?? path), ...c };
    });
    const areas = new Map<string, number>();
    for (const r of rows) areas.set(r.area, (areas.get(r.area) ?? 0) + r.calls);
    return [
      h(
        "div",
        { class: "areas" },
        [...areas].sort((a, b) => b[1] - a[1]).map(([area, calls]) => h("div", { class: "area" }, h("b", null, String(calls)), ` ${area}`)),
      ),
      h("div", { class: "section muted" }, "Se cuentan siempre, aunque el registro esté apagado."),
      h(
        "table",
        null,
        h(
          "tr",
          null,
          ["Capa", "Llamada", "Veces", "Errores", "ms prom."].map((t) => h("th", null, t)),
        ),
        rows
          .sort((a, b) => b.calls - a.calls)
          .map((r) =>
            h(
              "tr",
              null,
              h("td", null, h("span", { class: "chip" }, LAYERS[r.layer])),
              h("td", { class: "mono" }, r.path),
              h("td", { class: "mono" }, String(r.calls)),
              h("td", { class: r.errors ? "mono err" : "mono muted" }, String(r.errors)),
              h("td", { class: "mono muted" }, r.calls ? (r.ms / r.calls).toFixed(2) : ""),
            ),
          ),
      ),
    ];
  }

  function integrity(report: IntegrityReport | null): Node {
    if (!report) return h("div", { class: "section muted" }, "Esta mesa no ofrece la comprobación de integridad.");
    const ours = report.signals.filter((s) => !s.cause || s.cause.startsWith("Nivel21"));
    const status =
      report.status === "clean"
        ? h("div", { class: "status ok" }, "✔ Sin señales: el detector de la mesa no ve modificaciones")
        : report.status === "unknown"
          ? h("div", { class: "status warn" }, "• Sin verificar: el tablero todavía no activó su detector en esta página")
          : ours.length
            ? h("div", { class: "status err" }, `✖ ${report.signals.length} señal(es) que el detector de la mesa reportaría`)
            : h(
                "div",
                { class: "status warn" },
                `• ${report.signals.length} señal(es) que el detector de la mesa reportaría, ninguna de Nivel21`,
              );
    return h(
      "div",
      { class: "section" },
      status,
      h(
        "div",
        { class: "muted" },
        `Comprobado ${time(report.checked)}. Las mismas comprobaciones que hace la mesa, solo de lectura: no cambian nada.`,
      ),
      report.signals.length
        ? [
            h("h3", null, "Señales"),
            h(
              "ul",
              null,
              report.signals.map((s) =>
                h(
                  "li",
                  null,
                  h("span", { class: "mono err" }, s.id),
                  ` — ${s.detail}`,
                  h("div", { class: s.cause ? "warn" : "muted" }, `Origen: ${s.cause ?? "desconocido"}`),
                  h("div", { class: "muted" }, SIGNAL_HELP[s.id] ?? ""),
                ),
              ),
            ),
          ]
        : null,
      h("h3", null, "Funciones de la página que envuelve Nivel21"),
      h(
        "ul",
        null,
        report.patches.length ? report.patches.map((p) => h("li", { class: "mono" }, p)) : h("li", { class: "muted" }, "Ninguna."),
      ),
    );
  }

  function state(d: Diagnostics): Node {
    return h(
      "div",
      { class: "section" },
      h("div", { class: "muted" }, `${d.vtt} · página ${d.page} · versión ${d.version}`),
      h("h3", null, "Funciones"),
      d.features.length
        ? h(
            "table",
            null,
            h(
              "tr",
              null,
              ["Función", "Estado", "Motivo"].map((t) => h("th", null, t)),
            ),
            d.features.map((f) =>
              h(
                "tr",
                null,
                h("td", { class: "mono" }, f.id),
                h("td", { class: f.state === "running" ? "ok" : f.state === "stopped" ? "muted" : "err" }, f.state),
                h("td", { class: "muted" }, f.reason ?? ""),
              ),
            ),
          )
        : h("div", { class: "muted" }, "Ninguna todavía."),
      h("h3", null, "Métodos de la mesa pedidos que faltan"),
      d.missingMethods.length
        ? h(
            "ul",
            null,
            d.missingMethods.map((m) => h("li", { class: "mono" }, m)),
          )
        : h("div", { class: "muted" }, "Ninguno."),
      h("h3", null, "Errores"),
      d.errors.length
        ? h(
            "ul",
            null,
            d.errors.map((e) => h("li", { class: "mono" }, `${time(e.at)} ${e.where}: ${e.message}`)),
          )
        : h("div", { class: "muted" }, "Ninguno."),
    );
  }

  /** How each adapter method is implemented, and how often it was called on this page. */
  function adapter(list: Diagnostics["adapter"]): Node[] {
    lastAdapter = list;
    const count = new Map<Kind, number>();
    for (const m of list) count.set(m.implementation?.kind ?? "pending", (count.get(m.implementation?.kind ?? "pending") ?? 0) + 1);
    const calls = (method: string) => tracer.counters.get(`adapter ${method}`)?.calls ?? 0;
    return [
      h(
        "div",
        { class: "areas" },
        (Object.keys(KINDS) as Kind[]).map((k) =>
          h(
            "div",
            { class: "area", title: KINDS[k].help },
            h("b", { class: KINDS[k].class }, String(count.get(k) ?? 0)),
            ` ${KINDS[k].label}`,
          ),
        ),
      ),
      h(
        "div",
        { class: "section muted" },
        "Lo que no es «API de extensiones» es lo que la API de la mesa podría ofrecer de forma más simple.",
      ),
      h(
        "table",
        null,
        h(
          "tr",
          null,
          ["Método", "Cómo", "Usa de la mesa", "Llamadas"].map((t) => h("th", null, t)),
        ),
        list
          .filter((m) => !filter.kind || (m.implementation?.kind ?? "pending") === filter.kind)
          .map((m) => {
            const kind = KINDS[m.implementation?.kind ?? "pending"];
            return h(
              "tr",
              null,
              h("td", { class: "mono" }, m.method),
              h("td", { class: kind.class, style: { whiteSpace: "nowrap" } }, kind.label),
              h("td", { class: "muted" }, (m.implementation?.uses ?? []).join(" · ")),
              h("td", { class: "mono muted" }, String(calls(m.method) || "")),
            );
          }),
      ),
    ];
  }

  async function render() {
    frame = null;
    if (!panel) return;
    summary.textContent = `${tracer.entries.length} registros · ${tracer.recording ? (tracer.paused ? "en pausa" : "grabando") : "apagado"}`;
    for (const button of tabs.querySelectorAll("button")) button.classList.toggle("on", button.dataset.tab === tab);
    const scroll = body.scrollTop;
    if (tab === "log") body.replaceChildren(log());
    else if (tab === "counters") body.replaceChildren(...counters());
    else {
      const d = await diagnostics();
      if (tab === "adapter") body.replaceChildren(...adapter(d.adapter));
      else body.replaceChildren(tab === "integrity" ? integrity(d.integrity) : state(d));
    }
    body.scrollTop = scroll;
  }

  function setTab(next: Tab) {
    tab = next;
    if (timer) clearInterval(timer);
    timer = tab === "integrity" ? setInterval(schedule, 3000) : null;
    renderToolbar();
    schedule();
  }

  let offTrace: (() => void) | null = null;

  function open() {
    if (panel) return;
    if (!tracer.recording) tracer.setRecording(true);
    panel = openPanel({ id: "nivel21:debug", title: "Nivel21 · Debug", icon: "tool", width: 780, height: 480 });
    const style = new CSSStyleSheet();
    style.replaceSync(CSS);
    panel.root.adoptedStyleSheets = [...panel.root.adoptedStyleSheets, style];
    tabs.replaceChildren(
      ...(
        [
          ["log", "Registro"],
          ["counters", "Contadores"],
          ["adapter", "Adapter"],
          ["integrity", "Integridad"],
          ["state", "Estado"],
        ] as [Tab, string][]
      ).map(([id, label]) => h("button", { dataset: { tab: id }, onClick: () => setTab(id) }, label)),
      summary,
    );
    panel.root.replaceChildren(h("div", { class: "debug" }, tabs, toolbar, body));
    // Keys typed in the panel never reach the board.
    for (const type of ["keydown", "keyup", "keypress"]) panel.root.addEventListener(type, (e) => e.stopPropagation());
    offTrace = tracer.onChange(schedule);
    panel.onClosed(() => {
      panel = null;
      offTrace?.();
      if (timer) clearInterval(timer);
      timer = null;
    });
    setTab(tab);
  }

  const toggle = () => (panel ? panel.close() : open());
  addEventListener(
    "keydown",
    (event) => {
      if (enabled() && event.ctrlKey && event.shiftKey && !event.altKey && event.key.toLowerCase() === "d") {
        event.preventDefault();
        event.stopPropagation();
        toggle();
      }
    },
    true,
  );
  return { open, toggle, close: () => panel?.close() };
}
