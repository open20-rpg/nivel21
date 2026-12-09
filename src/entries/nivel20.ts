/* The runtime on Nivel20's pages: its adapter, the SDK and the features. */
import { createNivel20Adapter } from "../adapters/nivel20/index.ts";
import { FEATURES, TABS } from "../features/index.ts";
import { boot } from "../sdk/sdk.ts";

void boot(createNivel20Adapter, FEATURES, TABS).catch((error: unknown) => console.error("[Nivel21] no pudo arrancar:", error));
