/*
 * Nivel20's formats → the toolkit's shapes (and back where it writes).
 * Pure: no DOM, no page (test/adapters/nivel20/formats.test.ts runs them).
 *
 *   - actors: the bar's data-actor-key "character:7" and sender_info "Character-7"
 *   - HTML (descriptions) → rich text
 *   - action bar items (createBar's) ↔ BarItem
 *   - a combat tracker row (its health bar's data) → CharacterEntry
 *   - a character sheet's spell books → SpellList
 *   - a chat message's options (visibility, who speaks, icons) → sendChatMessage's
 */
import type {
  Ability,
  ActiveSpell,
  Actor,
  BarItem,
  BarSection,
  CharacterEntry,
  ChatVisibility,
  Condition,
  Resource,
  RollType,
  Spell,
  SpellList,
} from "../../sdk/types.ts";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const strOrNull = (v: unknown): string | null => (typeof v === "string" && v ? v : null);
const int = (v: unknown, fallback = 0): number => {
  const n = parseInt(String(v ?? ""), 10);
  return Number.isFinite(n) ? n : fallback;
};
const num = (v: unknown): number | null => (v !== null && v !== "" && v !== undefined && Number.isFinite(Number(v)) ? Number(v) : null);

/* ------------------------------ actors ------------------------------- */

/** The bar's data-actor-key ("character:7", "creature:g12") → { type, id }. */
export function actorOfKey(key: unknown): Actor | null {
  const match = /^(character|creature):([\w-]{1,24})$/.exec(String(key ?? ""));
  return match?.[1] && match[2] ? { type: match[1] as Actor["type"], id: match[2] } : null;
}

/** { type, id } → Nivel20's sender_info ("Character-7"). */
export const senderInfoOf = (actor: Actor | null | undefined): string | undefined =>
  actor && /^[\w-]{1,24}$/.test(actor.id) ? `${actor.type === "creature" ? "Creature" : "Character"}-${actor.id}` : undefined;

/* ------------------------------- chat -------------------------------- */

const VISIBILITY_OUT: Record<ChatVisibility, string> = {
  everyone: "public",
  gm: "master_only",
  gmAndMe: "master_and_player",
  me: "private",
};

/**
 * The options of window.sendChatMessage(text, options): who sees it (left
 * out, Nivel20 uses what the chat box has chosen), who speaks and its icons
 * (icon, parent_icon: the small one on its corner).
 */
export function sendOptionsOf(options: {
  visibility?: ChatVisibility;
  as?: Actor | null;
  icon?: string | null;
  badgeIcon?: string | null;
}): Record<string, string> {
  const out: Record<string, string> = {};
  if (options.visibility) out.visibility = VISIBILITY_OUT[options.visibility] ?? "public";
  const sender = senderInfoOf(options.as);
  if (sender) out.sender_info = sender;
  if (options.icon) out.icon = options.icon;
  if (options.badgeIcon) out.parent_icon = options.badgeIcon;
  return out;
}

/* ----------------------------- rich text ----------------------------- */

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", "#39": "'" };
const decodeEntities = (text: string) =>
  text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+|#39);/gi, (all, name: string) => {
    if (name[0] === "#") {
      const code = name[1] === "x" || name[1] === "X" ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : "";
    }
    return ENTITIES[name.toLowerCase()] ?? all;
  });
const inlineMark = (re: RegExp, mark: string) => (text: string) =>
  text.replace(re, (_all, _tag: string, _attrs: string, inner: string) => (inner.trim() ? `${mark}${inner.trim()}${mark}` : inner));

/**
 * Nivel20's HTML (or markdown) → rich text: bold, italics, links (relative
 * ones made absolute with `origin`), lists and line breaks; every other tag
 * goes, entities are decoded.
 */
