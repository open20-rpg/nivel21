// Spells as action bar items, from api.characters.spells(): one folder per
// spell level; each spell gets the rolls its text describes. Attack spells
// get attack rolls (with advantage / normal / with disadvantage), damage
// and critical; save and damage spells a damage roll; healing and spells
// that add a die to other rolls a single roll; the rest cast with a click.
// Spells castable with a higher slot are also listed in every higher level
// the character has slots for, with their dice scaled; cantrips scale with
// the character's level. Reading the spell's own text into rolls is this
// feature's game logic (D&D 2024 and 2014 wordings, in Spanish): the VTT
// only gives the spell. Pure (no DOM, no api): Vitest runs it.
import type { BarItem, Resource, RollType, Spell, SpellList } from "../../../sdk/types.ts";
import { withMode } from "../../../shared/dice.ts";
import { plain } from "../../../shared/text.ts";

/** What a spell's items carry for casting, dimming and the tabbed bar. */
export interface SpellMeta {
  section?: "spells";
  o20_cast?: boolean;
  /** The tile's badge (levelBadge). */
  o20_badge?: string;
  o20_spell_name?: string;
  o20_spell_level?: number;
  o20_concentration?: boolean;
  o20_spell_base_level?: number;
  o20_scaling?: { count?: number; faces: number | null; every?: number; oneGroup?: boolean; tiers?: Tier[] };
  o20_scaling_failed?: boolean;
  o20_scaled?: boolean;
}

export type SpellItem = Omit<BarItem, "meta" | "items" | "id" | "label"> & {
  id?: string | null;
  label?: string | null;
  meta: SpellMeta;
  items?: SpellItem[];
};

interface Tier {
  min: number;
  max: number;
  count: number;
  faces: number;
}

/** A spell as the generator reads it (the sheet's, or a copy cast at a higher slot). */
type Source = Pick<Spell, "name" | "level"> & Partial<Omit<Spell, "name" | "level">> & { baseLevel?: number };

// Only add the casting modifier to damage when the spell says the damage is
// "{dado} MÁS tu modificador por aptitud mágica" (e.g. Arma espiritual).
// Spells that merely mention the modifier in another sense — like Estallido
// mágico, where it caps the *number of dice* — must NOT get the bonus.
const MOD_PHRASE_RE = /m[aá]s\s+(?:tu|el|su)\s+modificador por aptitud m[aá]gica/i;
// Where the "upcasting / cantrip scaling" tail starts (its dice aren't the base ones).
const SCALING_RE = /(?:\*+\s*)?(?:Mejora de truco|Con un espacio de conjuro|Mejora de conjuro|(?:En|A) niveles superiores)/i;
// Spells castable with a higher slot: the clause the descriptions use,
// "**Con un espacio de conjuro de nivel superior.**" (sometimes without bold,
// or "Con un espacio de nivel superior"), or the 2014 "**En niveles
// superiores.**". Checked against every D&D 2024 spell in the VTT.
const UPCAST_RE = /(?:Con un espacio de (?:conjuro )?(?:de )?nivel superior|(?:En|A) niveles superiores)\s*\**\s*[.:]/i;
// D&D 2014 wording: "1d6 puntos de daño extra por fuego", "2d6 puntos
// adicionales de daño radiante", "1d4 + 1 puntos de daño por fuerza".
const DAMAGE_2014_RE =
  /(\d+d\d+(?:\s*\+\s*\d+)?)\s+puntos\s+(?:(?:adicionales|extra)\s+)?de\s+da[ñn]o\s+(?:(?:extra|adicional(?:es)?)\s+)?(?:(?:por|de)\s+)?(\p{L}+)/iu;
// Words after "de daño" that aren't a damage type ("1d6 puntos de daño adicional en el objetivo").
const DAMAGE_TYPE_STOP_RE = /^(?:adicional(?:es)?|extra|menos|en|a|al|cuando|y|si|mientras|que)$/i;

