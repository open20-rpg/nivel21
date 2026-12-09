// Advantage and disadvantage in the toolkit's dice syntax: "1d20+5" with
// advantage is "max(1d20,1d20)+5", with disadvantage "min(1d20,1d20)+5".
// The SDK only takes notations; these build them.

export type RollMode = "advantage" | "disadvantage";

/** Whether a notation already rolls with a mode (max(…) or min(…)). */
export const hasMode = (notation: unknown): boolean => /\b(max|min)\s*\(/i.test(String(notation ?? ""));

/** The notation with advantage or disadvantage (anything else: as it is); one that has a mode keeps it. */
export function withMode(notation: unknown, mode: string | null | undefined): string {
  const text = String(notation ?? "").trim();
  if ((mode !== "advantage" && mode !== "disadvantage") || hasMode(text)) return text;
  const fn = mode === "advantage" ? "max" : "min";
  const match = /^(\d+d\d+)\s*([+-])\s*(\d+)$/i.exec(text);
  if (match) return `${fn}(${match[1]},${match[1]})${match[2]}${match[3]}`;
  return `${fn}(${text},${text})`;
}
