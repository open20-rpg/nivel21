/*
 * Nivel20 adapter — its extensions API (v2): one session for the whole
 * adapter, opened the first time something needs it (on the board, as soon
 * as it's ready).
 *
 * Nivel20 uses: window.tabletopV2.extensions (window.vtt.extensions on the
 * standalone board), once the board has loaded.
 */

/** What the adapter uses of a v2 session. */
export interface ExtensionsSession {
  context(): { roomId: string; player: ExtensionPlayer };
  capabilities(): Record<string, boolean>;
  permissions(): Record<string, boolean>;
  on<T>(event: string, fn: (data: T) => void): () => void;
  players: { list(): ExtensionPlayer[] };
  tokens: { list(): ExtensionToken[]; get(id: string): ExtensionToken | null; selected(): ExtensionToken[] };
  measurements: { config(): ExtensionMeasurementConfig };
  board: {
    tokenAt(point: { x: number; y: number }): string | null;
    worldToScreen(point: { x: number; y: number; z: number }): { x: number; y: number; behindCamera: boolean } | null;
    screenToWorld(point: { x: number; y: number }, planeY?: number): { x: number; y: number; z: number } | null;
  };
  camera: {
    get(): ExtensionCamera;
    move(patch: Partial<ExtensionCamera>): void;
    share(options: { view: ExtensionCamera; target?: "others" | "room" }): void;
    lockRotation(): { release(): void };
  };
  decorations: {
    create(options: Record<string, unknown>): string;
    remove(handle: string): void;
  };
  restrictions: {
    create(options: { tokenId: string; hidden?: boolean; unselectable?: boolean }): string;
    remove(handle: string): void;
  };
  data: {
    get(options: { scope: "room"; key: string }): Promise<{ revision: string; exists: boolean; value: unknown }>;
    set(options: { scope: "room"; key: string; value: unknown; expectedRevision: string }): Promise<{ revision: string }>;
    remove(options: { scope: "room"; key: string; expectedRevision: string }): Promise<{ revision: string }>;
  };
}

/** The scene's measuring settings and grid (what the map's "Tamaño de la rejilla" says). */
export interface ExtensionMeasurementConfig {
  units: string | null;
  unitScale: number | null;
  distanceMode: string | null;
  grid: { enabled: boolean; basisU: { x: number; y: number; z: number } } | null;
}

export interface ExtensionPlayer {
  id: string;
  sessionId: string;
  name: string;
  isMe: boolean;
  isGameMaster: boolean;
}

export interface ExtensionToken {
  id: string;
  /** Persistent: the server's, it survives reloads (the id is the token's current network id). */
  instanceId: string;
  name?: string;
  position: { x: number; y: number; z: number };
  /** Euler degrees; y: around the vertical. */
  scale: { x: number; y: number; z: number };
  visibility: string;
  selectable: boolean;
}

export interface ExtensionCamera {
  pitch: number;
  yaw: number;
  distance: number;
  force2D: boolean;
  orthoHeight: number;
  pivotPoint: { x: number; y: number; z: number };
}

interface ExtensionsApi {
  connect(options: { apiVersion: 2; id: string }): Promise<ExtensionsSession>;
}

let session: Promise<ExtensionsSession> | null = null;
let open: ExtensionsSession | null = null;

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
          open = await api.connect({ apiVersion: 2, id: "nivel21" });
          return open;
        } catch {
          // not in the room yet
        }
      }
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  })();
  return session;
}

/** The session if it's already open (for what has to answer right away). */
export const openSession = (): ExtensionsSession | null => open;
