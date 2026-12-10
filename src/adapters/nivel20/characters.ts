/*
 * Nivel20 adapter — characters: the combat tracker's rows (tracker.ts) and
 * the character sheets (sheets.ts), as Nivel20 shows them to this user.
 */
import type { VttAdapter } from "../../sdk/adapter.ts";
import { notYet, page } from "../../sdk/implementation.ts";
import type { CharacterRef } from "../../sdk/types.ts";
import { tokenLink } from "./decorations.ts";
import { extensions } from "./extensions.ts";
import { spellsOf } from "./formats.ts";
import { sheetOf } from "./sheets.ts";
import { gameSystem, trackerEntry } from "./tracker.ts";

// Nivel20's images for each kind of roll (the ones its own bar uses).
const ROLL_ICONS: Readonly<Record<string, string>> = {
  attackAdvantage: "https://nivel20.com/images/7112/medium-749cc544662137abc13fb96ed70bdf5a1b127612.png?1709970382",
  attack: "https://nivel20.com/images/86/medium-f80e36f12565902b24b7ccdacd9e8a264a2e8cc6.png?1637056627",
  attackDisadvantage: "https://nivel20.com/images/7113/medium-4c63e5bcaa54ac0ac8029bea5badb3d63325ffca.png?1709970387",
  damage: "https://nivel20.com/images/33/medium-7aa567b6a48d512ddb7f7a128fcbdb276800e108.png?1637056502",
  critical: "https://nivel20.com/images/34/medium-68ad0ad54f6c5f689bd6bdf4d34eb2f70fff7838.png?1637056503",
  damageHurt: "https://nivel20.com/images/34/medium-68ad0ad54f6c5f689bd6bdf4d34eb2f70fff7838.png?1637056503",
};

export const characters: VttAdapter["characters"] = {
  list: notYet("characters.list"),
  get: page(["#tracking-rows: la fila del personaje y los datos (jQuery) de su barra de vida"], async (ref) => trackerEntry(ref)),
  selected: notYet("characters.selected"),
  select: notYet("characters.select"),
  isVisible: notYet("characters.isVisible"),
  onChange: page(["#tracking-rows (sus cambios)"], (fn) => {
    // Any change in the tracker (HP, conditions, rows), at most once per frame.
    let queued = false;
    const observer = new MutationObserver(() => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => {
        queued = false;
        fn();
      });
    });
    let target: Element | null = null;
    const watch = () => {
      const now = document.querySelector("#tracking-rows");
      if (now === target) return;
      observer.disconnect();
      target = now;
      if (now) observer.observe(now, { subtree: true, childList: true, attributes: true, characterData: true });
      fn();
    };
    watch();
    const timer = setInterval(watch, 1000);
    return () => {
      clearInterval(timer);
      observer.disconnect();
    };
  }),
  onInventoryChange: notYet("characters.onInventoryChange"),
  forTokens: page(
    ["tokens.list() (los que el usuario ve)", "la app de PlayCanvas: metadata.tokenizable_type/id de cada token"],
    async (tokenIds) => {
      const visible = (await extensions()).tokens.list().map((t) => t.id);
      const ids = tokenIds ? visible.filter((id) => tokenIds.includes(id)) : visible;
      const out: Record<string, CharacterRef> = {};
      for (const id of ids) {
        const link = await tokenLink(id);
        if (link) out[id] = { type: link.type === "character" ? "character" : "creature", id: link.id, index: 0 };
      }
      return out;
    },
  ),
  linkToken: notYet("characters.linkToken"),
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