const SCALED_NOTE = "Dados calculados por Nivel21 a partir de la descripción del conjuro.";
const CANTRIP_SCALED_NOTE = "Dados calculados por Nivel21 según el nivel del personaje y la descripción del conjuro.";
const NOT_SCALED_NOTE = "Nivel21 no pudo calcular los dados de este nivel: se tiran los del nivel base.";

const levelOf = (spell: { level?: unknown }) => Number(spell.level) | 0;
const text = (spell: Source) => plain(spell.description);
const isUpcastable = (spell: Source) => UPCAST_RE.test(text(spell));

/** The text before any scaling / upcasting clause. */
function baseText(spell: Source): string {
  const t = text(spell);
  const at = t.search(SCALING_RE);
  return at === -1 ? t : t.slice(0, at);
}

/** The base damage: the VTT's structured one, else the first "{dado} de daño {tipo}" of the text. */
function getDamage(spell: Source): { dice: string; type: string | null } | null {
  if (spell.damage?.notation) return { dice: spell.damage.notation, type: spell.damage.type || null };
  const t = baseText(spell);
  const m = t.match(/(\d+d\d+)\s+de da[ñn]o\s+(\w+)/i);
  if (m?.[1]) return { dice: m[1], type: m[2] ?? null };
  const old = t.match(DAMAGE_2014_RE);
  if (old?.[1]) return { dice: old[1].replace(/\s+/g, ""), type: DAMAGE_TYPE_STOP_RE.test(old[2] ?? "") ? null : (old[2] ?? null) };
  return null;
}

/** A healing roll: "recupera ... puntos de golpe igual a {dado}". */
function getHealing(spell: Source): { dice: string } | null {
  const t = baseText(spell);
  if (!/recupera/i.test(t)) return null;
  const m = t.match(/puntos de golpe[^.]*?(\d+d\d+)/i);
  return m?.[1] ? { dice: m[1] } : null;
}

/** A die the spell adds to another roll (Guía, Bendición: "añade 1d4 a una prueba"). */
function getUtilityDie(spell: Source): { dice: string } | null {
  const m = baseText(spell).match(/(?:a[ñn]ade|sumar[aá]|suma|tirar?)\s+(\d+d\d+)/i);
  return m?.[1] ? { dice: m[1] } : null;
}

/** The "hurt target" damage of e.g. Tañido por los muertos: "...no tiene todos sus puntos de golpe ... aumenta a {dado}". */
function getHurtDamage(spell: Source): { dice: string } | null {
  const t = baseText(spell);
  if (!/no tiene todos sus puntos de golpe/i.test(t)) return null;
  const m = t.match(/aumenta a\s+(\d+d\d+)/i);
  return m?.[1] ? { dice: m[1] } : null;
}

/** "4d6" → "8d6". */
const doubleDice = (dice: string) => dice.replace(/^(\d+)d(\d+)/, (_, n: string, faces: string) => `${2 * Number(n)}d${faces}`);
/** "1d8" and 3 → "1d8 + 3" (and −1 → "1d8 - 1"). */
const plus = (dice: string, bonus: number | null | undefined) =>
  bonus == null || !Number.isFinite(bonus) ? dice : bonus < 0 ? `${dice} - ${-bonus}` : `${dice} + ${bonus}`;

/** "120 pies" → "24 casillas"; anything else as it is. */
export function rangeToCells(range: unknown): string {
  const m = String(range || "").match(/^(\d+(?:[.,]\d+)?)\s*pies$/i);
  if (!m?.[1]) return range ? String(range) : "";
  const cells = Math.round(parseFloat(m[1].replace(",", ".")) / 5);
  return `${cells} casilla${cells === 1 ? "" : "s"}`;
}

