import { AppError } from '../errors.js';
import { LIMITS } from '../limits.js';
import { suggestLanguage } from '../parser/index.js';
import { LANGUAGES } from '../parser/languages.js';
import {
  containsSecret,
  findInstructionLines,
  hasHiddenCharacters,
  normalizeNewlines,
} from './text.js';

/** A cautious estimate that also works for non-Latin text. */
function estimateTokens(text) {
  return Math.ceil(Buffer.byteLength(text, 'utf8') / 3);
}

/**
 * Checks everything that needs no parsing. Oversized code is refused rather
 * than cut, because a cut program would be explained as if it were complete.
 * @returns {string} Code with normalized line endings
 */
export function checkSize(rawCode) {
  const code = normalizeNewlines(rawCode);
  if (code.trim() === '') {
    throw new AppError(422, 'EMPTY', 'Paste some code first.');
  }
  if (code.length > LIMITS.maxCharacters) {
    throw tooLarge(`${code.length.toLocaleString('en')} characters`, 'maxCharacters', 'characters');
  }
  const lines = code.split('\n');
  if (lines.length > LIMITS.maxLines) {
    throw tooLarge(`${lines.length} lines`, 'maxLines', 'lines');
  }
  if (lines.some((line) => line.length > LIMITS.maxLineLength)) {
    throw new AppError(
      422,
      'LINE_TOO_LONG',
      `A line is longer than ${LIMITS.maxLineLength} characters. If the code is minified, format it first.`,
    );
  }
  if (estimateTokens(code) > LIMITS.maxEstimatedTokens) {
    throw new AppError(
      422,
      'TOO_LARGE',
      'This snippet is too long for one explanation. Try a smaller part.',
    );
  }
  return code;
}

function tooLarge(actual, limitName, unit) {
  const limit = LIMITS[limitName].toLocaleString('en');
  return new AppError(
    422,
    'TOO_LARGE',
    `This snippet has ${actual}. The limit is ${limit} ${unit}, so try one function or section at a time.`,
  );
}

/** Asks before sending what looks like a password or key to the AI provider. */
export function checkSecrets(code, confirmed) {
  if (containsSecret(code) && !confirmed.includes('secrets')) {
    throw needsConfirmation(
      'secrets',
      'This code seems to contain a password or API key. Remove it, or continue to send it to the AI provider.',
    );
  }
}

/** Checks that need the parsed code. */
export function checkFacts({ language, code, facts, confirmed }) {
  if (!facts.hasCode) {
    throw new AppError(422, 'NO_CODE', 'There is no code to explain here, only comments.');
  }
  const suggestion = suggestLanguage(language, code, facts);
  if (suggestion && !confirmed.includes('language')) {
    throw needsConfirmation(
      'language',
      `This looks more like ${LANGUAGES[suggestion].label} than ${LANGUAGES[language].label}.`,
      { suggestedLanguage: suggestion },
    );
  }
  if (!suggestion && looksLikeProse(facts) && !confirmed.includes('notCode')) {
    throw needsConfirmation('notCode', "This doesn't look like Python or JavaScript.");
  }
}

function looksLikeProse(facts) {
  const structures = [facts.functions, facts.classes, facts.loops, facts.branches, facts.calls];
  return facts.errorCount > 0 && structures.every((list) => list.length === 0);
}

function needsConfirmation(kind, message, details = {}) {
  return new AppError(409, 'NEEDS_CONFIRMATION', message, { kind, ...details });
}

/** Things worth telling the user that do not stop the explanation. */
export function collectNotices(code, facts) {
  const notices = [];
  const instructionLines = findInstructionLines(facts.textRegions);
  if (instructionLines.length > 0) {
    notices.push({
      kind: 'injection',
      message: `Text on line ${instructionLines.join(', ')} reads like instructions to an AI. It was treated as part of the code. Read this explanation with extra care.`,
    });
  }
  if (hasHiddenCharacters(code)) {
    notices.push({
      kind: 'hidden',
      message:
        'This code contains invisible characters, which can make it look different from what it does.',
    });
  }
  if (facts.errorCount > 0) {
    notices.push({
      kind: 'syntax',
      message: `There is a syntax error near line ${facts.errorLines[0]}. The explanation may be incomplete.`,
    });
  }
  return notices;
}
