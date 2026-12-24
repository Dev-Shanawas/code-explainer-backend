import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { analyze, suggestLanguage } from '../src/parser/index.js';

describe('analyze', () => {
  it('finds Python functions, nested loops and names with line numbers', () => {
    const facts = analyze(
      'python',
      'def f(a, b):\n    for x in a:\n        for y in b:\n            print(x)\n',
    );
    assert.equal(facts.functions[0].name, 'f');
    assert.equal(facts.functions[0].params, '(a, b)');
    assert.deepEqual(
      facts.loops.map(({ startLine, depth }) => [startLine, depth]),
      [
        [2, 1],
        [3, 2],
      ],
    );
    assert.deepEqual([...facts.names.get('x')], [2, 4]);
    assert.equal(facts.errorCount, 0);
  });

  it('names JavaScript arrow functions after their variable', () => {
    const facts = analyze('javascript', 'const double = (n) => n * 2;');
    assert.equal(facts.functions[0].name, 'double');
  });

  it('counts array callbacks as loops, but not a chained receiver as nested', () => {
    const chained = analyze('javascript', 'xs.filter(Boolean).map((x) => x + 1);');
    assert.equal(chained.maxLoopDepth, 1);
    const nested = analyze('javascript', 'xs.map((x) => ys.filter((y) => y === x));');
    assert.equal(nested.maxLoopDepth, 2);
  });

  it('does not count a loop header as nested work', () => {
    const facts = analyze('python', 'for x in [y for y in items]:\n    print(x)\n');
    assert.equal(facts.maxLoopDepth, 1);
  });

  it('counts each part of a comprehension', () => {
    assert.equal(analyze('python', 'pairs = [(a, b) for a in xs for b in ys]').maxLoopDepth, 2);
  });

  it('detects recursion in functions and methods', () => {
    assert.deepEqual(analyze('python', 'def f(n):\n    return f(n - 1)\n').recursiveFunctions, [
      'f',
    ]);
    const method = 'class A { go() { return this.go(); } }';
    assert.deepEqual(analyze('javascript', method).recursiveFunctions, ['go']);
    const unrelated = 'class A { go() { return other.go(); } }';
    assert.deepEqual(analyze('javascript', unrelated).recursiveFunctions, []);
  });

  it('does not count a call to another function with the same name as a method', () => {
    const recursive = (language, code) => analyze(language, code).recursiveFunctions;
    const python = (call) => `class F:\n    def open(self):\n        return ${call}\n`;
    assert.deepEqual(recursive('python', python('open(self.path)')), []);
    assert.deepEqual(recursive('python', python('self.open()')), ['open']);
    assert.deepEqual(recursive('python', python('cls.open()')), ['open']);
    assert.deepEqual(recursive('javascript', 'class A { fetch() { return fetch("/x"); } }'), []);
    assert.deepEqual(recursive('javascript', 'const a = { fetch: () => fetch("/x") };'), []);
    assert.deepEqual(recursive('javascript', 'const a = { f: function f() { f(); } };'), ['f']);
    const nested = 'class A:\n    def go(self):\n        def walk(n):\n            walk(n - 1)\n';
    assert.deepEqual(recursive('python', nested), ['walk']);
  });

  it('keeps reading valid code around a syntax error', () => {
    const facts = analyze('python', 'def ok():\n    return 1\n\ndef bad(:\n    return 2\n');
    assert.ok(facts.errorCount > 0);
    assert.equal(facts.errorLines[0], 4);
    assert.equal(facts.functions[0].name, 'ok');
  });

  it('blanks comments without moving lines, even after leading blank lines', () => {
    const facts = analyze('python', '\n\nx = 1  # secret_name\ny = 2\n');
    assert.equal(facts.codeWithoutComments.split('\n').length, 5);
    assert.doesNotMatch(facts.codeWithoutComments, /secret_name/);
    assert.match(facts.codeWithoutComments, /y = 2/);
    assert.ok(!facts.names.has('secret_name'));
  });

  it('reports when there are only comments', () => {
    assert.equal(analyze('python', '# nothing here\n').hasCode, false);
    assert.equal(analyze('javascript', '// nothing here\n').hasCode, false);
  });

  it('refuses extreme nesting without crashing', () => {
    const code = '('.repeat(5000) + ')'.repeat(5000);
    assert.throws(() => analyze('python', code), { code: 'TOO_NESTED' });
  });
});

describe('suggestLanguage', () => {
  it('suggests JavaScript for JavaScript sent as Python', () => {
    const code = 'function a(b) {\n  const c = 1;\n  return `${b}`;\n}';
    assert.equal(suggestLanguage('python', code, analyze('python', code)), 'javascript');
  });

  it('suggests Python for Python sent as JavaScript', () => {
    const code =
      'def f(a):\n    if a is None:\n        return True\n    elif a:\n        return False\n';
    assert.equal(suggestLanguage('javascript', code, analyze('javascript', code)), 'python');
  });

  it('stays quiet for valid code', () => {
    assert.equal(suggestLanguage('python', 'x = 1', analyze('python', 'x = 1')), null);
  });
});
