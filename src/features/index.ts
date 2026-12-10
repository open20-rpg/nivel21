/*
 * The features, in the order the configuration shows them. They come back
 * one by one as the adapter implements what they need.
 */
import type { FeatureDefinition } from "../sdk/feature.ts";
import type { SettingsTab } from "../sdk/types.ts";
import spells from "./bar/spells/index.ts";
import healthPlaques from "./tokens/health-plaques/index.ts";

export const FEATURES: readonly FeatureDefinition[] = [spells, healthPlaques];

/** The configuration's tabs (a module each), added with its first feature. */
export const TABS: readonly SettingsTab[] = [
  { id: "barra", label: "Barra de acciones" },
  { id: "personajes", label: "Personajes" },
];
