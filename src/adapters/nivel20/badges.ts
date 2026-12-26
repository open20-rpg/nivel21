/*
 * Nivel20 adapter — badges: small elements over the tokens (tokens.local.badge),
 * in a layer right above the board's canvas, below Nivel20's own HUD.
 *
 * The extensions API says where: tokens.get (null while this user doesn't
 * see the token: no badge) and board.worldToScreen. Each frame checks
 * whether the camera or the token moved, and only then places it again.
 *
 * Nivel20 uses: #application-canvas, first child of the board (#tabletop-board).
 */
import type { ExtensionsSession } from "./extensions.ts";

/** Tokens that look narrower than this (px) show none: it wouldn't be readable. */
const MIN_WIDTH = 24;

interface Badge {
  tokenId: string;
  host: HTMLElement;
  /** Where the token and the camera were when it was placed. */
  placed: string;
}

const badges = new Set<Badge>();
let layer: HTMLElement | null = null;
let frame = 0;

/** What changes whenever the camera moves, turns, zooms or the board resizes: where three fixed points are seen. */
function cameraKey(sdk: ExtensionsSession): string {
  const points = [
    { x: 0, y: 0, z: 0 },
    { x: 10, y: 0, z: 0 },
    { x: 0, y: 0, z: 10 },
  ].map((p) => sdk.board.worldToScreen(p));
  return points.map((p) => (p ? `${p.x.toFixed(2)},${p.y.toFixed(2)}` : "-")).join(" ");
}

function place(sdk: ExtensionsSession, badge: Badge, camera: string) {
  const { host } = badge;
  const token = sdk.tokens.get(badge.tokenId);
  const key = token
    ? [camera, token.position.x, token.position.y, token.position.z, token.scale.x, token.scale.z, token.visibility].join()
    : "";
  if (key === badge.placed) return;
  badge.placed = key;
  host.style.display = "none";
  if (!token) return;
  const { x, y, z } = token.position;
  const rx = Math.abs(token.scale.x) / 2;
  const rz = Math.abs(token.scale.z) / 2;
  const at = (dx: number, dz: number) => {
    const p = sdk.board.worldToScreen({ x: x + dx, y, z: z + dz });
    return p && !p.behindCamera ? p : null;
  };
  const [e, w, s, n] = [at(rx, 0), at(-rx, 0), at(0, rz), at(0, -rz)];
  if (!e || !w || !s || !n) return;
  // The token's circle is seen as an ellipse; those are the ends of two of its conjugate diameters.
  const halfWidth = Math.hypot((e.x - w.x) / 2, (s.x - n.x) / 2);
  const halfHeight = Math.hypot((e.y - w.y) / 2, (s.y - n.y) / 2);
  if (halfWidth * 2 < MIN_WIDTH) return;
  const left = (e.x + w.x + s.x + n.x) / 4;
  const bottom = (e.y + w.y + s.y + n.y) / 4 + halfHeight;
  host.style.display = "block";
  host.style.opacity = token.visibility === "visible" ? "1" : "0.5";
  host.style.setProperty("--token-width", `${halfWidth * 2}px`);
  host.style.transform = `translate(${left}px, ${bottom}px) translate(-50%, -100%)`;
}

function tick(sdk: ExtensionsSession) {
  frame = requestAnimationFrame(() => tick(sdk));
  try {
    const camera = cameraKey(sdk);
    for (const badge of badges) place(sdk, badge, camera);
  } catch {
    // The board loading a scene: the next frame tries again.
  }
}

/** `host` over the token's bottom edge while this user sees it. */
export function addBadge(sdk: ExtensionsSession, tokenId: string, host: HTMLElement): () => void {
  if (!layer) {
    layer = document.createElement("div");
    layer.className = "n21-badges";
    layer.style.cssText = "position:absolute;inset:0;overflow:hidden;pointer-events:none";
    document.getElementById("application-canvas")?.after(layer);
    tick(sdk);
  }
  host.style.cssText = "position:absolute;left:0;top:0;display:none;overflow:visible;pointer-events:none";
  layer.append(host);
  const badge: Badge = { tokenId, host, placed: "" };
  badges.add(badge);
  return () => {
    badges.delete(badge);
    host.remove();
    if (badges.size) return;
    cancelAnimationFrame(frame);
    layer?.remove();
    layer = null;
  };
}
