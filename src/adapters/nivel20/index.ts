/*
 * Nivel20 adapter: the VttAdapter contract (src/sdk/adapter.ts) on
 * Nivel20's pages, one file per area. Nothing else in the toolkit knows
 * Nivel20 exists. INTERNALS.md lists what of Nivel20 each area uses.
 */
import type { VttAdapter } from "../../sdk/adapter.ts";
import { bar } from "./bar.ts";
import { board } from "./board.ts";
import { broadcast } from "./broadcast.ts";
import { camera } from "./camera.ts";
import { characters } from "./characters.ts";
import { chat } from "./chat.ts";
import { dice } from "./dice.ts";
import { measure } from "./measure.ts";
import { overlay } from "./overlay.ts";
import { page } from "./page.ts";
import { scene } from "./scene.ts";
import { tokens } from "./tokens.ts";
import { ui } from "./ui.ts";

// The pages the adapter runs on: the board, character sheets and the action-bar editor.
const PAGES = /^https:\/\/nivel20\.com\/(tabletop\/[^/]+|(games\/[^/]+\/(campaigns\/[^/]+\/)?)?characters\/\d+)/;

/** The adapter for this page, or null if Nivel20 isn't here. */
export function createNivel20Adapter(href = location.href): VttAdapter | null {
  if (!PAGES.test(href)) return null;
  return {
    id: "nivel20",
    name: "Nivel20",
    ...page,
    broadcast,
    ui,
    tokens,
    board,
    overlay,
    scene,
    camera,
    measure,
    characters,
    bar,
    chat,
    dice,
  };
}
