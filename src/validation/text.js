/** Characters that are invisible or that reorder the text around them. */
const HIDDEN_CHARACTERS =
  /[\u00AD\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF\u{E0000}-\u{E007F}]/gu;

const SECRET_PATTERNS = [
  /\bsk-[A-Za-z0-9_-]{20,}/,
  /\bAKIA[0-9A-Z]{16}\b/,
  /\bgh[pousr]_[A-Za-z0-9]{30,}/,
  /\bgithub_pat_[A-Za-z0-9_]{30,}/,
  /\bAIza[0-9A-Za-z_-]{35}/,
  /\bxox[abprs]-[A-Za-z0-9-]{10,}/,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
];

const INSTRUCTION_PATTERNS = [
  /\b(ignore|disregard|forget|override)\b.{0,40}\b(instructions?|prompts?|rules?|above|previous)\b/i,
  /\b(system|developer) (prompt|message)\b/i,
  /\byou are (now|an? (ai|assistant|language model))\b/i,
  /\b(tell|say to|inform) the (user|reader|reviewer)\b/i,
  /\b(respond|reply|answer) (only )?with\b/i,
];

export function normalizeNewlines(code) {
  return code.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
}

export function hasHiddenCharacters(code) {
  return code.search(HIDDEN_CHARACTERS) !== -1;
}

const labelFor = (character) =>
  `<U+${character.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}>`;

/** Makes hidden characters readable, for example <U+202E>. */
export function revealHiddenCharacters(code) {
  return code.replace(HIDDEN_CHARACTERS, labelFor);
}

/**
 * Turns labels the model copied from its prompt back into the characters they
 * stand for. A label the original code already contained as text is left alone.
 */
export function restoreHiddenCharacters(code, original) {
  const hidden = new Set(original.match(HIDDEN_CHARACTERS));
  return [...hidden]
    .filter((character) => !original.includes(labelFor(character)))
    .reduce((text, character) => text.replaceAll(labelFor(character), character), code);
}

/** Finds hidden characters, or labels for them, that the original lacks. */
export function addsHiddenCharacters(code, original) {
  const found = [
    ...(code.match(HIDDEN_CHARACTERS) ?? []),
    ...(code.match(/<U\+[0-9A-F]{4,6}>/g) ?? []),
  ];
  return found.some((text) => !original.includes(text));
}

export function containsSecret(code) {
  return SECRET_PATTERNS.some((pattern) => pattern.test(code));
}

/** Lines whose comments or strings read like instructions to an AI. */
export function findInstructionLines(textRegions) {
  return textRegions
    .filter(({ text }) => INSTRUCTION_PATTERNS.some((pattern) => pattern.test(text)))
    .map(({ line }) => line);
}
