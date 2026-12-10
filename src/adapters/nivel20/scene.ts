/*
 * Nivel20 adapter — scene.
 *
 * Nivel20 uses: the extensions API's decorations (local, on this board:
 * circle, cone, rectangle and line anchored to a visible token). Loading a
 * scene clears them and a hidden token loses them: they're made again when
 * the map changes or the token is seen again.
 */
import type { VttAdapter } from "../../sdk/adapter.ts";
import { api, notYet } from "../../sdk/implementation.ts";
import type { TokenShape } from "../../sdk/types.ts";
import { extensions, type ExtensionsSession } from "./extensions.ts";

const clamp = (n: number | undefined, min: number, max: number) =>
  n === undefined || !Number.isFinite(n) ? undefined : Math.min(max, Math.max(min, n));

/** What decorations.create() takes: only the fields of its shape (it rejects the rest). */
function decoration(tokenId: string, s: TokenShape): Record<string, unknown> {
  const own: Record<string, number | undefined> =
    s.shape === "circle"
      ? { radius: clamp(s.radius, 0.01, 20) }
      : s.shape === "cone"
        ? { radius: clamp(s.radius, 0.01, 20), angle: clamp(s.angle, 1, 360) }
        : { width: clamp(s.width, 0.01, 40), length: clamp(s.length, 0.01, 40) };
  const out: Record<string, unknown> = {
    tokenId,
    shape: s.shape,
    color: /^#[0-9a-f]{6}$/i.test(s.color) ? s.color : "#33aaff",
    opacity: clamp(s.opacity, 0, 0.6) ?? 0.2,
  };
  for (const [k, v] of Object.entries(own)) if (v !== undefined) out[k] = v;
  const rotation = clamp(s.rotation, -360, 360);
  if (rotation) out.rotation = rotation;
  if (s.offset) out.offset = { x: clamp(s.offset.x, -20, 20) ?? 0, z: clamp(s.offset.z, -20, 20) ?? 0 };
  return out;
}

export const scene: VttAdapter["scene"] = {
  tokenDecal: notYet("scene.tokenDecal"),
  tokenShapes: api(
    ["decorations.create()", "decorations.remove()", "eventos tokens.changed y board.changed (rehacerlas)"],
    (_id, tokenId, shapes) => {
      let sdk: ExtensionsSession | null = null;
      let handles: string[] = [];
      let seen = false;
      let map = "";
      let stopped = false;
      const offs: (() => void)[] = [];
      const clear = () => {
        for (const handle of handles) sdk?.decorations.remove(handle);
        handles = [];
      };
      const make = () => {
        clear();
        if (!sdk || !seen) return;
        for (const shape of shapes)
          try {
            handles.push(sdk.decorations.create(decoration(tokenId, shape)));
          } catch {
            // the scene loading, or out of budget: again when it's seen again
          }
      };
      void extensions().then((session) => {
        if (stopped) return;
        sdk = session;
        seen = !!session.tokens.get(tokenId);
        make();
        offs.push(
          session.on<{ tokens: { id: string }[] }>("tokens.changed", ({ tokens }) => {
            const was = seen;
            seen = tokens.some((t) => t.id === tokenId);
            // Back (shown again), or it couldn't be made before.
            if (seen && (!was || handles.length < shapes.length)) make();
          }),
          // Another scene: it cleared them.
          session.on<{ map: unknown }>("board.changed", ({ map: next }) => {
            const key = JSON.stringify(next ?? null);
            if (map && key !== map) make();
            map = key;
          }),
        );
      });
      return () => {
        stopped = true;
        for (const off of offs) off();
        clear();
      };
    },
  ),
  boardPicture: notYet("scene.boardPicture"),
  screenPicture: notYet("scene.screenPicture"),
};
