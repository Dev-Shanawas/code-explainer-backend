import { AppError } from '../errors.js';

/**
 * @typedef {object} Block
 * @property {string} kind
 * @property {number} startLine
 * @property {number} endLine
 *
 * @typedef {object} Facts
 * @property {(Block & {name: string|null, owner: string|null, params: string, topLevel: boolean})[]} functions
 * @property {(Block & {name: string|null, topLevel: boolean})[]} classes
 * @property {(Block & {depth: number})[]} loops
 * @property {Block[]} branches
 * @property {{name: string, line: number}[]} calls
 * @property {Map<string, Set<number>>} names Identifiers and the lines they appear on
 * @property {{text: string, line: number}[]} textRegions Comments and strings
 * @property {string} codeWithoutComments
 * @property {string[]} recursiveFunctions
 * @property {number} maxLoopDepth
 * @property {number} errorCount
 * @property {number[]} errorLines
 * @property {boolean} hasCode
 */

/** Children in these fields run once, before the loop repeats. */
const RUNS_ONCE = new Set(['left', 'right', 'initializer', 'function']);

/**
 * Walks the tree with an explicit cursor. Recursion would let deeply nested
 * input overflow the call stack.
 * @returns {Facts}
 */
export function collectFacts(tree, code, language, maxDepth) {
  const facts = emptyFacts();
  const comments = [];
  const cursor = tree.walk();
  const stack = [{ loopDepth: 0, functions: [], owner: null, ownsMethods: false }];

  let hasNext = true;
  while (hasNext) {
    const node = cursor.currentNode;
    const context = stack.at(-1);
    const inner = visit({
      node,
      field: cursor.currentFieldName,
      context,
      language,
      facts,
      comments,
    });

    if (cursor.gotoFirstChild()) {
      stack.push(inner);
      if (stack.length > maxDepth) {
        throw new AppError(422, 'TOO_NESTED', 'This code is nested too deeply to explain.');
      }
      continue;
    }
    while (!(hasNext = cursor.gotoNextSibling()) && cursor.gotoParent()) stack.pop();
  }
  cursor.delete();

  facts.codeWithoutComments = blankOut(code, comments);
  facts.errorLines = [...new Set(facts.errorLines)];
  facts.recursiveFunctions = [...new Set(facts.recursiveFunctions)];
  return facts;
}

function emptyFacts() {
  return {
    functions: [],
    classes: [],
    loops: [],
    branches: [],
    calls: [],
    names: new Map(),
    textRegions: [],
    codeWithoutComments: '',
    recursiveFunctions: [],
    maxLoopDepth: 0,
    errorCount: 0,
    errorLines: [],
    hasCode: false,
  };
}

/** Records one node and returns the context its children inherit. */
function visit({ node, field, context, language, facts, comments }) {
  // A loop's header is evaluated once, so it belongs to the outer depth.
  const loopDepth = RUNS_ONCE.has(field)
    ? (context.outerDepth ?? context.loopDepth)
    : context.loopDepth;
  const { functions, owner, ownsMethods } = context;
  const current = { loopDepth, functions, owner, ownsMethods };

  if (node.isError || node.isMissing) {
    facts.errorCount += 1;
    facts.errorLines.push(line(node));
  }
  if (node.type === 'comment') {
    comments.push([node.startIndex, node.endIndex]);
    facts.textRegions.push({ text: node.text, line: line(node) });
    return current;
  }
  if (!node.isNamed) return current;
  if (node.parent) facts.hasCode = true;

  if (language.identifiers.has(node.type)) recordName(facts, node);
  if (language.strings.has(node.type)) {
    facts.textRegions.push({ text: node.text, line: line(node) });
  }
  if (language.methodOwners.has(node.type)) enterOwner(node, current, language, facts);
  if (language.branches.has(node.type)) facts.branches.push(block(node, node.type));

  if (language.functions.has(node.type)) return enterFunction(node, current, facts);
  return enterLoopOrCall(node, current, language, facts);
}

