import { fileURLToPath } from 'node:url';
import { Language, Parser } from 'web-tree-sitter';
import { LIMITS } from '../limits.js';
import { collectFacts } from './facts.js';
import { LANGUAGES } from './languages.js';

const pathTo = (file) => fileURLToPath(new URL(`../../grammars/${file}`, import.meta.url));

await Parser.init();
const grammars = Object.fromEntries(
  await Promise.all(
    Object.entries(LANGUAGES).map(async ([name, { grammar }]) => [
      name,
      await Language.load(pathTo(grammar)),
    ]),
  ),
);

/**
 * Parses code without running it.
 * @param {'python'|'javascript'} language
 * @param {string} code
 * @returns {import('./facts.js').Facts}
 */
export function analyze(language, code) {
  const parser = new Parser();
  let tree;
  try {
    parser.setLanguage(grammars[language]);
    tree = parser.parse(code);
    return collectFacts(tree, code, LANGUAGES[language], LIMITS.maxSyntaxDepth);
  } finally {
    tree?.delete();
    parser.delete();
  }
}

/**
 * Suggests the other language when the code reads much better as that one.
 * @returns {'python'|'javascript'|null}
 */
export function suggestLanguage(language, code, facts) {
  if (facts.errorCount === 0) return null;
  const other = language === 'python' ? 'javascript' : 'python';
  return analyze(other, code).errorCount * 2 < facts.errorCount ? other : null;
}