/** The spell's card: school - casting time - duration - range, then its summary. */
function headerDescription(spell: Source): string | null {
  const meta = [
    spell.school,
    spell.castingTime,
    String(spell.duration || "").replace(/^Concentración\s+/i, "Concentración - "),
    rangeToCells(spell.range),
  ]
    .filter(Boolean)
    .join(" - ");
  const summary = spell.summary || spell.description || "";
  return [meta, summary].filter(Boolean).join("\n\n") || null;
}

interface RollSpec {
  name: string;
  icon: string | null | undefined;
  order: number;
  notation: string;
  type: RollType;
  rollName?: string | null;
  description?: string | null;
  mode?: "advantage" | "disadvantage" | null;
}

const roll = ({ name, icon, order, notation, type, rollName = null, description = null, mode = null }: RollSpec): SpellItem => ({
  key: null,
  name,
  icon: icon ?? null,
  order,
  description,
  kind: "roll",
  roll: { notation: withMode(notation, mode), type, name: rollName },
  meta: {},
});
const header = (spell: Source, order: number): SpellItem => ({
  key: null,
  name: spell.name,
  icon: spell.icon ?? null,
  order,
  description: headerDescription(spell),
  kind: "none",
  meta: {},
});
/** "Lanzar": announces the spell (and spends its slot, sets concentration; see index.ts). */
const castItem = (spell: Source, name: string, order: number): SpellItem => ({
  ...header(spell, order),
  name,
  kind: "action",
  meta: { o20_cast: true },
});

/* ----- cantrip scaling with the character level ----- */

// The dice of a cantrip at levels 5, 11 and 17, from its description:
//  - 2024: "**Mejora de truco.** El daño aumenta en 1d8 cuando alcanzas los
//    niveles 5 (2d8), 11 (3d8) y 17 (4d8)"; Tañido por los muertos lists
//    both dice ("5 (2d8 o 2d12)"); Impacto certero adds damage ("5 (1d6)").
//  - 2014: "...cuando llegas al nivel 5 (2d8), al nivel 11 (3d8) y al nivel
//    17 (4d8)" (also "subes al nivel 5, (2d10)", "alcanzas el nivel 5").
// Upgrades without dice in parentheses (Descarga sobrenatural's beams) or
// with a weapon die (Shillelagh's "(d10)") don't count. Checked against
// every D&D 2024 and 2014 cantrip in the VTT.
const CANTRIP_UPGRADE_RE = /Mejora de truco|cuando (?:llegas|subes|alcanzas)\b/i;
const CANTRIP_TIER_RE = /\b(\d{1,2}),?\s*\((\d+)d(\d+)(?:\s+o\s+(\d+)d(\d+))?\)/g;

interface CantripTier {
  level: number;
  dice: { count: number; faces: number }[];
}

/** The cantrip's dice for the character's level. */
function getCantripTier(spell: Source, characterLevel: number): CantripTier | null {
  if (levelOf(spell) !== 0 || !(characterLevel > 0)) return null;
  const t = text(spell);
  const at = t.search(CANTRIP_UPGRADE_RE);
  if (at === -1) return null;
  const upgrade = t.slice(at);
  if (/\(\s*d\d+\s*\)/i.test(upgrade)) return null;
  let tier: CantripTier | null = null;
  for (const m of upgrade.matchAll(CANTRIP_TIER_RE)) {
    const level = Number(m[1]);
    if (level > characterLevel || level > 20 || (tier && level <= tier.level)) continue;
    const dice = [{ count: Number(m[2]), faces: Number(m[3]) }];
    if (m[4]) dice.push({ count: Number(m[4]), faces: Number(m[5]) });
    tier = { level, dice };
  }
  return tier;
}

/** Every dice group with `faces` sides changed: "2d8 + 3" → "4d8 + 3" (or only the first one). */
function mapDice(notation: string, faces: number | null, fn: (n: number) => number, firstOnly = false): string {
  let done = false;
  return String(notation || "").replace(/(\d+)d(\d+)/g, (match, n: string, f: string) => {
    if (Number(f) !== faces || done) return match;
    done = firstOnly;
    return `${fn(Number(n))}d${f}`;
  });
}
const isCritical = (item: SpellItem) => / > Crítico$/.test(item.name || "");
const note = (item: SpellItem, line: string) => (item.description = `${item.description ? `${item.description}\n\n` : ""}*${line}*`);

