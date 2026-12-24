import { AppError } from '../errors.js';
import { optimizationReplySchema } from '../validation/schemas.js';
import { collectNotices } from '../validation/snippet.js';
import { normalizeNewlines, restoreHiddenCharacters } from '../validation/text.js';
import { buildCheckedGraph } from './graph.js';
import { buildSnippetMessage, OPTIMIZE_RULES } from './prompts.js';
import { verifyOptimization } from './verify.js';

/** Returns a function that suggests a better version of one snippet. */
export function createOptimizer(model) {
  const graph = buildCheckedGraph({
    model,
    checkParsed: ({ facts }) => {
      if (facts.errorCount > 0) {
        throw new AppError(
          422,
          'SYNTAX_ERROR',
          `Fix the syntax error near line ${facts.errorLines[0]} before optimizing.`,
        );
      }
    },
    buildRequest: (state) => ({
      task: 'optimize',
      schema: optimizationReplySchema,
      rules: OPTIMIZE_RULES,
      message: buildSnippetMessage(state),
    }),
    verify: (state) => verifyOptimization({ ...state, reply: withRestoredCode(state) }),
    listProblems: (problems) => problems,
  });

  return async (snippet, options) => {
    const state = await graph.invoke(snippet, options);
    const { code, facts, reply, check, flagged } = state;
    const optimizedCode = normalizeNewlines(withRestoredCode(state).code);
    const changed = reply.changed && optimizedCode.trim() !== code.trim();
    return {
      status: flagged ? 'flagged' : 'checked',
      changed,
      code: changed ? optimizedCode : code,
      summary: reply.summary,
      risks: reply.risks,
      problems: check,
      notices: collectNotices(code, facts),
    };
  };
}

/** The prompt shows hidden characters as labels, and the model may copy them. */
function withRestoredCode({ reply, code }) {
  return { ...reply, code: restoreHiddenCharacters(reply.code, code) };
}
