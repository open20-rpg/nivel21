/*
 * Nivel20 adapter — characters: the combat tracker's rows (tracker.ts) and
 * the character sheets (sheets.ts), as Nivel20 shows them to this user.
 * Which token is which character: the GM's assignments, in the room data
 * (roomdata.ts).
 */
import type { VttAdapter } from "../../sdk/adapter.ts";
import { api, notYet, page } from "../../sdk/implementation.ts";
import type { CharacterRef } from "../../sdk/types.ts";
import { spellsOf } from "./formats.ts";
import { metaOf, writeMeta } from "./roomdata.ts";
import { sheetOf } from "./sheets.ts";
import { withRoomData } from "./tokens.ts";
import { gameSystem, onTrackerChange, selectRow, trackerEntries, trackerEntry } from "./tracker.ts";

// Nivel20's images for each kind of roll (the ones its own bar uses).
const ROLL_ICONS: Readonly<Record<string, string>> = {
  attackAdvantage: "https://nivel20.com/images/7112/medium-749cc544662137abc13fb96ed70bdf5a1b127612.png?1709970382",
  attack: "https://nivel20.com/images/86/medium-f80e36f12565902b24b7ccdacd9e8a264a2e8cc6.png?1637056627",
  attackDisadvantage: "https://nivel20.com/images/7113/medium-4c63e5bcaa54ac0ac8029bea5badb3d63325ffca.png?1709970387",
  damage: "https://nivel20.com/images/33/medium-7aa567b6a48d512ddb7f7a128fcbdb276800e108.png?1637056502",
  critical: "https://nivel20.com/images/34/medium-68ad0ad54f6c5f689bd6bdf4d34eb2f70fff7838.png?1637056503",
  damageHurt: "https://nivel20.com/images/34/medium-68ad0ad54f6c5f689bd6bdf4d34eb2f70fff7838.png?1637056503",
};

/** How a token's character is kept in its shared data (tokens.meta): "character:12:0". */
const LINK = "char";
const linkOf = (value: string | undefined): CharacterRef | null => {
  const [type, id, index] = value?.split(":") ?? [];
  return (type === "character" || type === "creature") && id ? { type, id, index: Number(index) || 0 } : null;
};

export const characters: VttAdapter["characters"] = {
  list: page(["#tracking-rows: sus filas y los datos (jQuery) de sus barras de vida"], async () => trackerEntries()),
  get: page(["#tracking-rows: la fila del personaje y los datos (jQuery) de su barra de vida"], async (ref) => trackerEntry(ref)),
  selected: notYet("characters.selected"),
  select: page(["#tracking-rows: un clic en la fila del personaje (.selected: la elegida)"], async (ref) => selectRow(ref)),
  isVisible: notYet("characters.isVisible"),
  onChange: page(["#tracking-rows (sus cambios)"], onTrackerChange),
  onInventoryChange: notYet("characters.onInventoryChange"),
  forTokens: api(["tokens.list()", "data.get(): el personaje de cada token, que asignó el GM"], async (tokenIds) => {
    // Nivel20 has its own link (a token made from a character), but the API doesn't give it.
    const sdk = await withRoomData();
    const out: Record<string, CharacterRef> = {};
    for (const token of sdk.tokens.list()) {
      if (tokenIds && !tokenIds.includes(token.id)) continue;
      const ref = linkOf(metaOf(token.instanceId)[LINK]);
      // Only characters the user sees in the tracker.
      const entry = ref && trackerEntry(ref);
      if (entry) out[token.id] = { type: entry.type, id: entry.id, index: entry.index };
    }
    return out;
  }),
  linkToken: api(["tokens.get()", "data.set() (solo el GM)"], async (tokenId, ref) => {
    const sdk = await withRoomData();
    const token = sdk.tokens.get(tokenId);
    if (!token) return false;
    return writeMeta(sdk, token.instanceId, LINK, ref ? `${ref.type}:${ref.id}:${ref.index}` : null);
  }),
  damage: notYet("characters.damage"),
  heal: notYet("characters.heal"),
  setTempHp: notYet("characters.setTempHp"),
  setResourceUsed: notYet("characters.setResourceUsed"),
  addCondition: notYet("characters.addCondition"),
  removeCondition: notYet("characters.removeCondition"),
  setActiveSpell: notYet("characters.setActiveSpell"),
  removeActiveSpell: notYet("characters.removeActiveSpell"),
  setMaxHp: notYet("characters.setMaxHp"),
  setNotes: notYet("characters.setNotes"),
  searchConditions: notYet("characters.searchConditions"),
  saveBonus: notYet("characters.saveBonus"),
  initiativeRoll: notYet("characters.initiativeRoll"),
  openSheet: notYet("characters.openSheet"),
  openResources: notYet("characters.openResources"),
  isPlaceholderImage: notYet("characters.isPlaceholderImage"),
  rollIcons: page(["URLs fijas de las imágenes que usa la barra de Nivel20 para cada tirada"], async () => ({ ...ROLL_ICONS })),
  spells: page(
    ["GET /…/characters/<id>.json (la hoja, printable_hash.spell_books)", "el enlace a la hoja en #tracking-rows"],
    async (charId) => spellsOf(await sheetOf(charId), { origin: location.origin, gameSystem: gameSystem() }),
  ),
  features: notYet("characters.features"),
  money: {
    get: notYet("characters.money.get"),
    set: notYet("characters.money.set"),
  },
  inventory: {
    canEdit: notYet("characters.inventory.canEdit"),
    list: notYet("characters.inventory.list"),
    setQuantity: notYet("characters.inventory.setQuantity"),
    remove: notYet("characters.inventory.remove"),
    refresh: notYet("characters.inventory.refresh"),
    editUrl: notYet("characters.inventory.editUrl"),
  },
};