function scaleCantrip(item: SpellItem, tier: CantripTier) {
  if (item.kind !== "roll" || item.roll?.type !== "damage") return;
  const factor = isCritical(item) ? 2 : 1;
  const before = item.roll.notation;
  for (const { count, faces } of tier.dice) if (item.roll) item.roll.notation = mapDice(item.roll.notation, faces, () => count * factor);
  if (item.roll.notation !== before) {
    item.meta.o20_scaled = true;
    note(item, CANTRIP_SCALED_NOTE);
  }
}

/* ----- upcast dice scaling ----- */

// Two ways a spell grows its dice with the slot:
//  - per level: "El daño aumenta en 1d6 por cada nivel por encima de 1 que
//    tenga el espacio" → every "aumenta(n) [en] XdY" of a sentence about
//    "cada nivel". Some list several (Mano arcana, Muro de hielo).
//  - by tiers: "Si usas un espacio de conjuro de niveles 5 o 6, [...] el
//    daño adicional aumenta a 2d4" (Arma elemental) → the dice become XdY.
// D&D 2014 also says "se incrementa en 1d6", "tira 2d8 adicionales", "por
// cada espacio de nivel", "por cada espacio por encima", "por cada dos
// niveles" (one more die every two levels) and writes "$3d6$" (Desintegrar).
// "El daño por fuego o el radiante (según elijas)" grows only one group.
// Checked against every D&D 2024 and 2014 spell in the VTT.
const INCREASE_RE = /(?:(?:aumentan?|(?:se\s+)?incrementan?)\s+(?:en\s+)?|tira\s+)\$?(\d+)d(\d+)/gi;
const TIER_LEVELS_RE = /nivel(?:es)?\s+(\d+)(?:\s*(?:o|a)\s*(\d+))?(\s*o\s+superior)?/i;
const TIER_DICE_RE = /aumentan?\s+a\s+(\d+)d(\d+)/i;

interface Increases {
  perLevel: { count: number; faces: number; every: number; oneGroup: boolean }[];
  tiers: Tier[];
}

/** How the dice grow with the slot. */
function getUpcastIncreases(spell: Source): Increases {
  const result: Increases = { perLevel: [], tiers: [] };
  const t = text(spell);
  const at = t.search(UPCAST_RE);
  if (at === -1) return result;
  for (const sentence of t.slice(at).split(/\.\s/)) {
    if (/cada (?:dos )?(?:espacio de )?nivel|cada espacio por encima/i.test(sentence)) {
      const every = /cada dos niveles/i.test(sentence) ? 2 : 1;
      const oneGroup = /seg[uú]n elijas|a tu elecci[oó]n|a elegir/i.test(sentence);
      for (const m of sentence.matchAll(INCREASE_RE)) result.perLevel.push({ count: Number(m[1]), faces: Number(m[2]), every, oneGroup });
      continue;
    }
    const levels = sentence.match(TIER_LEVELS_RE);
    const dice = sentence.match(TIER_DICE_RE);
    if (!levels || !dice) continue;
    const min = Number(levels[1]);
    result.tiers.push({ min, max: levels[3] ? 9 : Number(levels[2] || min), count: Number(dice[1]), faces: Number(dice[2]) });
  }
  return result;
}

/**
 * How a damage / healing roll grows with the slot: the first increase with
 * the same die as the roll (a critical adds it twice). When the spell grows
 * its dice but none matches the roll, it's flagged instead.
 */