/** Makes a class or object the owner of the functions defined inside it. */
function enterOwner(node, context, language, facts) {
  const name = definedName(node);
  context.owner = [context.owner, name].filter(Boolean).join('.') || null;
  context.ownsMethods = true;
  if (language.classes.has(node.type)) {
    facts.classes.push({
      ...block(node, 'class'),
      name: name && context.owner,
      topLevel: context.functions.length === 0,
    });
  }
}

function enterFunction(node, context, facts) {
  const name = definedName(node);
  const isMethod = context.ownsMethods && !bindsOwnName(node);
  const parameters = node.childForFieldName('parameters') ?? node.childForFieldName('parameter');
  facts.functions.push({
    ...block(node, 'function'),
    name,
    owner: context.owner,
    params: (parameters?.text ?? '').replace(/\s+/g, ' '),
    topLevel: context.functions.length === 0,
  });
  return {
    ...context,
    functions: [...context.functions, { name, isMethod }],
    ownsMethods: false,
  };
}

/** `{ open: function open() {} }` can call itself as open(), unlike a method. */
function bindsOwnName(node) {
  return (
    ['function_expression', 'generator_function'].includes(node.type) &&
    node.childForFieldName('name') !== null
  );
}

function enterLoopOrCall(node, context, language, facts) {
  let added = 0;
  if (language.loops.has(node.type)) added = 1;
  if (language.comprehensions.has(node.type)) {
    added = node.namedChildren.filter((child) => child.type === 'for_in_clause').length;
  }
  if (language.calls.has(node.type)) added = recordCall(node, context, language, facts);
  if (added === 0) return context;

  const depth = context.loopDepth + added;
  facts.loops.push({ ...block(node, node.type), depth });
  facts.maxLoopDepth = Math.max(facts.maxLoopDepth, depth);
  // For array.map(...), only the arguments repeat, not the array expression.
  return { ...context, loopDepth: depth, outerDepth: context.loopDepth };
}

/** Records a call and returns 1 when it loops over a collection, else 0. */
function recordCall(node, context, language, facts) {
  const callee = node.childForFieldName('function') ?? node.childForFieldName('constructor');
  if (!callee) return 0;
  const { type, object, property } = language.memberAccess;
  const isMember = callee.type === type;
  const name = isMember ? callee.childForFieldName(property)?.text : callee.text;
  if (!name) return 0;

  facts.calls.push({ name, line: line(callee) });
  const owner = isMember ? callee.childForFieldName(object)?.text : null;
  // Inside a method named open, a plain open() is some other function.
  const callsItself = context.functions.some(
    (item) => item.name === name && (isMember ? language.selfNames.has(owner) : !item.isMethod),
  );
  if (callsItself) {
    facts.recursiveFunctions.push(name);
  }
  return isMember && language.loopMethods.has(name) ? 1 : 0;
}

/** The name of a function, class or object, from its definition or variable. */
function definedName(node) {
  const own = node.childForFieldName('name');
  if (own) return own.text;
  const isAssigned = ['variable_declarator', 'assignment', 'pair'].includes(node.parent?.type);
  const target =
    isAssigned &&
    (node.parent.childForFieldName('name') ??
      node.parent.childForFieldName('left') ??
      node.parent.childForFieldName('key'));
  return target ? target.text : null;
}

function recordName(facts, node) {
  const name = node.text;
  if (!facts.names.has(name)) facts.names.set(name, new Set());
  facts.names.get(name).add(line(node));
}

function block(node, kind) {
  return { kind, startLine: line(node), endLine: node.endPosition.row + 1 };
}

function line(node) {
  return node.startPosition.row + 1;
}

/** Replaces ranges with spaces so that line numbers stay the same. */
function blankOut(text, ranges) {
  let result = '';
  let position = 0;
  for (const [start, end] of ranges) {
    result += text.slice(position, start) + text.slice(start, end).replace(/[^\n]/g, ' ');
    position = end;
  }
  return result + text.slice(position);
}