export function richFromHtml(value: unknown, origin = ""): string {
  let s = String(value ?? "").replace(/\r\n?/g, "\n");
  if (!s.trim()) return "";
  s = s.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, "");
  s = s.replace(/<br\s*\/?>/gi, "\n");
  s = s.replace(/<li\b[^>]*>/gi, "\n- ").replace(/<\/li>/gi, "");
  s = s.replace(/<\/?(p|div|h[1-6]|ul|ol|tr|table|blockquote|section)\b[^>]*>/gi, "\n\n");
  s = inlineMark(/<(strong|b)\b([^>]*)>([\s\S]*?)<\/\1>/gi, "**")(s);
  s = inlineMark(/<(em|i)\b([^>]*)>([\s\S]*?)<\/\1>/gi, "*")(s);
  s = s.replace(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, (_all, href: string, text: string) => {
    const url = /^https:\/\//i.test(href) ? href : /^\/(?!\/)/.test(href) && origin ? origin + href : null;
    const label = text.replace(/<[^>]*>/g, "").trim();
    return url && label ? `[${label}](${url})` : label;
  });
  s = s.replace(/<[^>]*>/g, "");
  s = decodeEntities(s);
  // Markdown headings (traits are markdown): bold lines.
  s = s.replace(/^[ \t]*#{1,6}[ \t]+(.+?)[ \t]*#*$/gm, "**$1**");
  return s
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n[ \t]+(?=- )/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/* ------------------------------- rolls ------------------------------- */

const ROLL_TYPE_IN: Record<string, RollType> = {
  attack: "attack",
  damage: "damage",
  healing: "healing",
  save: "save",
  saving_throw: "save",
  check: "check",
  ability_check: "check",
  skill_check: "check",
  skill: "check",
};
const ROLL_TYPE_OUT: Record<RollType, string> = {
  attack: "attack",
  damage: "damage",
  healing: "healing",
  save: "save",
  check: "check",
  other: "default",
};
export const rollTypeIn = (value: unknown): RollType => ROLL_TYPE_IN[String(value ?? "").toLowerCase()] ?? "other";
export const rollTypeOut = (type: RollType | null | undefined): string => (type ? ROLL_TYPE_OUT[type] : "default");

/* ---------------------------- action bar ----------------------------- */

/** An item of Nivel20's action bar, as createBar takes it. */
export interface NativeBarItem {
  id?: unknown;
  key?: unknown;
  /** The toolkit's key (Nivel20 rewrites `key`). */
  o20_key?: string;
  /** A folder shown without its folder mark. */
  o20_plain?: boolean;
  /** Made by the toolkit (not one of Nivel20's). */
  o20?: boolean;
  /** A tab of the toolkit (its category is TAB_PREFIX + its id): its label and the section it follows. */
  o20_tab?: string;
  o20_tab_after?: string;
  name?: unknown;
  text?: unknown;
  icon?: unknown;
  description?: unknown;
  tooltip_title?: unknown;
  action_type?: unknown;
  category?: unknown;
  dice_roll?: unknown;
  dice_roll_formula?: unknown;
  roll_options?: Obj;
  elements?: NativeBarItem[];
  hidden?: unknown;
  order?: unknown;
  owner?: unknown;
  meta?: unknown;
  [key: string]: unknown;
}

const KIND_IN: Record<string, BarItem["kind"]> = { dice_roll: "roll", folder: "folder", none: "none" };
const kindOf = (actionType: unknown): BarItem["kind"] => KIND_IN[String(actionType ?? "")] ?? "action";
/** The category of the toolkit's tabs: Nivel20 filters its tabs by category, any string. */
export const TAB_PREFIX = "o20-tab:";

const SECTIONS: readonly BarSection[] = ["attacks", "actions", "traits", "equipment", "spells", "resources"];

/**
 * What a render remembers of Nivel20's own items while they go through the
 * features and back: each item by id (its fields the toolkit doesn't have
 * survive) and its HTML by the rich text it became (unchanged, it goes back
 * as Nivel20 wrote it).
 */
export interface BarMemo {
  natives: Map<string, NativeBarItem>;
  html: Map<string, string>;
}
export const barMemo = (): BarMemo => ({ natives: new Map(), html: new Map() });

/** A Nivel20 bar item → the toolkit's. */
export function itemFromNative(n: unknown, memo: BarMemo | null, origin = "", depth = 0): BarItem | null {
  if (!isObj(n) || depth > 6) return null;
  const native = n as NativeBarItem;
  const item: BarItem = {
    id: native.id != null ? String(native.id) : null,
    key: typeof native.o20_key === "string" ? native.o20_key : typeof native.key === "string" ? native.key : null,
    name: String(native.name ?? ""),
    label: native.text ? String(native.text) : null,
    icon: typeof native.icon === "string" && native.icon ? native.icon : null,
    description: null,
    kind: kindOf(native.action_type),
  };
  if (native.description != null && native.description !== "") {
    const rich = richFromHtml(native.description, origin);
    if (memo && !memo.html.has(rich)) memo.html.set(rich, String(native.description));
    item.description = rich;
  }
  if (item.kind === "roll" && native.dice_roll)
    item.roll = {
      notation: String(native.dice_roll).trim(),
      type: rollTypeIn(native.roll_options?.roll_type),
      name: strOrNull(native.roll_options?.roll_name),
    };
  if (native.hidden) item.hidden = true;
  if (native.o20_plain) item.plainFolder = true;
  if (typeof native.order === "number" && Number.isFinite(native.order)) item.order = native.order;
  if (SECTIONS.includes(native.category as BarSection)) item.section = native.category as BarSection;
  if (typeof native.category === "string" && native.category.startsWith(TAB_PREFIX) && native.o20_tab) {
    item.tab = { id: native.category.slice(TAB_PREFIX.length), label: String(native.o20_tab) };
    if (SECTIONS.includes(native.o20_tab_after as BarSection)) item.section = native.o20_tab_after as BarSection;
  }
  if (native.owner) item.owner = String(native.owner);
  if (isObj(native.meta)) item.meta = native.meta;
  if (Array.isArray(native.elements))
    item.items = native.elements.map((e) => itemFromNative(e, memo, origin, depth + 1)).filter((e): e is BarItem => e !== null);
  if (memo && native.id != null && !native.o20) memo.natives.set(String(native.id), native);
  return item;
}

/**
 * The toolkit's item → Nivel20's. `toHtml` serializes a feature's rich text
 * (the SDK's safe serializer); Nivel20's own descriptions go back as they were.
 */
export function itemToNative(
  g: BarItem | null | undefined,
  memo: BarMemo | null,
  toHtml: (rich: string) => string,
  depth = 0,
  parentSection: string | null = null,
): NativeBarItem | null {
  if (!isObj(g) || depth > 6) return null;
  const base = g.id != null ? memo?.natives.get(String(g.id)) : undefined;
  const n: NativeBarItem = base ? { ...base } : { id: g.id, owned: false, source_name: null, o20: true };
  n.name = g.name;
  n.text = g.label || null;
  n.icon = g.icon || "";
  n.description = g.description ? (memo?.html.get(g.description) ?? toHtml(g.description)) : null;
  n.tooltip_title = base && base.name === g.name ? base.tooltip_title : g.name;
  n.hidden = !!g.hidden;
  // Nivel20's tabs (Todo, Ataques, Acciones, Rasgos, Equipo, Conjuros, Recursos) go by category.
  // A tab of the toolkit's: its own category (what's inside its folder too).
  const tab = depth === 0 && isObj(g.tab) && g.tab.id && g.tab.label ? g.tab : null;
  const section = tab ? `${TAB_PREFIX}${String(tab.id)}` : (g.section ?? parentSection);
  n.category = section ?? base?.category ?? "actions";
  if (tab) {
    n.o20_tab = String(tab.label);
    n.o20_tab_after = g.section ?? "";
  }
  n.order = typeof g.order === "number" && Number.isFinite(g.order) ? g.order : (base?.order ?? null);
  if (g.key) n.key = n.o20_key = g.key;
  if (g.plainFolder) n.o20_plain = true;
  if (g.owner) n.owner = g.owner;
  if (g.meta) n.meta = g.meta;
  if (g.kind === "roll" && g.roll?.notation) {
    n.action_type = "dice_roll";
    n.dice_roll = g.roll.notation;
    const baseType = base?.roll_options?.roll_type;
    const options: Obj = {
      ...(base?.roll_options ?? {}),
      roll_type: baseType && rollTypeIn(baseType) === g.roll.type ? baseType : rollTypeOut(g.roll.type),
    };
    if (g.roll.name) options.roll_name = g.roll.name;
    else delete options.roll_name;
    n.roll_options = options;
    delete n.dice_roll_formula;
  } else {
    // A feature's action: a type Nivel20 doesn't run (the click is the feature's).
    n.action_type =
      g.kind === "folder"
        ? "folder"
        : g.kind === "none"
          ? "none"
          : base && kindOf(base.action_type) === "action"
            ? base.action_type
            : "action";
    delete n.dice_roll;
    delete n.dice_roll_formula;
    delete n.roll_options;
  }
  if (Array.isArray(g.items))
    n.elements = g.items.map((e) => itemToNative(e, memo, toHtml, depth + 1, section)).filter((e): e is NativeBarItem => e !== null);
  else delete n.elements;
  return n;
}

/* -------------------------- combat tracker --------------------------- */

/** A resource pool of a row (its health bar's data-resources.pools). */
interface NativePool {
  id?: unknown;
  name?: unknown;
  category?: unknown;
  max_value?: unknown;
  spent?: unknown;
  icon_url?: unknown;
}

const SLOT_KINDS: Record<string, Resource["kind"]> = { spell_slots: "spellSlot", pact_spell_slots: "pactSlot" };
const SLOT_LABELS: Record<string, string> = { spell_slots: "Conjuros de nivel", pact_spell_slots: "Magia de pacto, nivel" };

/** A row's resources: its pools, what's spent from the status (or the pool's own count). */
export function resourcesOf(resources: unknown, status: unknown): Resource[] {
  const spent = isObj(status) && isObj(status.resources) && isObj(status.resources.pools) ? status.resources.pools : {};
  const out: Resource[] = [];
  for (const raw of arr(isObj(resources) ? resources.pools : null)) {
    if (!isObj(raw)) continue;
    const pool = raw as NativePool;
    const id = String(pool.id ?? "");
    const max = int(pool.max_value);
    if (!id || max <= 0) continue;
    const category = typeof pool.category === "string" && /^[a-z_]+$/.test(pool.category) ? pool.category : "other";
    const kind = SLOT_KINDS[category] ?? "other";
    const level = kind !== "other" && /^[1-9]$/.test(String(pool.name)) ? Number(pool.name) : null;
    const resource: Resource = {
      id: `${category}:${id}`,
      label: level ? `${SLOT_LABELS[category]} ${level}` : String(pool.name ?? ""),
      kind,
      level,
      max,
      used: Math.min(int(spent[id] ?? pool.spent), max),
    };
    if (typeof pool.icon_url === "string" && /^(https:|\/(?!\/))/.test(pool.icon_url)) resource.icon = pool.icon_url;
    out.push(resource);
  }
  return out;
}

const conditionOf = (c: unknown): Condition => {
  const o = isObj(c) ? c : {};
  return {
    id: String(o.id ?? ""),
    name: String(o.name ?? ""),
    icon: strOrNull(o.icon),
    summary: typeof o.summary === "string" ? o.summary : "",
  };
};

const activeSpellsOf = (list: ActiveSpell["list"], raw: unknown): ActiveSpell[] =>
  arr(raw)
    .filter((s): s is Obj => isObj(s) && s.id != null)
    .map((s) => ({
      list,
      id: String(s.id),
      name: String(s.name ?? ""),
      icon: strOrNull(s.icon),
      rounds: int(s.value),
      perRound: s.reduce_each_round === true,
    }));

/** What the page shows of a combat tracker row (read by tracker.ts). */
export interface TrackerRow {
  type: "character" | "creature";
  id: string;
  index: number;
  /** Its health bar's jQuery data (currentHp, maxHp, tempHp, status, resources, name). */
  data: Obj;
  name: string;
  subtitle: string;
  imageUrl: string | null;
  sheetUrl: string | null;
  editable: boolean;
  instanceCount: number;
  ac: string | null;
  initiative: string;
}

/** A combat tracker row → CharacterEntry. */
export function entryOf(row: TrackerRow): CharacterEntry {
  const { data } = row;
  const status = isObj(data.status) ? data.status : {};
  const baseMax = int(data.maxHp);
  const customMax = data.customMaxHp ?? status.max_hp ?? null;
  const maxHp = customMax ? int(customMax, baseMax) : baseMax;
  const initiative = parseInt(row.initiative, 10);
  return {
    key: `${row.type}:${row.id}:${row.index}`,
    type: row.type,
    id: row.id,
    index: row.index,
    name: String(data.name || row.name),
    subtitle: row.subtitle,
    imageUrl: row.imageUrl,
    sheetUrl: row.sheetUrl,
    editable: row.editable,
    instanceCount: row.instanceCount,
    currentHp: int(data.currentHp, maxHp),
    maxHp,
    tempHp: int(data.tempHp),
    ac: row.ac,
    initiative: Number.isFinite(initiative) ? initiative : null,
    resources: resourcesOf(data.resources, status),
    conditions: arr(status.conditions)
      .map(conditionOf)
      .sort((a, b) => int(a.id) - int(b.id)),
    maxHpCustom: customMax != null,
    // Its notes may be the GM's: only who may edit the row sees them.
    notes: row.editable && typeof status.notes === "string" ? status.notes : null,
    activeSpells: [...activeSpellsOf("casting", status.casting_spells), ...activeSpellsOf("affected", status.affected_spells)],
    pending: false,
  };
}

/* ------------------------- character sheets -------------------------- */

/** A character sheet (GET <character>.json → printable_hash), as far as the adapter reads it. */
export interface CharacterSheet {
  info?: { name?: string; level?: unknown };
  spell_books?: unknown[];
  [key: string]: unknown;
}

// Ability slugs of the sheet (Spanish) → the toolkit's.
const ABILITIES: Record<string, Ability> = { fue: "str", des: "dex", con: "con", int: "int", sab: "wis", car: "cha" };
// Where the "at higher levels" / cantrip upgrade text starts.
const HIGHER_RE =
  /(?:\*+\s*)?(?:Mejora de truco|Con un espacio de (?:conjuro )?(?:de )?nivel superior|Mejora de conjuro|(?:En|A) niveles superiores)/i;

/** The structured attack text ("Ataque de conjuro a distancia 2d10 fuego") → { attack, damage }. */
export function spellAttack(text: unknown): Pick<Spell, "attack" | "damage"> {
  if (!text || typeof text !== "string") return { attack: null, damage: null };
  const m = /^(.*?)\s*(\d+d\d+(?:\s*[+-]\s*\d+(?:d\d+)?)*)\s*(.*)$/.exec(text);
  const kind = (m ? (m[1] ?? "") : text).trim();
  const attack = /a distancia|cuerpo a cuerpo/i.test(kind) ? "attack" : /salvaci[oó]n/i.test(kind) ? "save" : null;
  if (!m) return { attack, damage: null };
  let notation = (m[2] ?? "").replace(/\s+/g, "");
  let type: string | null = (m[3] ?? "").trim() || null;
  // Typed groups: "5d6 fuego + 5d6 radiante".
  const typed = type ? /^(\S+)\s*\+\s*(\d+d\d+)\s*(.*)$/.exec(type) : null;
  if (typed) {
    notation += `+${typed[2]}`;
    type = typed[3] ? `${typed[1]} y ${typed[3]}` : (typed[1] ?? null);
  }
  return { attack, damage: { notation, type } };
}

/** A character sheet's spell books → its spells. */
export function spellsOf(sheet: CharacterSheet | null | undefined, { origin = "", gameSystem = null as string | null } = {}): SpellList {
  const spells: Spell[] = [];
  for (const book of arr(sheet?.spell_books)) {
    if (!isObj(book)) continue;
    const context = {
      ability: ABILITIES[String(book.spell_ability_slug)] ?? null,
      abilityModifier: num(book.spell_ability_mod),
      attackBonus: num(book.spell_attack_bonus),
      saveDc: num(book.spell_save_dc ?? book.spell_dc ?? book.save_dc),
    };
    for (const bucket of [book.spells, book.focus_spells]) {
      for (const pair of arr(bucket)) {
        if (!Array.isArray(pair)) continue;
        for (const s of arr(pair[1])) {
          if (!isObj(s) || !s.name) continue;
          const description = richFromHtml(s.description, origin);
          const at = description.search(HIGHER_RE);
          const level = Number(s.level ?? pair[0]);
          const duration = typeof s.duration === "string" ? s.duration : "";
          spells.push({
            id: s.id != null ? String(s.id) : null,
            name: String(s.name),
            level: Number.isInteger(level) ? level : 0,
            school: strOrNull(s.spell_school_name),
            castingTime: strOrNull(s.short_casting_time) ?? strOrNull(s.casting_time),
            range: strOrNull(s.range),
            duration: duration || null,
            components: typeof s.components === "string" ? s.components : null,
            concentration: s.concentration === true || /^\s*concentraci[oó]n/i.test(duration),
            ritual: s.ritual === true,
            // What the character can cast: prepared, or always granted.
            available: s.included === true || (s.included === false && s.prepared == null),
            ...spellAttack(s.attack),
            ...context,
            icon: typeof s.icon_url === "string" ? s.icon_url : null,
            url: gameSystem && s.slug ? `/games/${gameSystem}/spells/${String(s.slug)}?floating=true` : null,
            summary: richFromHtml(s.summary, origin) || null,
            description,
            higherLevels: at >= 0 ? description.slice(at).trim() : null,
          });
        }
      }
    }
  }
  return { characterLevel: num(sheet?.info?.level) || 0, spells };
}