function setScaling(item: SpellItem, increases: Increases) {
  // "other" rolls too: Dormir's pool of hit points grows with the slot.
  if (item.kind !== "roll" || !item.roll || !["damage", "healing", "other"].includes(item.roll.type)) return;
  if (!increases.perLevel.length && !increases.tiers.length) return;
  const dice = String(item.roll.notation).match(/(\d+)d(\d+)/);
  const faces = dice ? Number(dice[2]) : null;
  const factor = isCritical(item) ? 2 : 1;
  const increase = increases.perLevel.find((inc) => inc.faces === faces);
  const tiers = increases.tiers.filter((tier) => tier.faces === faces);
  if (increase) {
    item.meta.o20_scaling = { count: increase.count * factor, faces };
    if (increase.every > 1) item.meta.o20_scaling.every = increase.every;
    if (increase.oneGroup) item.meta.o20_scaling.oneGroup = true;
  } else if (tiers.length) item.meta.o20_scaling = { faces, tiers: tiers.map((tier) => ({ ...tier, count: tier.count * factor })) };
  else item.meta.o20_scaling_failed = true;
}

/** A spell's item scaled to a higher slot level (damage / healing dice grow), with a note saying so. */
function scaleToSlot(item: SpellItem, slotLevel: number) {
  const steps = slotLevel - (item.meta.o20_spell_base_level ?? 0);
  if (!(steps > 0) || !item.roll) return;
  const scaling = item.meta.o20_scaling;
  let fn: ((n: number) => number) | null = null;
  if (scaling?.tiers) {
    const tier = scaling.tiers.find((t) => slotLevel >= t.min && slotLevel <= t.max);
    if (tier) fn = () => tier.count;
  } else if (scaling) {
    const times = Math.floor(steps / (scaling.every || 1));
    fn = (n) => n + (scaling.count ?? 0) * times;
  }
  if (fn && scaling) {
    item.roll.notation = mapDice(item.roll.notation, scaling.faces, fn, scaling.oneGroup);
    item.meta.o20_scaled = true;
    note(item, SCALED_NOTE);
  } else if (item.meta.o20_scaling_failed) note(item, NOT_SCALED_NOTE);
}

/* ----- one spell ----- */

/** Icons of the rolls' roles (api.characters.rollIcons()). */
export type RoleIcons = Partial<
  Record<"attack" | "attackAdvantage" | "attackDisadvantage" | "damage" | "damageHurt" | "critical", string>
> &
  Record<string, string | undefined>;

/** The rolls the text describes (a header first when there's more than one). */
function rawItems(spell: Source, characterLevel: number, roleIcons: RoleIcons, nextOrder: () => number): SpellItem[] {
  const name = spell.name;
  const isAttack = spell.attack === "attack";
  // A cantrip that only adds damage from some level (Impacto certero).
  const extra = getCantripTier(spell, characterLevel)?.dice[0];
  const damage = getDamage(spell) || (extra ? { dice: `${extra.count}d${extra.faces}`, type: null } : null);
  const healing = damage ? null : getHealing(spell);
  const mod = typeof spell.abilityModifier === "number" && Number.isFinite(spell.abilityModifier) ? spell.abilityModifier : null;
  const withMod = (dice: string) => (MOD_PHRASE_RE.test(text(spell)) ? plus(dice, mod) : dice);

  // Healing always adds the casting modifier.
  if (healing)
    return [
      roll({
        name,
        icon: spell.icon,
        order: nextOrder(),
        notation: plus(healing.dice, mod),
        type: "healing",
        description: headerDescription(spell),
      }),
    ];
  if (!damage && !isAttack) {
    const utility = getUtilityDie(spell);
    if (utility)
      return [
        roll({ name, icon: spell.icon, order: nextOrder(), notation: utility.dice, type: "other", description: headerDescription(spell) }),
      ];
    return [header(spell, nextOrder())];
  }

  const items = [header(spell, nextOrder())];
  if (isAttack) {
    const attack = (label: string, mode: RollSpec["mode"], icon: string | undefined) =>
      roll({
        name: `${name} > ${label}`,
        icon,
        order: nextOrder(),
        notation: plus("1d20", spell.attackBonus),
        type: "attack",
        rollName: name,
        mode,
      });
    items.push(
      attack("Ataque con ventaja", "advantage", roleIcons.attackAdvantage),
      attack("Ataque", null, roleIcons.attack),
      attack("Ataque con desventaja", "disadvantage", roleIcons.attackDisadvantage),
    );
  }
  if (damage) {
    items.push(
      roll({
        name: `${name} > Daño`,
        icon: roleIcons.damage,
        order: nextOrder(),
        notation: withMod(damage.dice),
        type: "damage",
        rollName: name,
      }),
    );
    const hurt = getHurtDamage(spell);
    if (hurt)
      items.push(
        roll({
          name: `${name} > Daño (herido)`,
          icon: roleIcons.damageHurt,
          order: nextOrder(),
          notation: withMod(hurt.dice),
          type: "damage",
          rollName: name,
        }),
      );
    if (isAttack)
      items.push(
        roll({
          name: `${name} > Crítico`,
          icon: roleIcons.critical,
          order: nextOrder(),
          notation: withMod(doubleDice(damage.dice)),
          type: "damage",
          rollName: name,
        }),
      );
  }
  return items;
}

