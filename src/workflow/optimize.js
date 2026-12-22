import { AppError } from '../errors.js';
import { optimizationReplySchema } from '../validation/schemas.js';
import { normalizeNewlines } from '../validation/text.js';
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
    verify: verifyOptimization,
    listProblems: (problems) => problems,
  });

  return async (snippet, options) => {
    const { code, reply, check, flagged } = await graph.invoke(snippet, options);
    const optimizedCode = normalizeNewlines(reply.code);
    const changed = reply.changed && optimizedCode.trim() !== code.trim();
    return {
      status: flagged ? 'flagged' : 'checked',
      changed,
      code: changed ? optimizedCode : code,
      summary: reply.summary,
      risks: reply.risks,
      problems: check,
    };
  };
}
