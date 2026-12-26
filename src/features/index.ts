/*
 * The features, in the order the configuration shows them. They come back
 * one by one as the adapter implements what they need.
 */
import type { FeatureDefinition } from "../sdk/feature.ts";
import type { SettingsTab } from "../sdk/types.ts";
import actions from "./bar/actions/index.ts";
import spells from "./bar/spells/index.ts";
import cameraLock from "./board/camera-lock/index.ts";
import cameraMode from "./board/camera-mode/index.ts";
import centerCameraHere from "./board/center-camera-here/index.ts";
import dmScreen from "./board/dm-screen/index.ts";
import notes from "./board/notes/index.ts";
import straightenCamera from "./board/straighten-camera/index.ts";
import assignCharacter from "./tokens/assign-character/index.ts";
import assignPlayer from "./tokens/assign-player/index.ts";
import aura from "./tokens/aura/index.ts";
import healthBar from "./tokens/health-bar/index.ts";

export const FEATURES: readonly FeatureDefinition[] = [
  spells,
  actions,
  straightenCamera,
  centerCameraHere,
  cameraLock,
  cameraMode,
  assignPlayer,
  assignCharacter,
  healthBar,
  aura,
  notes,
  dmScreen,
];

/** The configuration's tabs (a module each), added with its first feature. */
export const TABS: readonly SettingsTab[] = [
  { id: "barra", label: "Barra de acciones" },
  { id: "tablero", label: "Tablero" },
];
