import { LIMITS } from '../limits.js';
import { analyze } from '../parser/index.js';
import { LANGUAGES } from '../parser/languages.js';
import { addsHiddenCharacters } from '../validation/text.js';

const IDENTIFIER = /[\p{L}_$][\p{L}\p{N}_$]*/gu;
const MAX_SENTENCE_LENGTH = 600;

/**
 * Compares an explanation with the parser's facts. This catches names and
 * lines that don't exist. It cannot tell whether a sentence about real code is
 * true.
 * @returns {{general: string[], bySentence: string[][]}}
 */
export function verifyExplanation({ reply, facts, language, code }) {
  const lineCount = code.split('\n').length;
  const general = [];
  if (reply.sentences.length < 2 || reply.sentences.length > 4) {
    general.push(`The explanation has ${reply.sentences.length} sentences, not 2 to 4.`);
  }
  const bySentence = reply.sentences.map((sentence) =>
    verifySentence({ sentence, facts, language, lineCount }),
  );
  return { general, bySentence };
}

function verifySentence({ sentence, facts, language, lineCount }) {
  const { text, startLine, endLine } = sentence;
  if (text.trim() === '') return ['A sentence is empty.'];
  if (text.length > MAX_SENTENCE_LENGTH) return ['A sentence is too long.'];
  if (startLine < 1 || endLine > lineCount || startLine > endLine) {
    return [`Lines ${startLine}-${endLine} don't exist in this snippet.`];
  }

  const problems = [];
  for (const name of citedNames(sentence, facts, language)) {
    const lines = facts.names.get(name);
    if (!lines) {
      problems.push(`"${name}" doesn't appear in this code.`);
    } else if (![...lines].some((line) => line >= startLine && line <= endLine)) {
      problems.push(`"${name}" doesn't appear on lines ${startLine}-${endLine}.`);
    }
  }
  return problems;
}

/**
 * Names the sentence lists, plus anything it shows in backticks. Quoted code
 * that appears word for word, such as `i % 3`, needs no further check.
 */
function citedNames({ text, names }, facts, language) {
  const quoted = [...text.matchAll(/`([^`]+)`/g)].map((match) => match[1]);
  const { keywords } = LANGUAGES[language];
  const cited = new Set();
  for (const item of [...names, ...quoted]) {
    if (/^O\(/.test(item)) continue;
    const isWholeName = facts.names.has(item);
    if (!isWholeName && !isSingleName(item) && facts.codeWithoutComments.includes(item)) continue;
    for (const name of isWholeName ? [item] : (item.match(IDENTIFIER) ?? [])) {
      if (!keywords.has(name)) cited.add(name);
    }
  }
  return cited;
}

function isSingleName(text) {
  return text.match(IDENTIFIER)?.[0] === text;
}

const COMPLEXITY_DEGREES = [
  [/^o\(1\)$/, 0],
  [/^o\(log\(?[a-z]\)?\)$/, 0],
  [/^o\([a-z](log\(?[a-z]\)?)?\)$/, 1],
  [/^o\([a-z](\+[a-z])+\)$/, 1],
  [/^o\([a-z](\^2|²|\*\*2)\)$/, 2],
  [/^o\([a-z][*×·]?[a-z]\)$/, 2],
  [/^o\([a-z](\^3|³|\*\*3)\)$/, 3],
];

/** Loop depth implied by a Big-O value, or null when it isn't a simple one. */
function complexityDegree(value) {
  const compact = value.toLowerCase().replace(/\s+/g, '');
  return COMPLEXITY_DEGREES.find(([pattern]) => pattern.test(compact))?.[1] ?? null;
}

/**
 * Points out when the model's time estimate and the visible loops disagree. Both
 * can be right, so this is a prompt to look closer and not a failure.
 */
export function compareComplexity(time, facts) {
  const degree = complexityDegree(time);
  if (degree === null || facts.recursiveFunctions.length > 0 || degree === facts.maxLoopDepth) {
    return null;
  }
  const seen = facts.maxLoopDepth === 0 ? 'no loops' : `loops nested ${facts.maxLoopDepth} deep`;
  return `The parser sees ${seen}, which doesn't obviously match ${time}. A loop may stop early, or a library call may hide work.`;
}

/**
 * Checks an optimized program without running it.
 * @returns {string[]} Problems found
 */
export function verifyOptimization({ reply, facts, language, code }) {
  if (!reply.changed) return [];
  if (reply.code.trim() === '') return ['The optimized code is empty.'];
  if (reply.code.length > LIMITS.maxCharacters * 2) return ['The optimized code is too long.'];
  if (addsHiddenCharacters(reply.code, code)) {
    return ['The optimized code adds invisible characters or their <U+...> labels.'];
  }

  const optimized = analyze(language, reply.code);
  if (optimized.errorCount > 0) {
    return [`The optimized code has a syntax error near line ${optimized.errorLines[0]}.`];
  }
  const missingClasses = namedAtTopLevel(facts.classes)
    .map(({ name }) => name)
    .filter((name) => !optimized.classes.some((item) => item.topLevel && item.name === name));
  const available = signaturesByName(optimized.functions);
  const problems = missingClasses.map((name) => `The class "${name}" is missing.`);

  for (const [name, signatures] of signaturesByName(facts.functions)) {
    if (missingClasses.some((className) => name.startsWith(`${className}.`))) continue;
    const found = available.get(name);
    if (!found) {
      problems.push(`The function "${name}" is missing.`);
      continue;
    }
    const changed = signatures.find(
      (params) => !found.some((other) => sameParameters(other, params)),
    );
    if (changed !== undefined) {
      problems.push(
        `The parameters of "${name}" changed from ${changed} to ${found.join(' or ')}.`,
      );
    }
  }
  return problems;
}

const namedAtTopLevel = (items) => items.filter((item) => item.topLevel && item.name);

/**
 * Groups parameters by full name, such as `Cart.add`. One name can have several,
 * because a property's getter and setter share it.
 * @returns {Map<string, string[]>}
 */
function signaturesByName(functions) {
  const signatures = new Map();
  for (const { owner, name, params } of namedAtTopLevel(functions)) {
    const fullName = owner ? `${owner}.${name}` : name;
    signatures.set(fullName, [...(signatures.get(fullName) ?? []), params]);
  }
  return signatures;
}

function sameParameters(left, right) {
  const compact = (text) => text.replace(/[\s()]|,(?=\)$)/g, '');
  return compact(left) === compact(right);
}
