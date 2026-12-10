/* Nivel20 adapter — ui: the "Nivel21" menu (menu.ts) and the board's context menu (contextmenu.ts); the rest is still pending. */
import type { VttAdapter } from "../../sdk/adapter.ts";
import { addContextMenu } from "./contextmenu.ts";
import { addMenuItem, setMenuActive } from "./menu.ts";
import { notYet, page as viaPage } from "../../sdk/implementation.ts";

export const ui: VttAdapter["ui"] = {
  menu: {
    add: viaPage(
      [
        "#tabletop-toolbar .hud-rail: una .hud-tab propia",
        "#hud-options: una section[data-options] propia",
        "data-folded / aria-expanded de las pestañas",
      ],
      addMenuItem,
    ),
    setActive: viaPage(["aria-pressed del botón, como los interruptores de Nivel20 (Sala › Modo oscuro)"], setMenuActive),
  },
  toolbar: {
    add: notYet("ui.toolbar.add"),
    setActive: notYet("ui.toolbar.setActive"),
  },
  contextMenu: {
    add: viaPage(
      [
        "#application-canvas: clic derecho (sin arrastrar) o toque largo",
        "board.tokenAt() y board.screenToWorld(): dónde se abrió",
        "tokens.selected(), camera.get(), context().player.isGameMaster",
      ],
      addContextMenu,
    ),
  },
  region: {
    hide: notYet("ui.region.hide"),
    rect: notYet("ui.region.rect"),
  },
  controls: {
    set: notYet("ui.controls.set"),
  },
  dock: notYet("ui.dock"),
  decorateText: notYet("ui.decorateText"),
  interceptContent: notYet("ui.interceptContent"),
  form: notYet("ui.form"),
  openContent: notYet("ui.openContent"),
};