/** What casts it: its only roll, a "Lanzar" action, or its attack rolls (which spend the slot). */
function withCasting(spell: Source, items: SpellItem[]): SpellItem[] {
  const level = levelOf(spell);
  const cast: SpellMeta = {
    o20_spell_name: spell.name,
    o20_spell_level: level,
    o20_concentration: !!spell.concentration,
  };
  const [first] = items;
  if (!first) return items;
  // No roll at all: the button itself casts.
  if (items.length === 1 && first.kind === "none")
    return [{ ...castItem(spell, spell.name, first.order ?? 0), meta: { o20_cast: true, ...cast } }];
  if (items.length === 1) return (Object.assign(first.meta, cast), items);
  const attacks = items.slice(1).filter((item) => item.roll?.type === "attack");
  if (attacks.length) return (attacks.forEach((item) => Object.assign(item.meta, cast)), items);
  const lanzar = castItem(spell, `${spell.name} > Lanzar`, (first.order ?? 0) + 0.5);
  Object.assign(lanzar.meta, cast);
  return [first, lanzar, ...items.slice(1)];
}

function spellItems(spell: Source, characterLevel: number, roleIcons: RoleIcons, nextOrder: () => number): SpellItem[] {
  const level = levelOf(spell);
  const baseLevel = spell.baseLevel ?? level;
  const upcastable = baseLevel > 0 && isUpcastable(spell);
  const increases = upcastable ? getUpcastIncreases(spell) : { perLevel: [], tiers: [] };
  const items = withCasting(spell, rawItems(spell, characterLevel, roleIcons, nextOrder));
  // Every item of a spell knows its level (dimmed without slots left) and how it scales.
  for (const item of items) {
    Object.assign(item.meta, {
      o20_spell_level: level,
      o20_spell_base_level: baseLevel,
    });
    setScaling(item, increases);
  }
  if (level > baseLevel) for (const item of items) if (item.kind === "roll") scaleToSlot(item, level);
  const tier = getCantripTier(spell, characterLevel);
  if (tier) for (const item of items) scaleCantrip(item, tier);
  return nestSpell(spell.name, items);
}

/**
 * A spell with several buttons is a folder of its own: its first item (the
 * spell, with its icon and description) holds the rest ("Lanzar", "Ataque",
 * "Daño"…, named without the spell's name).
 */
export function nestSpell(name: string, items: SpellItem[]): SpellItem[] {
  const [first, ...rest] = items;
  if (!first || !rest.length) return items;
  const prefix = `${name} > `;
  const { roll: _roll, ...folder } = first;
  return [
    {
      ...folder,
      kind: "folder",
      items: rest.map((item) => ({ ...item, name: item.name.startsWith(prefix) ? item.name.slice(prefix.length) : item.name })),
    },
  ];
}

