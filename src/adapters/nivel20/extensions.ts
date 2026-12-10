/*
 * Nivel20 adapter — its extensions API (v2): one session for the whole
 * adapter, opened the first time something needs it.
 *
 * Nivel20 uses: window.tabletopV2.extensions (window.vtt.extensions on the
 * standalone board), once the board has loaded.
 */

/** What the adapter uses of a v2 session. */
export interface ExtensionsSession {
  tokens: { list(): ExtensionToken[] };
  on<T>(event: string, fn: (data: T) => void): () => void;
}

export interface ExtensionToken {
  id: string;
  name: string;
  position: { x: number; y: number; z: number };
  scale: { x: number; y: number; z: number };
  visibility: string;
}

interface ExtensionsApi {
  connect(options: { apiVersion: 2; id: string }): Promise<ExtensionsSession>;
}

let session: Promise<ExtensionsSession> | null = null;

/** The API, once the board has it (its getter throws until then). */
function extensionsApi(): ExtensionsApi | null {
  const w = window as unknown as { tabletopV2?: { extensions?: ExtensionsApi }; vtt?: { extensions?: ExtensionsApi } };
  try {
    return w.tabletopV2?.extensions ?? w.vtt?.extensions ?? null;
  } catch {
    return null;
  }
}

/** The session: waits for the board to load the API and join the room (NOT_CONNECTED until then). */
export function extensions(): Promise<ExtensionsSession> {
  session ??= (async () => {
    for (;;) {
      const api = extensionsApi();
      if (api) {
        try {
          return await api.connect({ apiVersion: 2, id: "nivel21" });
        } catch {
          // not in the room yet
        }
      }
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  })();
  return session;
}
