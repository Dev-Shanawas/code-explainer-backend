import { collectNotices } from '../validation/snippet.js';
import { explanationReplySchema } from '../validation/schemas.js';
import { buildCheckedGraph } from './graph.js';
import { buildSnippetMessage, EXPLAIN_RULES } from './prompts.js';
import { compareComplexity, verifyExplanation } from './verify.js';

/** Returns a function that explains one snippet. */
export function createExplainer(model) {
  const graph = buildCheckedGraph({
    model,
    buildRequest: (state) => ({
      task: 'explain',
      schema: explanationReplySchema,
      rules: EXPLAIN_RULES,
      message: buildSnippetMessage(state),
    }),
    verify: verifyExplanation,
    listProblems: ({ general, bySentence }) => [...general, ...bySentence.flat()],
  });

  return async (snippet, options) => toExplanation(await graph.invoke(snippet, options));
}

function toExplanation({ code, facts, reply, check, flagged, attempts }) {
  const pickRange = ({ startLine, endLine }) => ({ startLine, endLine });
  return {
    status: flagged ? 'flagged' : 'checked',
    sentences: reply.sentences.map(({ text, startLine, endLine }, index) => ({
      text,
      startLine,
      endLine,
      problems: check.bySentence[index],
    })),
    problems: check.general,
    complexity: {
      ...reply.complexity,
      maxLoopDepth: facts.maxLoopDepth,
      recursiveFunctions: facts.recursiveFunctions,
      mismatch: compareComplexity(reply.complexity.time, facts),
    },
    limitation: reply.limitation,
    notices: collectNotices(code, facts),
    highlights: {
      functions: facts.functions.map((item) => ({ ...pickRange(item), name: item.name })),
      loops: facts.loops.map(pickRange),
      branches: facts.branches.map(pickRange),
    },
    attempts,
  };
}