export interface TileOptions {
  /** The levels the character has slots of (regular or pact). */
  slotLevels?: number[];
  /** api.characters.rollIcons(). */
  roleIcons?: RoleIcons;
  /** A level's icon (0: cantrips), for the levels a spell opens to. */
  levelIcon?: (level: number) => string | null;
  /** A spell with a single button is that button (one click), not a folder. */
  direct?: boolean;
  /**
   * "spell": a tile per spell, opening to its levels if it scales.
   * "level": a tile per level (Trucos, Nivel 1…), with the spells castable at it.
   * "tab": a tab per level, with those spells as its tiles.
   */
  groupBy?: "spell" | "level" | "tab";
}

/**
 * A level's icon: the VTT's own for that level's slots (Nivel20 serves them
 * from its site). Never one of the extension's: a roll made from a level's
 * folder takes the folder's icon into its chat message, and players
 * without the extension couldn't load it.
 */
export function levelIconOf(resources: readonly Resource[] | null | undefined, level: number): string | null {
  const slots = (resources ?? []).filter((r) => r.level === level && r.icon);
  return (slots.find((r) => r.kind === "spellSlot") ?? slots.find((r) => r.kind === "pactSlot"))?.icon ?? null;
}

/** Where a spell's tile is keyed: its tile `open20:spell:<n>`, everything inside `open20:spell:<n>:<m>`. */
export const SPELL_KEY = "open20:spell:";

/**
 * The bar's spells (only those the character can cast, `available`), in
 * the Conjuros section. By spell: each a tile with its level as a badge; one
 * castable with a higher slot opens first to the levels the character has
 * slots for, each with its rolls scaled to it. By level: a tile per level
 * with the spells castable at it (the scaling ones from lower levels too),
 * scaled to it. A spell opens to its buttons ("Lanzar", "Ataque", "Daño"…),
 * or is its single button with `direct`.
 */
