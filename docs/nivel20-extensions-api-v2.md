# Extension developer guide (API v2)

Use the SDK to read the visible board, react to player interactions, control cameras, move eligible tokens, add local decorations and restrictions, exchange messages, and share temporary room data. All reads return detached data; extensions receive no engine objects, application references or direct access to native board state.

Local presentation affects only your board. Camera sharing, token movement and retained measurements use native board behavior. Messages and room data are scoped to an extension ID; room data is public to room participants and only the GM can write it. Durable or private extension data belongs in browser-managed storage.

## Contents

- [Getting started](#getting-started)
  - [Connection and startup](#connect-your-extension)
  - [Capabilities and permissions](#capabilities-and-permissions)
- [Session lifecycle and events](#session-lifecycle-and-events)
- [Room and player information](#room-and-player-information)
- [Board geometry and picking](#board-geometry-and-picking)
- [Tokens and interactions](#tokens-and-interactions)
  - [Read tokens and selection](#read-tokens-and-selection)
  - [Observe clicks and drags](#observe-clicks-and-drags)
  - [Move and cancel token routes](#move-and-cancel-token-routes)
  - [Movement console walkthrough](#movement-console-walkthrough)
- [Camera controls](#camera-controls)
  - [Local view and rotation locks](#local-view-and-focus)
  - [Share a view as GM](#share-a-camera-view-gm-only)
  - [Camera console walkthrough](#camera-console-walkthrough)
- [Local decorations and restrictions](#local-decorations-and-restrictions)
  - [Decoration shapes](#add-local-decorations)
  - [Visibility and selection restrictions](#apply-local-restrictions)
  - [Presentation console walkthrough](#presentation-console-walkthrough)
- [Measurements](#measurements)
- [Messaging](#messaging)
- [Shared room data](#shared-room-data)
  - [Read, write and reconcile changes](#read-and-list-keys)
  - [Lifetime and browser persistence](#lifetime-and-browser-persistence)
  - [Room data console walkthrough](#room-data-console-walkthrough)
- [Errors and limits](#errors-and-limits)
- [API reference and types](#api-reference-and-types)
- [Manual integration checks](#manual-integration-checks)

## Getting started

The examples in this guide are independent unless a walkthrough explicitly says to run blocks in order. General recipes assume an active `sdk` session. Console walkthroughs create their own named session and include cleanup; do not connect twice with the same ID. JavaScript snippets with top-level `await` run in DevTools or an async/module context.

Use numeric `apiVersion: 2`; v1 connections are rejected. The SDK version is independent of the board client's release version. Token editing beyond movement, native extension panels, chat/combat integration and durable server storage are outside this API.

### Connect your extension

The standalone entry point is `window.vtt.extensions`; Nivel20 exposes the same SDK through `window.tabletopV2.extensions`. Run in the page context that owns that API, or in the board frame when it runs in an iframe. An isolated content script cannot directly read the page's JavaScript variables; arrange page-context execution through your browser extension's integration mechanism. The SDK does not provide a DOM message bridge.

Once the board is connected to a room:

```js
const api = window.tabletopV2?.extensions ?? window.vtt?.extensions;
if (!api) throw new Error("Extension SDK is unavailable in this context.");

const sdk = await api.connect({
  id: "com.example.board-helper",
  apiVersion: 2,
});

console.log("Connected to room:", sdk.context().roomId);
console.log("Visible tokens:", sdk.tokens.list());
```

Choose a stable extension ID, preferably in reverse-domain form. IDs must be 3–64 characters, start with a lowercase ASCII letter or digit, and contain only lowercase ASCII letters, digits, `.`, `_`, or `-`. Every installation that wants to exchange messages must use the same ID. Only one active session with that ID is allowed per board instance.

`connect()` subscribes to your extension's messaging channel and requires a compatible server. It returns a promise. Snapshot reads, camera operations (including sharing), movement cancellation, and listener registration are synchronous. Starting a token route returns a promise that settles when local execution ends. Room data operations, shared measurement commands, sending messages and closing the session also return promises.

The model viewer does not expose this API. For an embedded board instance, use its API object's `extensions` property instead of the window global. `window.extensions` is also available on the standalone board, but prefer `window.vtt.extensions`.

### Startup and reconnection

API availability and room connectivity are separate. `window.publicApiReady` means the public APIs exist; it does not mean a room is connected.

Listen for the public `network:room:connected` DOM event and also attempt connection immediately in case your extension loads after the board. Defer event-triggered connection until the next task so the board can finish its own connection handlers. The example below serializes attempts and creates a fresh session after a disconnect:

```js
function installBoardHelper({ getApi = () => window.tabletopV2?.extensions ?? window.vtt?.extensions, eventTarget = document } = {}) {
  let sdk = null;
  let stopped = false;
  let queue = Promise.resolve();

  function scheduleConnection() {
    queue = queue
      .then(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
        const api = getApi();
        if (stopped || sdk || !api) return;

        const session = await api.connect({
          id: "com.example.board-helper",
          apiVersion: 2,
        });
        if (stopped) {
          await session.close();
          return;
        }
        sdk = session;

        session.on("closed", ({ reason }) => {
          if (sdk === session) sdk = null;
          console.log("Extension session closed:", reason);
        });
        session.on("selection.changed", ({ tokenIds }) => {
          console.log("Selected visible token IDs:", tokenIds);
        });

        // Events do not guarantee an initial snapshot.
        console.log("Initial selection:", session.tokens.selected());
      })
      .catch((error) => {
        if (error.code !== "NOT_CONNECTED" && error.code !== "DISCONNECTED") {
          console.error("Could not connect the extension:", error);
        }
      });
  }

  eventTarget.addEventListener("network:room:connected", scheduleConnection);
  scheduleConnection();

  return async function uninstall() {
    stopped = true;
    eventTarget.removeEventListener("network:room:connected", scheduleConnection);
    await queue;
    if (sdk) await sdk.close();
  };
}

const uninstall = installBoardHelper();
// When disabling your integration: await uninstall();
```

Use this lifecycle example instead of the quick-start connection, not alongside it with the same ID. For an embedded instance, pass its canvas as `eventTarget` and a `getApi` function that returns its public `extensions` facade.

A disconnected or disposed session cannot be reused. Register listeners again on the new session. Messages are not automatically replayed after reconnection, and failed connection attempts are not retried indefinitely by this example.

### Capabilities and permissions

```js
const features = sdk.capabilities();
const permissions = sdk.permissions();
if (features["camera.rotationLock"] && permissions.controlLocalCamera) {
  const lock = sdk.camera.lockRotation();
  try {
    // Keep the view orientation stable during your extension's interaction.
    console.log(sdk.camera.get());
  } finally {
    lock.release();
  }
}
```

Capabilities describe implemented features; permissions describe operations the current user may perform through this SDK. Neither is proof of authorization for a server command. Re-read when needed. The present policy permits connected players to read the filtered board, control their own camera, customize local presentation, send quota-limited messages and manage retention/removal of measurements owned by their exact connection. Token movement has its own local capability and follows the board’s current control policy. It does not grant other token editing privileges.

| Capability                    | Methods or events                                                                               |
| ----------------------------- | ----------------------------------------------------------------------------------------------- |
| `tokens.read`, `players.read` | Token/selection and player snapshots.                                                           |
| `camera.local`                | Read, move and focus the local camera.                                                          |
| `camera.share`                | GM-only camera pushes through the existing native camera controls.                              |
| `tokens.movement`             | Start/cancel local routes using native authority, collisions and transform synchronization.     |
| `messages.ephemeral`          | Subscribe and send through the bounded room relay.                                              |
| `board.geometry`              | Viewport, plane projection, map and grid geometry.                                              |
| `board.picking`               | Inspect visible token colliders. Requires a physics system.                                     |
| `measurements.read`           | Measurement list, configuration and events. Requires the room's measurement collection.         |
| `tokens.interactions`         | Observe native token clicks and drag lifecycles.                                                |
| `camera.rotationLock`         | Acquire a local input rotation constraint.                                                      |
| `decorations.local`           | Create/update/remove bounded local shapes anchored to visible tokens.                           |
| `tokens.restrictions`         | Create/update/remove session-owned local hide/selection restrictions.                           |
| `measurements.retain`         | Retain/remove existing own measurements. Negotiated with the server on connection.              |
| `data.room`                   | Read shared room data; GM-only writes; scoped change notifications. Negotiated with the server. |

`permissions()` returns `{readVisibleBoard, controlLocalCamera, shareCamera, moveTokens, sendRoomMessages, customizeLocalBoard, manageOwnMeasurements, readRoomData, writeRoomData}`. Connected players may read room data; only the board's GM may write it or share a camera. `moveTokens` is advisory: choose a visible, selectable token and handle failure to obtain native control. Temporary ownership grants no additional editing rights. Unavailable optional methods and event registrations throw `UNSUPPORTED_FEATURE`; unavailable scene data may instead return `null` or `NOT_READY` as specified below. Do not infer feature support from the board's release version. An older relay can support messaging while `measurements.retain` or `data.room` remains false; deploy the updated server and reconnect before using those commands.

## Session lifecycle and events

### Event payloads

| Event                        | Payload                                                                                                 |
| ---------------------------- | ------------------------------------------------------------------------------------------------------- |
| `selection.changed`          | `{tokenIds: string[]}`                                                                                  |
| `tokens.changed`             | `{tokens: ExtensionToken[]}` containing all currently visible tokens.                                   |
| `players.changed`            | `{players: ExtensionPlayer[]}` containing connected players.                                            |
| `board.changed`              | `{map: ExtensionMap \| null, viewport: ExtensionViewport}`                                              |
| `measurements.changed`       | `{measurements: ExtensionMeasurement[]}`                                                                |
| `measurements.configChanged` | `{config: ExtensionMeasurementConfig}`                                                                  |
| `token.click`                | Visible token ID, position and input data.                                                              |
| `token.drag`                 | `start`, `move`, `end` or `cancel`; see [clicks and drags](#observe-clicks-and-drags).                  |
| `message`                    | The [message envelope](#receive-and-validate-messages).                                                 |
| `data.changed`               | `{scope: 'room', key, revision, deleted}`; a best-effort invalidation for this extension's shared data. |
| `closed`                     | `{reason: 'disconnected' \| 'disposed' \| 'closed'}`                                                    |

Token, selection, player, map/viewport and measurement changes are full snapshots, grouped at up to 10 Hz and computed only for subscribed event types. `board.changed` describes geometry/viewport changes, not camera movement. Do not assume an event contains an initial snapshot: read it explicitly. Each listener receives its own copy of the event data.

### Unsubscribe and close

```js
const stopSelection = sdk.on("selection.changed", ({ tokenIds }) => {
  console.log("Selection:", tokenIds);
});

// Cancel a specific listener. Calling the function again is harmless.
stopSelection();

// Close the entire extension session when your integration is disabled.
try {
  await sdk.close();
} catch (error) {
  // The local session is already closed even if remote unsubscribe fails.
  console.warn("Remote unsubscribe failed:", error);
}
```

Closing cancels the session's local token routes, removes its listeners, releases its rotation locks, decorations and restrictions, and invalidates its operations. Await `close()` before connecting again with the same ID. Remove your own DOM nodes, DOM listeners, and timers separately. Retained native measurements are shared state and are not removed when an extension closes.

Synchronous exceptions in listeners are caught by the SDK. If a listener starts asynchronous work, handle its rejected promise explicitly:

```js
const stopAsyncWork = sdk.on("selection.changed", ({ tokenIds }) => {
  void refreshExtensionUI(tokenIds).catch(console.error);
});

async function refreshExtensionUI(tokenIds) {
  // Replace this with your extension's asynchronous UI work.
  console.log(tokenIds);
}
```

### Resource lifetime

| Resource or effect                       | On session close or disconnect            | On scene loading                                                                  |
| ---------------------------------------- | ----------------------------------------- | --------------------------------------------------------------------------------- |
| SDK listeners and session                | Removed; reconnect with a new session.    | The session and listeners remain active.                                          |
| Rotation-lock handles                    | Released.                                 | Remain active.                                                                    |
| Decorations and restrictions             | This session's handles are removed.       | All local presentation handles are cleared, including those on persistent tokens. |
| Local token routes                       | Cancelled at the last applied position.   | Cancelled; do not reuse pending routes.                                           |
| Token positions and shared camera views  | Applied changes are not rolled back.      | Follow native scene/camera behavior.                                              |
| Retained measurements                    | Not removed by extension cleanup.         | Follow native scene save/restore; refresh IDs and ownership.                      |
| Shared room data                         | Remains while the same server room lives. | Remains in that room; it is not scene data.                                       |
| Your DOM nodes, DOM listeners and timers | Your extension must remove them.          | Your extension must refresh or rebuild its UI as needed.                          |

Closing does not retract messages, measurement commands or data mutations already sent. A transport failure can leave their outcome uncertain; use the recovery rules in each feature section. Scene loading does not emit `closed`. Read fresh snapshots when rebuilding scene-dependent features.

## Room and player information

```js
const context = sdk.context();
console.log("Room:", context.roomId);
console.log("My user ID:", context.player.id);
console.log("My connection ID:", context.player.sessionId);
console.log("Game Master:", context.player.isGameMaster);

const otherConnections = sdk.players.list().filter((player) => !player.isMe);
console.table(otherConnections);
```

Each player has `{id, sessionId, name, isMe, isGameMaster}`. `id` identifies the user, while `sessionId` identifies a specific connection. Two tabs belonging to the same user can appear as separate connections. Only connected players are listed.

Use `sessionId` for direct messages. `isGameMaster` is always a boolean and uses the board's existing rule: the player's user ID equals the room's server-provided owner ID (`userId === ownerId`). Spectators are always excluded from GM status and hidden-name access. The same rule applies to authenticated and legacy connections, `context()`, `players.list()` and `players.changed`. There is no separate campaign-GM role. This informational flag does not grant server permissions. The API does not return premium status, teams, credentials, or the room transport.

Spectators retain visible board reads, local camera control, local presentation and room data reads. Their `sendRoomMessages`, `manageOwnMeasurements`, `writeRoomData`, `shareCamera` and `moveTokens` permissions are false. Check `permissions()` before showing these actions; the server independently rejects writes and messages from spectator connections.

### React to connected-player changes

`players.changed` supplies a complete connected-player list, including changes to names or GM status. Read once for initialization, then replace your UI from each snapshot:

```js
function showPlayers(players) {
  console.table(
    players.map((player) => ({
      connection: player.sessionId,
      name: player.name,
      isMe: player.isMe,
      isGameMaster: player.isGameMaster,
    })),
  );
}

showPlayers(sdk.players.list());
const stopPlayers = sdk.on("players.changed", ({ players }) => showPlayers(players));

// When removing this UI:
// stopPlayers();
```

## Board geometry and picking

### Coordinate conventions and picking

All screen coordinates are **CSS pixels relative to the displayed board canvas**, with `(0, 0)` at its top-left corner. Do not multiply by device pixel ratio or use the drawing-buffer width. Read the canvas rectangle at the time of the event so scrolling, resizing and CSS scaling are accounted for. Use the actual board canvas, not a model-preview canvas.

Coordinate arguments must be plain JSON objects containing only `x`/`y` for screen points or `x`/`y`/`z` for world points. Getters, class instances, additional fields and non-finite values are rejected with `INVALID_COORDINATES`. Inputs are copied before reaching the board. Camera patches also reject accessors and non-JSON objects with `INVALID_CAMERA`.

```js
function inspectPointer(event, boardCanvas) {
  const rect = boardCanvas.getBoundingClientRect();
  const point = { x: event.clientX - rect.left, y: event.clientY - rect.top };
  const position = sdk.board.screenToWorld(point); // Intersect world Y = 0.
  const tokenId = sdk.capabilities()["board.picking"] ? sdk.board.tokenAt(point) : null;
  const projected = position ? sdk.board.worldToScreen(position) : null;
  console.log({ position, tokenId, projected });
}
// Attach this handler to the canvas belonging to your board instance.
```

In an iframe, execute the handler in that frame; `clientX/clientY` and `getBoundingClientRect()` must use the same document. If forwarding coordinates from a parent, first convert them to the child viewport, accounting for iframe borders and CSS scaling. The SDK never accepts parent-document coordinates implicitly. CSS translations and axis-aligned scaling are supported; rotated/skewed canvas elements are outside this coordinate contract.

- `screenToWorld(point, planeY = 0)` intersects a horizontal plane between the camera's near and far clipping planes. It never queries hidden walls or scene geometry. It returns `null` outside the canvas, for parallel/no intersections or when the camera/canvas is unavailable.
- `worldToScreen(point)` returns `{x, y, behindCamera, insideViewport}`. `insideViewport` includes both screen bounds and near/far clipping. Coordinates remain available for offscreen points; degenerate projections or an unavailable camera return `null`.
- `tokenAt(point)` returns the nearest currently visible token collider, including locked and translucent tokens. It ignores hidden tokens and non-token geometry; it does not test texture transparency or grant selection/control. Hidden and nonexistent resources both return `null`. Picking requires initialized token colliders.
- `viewport()` returns the current CSS width and height. `map()` returns the displayed map plane's world-space center and four ordered corners, or `null` when absent/disabled. It includes no image URL, walls, metadata or secret bounds.

### Map bounds and grid cells

```js
const map = sdk.board.map();
if (map) {
  console.table(map.corners);
  console.log("Grid:", map.grid.type, map.grid.origin, map.grid.basisU, map.grid.basisV);
}
```

Grid data contains `{enabled, type, origin, basisU, basisV}`. Square-grid cell centers use `origin = {x: 0.5, y: 0, z: 0.5}` and unit X/Z basis vectors. Hex grids use the board's actual texture-aligned axial lattice, including its transform and offset. A cell center is `origin + q * basisU + r * basisV` for integer `q, r`. The grid and map image are separate transforms; rotating the image does not necessarily rotate the grid.

Use the public basis vectors to calculate a square or hex cell center without accessing the map entity:

```js
function gridCellCenter(grid, q, r) {
  if (!Number.isInteger(q) || !Number.isInteger(r)) {
    throw new Error("Grid coordinates must be integers");
  }
  return {
    x: grid.origin.x + q * grid.basisU.x + r * grid.basisV.x,
    y: grid.origin.y + q * grid.basisU.y + r * grid.basisV.y,
    z: grid.origin.z + q * grid.basisU.z + r * grid.basisV.z,
  };
}

const grid = sdk.board.map()?.grid ?? (sdk.capabilities()["measurements.read"] ? sdk.measurements.config().grid : null);
if (grid?.enabled) console.log("Cell (2, -1):", gridCellCenter(grid, 2, -1));
```

This only computes a point. It does not move or snap a token, test collision, or reveal hidden board geometry.

### Viewport and geometry changes

Project the center of the displayed canvas onto the selected token's horizontal plane:

```js
const viewport = sdk.board.viewport();
const selectedToken = sdk.tokens.selected()[0];
const planeY = selectedToken?.position.y ?? 0;
const center = { x: viewport.width / 2, y: viewport.height / 2 };
const worldCenter = sdk.board.screenToWorld(center, planeY);
console.log({ viewport, planeY, worldCenter }); // worldCenter may be null.

const stopGeometry = sdk.on("board.changed", ({ map, viewport }) => {
  console.log("Refresh map/viewport UI:", map?.corners ?? [], viewport);
});

// On teardown:
// stopGeometry();
```

`board.changed` is a geometry/viewport snapshot, not a camera-change event. If your own overlay must follow camera movement, request a fresh projection when rendering it and stop that work on teardown.

## Tokens and interactions

### Read tokens and selection

```js
const visibleTokens = sdk.tokens.list();
const selectedTokens = sdk.tokens.selected();

for (const token of selectedTokens) {
  console.log(token.name ?? "Unnamed token", token.position);
}

const first = visibleTokens[0];
if (first) {
  // Re-read when needed: the token may have moved or become hidden.
  const current = sdk.tokens.get(first.id);
  if (current) console.log("Current position:", current.position);
}
```

A token snapshot has this shape:

```ts
interface ExtensionToken {
  id: string;
  instanceId: string;
  name?: string;
  position: { x: number; y: number; z: number };
  rotation: { x: number; y: number; z: number };
  scale: { x: number; y: number; z: number };
  visibility: "visible" | "translucent";
  selectable: boolean;
  presentation: {
    imageId: number | null;
    imageTint: string | null;
    imageBackground: string | null;
    imageMask: "none" | "circle" | "alpha";
    imageScale: number;
    borderColor: string | null;
    backgroundColor: string | null;
  };
}
```

- `id` is the token's current network ID. Pass it to `tokens.get()` and `camera.focus()`.
- `instanceId` is the persistent identity assigned by the server.
- Position and rotation are world-space values; rotation uses Euler angles in degrees. Scale is the token entity's local scale. The Y axis is vertical.
- `name` is omitted when the current player is not allowed to see it.
- Hidden tokens are excluded. `tokens.get()` returns `null` for both hidden and nonexistent IDs. Translucent tokens visible to the GM can be included.
- Selection contains only currently visible tokens. Snapshots do not include arbitrary metadata, vision settings, or internal model definitions.
- `selectable` is the native local selection affordance, including current lock/layer restrictions. It does not authorize movement or editing. There is deliberately no `canMove`: temporary network ownership is not a durable control policy.
- Presentation contains a positive image asset ID (or `null`) and validated hexadecimal colors. The ID is an identifier, not a URL or access grant. Resolve it only through a separately authorized asset service, if your integration has one. Image/border URLs, signed links, model definitions, linked characters and GM notes are not returned. An unsupported color becomes `null`.

### Keep a token list up to date

This recipe creates ordinary page UI owned by your extension; it does not register a native board panel.

```js
const list = document.createElement("ul");
document.body.appendChild(list);

function renderTokens(tokens) {
  list.replaceChildren();
  for (const token of tokens) {
    const item = document.createElement("li");
    item.textContent = token.name ?? "Unnamed token";
    list.appendChild(item);
  }
}

renderTokens(sdk.tokens.list());
const stopTokens = sdk.on("tokens.changed", ({ tokens }) => {
  // Replace the list: this is a full snapshot, not a patch.
  // Tokens can disappear because they became hidden or were removed.
  renderTokens(tokens);
});
const stopClosed = sdk.on("closed", () => list.remove());

function removeTokenList() {
  stopTokens();
  stopClosed();
  list.remove();
}
```

Treat names and message text as text. Use `textContent` rather than inserting received strings as HTML.

### Observe clicks and drags

```js
if (sdk.capabilities()["tokens.interactions"]) {
  sdk.on("token.click", ({ tokenId, screen, position, modifiers }) => {
    console.log("Clicked:", tokenId, screen, position, modifiers);
  });
  sdk.on("token.drag", (sample) => {
    if (sample.phase === "cancel") {
      console.log("Discard preview:", sample.interactionId, sample.tokenId);
      return;
    }
    console.log(sample.phase, sample.interactionId, sample.tokenId, sample.position);
  });
}
```

Clicks observe native selection gestures on selectable tokens, not arbitrary DOM clicks; use `tokenAt()` for locked-token inspection. A native press may emit drag start/end as well as a click. Input data includes `screen`, `{alt, ctrl, meta, shift}` modifiers, `pointer` (`mouse` or `touch`) and numeric `button` (0 left/touch, 1 middle, 2 right). Positions are world-space; end positions include the validated grid-snap destination before its visual tween completes.

Each token in a group drag has its own `interactionId`, unique within the room connection. Move samples are coalesced at up to 10 Hz. Start/end/cancel are delivered asynchronously after the native input handler without waiting for that sampling interval. A terminal event supersedes any pending move. Listeners registered during an existing interaction may miss its start. Return values cannot cancel or modify native actions.

When an observed token is hidden or removed, the SDK emits cancellation with **only** `{phase: 'cancel', interactionId, tokenId}`; no new hidden coordinates are exposed. Input cancellation and disabling the drag mode also terminate observations. Visibility is checked again at delivery. Disconnect/destruction closes the whole session; use `closed` to discard every pending preview rather than expecting per-token terminal events afterward. Remove extension-owned previews when tokens disappear from `tokens.changed` as well.

### Move and cancel token routes

`tokens.move(tokenId, {path, durationMs})` returns a promise resolving to `{status: 'completed' | 'cancelled' | 'blocked'}` when local execution ends. It requests control through native authority and waits for this client to own the token. An unanswered or denied control request rejects with `AUTHORITY_TIMEOUT` after three seconds, checked when the client next updates. A second route for that token, or a route during a local manual transform, rejects with `BUSY`.

Routes use world-space X/Z waypoints. Elevation and scale remain unchanged; there is no implicit grid snap or pathfinding. The client starts from the current position after authority arrives and rechecks total length then. Every traversed segment uses the native wall collision resolver and token footprint. A collision stops at the allowed position with `blocked`; it does not slide toward another destination. The native GM wall-crossing exception is preserved. Walls are read again each frame. The native client handles rotation, animation, movement trails and transform synchronization. Routes do not synthesize public `token.drag` input events.

The token must remain visible and selectable under current local lock, layer and extension restrictions. Existing server checks on native ownership and transform updates still apply. Routes do not implement a separate server collision or movement policy. Spectators cannot start routes. The SDK exposes no entities, scripts, walls, authority handles or application references.

`tokens.cancelMovement(tokenId)` is synchronous and idempotent. It cancels only this exact extension session's route, consumes no admission allowance and does not affect another session's route or manual input. Local manual dragging/rotation/scaling takes priority. Ownership loss, loss of visibility/selectability, token deletion/replacement, scene loading, disconnect and session closure also stop affected routes. Cross-client takeover follows native authority behavior; there is no distributed drag lease. Cancellation keeps the last applied position and does not release or override native ownership.

The result contains only a status, with no hidden final coordinates. Read `tokens.get(tokenId)` if the token is still available. Completion reports local execution, not an acknowledgement from every remote client. There are no movement status queries, retry receipts or terminal-event subscriptions.

### Movement limits

| Local SDK limit   | Value                                                                            |
| ----------------- | -------------------------------------------------------------------------------- |
| Concurrent routes | 1 per token, 2 per extension session, 8 per board                                |
| Waypoints         | 1–64 plain `{x, z}` objects                                                      |
| Coordinates       | Finite, within ±10,000 world units; current elevation must also be in bounds     |
| Total length      | Greater than 0 and at most 200 world units, including the initial segment        |
| Duration          | 100–10,000 ms after native authority is acquired                                 |
| Admissions        | 2/s, burst 4 per session; 8/s, burst 16 per board                                |
| Frame advancement | At most 100 ms of route time per frame; traversed segments are collision checked |
| Stalled execution | Cancelled after requested duration + 2 seconds when updates resume               |

There is no route queue. Pending authority requests occupy route slots. Failed starts can consume admission allowance; avoid retry loops. The board-wide allowance survives closing/reopening extension sessions. These limits are local to this board instance, not shared across browser tabs or applied to unrelated native controls.

### Movement console walkthrough

Use the host page's console or the frame that owns the board. This setup can be repeated; it closes only the previous movement demo. Movement runs locally using native authority, collisions and transform synchronization; observers need no extension installed.

```js
var movementApi = window.tabletopV2?.extensions ?? window.vtt?.extensions;
if (!movementApi) throw new Error("Extension SDK is unavailable in this context.");
await window.movementDemo?.sdk.close();
window.movementDemo = {
  sdk: await movementApi.connect({ id: "com.example.movement-demo", apiVersion: 2 }),
};
```

Select an eligible token with the normal board UI, then run the following as GM or player:

```js
if (!movementDemo.sdk.capabilities()["tokens.movement"] || !movementDemo.sdk.permissions().moveTokens) {
  throw new Error("Token movement is unavailable for this session");
}
movementDemo.token = movementDemo.sdk.tokens.selected().find((token) => token.selectable);
if (!movementDemo.token) throw new Error("Select a visible, selectable token first");
console.log(
  await movementDemo.sdk.tokens.move(movementDemo.token.id, {
    path: [{ x: movementDemo.token.position.x + 2, z: movementDemo.token.position.z }],
    durationMs: 1000,
  }),
); // completed, blocked, or cancelled
```

A player route stops at a wall; a GM route follows the board's native GM wall-crossing behavior. A hidden or unavailable token rejects with `TOKEN_NOT_AVAILABLE`. Failure to obtain native control can instead produce `AUTHORITY_TIMEOUT`. For a multi-segment route, refresh the snapshot:

```js
movementDemo.currentToken = movementDemo.sdk.tokens.get(movementDemo.token.id);
if (!movementDemo.currentToken) throw new Error("Token is no longer available");
console.log(
  await movementDemo.sdk.tokens.move(movementDemo.currentToken.id, {
    path: [
      { x: movementDemo.currentToken.position.x + 1, z: movementDemo.currentToken.position.z },
      { x: movementDemo.currentToken.position.x + 1, z: movementDemo.currentToken.position.z + 1 },
    ],
    durationMs: 1500,
  }),
);
```

For cancellation, start without awaiting completion, then cancel in a separate console command while the route is active:

```js
movementDemo.currentToken = movementDemo.sdk.tokens.get(movementDemo.token.id);
if (!movementDemo.currentToken) throw new Error("Token is no longer available");
movementDemo.pendingMove = movementDemo.sdk.tokens.move(movementDemo.currentToken.id, {
  path: [{ x: movementDemo.currentToken.position.x + 3, z: movementDemo.currentToken.position.z }],
  durationMs: 10000,
});
// Handle a possible control failure immediately.
movementDemo.observedMove = movementDemo.pendingMove.then(
  (result) => console.log(result),
  (error) => console.log(error.code),
);
```

```js
movementDemo.sdk.tokens.cancelMovement(movementDemo.token.id);
await movementDemo.observedMove; // Usually cancelled; it may already be completed or blocked.
```

These validation checks have no movement effect. Run them separately after earlier work finishes and the allowance refills:

```js
try {
  await movementDemo.sdk.tokens.move(movementDemo.token.id, { path: [{ x: 1, z: 1 }], durationMs: 99 });
} catch (error) {
  console.log(error.code);
} // INVALID_MOVEMENT

try {
  await movementDemo.sdk.tokens.move(movementDemo.token.id, {
    path: Array.from({ length: 65 }, () => ({ x: 1, z: 1 })),
    durationMs: 1000,
  });
} catch (error) {
  console.log(error.code);
} // INVALID_MOVEMENT

movementDemo.currentToken = movementDemo.sdk.tokens.get(movementDemo.token.id);
if (!movementDemo.currentToken) throw new Error("Token is no longer available");
try {
  await movementDemo.sdk.tokens.move(movementDemo.currentToken.id, {
    path: [{ x: movementDemo.currentToken.position.x + 201, z: movementDemo.currentToken.position.z }],
    durationMs: 1000,
  });
} catch (error) {
  console.log(error.code);
} // MOVEMENT_LIMIT (or INVALID_MOVEMENT near coordinate bounds)
```

Starting two routes on the same token gives `BUSY`. Exceeding two active routes for this session gives `MOVEMENT_LIMIT`. Repeated starts eventually give `RATE_LIMITED`; cancellation remains available. Checks may fail earlier if the token becomes unavailable.

#### Close the movement demo

```js
try {
  await window.movementDemo?.sdk.close();
} finally {
  delete window.movementDemo;
}
```

Closing cancels this session's pending/active local routes even if remote unsubscribe fails. It does not rewind tokens. A closed session cannot be reused; run setup again after disconnecting. Any movement to another destination must be a new request based on the current visible position.

## Camera controls

### Local view and focus

Focus the first selected token:

```js
const selected = sdk.tokens.selected();
if (selected.length > 0) sdk.camera.focus(selected[0].id);
```

Save a view, change it, and restore it:

```js
const savedView = sdk.camera.get();

sdk.camera.move({
  force2D: true,
  orthoHeight: 12,
  pivotPoint: { x: 4, y: 0, z: 8 },
});

// Later, while this session is still active:
sdk.camera.move(savedView);
```

`camera.move()` accepts a partial camera configuration. Omitted fields keep their existing values.

| Field          | Meaning                                                       |
| -------------- | ------------------------------------------------------------- |
| `pivotPoint`   | World-space focus point, with all three coordinates supplied. |
| `pitch`, `yaw` | Camera angles in degrees.                                     |
| `distance`     | Perspective camera distance; must be positive.                |
| `force2D`      | Whether to use the board's 2D camera mode.                    |
| `orthoHeight`  | Orthographic camera height; must be positive.                 |

Numeric inputs must be finite and have absolute values no greater than 1,000,000. Yaw is normalized to [-180, 180); pitch follows the native camera clamp. Unknown fields, including extra pivot fields, are rejected. Local `move` and `focus` share a 20 calls/s allowance per session (burst 40) and a 60 calls/s allowance per board connection (burst 120). A later command replaces the current tween. Reduced-motion preferences apply immediately. `camera.focus()` throws `TOKEN_NOT_AVAILABLE` if the token is no longer accessible. `get`, `move`, `focus` and `lockRotation` affect only the local player's view.

### Compose rotation constraints

```js
const first = sdk.camera.lockRotation();
const second = sdk.camera.lockRotation();
first.release(); // Rotation is still locked by second.
second.release(); // Idempotent; calling this again is safe.
```

Each session can hold up to 16 locks. Locks from different extensions compose in the same way. They prevent new mouse and touch rotation input, including two-finger orbiting. Panning and zooming keep their native behavior. Existing camera inertia, explicit `camera.move()` calls and host/GM camera commands are unaffected. Locks are released before the session's `closed` callback, including disconnect and board destruction. Loading map data within the same board does not close a session or release its camera locks.

### Share a camera view (GM only)

`camera.share({view, target?})` sends a complete camera snapshot through the existing native camera controls and returns `void`. The default `target: 'others'` moves other connected clients; `target: 'room'` also includes this connection. Recipients do not need your extension installed.

```js
if (sdk.capabilities()["camera.share"] && sdk.permissions().shareCamera) {
  sdk.camera.share({ view: sdk.camera.get(), target: "others" });
}
```

A successful call means the native send was invoked, not that recipients finished moving their cameras. There are no per-recipient targets, remote durations, delivery receipts or retry IDs. Each recipient uses normal animation settings; local 2D and reduced-motion preferences remain effective. Rotation-lock handles retain their input-only semantics.

Supply all fields from `camera.get()`, using the [same numeric bounds](#local-view-and-focus) as local camera commands. Extra fields, including `cameraLocked`, are rejected. Sharing does not modify the saved/main camera or establish a persistent camera lock. Closing the sending session does not undo a shared view.

Sharing is limited to **1 call/s, burst 2, across extension sessions on this board**, separately from local move/focus allowances. These are local SDK guardrails, not cross-tab or server-wide quotas; native host buttons retain their behavior. Players and spectators cannot share views through the SDK.

### Camera console walkthrough

Run setup in the host page's console or the frame that owns the standalone board. It can be repeated; cleanup restores only your own camera view.

```js
var cameraApi = window.tabletopV2?.extensions ?? window.vtt?.extensions;
if (!cameraApi) throw new Error("Extension SDK is unavailable in this context.");
await window.cameraDemo?.sdk.close();
window.cameraDemo = {
  sdk: await cameraApi.connect({ id: "com.example.camera-demo", apiVersion: 2 }),
};
cameraDemo.savedView = cameraDemo.sdk.camera.get();
```

Every role can change its own view. Try a perspective camera, then restore the snapshot:

```js
cameraDemo.sdk.camera.move({ force2D: false, pitch: -35, yaw: 45, distance: 20 });
// The native Force 2D preference still takes precedence.
```

Inspect the result, then restore your original view in a separate command:

```js
cameraDemo.sdk.camera.move(cameraDemo.savedView);
```

As GM, send your current view to the other connections:

```js
if (cameraDemo.sdk.capabilities()["camera.share"] && cameraDemo.sdk.permissions().shareCamera) {
  cameraDemo.sdk.camera.share({ view: cameraDemo.sdk.camera.get(), target: "others" });
  // To include yourself instead, use target: 'room'.
}
```

For a rejection check, sharing as a player/spectator gives `PERMISSION_DENIED`. As GM, the following fails validation without affecting recipients:

```js
try {
  cameraDemo.sdk.camera.share({
    view: { ...cameraDemo.savedView, cameraLocked: true },
  });
} catch (error) {
  console.log(error.code);
} // INVALID_CAMERA for a GM.
```

Repeated valid pushes affect other participants; a third immediate share gives `RATE_LIMITED`. Respect `retryAfterMs`. Close the demo when finished, even if restoring your view fails:

```js
try {
  cameraDemo.sdk.camera.move(cameraDemo.savedView);
} finally {
  try {
    await cameraDemo.sdk.close();
  } finally {
    delete window.cameraDemo;
  }
}
```

## Local decorations and restrictions

### Add local decorations

```js
const token = sdk.tokens.selected()[0];
if (token && sdk.capabilities()["decorations.local"]) {
  const aura = sdk.decorations.create({
    tokenId: token.id,
    shape: "circle",
    radius: 3,
    color: "#33aaff",
    opacity: 0.2,
  });
  sdk.decorations.update(aura, { radius: 4, color: "#ff8800" });
  // Later: sdk.decorations.remove(aura);
}
```

`create()` returns an opaque string owned by this SDK session. `update(handle, patch)` changes only the supported presentation fields; the token and shape cannot be changed. `remove(handle)` is idempotent and ignores unknown/foreign handles. Updating another session's handle returns `RESOURCE_NOT_AVAILABLE`. No method returns an entity, mesh, material, schema or internal event object.

| Shape       | Dimensions                                            | Placement                                                        |
| ----------- | ----------------------------------------------------- | ---------------------------------------------------------------- |
| `circle`    | `radius` (default 1)                                  | Centered on the anchor.                                          |
| `cone`      | `radius` (default 1), `angle` in degrees (default 90) | Starts at the anchor, pointing along world +Z before rotation.   |
| `rectangle` | `width`, `length` (default 1 each)                    | Centered on the anchor in the XZ plane.                          |
| `line`      | `width` (default 0.1), `length` (default 1)           | A narrow filled rectangle starting at the anchor along world +Z. |

Common fields are `color` (`#RRGGBB`, default `#33aaff`), `opacity` (0–0.6, default 0.2), `offset: {x, z}` (default zero) and `rotation` in degrees (−360–360, default zero). Coordinates and dimensions use board world units. Radius is 0.01–20; width/length are 0.01–40; cone angle is 1–360; offsets are within ±20 on each axis. Shape-inappropriate fields and unknown keys are rejected. Inputs must be finite plain JSON data; URLs, arbitrary HTML, text labels, models, scripts and shader code are not accepted.

Shapes follow the token's world position at a fixed small vertical offset. They do not inherit its scale or yaw; offset and rotation use world axes. Their color is emissive and does not depend on direct or ambient lighting. They use depth testing, do not write depth or cast shadows, and are not children of tokens. They do not add collision, picking, selection or label bounds. A line is filled geometry, not a screen-pixel-width stroke.

Creation requires a currently visible token. A shape disappears when its token becomes hidden through fog, layers or a local restriction, and reappears only when the native policy permits visibility. Translucent tokens produce reduced-opacity decorations. The shape uses the token's visibility as a whole; it is not a per-cell fog query or a source of hidden geometry. Deleting/replacing the token invalidates its handles. Scene loading clears all decorations and restrictions, including those attached to persistent tokens; rebuild them after loading from fresh visible-token snapshots. Mutations during scene loading return `NOT_READY`.

### Apply local restrictions

```js
const token = sdk.tokens.selected()[0];
if (token && sdk.capabilities()["tokens.restrictions"]) {
  const restriction = sdk.restrictions.create({ tokenId: token.id, unselectable: true });
  sdk.restrictions.update(restriction, { hidden: true });
  // Releasing affects only this handle; other restrictions and native policy still apply.
  sdk.restrictions.remove(restriction);
}
```

Each handle declares boolean `hidden` and `unselectable` flags (both default false). Effective restrictions are the union of all active handles. `hidden: false` or removal withdraws only that handle's contribution; it does not force a token visible. Likewise, withdrawing `unselectable` cannot unlock a base-locked token or an inactive/locked layer. No local-layer reassignment API is exposed.

Hidden tokens disappear from all extension lists, lookups, picking and new interaction samples, including those of other extensions on this board. A merely unselectable token remains readable and inspectable via `tokenAt()`. Restriction application removes affected selection/highlighting and cancels a drag involving that token, including a group drag. It does not undo movement already performed or alter network ownership.

Creation requires a currently visible token; hidden and nonexistent IDs return `TOKEN_NOT_AVAILABLE`. Existing owned handles remain editable/removable while their token is hidden, so an extension can always withdraw its restriction. Multiple extensions can create handles while a token is visible, then independently change their contributions. Cross-session updates are rejected and cross-session removals have no effect. Close/disconnect clears only the closing session's resources; scene loading clears every local presentation handle.

### Presentation budgets

| Budget                                           | Per session              | Per board                              |
| ------------------------------------------------ | ------------------------ | -------------------------------------- |
| Decorations                                      | 32                       | 128; also 8 per token across sessions. |
| Restrictions                                     | 64                       | 256.                                   |
| Sum of decoration areas                          | 2,048 square world units | 8,192 square world units.              |
| Create/update operations, across both namespaces | 20/s, burst 40           | 60/s, burst 120.                       |

Circle/cone area is its sector area; rectangle/line area is width × length. Opacity does not reduce the charged area. Circle/cone tessellation is fixed at 48 triangles; rectangle/line uses 2. Invalid create/update attempts consume the rate budget too. Removal and automatic cleanup are not rate-limited, so quotas cannot trap resources. Reconnecting an extension does not reset the board-wide budget. Prefer changing a handle over repeatedly removing/creating it, and update on meaningful state changes rather than every frame.

### Presentation console walkthrough

Open your local board, connect to a room and select a visible token. In DevTools, use the JavaScript context that owns the board; select its frame if the board runs in an iframe. Paste the following blocks in order, pausing between them to inspect the result. These examples use only the public SDK. Decorations and restrictions affect your local board, not other players' clients.

#### Connect a test session

This setup works with the standalone board or the Nivel20 facade. It closes the previous demo session before starting again. The `var` declaration and `window.presentationDemo` allow you to paste the setup repeatedly without console redeclaration errors.

```js
var presentationApi = window.tabletopV2?.extensions ?? window.vtt?.extensions;
if (!presentationApi) throw new Error("Extension SDK is unavailable in this frame.");

await window.presentationDemo?.sdk.close();

window.presentationDemo = {
  sdk: await presentationApi.connect({
    id: "com.example.console-demo",
    apiVersion: 2,
  }),
  shapes: {},
};

presentationDemo.tokenId = presentationDemo.sdk.tokens.selected()[0]?.id;
if (!presentationDemo.tokenId) throw new Error("Select a visible token and run this block again.");

console.log("Token:", presentationDemo.tokenId);
console.table(presentationDemo.sdk.capabilities());
```

Check that `decorations.local` and `tokens.restrictions` are available. A `NOT_CONNECTED` error means the board has not joined a room yet. If there is no selected token, select one and rerun setup; the previous session will be closed automatically.

#### Create all four shapes

This block removes the demo's previous shapes before recreating them. The rectangle is offset so it is easier to distinguish from the other shapes. Dimensions and offsets use board world units.

```js
Object.values(presentationDemo.shapes).forEach((handle) => {
  presentationDemo.sdk.decorations.remove(handle);
});

presentationDemo.shapes = {
  aura: presentationDemo.sdk.decorations.create({
    tokenId: presentationDemo.tokenId,
    shape: "circle",
    radius: 2,
    color: "#33aaff",
    opacity: 0.25,
  }),

  cone: presentationDemo.sdk.decorations.create({
    tokenId: presentationDemo.tokenId,
    shape: "cone",
    radius: 4,
    angle: 60,
    rotation: 45,
    color: "#ff8800",
    opacity: 0.3,
  }),

  rectangle: presentationDemo.sdk.decorations.create({
    tokenId: presentationDemo.tokenId,
    shape: "rectangle",
    width: 2,
    length: 3,
    offset: { x: -4, z: 0 },
    rotation: 20,
    color: "#44cc66",
    opacity: 0.3,
  }),

  line: presentationDemo.sdk.decorations.create({
    tokenId: presentationDemo.tokenId,
    shape: "line",
    width: 0.15,
    length: 5,
    rotation: 90,
    color: "#ff44aa",
    opacity: 0.6,
  }),
};
```

Move the token using the normal board controls. All four shapes should follow its position. Their dimensions and orientation do not inherit the token's scale or rotation. A hidden token must not leave its decorations visible; translucent tokens display reduced-opacity decorations.

#### Update and remove decorations

Change existing shapes without allocating new handles:

```js
presentationDemo.sdk.decorations.update(presentationDemo.shapes.aura, {
  radius: 3,
  color: "#bb66ff",
  opacity: 0.4,
});

presentationDemo.sdk.decorations.update(presentationDemo.shapes.cone, {
  angle: 120,
  rotation: -45,
});

presentationDemo.sdk.decorations.update(presentationDemo.shapes.rectangle, {
  offset: { x: 4, z: 0 },
  rotation: 90,
});
```

To change `shape` or `tokenId`, remove the decoration and create another. To remove only the line:

```js
presentationDemo.sdk.decorations.remove(presentationDemo.shapes.line);
delete presentationDemo.shapes.line;
```

#### Test selection and visibility restrictions

Prevent selection while keeping the token visible. Applying this restriction also clears its current selection and cancels an affected drag:

```js
if (presentationDemo.restriction) {
  presentationDemo.sdk.restrictions.remove(presentationDemo.restriction);
}

presentationDemo.restriction = presentationDemo.sdk.restrictions.create({
  tokenId: presentationDemo.tokenId,
  unselectable: true,
});
```

Try selecting the token before continuing. Then hide it locally; its decorations should disappear too, and the public lookup should return `null`:

```js
presentationDemo.sdk.restrictions.update(presentationDemo.restriction, {
  hidden: true,
});

console.log(presentationDemo.sdk.tokens.get(presentationDemo.tokenId)); // null
```

Release this demo's restriction:

```js
presentationDemo.sdk.restrictions.remove(presentationDemo.restriction);
delete presentationDemo.restriction;
```

The token and its decorations reappear only if native fog/layer policy and other active restrictions allow it. Removing this handle never removes another session's restriction or overrides a native lock.

#### Presentation limit checks

The [shape fields](#add-local-decorations) define valid dimensions, colors and opacity; [presentation budgets](#presentation-budgets) define counts, area and rate limits. Invalid create/update attempts consume admission allowance. Removal is not rate-limited. These checks have no intended board effect:

```js
for (const patch of [{ radius: 21 }, { opacity: 0.7 }]) {
  try {
    presentationDemo.sdk.decorations.update(presentationDemo.shapes.aura, patch);
  } catch (error) {
    console.log(error.code);
  } // INVALID_PRESENTATION
}
```

Run these checks while the demo and aura still exist, before cleanup. Wait for `retryAfterMs` after `RATE_LIMITED`; reduce dimensions or remove unused handles for `DECORATION_AREA_LIMIT` / `TOO_MANY_RESOURCES`.

#### Clean up the entire demo

Close the session to remove all its decorations and restrictions, including any whose handles you no longer have. The `finally` block removes the console helper even if the server's unsubscribe request fails; local resources are released before that request.

```js
try {
  await window.presentationDemo?.sdk.close();
} finally {
  delete window.presentationDemo;
}
```

Disconnecting closes the session automatically. Scene loading clears presentation handles, and deleting/replacing a token clears its attached resources. After any of these changes, select a fresh visible token and rerun setup rather than reusing old handles. Closing this demo does not remove another extension's resources or retained measurements.

## Measurements

### Read measurement settings and shapes

```js
if (sdk.capabilities()["measurements.read"]) {
  console.log("Scene settings and current mode:", sdk.measurements.config());
  console.table(sdk.measurements.list());
  sdk.on("measurements.changed", ({ measurements }) => {
    console.log("Replace visible measurements:", measurements);
  });
  sdk.on("measurements.configChanged", ({ config }) => {
    console.log(config.active, config.shape, config.units, config.unitScale);
  });
}
```

`config()` combines shared scene settings (`units`, `unitScale`, `distanceMode`, `snapMode`, `magnetAmount`), grid geometry, and local measurement mode (`active`, `shape`). Per-shape overrides appear in each measurement's `settings`; do not assume every existing measurement uses the current scene defaults.

`list()` returns `{id, ownerSessionId, start, end, shape, visibility, persistent, settings}`. Positions are world-space data. Only public measurements and private measurements owned by this exact connection are included. Room owners do not receive other connections' private measurements; another tab of the same account is also a different connection. Unknown audience values are excluded. Lists and change events use the same policy.

`persistent` means a measurement survives subsequent measurement interactions under the board's existing rules. It is not a guarantee of storage across server restarts. Retention and removal are available as described below; creating measurements remains a native board interaction.

### Retain an existing own measurement

```js
if (sdk.capabilities()["measurements.retain"] && sdk.permissions().manageOwnMeasurements) {
  const sessionId = sdk.context().player.sessionId;
  const own = sdk.measurements.list().find((m) => m.ownerSessionId === sessionId);
  if (own) {
    await sdk.measurements.retain(own.id);
  }
}
```

The server checks both the user and owner session on every command. A GM cannot use these methods on another player's measurement; another tab of your account is also a different connection. `retain(id)` sets the existing `persistent` flag to true and is idempotent. `remove(id)` deletes one own measurement; unknown/deleted IDs return `MEASUREMENT_NOT_AVAILABLE`. Neither operation creates geometry or accepts arbitrary state patches, and there is no bulk clear operation.

Retention counts all persistent measurements, including native ones and other extensions/tabs: at most **32 per user and 128 per room** can be retained through this API. Commands share the relay's request, byte and message-operation quotas (5/s per user/extension, 10/s per user in total); removal is rate-limited too. The existing native measurement endpoints are unchanged.

Retained measurements survive extension closure and normal disconnect cleanup. Native scene save/restore keeps persistent measurements and can assign new IDs and ownership to the connection loading the scene. A new connection cannot recover another connection's private measurements through this SDK. A timeout leaves command outcome uncertain; refresh the list before retrying. Closing a session does not cancel a command already sent.

### Remove an existing own measurement

Deletion is a separate action. Refresh the list and select an existing measurement owned by this exact connection:

```js
if (sdk.capabilities()["measurements.retain"] && sdk.permissions().manageOwnMeasurements) {
  const ownSessionId = sdk.context().player.sessionId;
  const measurement = sdk.measurements.list().find((item) => item.ownerSessionId === ownSessionId && item.persistent);
  if (measurement) {
    await sdk.measurements.remove(measurement.id);
    console.log("Removed retained measurement:", measurement.id);
  }
}
```

This deletes shared native state; closing the extension will not recreate it. `remove` uses the same capability and ownership rules as `retain`, and is also rate-limited.

## Messaging

Messages stay within the current room and extension ID. A recipient must have an active session using that same ID. Topics let your extension distinguish message types; they do not require separate subscriptions.

### Broadcast a message

```js
const result = await sdk.messages.send("notice", {
  version: 1,
  text: "Ready for the next encounter?",
});
console.log("Sent to recipient transports:", result.delivered);
```

Omitting the target is equivalent to passing `'room'`. Broadcast excludes the sending connection. Other connections belonging to the same user may still receive it.

### Send to one connection

```js
const recipient = sdk.players.list().find((player) => !player.isMe);
if (recipient) {
  await sdk.messages.send(
    "notice",
    {
      version: 1,
      text: "Your turn is coming up.",
    },
    { sessionId: recipient.sessionId },
  );
}
```

### Receive and validate messages

```js
const stopMessages = sdk.on("message", (message) => {
  if (message.topic !== "notice") return;

  const data = message.data;
  if (!data || typeof data !== "object" || Array.isArray(data)) return;
  if (data.version !== 1 || typeof data.text !== "string") return;
  if (data.text.length > 500) return;

  console.log("Notice from user:", message.sender.userId);
  console.log("Notice text:", data.text);
});
```

The incoming message contains:

```ts
interface ExtensionMessage {
  extensionId: string;
  topic: string;
  data: JsonValue;
  sender: { userId: string; sessionId: string };
  sentAt: number; // Server timestamp in milliseconds since the Unix epoch.
}
```

The server sets `sender` and `sentAt`. The extension ID is a public routing label, not a verified publisher identity or a secret: another participant can subscribe using the same ID. Validate your application payloads and never turn received data into privileged GM actions just because it came through that channel.

Topics must start with an ASCII letter or digit and contain 1–64 ASCII letters, digits, `.`, `_`, `-`, or `:`. Data must be JSON-compatible: null, booleans, finite numbers, strings, arrays, or plain objects. Functions, class instances, getters, `undefined`, cyclic data, and prototype-related keys are rejected. Convert dates to strings yourself.

### Understand delivery results

`{delivered: n}` counts recipients whose transports accepted the message. It does not confirm that their extension processed it. Zero is a valid result when no matching recipient is subscribed or a receiver is too slow.

There is no history, persistence, application-level acknowledgement, or automatic retry. For workflows that require confirmation, include an application request ID, send a reply topic, and deduplicate repeated IDs. A transport timeout does not prove the original message was never delivered.

## Shared room data

`sdk.data` stores JSON values in the current server room's memory, under the extension ID supplied to `connect()`. **Every connected player may read this shared data; only the GM may set or remove it.** The server checks its own `userId === ownerId` rule on every mutation, including retries. `permissions()` is an advisory UI check, not authority supplied to the server.

Only `scope: 'room'` is supported. There are no user-private, GM-private, token or scene scopes, and no API for accessing another extension's namespace or native board fields. Do not store secrets or hidden-token details: all values in this scope are public to room participants, regardless of fog or token visibility. Extension IDs remain routing labels, not verified publisher identities; another script running as the same user can connect with the same ID. This API does not claim isolation from malicious code sharing that user's page context.

### Read and list keys

All data methods are asynchronous. Check availability before using them:

```js
if (!sdk.capabilities()["data.room"]) {
  throw new Error("This server does not support shared extension data.");
}

const saved = await sdk.data.get({ scope: "room", key: "encounter.settings" });
console.log(saved.revision, saved.exists, saved.value);

const listing = await sdk.data.keys({ scope: "room" });
console.log(listing.revision, listing.keys);
```

`get()` returns `{revision, exists, value}`. An absent key returns `exists: false` and `value: null`; a stored JSON `null` returns `exists: true`. `keys()` returns `{revision, keys}`, with all keys in this extension's namespace sorted alphabetically. Neither call allocates a namespace. Keys contain 1–64 ASCII characters: start with a letter or digit, followed by letters, digits, `.`, `_`, `:` or `-`.

The opaque `revision` covers the **entire extension namespace**, including missing keys. A successful change to any key invalidates older revisions in that namespace. This lets extensions detect conflicting updates without retaining an unbounded history of deleted keys. Revisions from a destroyed room are invalid in a new room.

### Write with conflict detection

```js
if (sdk.permissions().writeRoomData) {
  const before = await sdk.data.get({ scope: "room", key: "encounter.settings" });
  const mutation = {
    scope: "room",
    key: "encounter.settings",
    value: { round: 1, theme: "night" },
    expectedRevision: before.revision,
    operationId: crypto.randomUUID(),
  };

  try {
    const result = await sdk.data.set(mutation);
    console.log("Stored in the live room:", result.revision);
  } catch (error) {
    if (error.code === "CONFLICT") {
      console.log("Reload and reconcile:", await sdk.data.get({ scope: "room", key: mutation.key }));
    } else {
      throw error;
    }
  }
}
```

`set()` replaces one complete JSON value and returns `{revision}`. It never merges object paths or modifies token metadata. `expectedRevision` is required. When another tab or installation changes the same namespace first, the server returns `CONFLICT` without modifying data. To reconcile, read current data, decide the intended update, and submit it with that fresh revision and a new operation ID.

An optional `operationId` is a lowercase UUID. If omitted, the SDK generates one for that invocation. To retry a command after an uncertain transport failure, retain the original options and reuse exactly the same `operationId`, `expectedRevision`, key and value. The server remembers the last 32 successful mutations per namespace; an identical retry returns its original revision without applying the change again or emitting another event. Reusing an ID for a different command returns `CONFLICT`. After a receipt expires, the original revision is stale and the retry conflicts instead of overwriting newer data. An operation's returned revision may therefore be older than the current namespace revision; read again when you need current state.

Closing an SDK session does not cancel commands already sent. A timeout does not prove that a write failed. Never automatically retry a conflict with a newer revision: that would discard the concurrent change.

### Remove a key

```js
if (sdk.permissions().writeRoomData) {
  const current = await sdk.data.get({ scope: "room", key: "encounter.settings" });
  await sdk.data.remove({
    scope: "room",
    key: "encounter.settings",
    expectedRevision: current.revision,
    operationId: crypto.randomUUID(),
  });
}
```

`remove()` returns `{revision}` and has the same authorization, conflict and retry rules. Removing an already absent key with the current revision is a no-op and creates no retry receipt; retrying it after another write returns `CONFLICT`. Deleting the final key releases its item/byte budget but retains the namespace slot and revision until the room is destroyed, preventing stale writes from becoming valid again. There is no cross-namespace or room-wide clear command.

### Observe changes and refresh

```js
const stopDataUpdates = sdk.on("data.changed", (change) => {
  console.log(change.scope, change.key, change.revision, change.deleted);
  // Invalidate your cache and schedule a bounded refresh when the UI needs it.
});

// On teardown:
// stopDataUpdates();
```

`data.changed` contains `{scope: 'room', key, revision, deleted}` and no value or internal object. Only connected subscribers of the same extension ID receive it, including the writing connection. It is an invalidation notice, not a full snapshot or reliable change log. Slow recipients or exhausted outbound quotas may miss it; reads remain authoritative. There is no initial event when subscribing. Read on startup/reconnect and refresh when your UI needs current data; coalesce bursts instead of issuing one read for every notice. Disconnect or close removes listeners normally.

### Lifetime and browser persistence

- Data survives SDK closure, namespace unsubscribe, player reconnects and scene clear/load **while the same server room remains alive**.
- Data is lost when the room is disposed, recreated or the server restarts. A successful write acknowledges an in-memory update only.
- Data is excluded from replicated scene schemas, native scene save/export/import, the host database, disk files and backups. No database migration or host persistence service is required.
- Keys are not attached to native tokens. Token creation, duplication, deletion and persistent-token transfers do not copy, delete or reassign extension values. If you store a public token reference as JSON, use its server-assigned `instanceId` and manage that reference yourself; it grants no token access or control.
- For durable or private preferences, use storage owned by your browser extension. That storage, its account separation and backup lifecycle are outside this SDK. Any restoration into shared room data must be an explicit GM write after reading a fresh room revision; do not automatically replay saved revisions or private values.

### Room data budgets

| Budget                 | Limit                                                                                                                                                    |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Serialized JSON value  | 4,096 UTF-8 bytes per key.                                                                                                                               |
| JSON complexity        | Depth 8; 512 nodes; 128 items per array; 64 properties per object; property names up to 64 characters.                                                   |
| Numbers                | Finite numbers only; integers must be within JavaScript's safe integer range.                                                                            |
| Keys                   | 64 per extension namespace; 256 across the room.                                                                                                         |
| Stored key/value bytes | 64 KiB per namespace; 256 KiB across the room, counting UTF-8 key bytes plus serialized value bytes.                                                     |
| Namespace slots        | 16 per room, retained even after their last key is deleted.                                                                                              |
| Retry receipts         | Last 32 successful mutations per namespace; bounded separately from stored values.                                                                       |
| Request rate           | Shares the relay's 5 operations/s per user/extension (burst 10), 10/s per user (burst 20) and request/byte limits. Reads and removals count too.         |
| Outbound capacity      | Each data command reserves 8 KiB of reply capacity before execution; notifications share the relay's room/recipient byte budgets and slow-client policy. |

Invalid attempts consume request budgets. Opening a different extension ID, another tab or reconnecting does not reset the existing user/room quotas. A quota failure leaves data unchanged. Values must be plain JSON: functions, DOM/engine objects, accessors, cycles and reserved property names (`__proto__`, `constructor`, `prototype`) are rejected. There is no automatic migration of native descriptions or third-party metadata.

The server's 64 KiB initial Colyseus schema buffer is separate from this storage quota. Extension values do not enter native room snapshots or patches, and no operation sends the entire room data store. The 256 KiB quota counts key/value JSON bytes, not total JavaScript heap usage; object overhead and bounded retry receipts use additional memory.

### Room data console walkthrough

Open the same local room with two different accounts: one GM and one player. The `data.room` capability must be available. Run each snippet in the page context that owns the board; select its iframe in DevTools if necessary. These examples use the dedicated extension ID `com.example.storage-demo`. They store only temporary public data in the server room's memory, never in a database or browser storage.

#### Connect both consoles

Run this setup in both sessions. You may repeat it to close the previous demo session and connect again. Closing a session does not delete its shared data.

```js
{
  if (window.dataDemo) {
    try {
      await window.dataDemo.sdk.close();
    } finally {
      delete window.dataDemo;
    }
  }

  const api = window.tabletopV2?.extensions ?? window.vtt?.extensions;
  if (!api) throw new Error("The extension API is unavailable.");

  const sdk = await api.connect({
    id: "com.example.storage-demo",
    apiVersion: 2,
  });

  if (!sdk.capabilities()["data.room"]) {
    await sdk.close();
    throw new Error("Update the server and reconnect: data.room is unavailable.");
  }

  window.dataDemo = {
    sdk,
    wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    stopUpdates: sdk.on("data.changed", (change) => {
      console.log("Room data changed:", change);
    }),
  };

  console.table({
    isGameMaster: sdk.context().player.isGameMaster,
    readRoomData: sdk.permissions().readRoomData,
    writeRoomData: sdk.permissions().writeRoomData,
  });
}
```

The player should have `readRoomData: true` and `writeRoomData: false`. If both sessions show `isGameMaster: true`, make sure they use different accounts. After a disconnect, rerun setup with a fresh SDK session.

#### GM: write a shared value

```js
{
  const sdk = dataDemo.sdk;
  const current = await sdk.data.get({ scope: "room", key: "demo.encounter" });

  dataDemo.lastMutation = {
    scope: "room",
    key: "demo.encounter",
    value: {
      round: 1,
      title: "Forest encounter",
      participants: ["Wizard", "Ranger"],
    },
    expectedRevision: current.revision,
    operationId: crypto.randomUUID(),
  };

  console.log("Written:", await sdk.data.set(dataDemo.lastMutation));
}
```

Both consoles should receive a `data.changed` notice. It contains a key and revision, not the stored value. Notifications are best effort; read explicitly to confirm the current value.

#### GM or player: read and list

```js
console.log(
  await dataDemo.sdk.data.get({
    scope: "room",
    key: "demo.encounter",
  }),
);

console.log(await dataDemo.sdk.data.keys({ scope: "room" }));
```

The read should return `{revision, exists: true, value: ...}`. Missing keys return `exists: false` and `value: null`; storing JSON `null` still returns `exists: true`.

#### Player: confirm writes and deletions are denied

```js
{
  const sdk = dataDemo.sdk;
  const current = await sdk.data.get({ scope: "room", key: "demo.encounter" });
  const options = {
    scope: "room",
    key: "demo.encounter",
    expectedRevision: current.revision,
  };

  for (const action of ["set", "remove"]) {
    try {
      if (action === "set") {
        await sdk.data.set({ ...options, value: { round: 99 } });
      } else {
        await sdk.data.remove(options);
      }
      console.error("Unexpected success:", action);
    } catch (error) {
      console.log(action, error.code); // PERMISSION_DENIED
    }
  }
}
```

The SDK rejects these calls locally. The server independently enforces the GM rule for every mutation; this console recipe does not bypass the SDK to test raw requests.

#### GM: retry a write and detect an obsolete revision

Run this after the successful GM write, before cleanup:

```js
{
  // An identical retry returns the original revision without another change.
  console.log("Retry:", await dataDemo.sdk.data.set(dataDemo.lastMutation));

  // A different operation using the old revision must fail.
  try {
    await dataDemo.sdk.data.set({
      ...dataDemo.lastMutation,
      value: { round: 99 },
      operationId: crypto.randomUUID(),
    });
    console.error("Unexpected success");
  } catch (error) {
    console.log("Stale revision:", error.code); // CONFLICT
  }
}
```

Revisions cover the whole extension namespace. A change to any key invalidates older revisions. On `CONFLICT`, reread and reconcile instead of automatically overwriting the concurrent change. Exact retries are remembered for the last 32 successful mutations.

#### GM: test value size and JSON validation

Neither rejected value below should create a key:

```js
{
  const sdk = dataDemo.sdk;
  const current = await sdk.data.get({ scope: "room", key: "demo.invalid" });

  for (const [label, value] of [
    ["Oversized value", "x".repeat(4096)],
    ["Invalid JSON number", { amount: NaN }],
  ]) {
    try {
      await sdk.data.set({
        scope: "room",
        key: "demo.invalid",
        value,
        expectedRevision: current.revision,
      });
      console.error("Unexpected success:", label);
    } catch (error) {
      console.log(label, error.code); // DATA_LIMIT, then INVALID_DATA
    }
  }
}
```

The string's JSON encoding includes quotes, so this value occupies 4,098 bytes, exceeding the 4,096-byte limit. UTF-8 byte counts may exceed JavaScript string lengths.

#### GM or player: test request throttling

This finite burst sends 12 reads, below the SDK's 16-pending-request cap when no other requests are pending. On a local connection, some requests should normally return `RATE_LIMITED`; exact results depend on timing and other extension traffic.

```js
{
  await dataDemo.wait(2500);

  const results = await Promise.allSettled(
    Array.from({ length: 12 }, () => dataDemo.sdk.data.get({ scope: "room", key: "demo.encounter" })),
  );

  console.table(
    results.map((result, index) => ({
      request: index + 1,
      result: result.status === "fulfilled" ? "OK" : result.reason.code,
      retryAfterMs: result.status === "rejected" ? result.reason.retryAfterMs : undefined,
    })),
  );

  await dataDemo.wait(3000);
}
```

Respect `retryAfterMs` before retrying a throttled operation. Reads and removals count toward the same user/extension quotas as other relay operations. Server-side rejections consume request budgets too.

#### GM: delete the demo data

Run this before closing the GM session. It removes only the two keys used by these recipes. Each removal uses a fresh revision, so another GM's concurrent write produces a conflict instead of silently being deleted.

```js
{
  await dataDemo.wait(2500);
  const sdk = dataDemo.sdk;

  for (const key of ["demo.encounter", "demo.invalid"]) {
    const current = await sdk.data.get({ scope: "room", key });
    if (current.exists) {
      await sdk.data.remove({
        scope: "room",
        key,
        expectedRevision: current.revision,
        operationId: crypto.randomUUID(),
      });
    }
    await dataDemo.wait(500);
  }

  console.log("Remaining keys:", await sdk.data.keys({ scope: "room" }));
}
```

The player can repeat the read to confirm `exists: false`. If cleanup returns `CONFLICT`, inspect the latest value before deciding whether to rerun it.

#### Both consoles: remove listeners and close

```js
try {
  window.dataDemo?.stopUpdates();
  await window.dataDemo?.sdk.close();
} finally {
  delete window.dataDemo;
}
```

Session closure releases listeners but does not delete shared data. Deleting keys releases their count/byte budget, but the namespace retains its revision and one of the room's 16 slots until room disposal. Room destruction or server restart discards everything; scene changes do not. Durable or private data belongs in storage managed by the browser extension.

#### Data limit reference

The [room data budgets](#room-data-budgets) are shared across this extension namespace and the room; [relay budgets](#relay-budgets) also apply. Reopening a session or using another tab does not reset user quotas. The recipes above exercise validation and throttling without filling the room storage or allocating many namespaces.

## Errors and limits

### Where limits apply

Keep the scope of each budget in mind. A local SDK allowance is not a distributed quota shared by other browser tabs. Existing native server authorization remains in force.

| Feature                      | Enforcement scope                                   | Limits and cleanup                                                                   |
| ---------------------------- | --------------------------------------------------- | ------------------------------------------------------------------------------------ |
| Local camera and sharing     | Local session/board.                                | [Camera controls](#camera-controls); sharing uses a separate local allowance.        |
| Token routes                 | Local session/board.                                | [Movement limits](#movement-limits); cancellation does not consume admission budget. |
| Decorations and restrictions | Local session/board.                                | [Presentation budgets](#presentation-budgets); removal is not rate-limited.          |
| Extension relay              | Server room/user/extension and recipient bandwidth. | [Relay budgets](#relay-budgets); includes messaging and shared commands.             |
| Retained measurements        | Server user/room plus relay budgets.                | [Measurements](#measurements); removal is rate-limited.                              |
| Room data                    | Server namespace/room plus relay budgets.           | [Room data budgets](#room-data-budgets); reads/removals count too.                   |

### Handle SDK and transport errors

Use `error.code` for SDK errors. Transport failures can be ordinary errors without a code. For interactive features, show an error or drop an obsolete update instead of retrying indefinitely:

```js
try {
  await sdk.messages.send("notice", { version: 1, text: "Ready!" });
} catch (error) {
  if (error.code === "RATE_LIMITED") {
    console.warn(`Wait at least ${error.retryAfterMs ?? 1000} ms before trying again.`);
  } else if (error.code === "MESSAGE_TOO_LARGE") {
    console.warn("Send a smaller payload.");
  } else {
    console.error("Message failed:", error);
  }
}
```

| Error                                                                   | What to do                                                                                                            |
| ----------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `NOT_CONNECTED`, `DISCONNECTED`, `SESSION_CLOSED`                       | Wait for room connectivity and create a new session when needed.                                                      |
| `UNSUPPORTED_VERSION`                                                   | Use a supported `apiVersion`; v2 requires numeric `2`.                                                                |
| `UNSUPPORTED_FEATURE`                                                   | Check `capabilities()` and disable the optional integration.                                                          |
| `PERMISSION_DENIED`                                                     | Refresh `permissions()` and disable the unavailable operation.                                                        |
| `INVALID_COORDINATES`                                                   | Supply finite numeric coordinates, each within ±1,000,000.                                                            |
| `TOO_MANY_RESOURCES`                                                    | Release unused rotation locks, decorations or restrictions; see [limits by feature](#where-limits-apply).             |
| `INVALID_PRESENTATION`                                                  | Correct the shape/restriction fields, types or bounds. Arbitrary objects and getters can also produce `INVALID_DATA`. |
| `RESOURCE_NOT_AVAILABLE`                                                | The handle is stale, unknown or belongs to another session.                                                           |
| `DECORATION_AREA_LIMIT`                                                 | Reduce decoration dimensions or remove existing shapes.                                                               |
| `MEASUREMENT_NOT_AVAILABLE`                                             | Refresh the list; only this exact connection's existing measurements are eligible.                                    |
| `MEASUREMENT_LIMIT`                                                     | Remove retained measurements before retaining another (32 per user, 128 per room).                                    |
| `CONFLICT`                                                              | Refresh the extension namespace revision and reconcile the change; do not blindly overwrite.                          |
| `DATA_LIMIT`                                                            | Reduce the value size or remove unused room-data keys; see [room data budgets](#room-data-budgets).                   |
| `INVALID_RESPONSE`                                                      | Stop the affected integration and check client/server compatibility.                                                  |
| `ALREADY_CONNECTED`                                                     | Reuse your session or await its closure before opening another with the same ID.                                      |
| `INVALID_EXTENSION_ID`, `INVALID_TOPIC`, `INVALID_TARGET`               | Correct the identifier or destination.                                                                                |
| `INVALID_DATA`, `INVALID_REQUEST`, `INVALID_CAMERA`, `INVALID_MOVEMENT` | Correct the payload shape, fields, or values.                                                                         |
| `BUSY`                                                                  | Wait for the native drag or active route to end; there is no movement queue.                                          |
| `MOVEMENT_LIMIT`                                                        | Use a nonzero route of at most 200 world units, or wait for active routes to finish.                                  |
| `AUTHORITY_TIMEOUT`                                                     | Native token control was not obtained within three seconds. Refresh availability before trying again.                 |
| `MOVEMENT_FAILED`                                                       | A native client operation failed; refresh token availability before retrying.                                         |
| `TOKEN_NOT_AVAILABLE`                                                   | Refresh the visible token list or selection.                                                                          |
| `NOT_READY`                                                             | Wait for camera initialization or for scene loading to finish.                                                        |
| `MESSAGE_TOO_LARGE`                                                     | Reduce the full message size, including the envelope.                                                                 |
| `RATE_LIMITED`                                                          | Respect `retryAfterMs`; coalesce frequent updates.                                                                    |
| `TOO_MANY_REQUESTS`, `TOO_MANY_LISTENERS`, `TOO_MANY_EXTENSIONS`        | Reduce concurrent work or release resources.                                                                          |
| `NOT_SUBSCRIBED`                                                        | Check the session lifecycle; reconnect after closing an obsolete session.                                             |
| `REQUEST_FAILED` or a transport error                                   | Report the failure; avoid blindly repeating a possibly delivered message.                                             |

### Relay budgets

Server limits below apply within a room; the pending-request and listener caps apply locally to the SDK. Message-operation budgets are also consumed by shared measurement and room-data commands. Quotas for a user are shared across their connections and are not reset by closing an extension or reconnecting.

| Resource                                                                | Limit                                                                      |
| ----------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| Complete JSON request                                                   | 8192 UTF-8 bytes, including the envelope.                                  |
| Requests per user, including subscribe/unsubscribe and invalid requests | 20/s sustained; burst 40.                                                  |
| Message/shared-command operations per user and extension                | 5/s sustained; burst 10.                                                   |
| Message/shared-command operations across all extensions per user        | 10/s sustained; burst 20.                                                  |
| Broadcasts across all extensions per user                               | 2/s sustained; burst 4.                                                    |
| Incoming request bytes per user                                         | 32 KiB/s sustained; burst 64 KiB.                                          |
| Requests across the room                                                | 200/s sustained; burst 400.                                                |
| Outgoing message bytes across the room                                  | 256 KiB/s sustained; burst 512 KiB, counting every recipient.              |
| Outgoing message bytes per recipient                                    | 64 KiB/s sustained; burst 128 KiB.                                         |
| Recipient transport buffer                                              | Delivery is skipped if adding the message would exceed 256 KiB.            |
| Extension IDs                                                           | 16 active per connection; 16 distinct IDs per user during quota retention. |
| Pending SDK requests                                                    | 16 per board connection.                                                   |
| Event listeners                                                         | 32 per extension session.                                                  |

A broadcast to many participants consumes more room bandwidth than a direct message. Send changes when they matter rather than on every animation frame. Rate-limit responses currently suggest a 1000 ms delay. Inactive-user quota records may be reclaimed after ten minutes without activity when the user has no active connections; rotating IDs is not a way to obtain fresh quotas.

JSON validation also limits nesting depth to 12, total nodes to 2048, arrays to 256 elements, and objects to 128 properties. Property names are limited to 128 characters; `__proto__`, `constructor`, and `prototype` are rejected. The client validates the complete request, so leave room for its envelope when constructing nested payloads.

## API reference and types

Use this table for signatures and return types, then follow the linked recipes for permissions, limits and lifecycle details. A `Promise` denotes an asynchronous method; `tokens.move` settles when local execution ends, while `camera.share` and `tokens.cancelMovement` are synchronous.

| Method                                                              | Return value                      | Guide                                               |
| ------------------------------------------------------------------- | --------------------------------- | --------------------------------------------------- |
| `extensions.connect({id, apiVersion: 2})`                           | `Promise<ExtensionSession>`       | [Session](#getting-started)                         |
| `sdk.context()`                                                     | `ExtensionContext`                | [Players](#room-and-player-information)             |
| `sdk.capabilities()`                                                | `ExtensionCapabilities`           | [Session](#getting-started)                         |
| `sdk.permissions()`                                                 | `ExtensionPermissions`            | [Session](#getting-started)                         |
| `sdk.on(event, listener)`                                           | `() => void`                      | [Events](#session-lifecycle-and-events)             |
| `sdk.close()`                                                       | `Promise<void>`                   | [Cleanup](#unsubscribe-and-close)                   |
| `sdk.players.list()`                                                | `ExtensionPlayer[]`               | [Players](#room-and-player-information)             |
| `sdk.board.viewport()`                                              | `{width: number, height: number}` | [Geometry](#board-geometry-and-picking)             |
| `sdk.board.map()`                                                   | `ExtensionMap \| null`            | [Geometry](#board-geometry-and-picking)             |
| `sdk.board.screenToWorld({x, y}, planeY = 0)`                       | `Point3 \| null`                  | [Geometry](#board-geometry-and-picking)             |
| `sdk.board.worldToScreen({x, y, z})`                                | `ExtensionProjection \| null`     | [Geometry](#board-geometry-and-picking)             |
| `sdk.board.tokenAt({x, y})`                                         | Visible token ID or `null`        | [Geometry](#board-geometry-and-picking)             |
| `sdk.tokens.list()`                                                 | `ExtensionToken[]`                | [Tokens](#tokens-and-interactions)                  |
| `sdk.tokens.get(id)`                                                | `ExtensionToken \| null`          | [Tokens](#tokens-and-interactions)                  |
| `sdk.tokens.selected()`                                             | `ExtensionToken[]`                | [Tokens](#tokens-and-interactions)                  |
| `sdk.tokens.move(tokenId, options)`                                 | `Promise<ExtensionMovement>`      | [Tokens](#tokens-and-interactions)                  |
| `sdk.tokens.cancelMovement(tokenId)`                                | `void`                            | [Tokens](#tokens-and-interactions)                  |
| `sdk.camera.get()`                                                  | `ExtensionCamera`                 | [Camera](#camera-controls)                          |
| `sdk.camera.move(patch)`                                            | `void`                            | [Camera](#camera-controls)                          |
| `sdk.camera.focus(tokenId)`                                         | `void`                            | [Camera](#camera-controls)                          |
| `sdk.camera.lockRotation()`                                         | `{release(): void}`               | [Camera](#camera-controls)                          |
| `sdk.camera.share(options)`                                         | `void`                            | [Camera](#camera-controls)                          |
| `sdk.decorations.create(options)`                                   | Opaque handle string.             | [Presentation](#local-decorations-and-restrictions) |
| `sdk.decorations.update(handle, patch)`                             | `void`                            | [Presentation](#local-decorations-and-restrictions) |
| `sdk.decorations.remove(handle)`                                    | `void`                            | [Presentation](#local-decorations-and-restrictions) |
| `sdk.restrictions.create(options)`                                  | Opaque handle string.             | [Presentation](#local-decorations-and-restrictions) |
| `sdk.restrictions.update(handle, patch)`                            | `void`                            | [Presentation](#local-decorations-and-restrictions) |
| `sdk.restrictions.remove(handle)`                                   | `void`                            | [Presentation](#local-decorations-and-restrictions) |
| `sdk.measurements.config()`                                         | `ExtensionMeasurementConfig`      | [Measurements](#measurements)                       |
| `sdk.measurements.list()`                                           | `ExtensionMeasurement[]`          | [Measurements](#measurements)                       |
| `sdk.measurements.retain(id)`                                       | `Promise<void>`                   | [Measurements](#measurements)                       |
| `sdk.measurements.remove(id)`                                       | `Promise<void>`                   | [Measurements](#measurements)                       |
| `sdk.messages.send(topic, data, target?)`                           | `Promise<{delivered: number}>`    | [Messages](#messaging)                              |
| `sdk.data.get({scope, key})`                                        | `Promise<ExtensionDataEntry>`     | [Room data](#shared-room-data)                      |
| `sdk.data.keys({scope})`                                            | `Promise<ExtensionDataKeys>`      | [Room data](#shared-room-data)                      |
| `sdk.data.set({scope, key, value, expectedRevision, operationId?})` | `Promise<ExtensionDataRevision>`  | [Room data](#shared-room-data)                      |
| `sdk.data.remove({scope, key, expectedRevision, operationId?})`     | `Promise<ExtensionDataRevision>`  | [Room data](#shared-room-data)                      |

See the [TypeScript contract](../src/extensions/types.ts) for all exported interfaces and event payloads. These are types, not an engine or transport entry point. The API version is independent of the board client's release version.

## Manual integration checks

Use a test room with separate GM and player accounts. The following checks complement the individual [presentation](#presentation-console-walkthrough), [room data](#room-data-console-walkthrough), [camera](#camera-console-walkthrough) and [movement](#movement-console-walkthrough) recipes:

1. Connect both installations with the same extension ID; register a message listener before sending. Broadcast excludes the sending connection, and direct messages use a current `sessionId`.
2. Hide or lock tokens using native controls. Confirm that reads and interaction UI follow visibility/selectability changes; clear extension previews when a token disappears.
3. Add decorations/restrictions on one board. Confirm they stay local and cleanup removes only that extension session's contributions.
4. As GM, share a camera view to `'others'` and `'room'`. As player, confirm sharing is denied while local camera controls remain available. Check native Force 2D and rotation-lock behavior.
5. Move a permitted token as GM and player. Check collisions, native GM wall behavior, remote transform synchronization, cancellation and local manual takeover. Recipients need no extension installed for camera/token effects.
6. Retain and remove an own measurement. Verify that another connection cannot manage it, even if it uses the same account.
7. Write shared room data as GM and read it as player. Check conflicts and denied player writes. Remove the demo keys before closing the GM session.
8. Disconnect/reconnect a board and load a scene. Compare results with the [resource lifetime table](#resource-lifetime); close stale sessions and rebuild cleared handles from fresh snapshots.
9. Disable the integration. Confirm that listeners, extension-owned UI, timers, local routes, locks and presentation resources are cleaned up.
