/* Nivel20 adapter — ui: the "Nivel21" menu (menu.ts); the rest is still pending. */
import type { VttAdapter } from "../../sdk/adapter.ts";
import { addMenuItem } from "./menu.ts";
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
  },
  toolbar: {
    add: notYet("ui.toolbar.add"),
    setActive: notYet("ui.toolbar.setActive"),
  },
  contextMenu: {
    add: notYet("ui.contextMenu.add"),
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
