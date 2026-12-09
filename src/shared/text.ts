// Text helpers the features share (pure).

/** For comparing names: no accents, lower case, single spaces. */
export const norm = (value: unknown): string =>
  String(value ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

/** Rich text as plain text: links' text, no emphasis marks. */
export const plain = (rich: unknown): string =>
  String(rich ?? "")
    .replace(/\[([^\]\n]*)\]\([^)\s]*\)/g, "$1")
    .replace(/\*+/g, "");