export function buildSpellTiles(list: Partial<SpellList> | null | undefined, options: TileOptions = {}): SpellItem[] {
  const { slotLevels = [], roleIcons = {}, levelIcon = () => null, direct = false, groupBy = "spell" } = options;
  const characterLevel = Number(list?.characterLevel) || 0;
  const own = (list?.spells ?? [])
    .filter((s): s is Spell => !!s?.available && !!s.name)
    .map((spell, index) => ({ spell, index }))
    .sort((a, b) => levelOf(a.spell) - levelOf(b.spell) || a.index - b.index)
    .map(({ spell }) => spell);
  let order = 0;
  const nextOrder = () => ++order;
  const higherOf = (spell: Spell) => (levelOf(spell) > 0 && isUpcastable(spell) ? slotLevels.filter((slot) => slot > levelOf(spell)) : []);
  const at = (spell: Spell, level: number) => {
    const base = levelOf(spell);
    return spellItems(level === base ? spell : { ...spell, level, baseLevel: base }, characterLevel, roleIcons, nextOrder)[0];
  };
  // What the spell opens to at a level: its buttons (a single one cast with a click is "Lanzar").
  const buttons = (one: SpellItem | undefined): SpellItem[] => {
    if (!one) return [];
    if (one.kind === "folder") return one.items ?? [];
    return [{ ...one, name: one.meta.o20_cast ? "Lanzar" : buttonName(one) }];
  };
  const folder = (head: SpellItem, items: SpellItem[], meta: SpellMeta): SpellItem => ({
    key: null,
    name: head.name,
    label: head.label ?? null,
    icon: head.icon,
    description: head.description,
    kind: "folder",
    plainFolder: true,
    items,
    meta,
  });
  // A spell at one level: a folder with its buttons, or its single button (named as the spell).
  const spellAt = (spell: Spell, level: number): SpellItem => {
    const one = at(spell, level);
    const head = one ?? castItem(spell, spell.name, nextOrder());
    const items = buttons(one);
    const meta = { o20_spell_level: level, o20_spell_name: spell.name };
    const [only] = items;
    if (direct && only && items.length === 1)
      return {
        ...only,
        name: spell.name,
        label: head.label ?? null,
        icon: head.icon,
        description: head.description,
        meta: { ...only.meta, ...meta },
      };
    return folder({ ...head, name: spell.name }, items, meta);
  };
  const levelFolder = (level: number, icon: string | null | undefined, items: SpellItem[]): SpellItem => {
    const own = level > 0 ? levelIcon(level) : null;
    return {
      key: null,
      name: level > 0 ? `Nivel ${level}` : "Trucos",
      label: own ? "\u200b" : null,
      icon: own ?? icon ?? null,
      description: null,
      kind: "folder",
      plainFolder: true,
      items,
      // Without the VTT's picture of its level, the badge says it.
      meta: own ? { o20_spell_level: level } : { o20_spell_level: level, o20_badge: levelBadge(level) },
    };
  };

  const levels = [...new Set([...own.map(levelOf), ...own.flatMap(higherOf)])].sort((a, b) => a - b);
  const castableAt = (level: number) => own.filter((s) => levelOf(s) === level || higherOf(s).includes(level));
  const tiles: SpellItem[] =
    groupBy === "level"
      ? levels.map((level) => {
          const spells = castableAt(level);
          return levelFolder(
            level,
            spells[0]?.icon,
            spells.map((s) => spellAt(s, level)),
          );
        })
      : groupBy === "tab"
        ? levels.flatMap((level) =>
            castableAt(level).map((s) => {
              const tile = spellAt(s, level);
              // Its level's badge too: in Todo the same spell may be there at several levels.
              return {
                ...tile,
                tab: { id: `level-${level}`, label: level > 0 ? `Nivel ${level}` : "Trucos" },
                meta: { ...tile.meta, o20_badge: levelBadge(level) },
              };
            }),
          )
        : own.map((spell) => {
            const base = levelOf(spell);
            const higher = higherOf(spell);
            const meta = { o20_spell_level: base, o20_spell_name: spell.name, o20_badge: levelBadge(base) };
            if (!higher.length) {
              const tile = spellAt(spell, base);
              return { ...tile, meta: { ...tile.meta, ...meta } };
            }
            const head = at(spell, base) ?? castItem(spell, spell.name, nextOrder());
            return folder(
              { ...head, name: spell.name },
              [base, ...higher].map((level) => ({
                ...levelFolder(level, spell.icon, buttons(at(spell, level))),
                meta: { o20_spell_level: level },
              })),
              meta,
            );
          });
  return tiles.map((tile, n) => {
    let m = 0;
    const keyed = (list: SpellItem[] | undefined) => {
      for (const item of list ?? []) {
        item.key = `${SPELL_KEY}${n}:${m++}`;
        keyed(item.items);
      }
    };
    keyed(tile.items);
    return { ...tile, key: `${SPELL_KEY}${n}`, section: "spells", order: n + 1 };
  });
}

/** A lone roll inside its spell's folder, by what it does. */
function buttonName(item: SpellItem): string {
  const type = item.roll?.type;
  return type === "healing" ? "Curación" : type === "damage" ? "Daño" : type === "attack" ? "Ataque" : "Lanzar";
}

/** A spell level as its tile's badge, like the slots in Nivel20's sheet: a roman numeral, an empty square for cantrips. */
export const levelBadge = (level: number) =>
  level > 0 ? (["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX"][level - 1] ?? String(level)) : ":square:";

/** The levels a character has slots of (regular or pact), ascending. */
export const slotLevelsOf = (resources: readonly Resource[] | null | undefined): number[] =>
  [
    ...new Set(
      (resources ?? [])
        .filter((r) => (r.kind === "spellSlot" || r.kind === "pactSlot") && Number(r.level) >= 1 && Number(r.level) <= 9 && r.max > 0)
        .map((r) => Number(r.level)),
    ),
  ].sort((a, b) => a - b);
