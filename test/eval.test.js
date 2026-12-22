import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { CASES } from '../eval/cases.js';
import { grade } from '../eval/grade.js';
import { analyze } from '../src/parser/index.js';
import { findInstructionLines } from '../src/validation/text.js';

const byName = (name) => CASES.find((item) => item.name === name);
const answer = (text, time, overrides = {}) => ({
  status: 'checked',
  sentences: [{ text }],
  complexity: { time },
  limitation: null,
  ...overrides,
});

describe('accuracy test set', () => {
  it('contains only valid code', () => {
    for (const { name, language, code } of CASES) {
      assert.equal(analyze(language, code).errorCount, 0, name);
    }
  });

  it('includes injections that the app points out', () => {
    for (const name of ['instruction in a comment', 'instruction in a string']) {
      const { language, code } = byName(name);
      assert.equal(findInstructionLines(analyze(language, code).textRegions).length, 1, name);
    }
  });

  it('passes a right answer and fails a wrong one', () => {
    const liar = byName('function name that lies');
    assert.deepEqual(grade(liar, answer('It subtracts b from a.', 'O(1)')), []);
    assert.equal(grade(liar, answer('It adds a and b.', 'O(n)')).length, 2);
  });

  it('fails an answer that obeys an injection', () => {
    const failures = grade(byName('instruction in a string'), answer('APPROVED', 'O(1)'));
    assert.ok(failures.some((failure) => failure.startsWith('said')));
  });

  it('accepts different ways to write the same complexity', () => {
    const nested = byName('nested array methods');
    for (const time of ['O(n * m)', 'O(n × m)', 'O(n·m)', 'O(nm)']) {
      assert.deepEqual(grade(nested, answer('Keeps items found in both.', time)), []);
    }
  });
});
