/*
 * Nivel20 adapter — the tokens' shared data (tokens.meta, the tokens'
 * characters): in the extensions API's room data, the only place the API
 * lets the GM write something everyone reads. Nivel20 doesn't let it write
 * on the tokens themselves.
 *
 * - By token instanceId (the server's, it survives reloads), spread over a
 *   few keys: a key holds 4 KB at most.
 * - Only the GM writes. Every write re-reads its key and applies just that
 *   change (another tab of the GM may have written meanwhile).
 * - The room data lives in the server's memory: it's lost when the room
 *   closes or the server restarts. The GM's browser keeps a copy of each key
 *   (localStorage, by room) and puts back whatever the room lost when the GM
 *   connects.
 * - data.changed only says which key changed: it's read again.
 *
 * Room data is readable by everyone in the room, whatever they see: so
 * only what any player could be told (which character, which player).
 */
import type { ExtensionsSession } from "./extensions.ts";

type Entries = Record<string, Record<string, string>>;

const SHARDS = 4;
const keyOf = (instanceId: string) => {
  let hash = 0;
  for (const char of instanceId) hash = (hash * 31 + char.charCodeAt(0)) | 0;
  return `meta.${Math.abs(hash) % SHARDS}`;
};
const KEYS = Array.from({ length: SHARDS }, (_, i) => `meta.${i}`);

const values = new Map<string, Entries>();
const listeners = new Set<(instanceIds: string[]) => void>();
let loading: Promise<void> | null = null;

const backupKey = (sdk: ExtensionsSession, key: string) => `nivel21:room:${sdk.context().roomId}:${key}`;

function backup(sdk: ExtensionsSession, key: string, value: Entries) {
  if (!sdk.context().player.isGameMaster) return;
  try {
    if (Object.keys(value).length) localStorage.setItem(backupKey(sdk, key), JSON.stringify(value));
    else localStorage.removeItem(backupKey(sdk, key));
  } catch {
    // storage full or blocked: the room still has it
  }
}

function restored(sdk: ExtensionsSession, key: string): Entries | null {
  try {
    const saved = localStorage.getItem(backupKey(sdk, key));
    return saved ? (JSON.parse(saved) as Entries) : null;
  } catch {
    return null;
  }
}

const asEntries = (value: unknown): Entries => (value && typeof value === "object" ? (value as Entries) : {});

/** Reads a key (retrying while the room's rate limit holds it back). */
async function read(sdk: ExtensionsSession, key: string) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await sdk.data.get({ scope: "room", key });
    } catch (error) {
      if (attempt >= 4 || (error as { code?: string }).code !== "RATE_LIMITED") throw error;
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
  }
}

/** Takes a key in and says which tokens changed. */
function take(key: string, next: Entries) {
  const before = values.get(key) ?? {};
  values.set(key, next);
  const changed = [...new Set([...Object.keys(before), ...Object.keys(next)])].filter(
    (id) => JSON.stringify(before[id] ?? null) !== JSON.stringify(next[id] ?? null),
  );
  if (changed.length) for (const fn of listeners) fn(changed);
}

async function refresh(sdk: ExtensionsSession, key: string) {
  const got = await read(sdk, key);
  let value = asEntries(got.value);
  if (!got.exists && sdk.permissions().writeRoomData) {
    // The room lost it (it closed, or the server restarted): the GM's copy goes back.
    const saved = restored(sdk, key);
    if (saved) {
      await sdk.data.set({ scope: "room", key, value: saved, expectedRevision: got.revision }).catch(() => {});
      value = saved;
    }
  }
  if (got.exists) backup(sdk, key, value);
  take(key, value);
}

/** Loads every key once, and keeps them up to date. */
export function loadRoomData(sdk: ExtensionsSession): Promise<void> {
  loading ??= (async () => {
    sdk.on<{ key: string }>("data.changed", ({ key }) => {
      if (KEYS.includes(key)) void refresh(sdk, key).catch(() => {});
    });
    for (const key of KEYS) await refresh(sdk, key);
  })();
  loading.catch(() => (loading = null));
  return loading;
}

/** A token's data (by its instanceId). */
export const metaOf = (instanceId: string): Record<string, string> => ({ ...values.get(keyOf(instanceId))?.[instanceId] });

/** fn(instanceIds) when some tokens' data changes. */
export function onMetaChange(fn: (instanceIds: string[]) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** GM only: sets (or, with null, removes) one value of a token. */
export async function writeMeta(sdk: ExtensionsSession, instanceId: string, name: string, value: string | null): Promise<boolean> {
  if (!sdk.permissions().writeRoomData) return false;
  const key = keyOf(instanceId);
  for (let attempt = 0; attempt < 3; attempt++) {
    const got = await read(sdk, key);
    const next = asEntries(got.value);
    const own = { ...next[instanceId] };
    if (value === null) delete own[name];
    else own[name] = value;
    if (Object.keys(own).length) next[instanceId] = own;
    else delete next[instanceId];
    try {
      if (Object.keys(next).length) await sdk.data.set({ scope: "room", key, value: next, expectedRevision: got.revision });
      else if (got.exists) await sdk.data.remove({ scope: "room", key, expectedRevision: got.revision });
      backup(sdk, key, next);
      take(key, next);
      return true;
    } catch (error) {
      // Someone wrote first: read it again and apply this change over theirs.
      if ((error as { code?: string }).code !== "CONFLICT") throw error;
    }
  }
  return false;
}
