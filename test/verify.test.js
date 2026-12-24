import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { analyze } from '../src/parser/index.js';
import {
  compareComplexity,
  verifyExplanation,
  verifyOptimization,
} from '../src/workflow/verify.js';
import { explanationCiting, goodExplanation, PYTHON } from './helpers/fakes.js';

const facts = analyze('python', PYTHON);
const problemsIn = (reply, code = PYTHON) => {
  const result = verifyExplanation({
    reply,
    code,
    language: 'python',
    facts: analyze('python', code),
  });
  return [...result.general, ...result.bySentence.flat()];
};
const withText = (text) => {
  const reply = goodExplanation();
  reply.sentences[0].text = text;
  return reply;
};

describe('verifyExplanation', () => {
  it('accepts an explanation that matches the code', () => {
    assert.deepEqual(problemsIn(goodExplanation()), []);
  });

  it('catches an invented name, listed or in backticks', () => {
    assert.match(
      problemsIn(explanationCiting('average'))[0],
      /"average" doesn't appear in this code/,
    );
    assert.match(problemsIn(withText('It calls `sort_items`.'))[0], /"sort_items"/);
    assert.match(problemsIn(withText('It calls `sorted(items)`.'))[0], /"sorted"/);
  });

  it('catches a name that exists only in a comment', () => {
    const code = PYTHON.replace('result = 0', 'result = 0  # uses numpy');
    assert.match(problemsIn(withText('It uses `numpy`.'), code)[0], /"numpy"/);
  });

  it('catches a real name on the wrong lines', () => {
    const reply = goodExplanation();
    Object.assign(reply.sentences[1], { startLine: 5, endLine: 5, names: ['items'] });
    assert.ok(problemsIn(reply).some((text) => /"items" doesn't appear on lines 5-5/.test(text)));
  });

  it('catches lines that do not exist', () => {
    for (const [startLine, endLine] of [
      [0, 2],
      [2, 99],
      [4, 2],
    ]) {
      const reply = goodExplanation();
      Object.assign(reply.sentences[0], { startLine, endLine });
      assert.match(problemsIn(reply)[0], /don't exist/);
    }
  });

  it('allows keywords, Big-O and code quoted word for word', () => {
    assert.deepEqual(
      problemsIn(withText('It runs `result += item`, a `for` loop, or `None`, in `O(n)`.')),
      [],
    );
  });

  it('requires 2 to 4 sentences', () => {
    const reply = goodExplanation();
    reply.sentences.length = 1;
    assert.match(problemsIn(reply)[0], /1 sentences, not 2 to 4/);
  });
});

describe('compareComplexity', () => {
  it('stays quiet when the estimate matches the loops', () => {
    for (const time of ['O(n)', 'O(n log n)', 'O(n + m)'])
      assert.equal(compareComplexity(time, facts), null);
  });

  it('points out a mismatch', () => {
    for (const time of ['O(1)', 'O(n^2)', 'O(n²)', 'O(n * m)']) {
      assert.match(compareComplexity(time, facts), /nested 1 deep/);
    }
  });

  it('makes no claim about recursion or unusual values', () => {
    assert.equal(compareComplexity('unknown', facts), null);
    assert.equal(compareComplexity('O(2^n)', facts), null);
    assert.equal(compareComplexity('O(1)', { ...facts, recursiveFunctions: ['f'] }), null);
  });
});

describe('verifyOptimization', () => {
  const compare = (language, original, code, changed = true) =>
    verifyOptimization({
      reply: { changed, code },
      facts: analyze(language, original),
      language,
      code: original,
    });
  const problems = (code, changed) => compare('python', PYTHON, code, changed);
  const TWO_CLASSES =
    'class A:\n    def __init__(self, x):\n        self.x = x\n\nclass B:\n    def __init__(self, y, z):\n        self.y = y\n';

  it('accepts code with the same functions and parameters', () => {
    assert.deepEqual(problems('def total( items ):\n    return sum(items)\n'), []);
    assert.deepEqual(problems('', false), []);
  });

  it('catches a missing function, changed parameters and broken code', () => {
    assert.match(problems('def add_all(items):\n    return sum(items)\n')[0], /"total" is missing/);
    assert.match(
      problems('def total(items, start):\n    return sum(items)\n')[0],
      /parameters of "total"/,
    );
    assert.match(problems('def total(items:\n    return')[0], /syntax error/);
    assert.match(problems('  ')[0], /empty/);
  });

  it('keeps methods with the same name in different classes apart', () => {
    const unchanged = [
      ['python', TWO_CLASSES],
      ['javascript', 'class A { constructor(x) {} }\nclass B { constructor(y, z) {} }'],
      ['javascript', 'const a = { go(x) {} };\nconst b = { go(y, z) {} };'],
      ['javascript', 'class A { get size() { return 1; } set size(value) {} }'],
    ];
    for (const [language, code] of unchanged) {
      assert.deepEqual(compare(language, code, code), [], code);
    }
    assert.deepEqual(compare('python', TWO_CLASSES, TWO_CLASSES.replace('y, z', 'y')), [
      'The parameters of "B.__init__" changed from (self, y, z) to (self, y).',
    ]);
  });

  it('catches a renamed class and a missing method', () => {
    assert.deepEqual(compare('python', TWO_CLASSES, TWO_CLASSES.replace('class B', 'class C')), [
      'The class "B" is missing.',
    ]);
    const renamed = 'class A:\n    def start(self):\n        pass\n';
    assert.deepEqual(compare('python', renamed, renamed.replace('start', 'begin')), [
      'The function "A.start" is missing.',
    ]);
  });

  it('catches invisible characters and labels that the original lacks', () => {
    for (const added of ['\u200B', '<U+200B>']) {
      const code = PYTHON.replace('return result', `return result  # ${added}`);
      assert.match(problems(code)[0], /invisible characters/);
    }
  });
});
