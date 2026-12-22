import { Annotation, END, START, StateGraph } from '@langchain/langgraph';
import { AppError } from '../errors.js';
import { LIMITS } from '../limits.js';
import { analyze } from '../parser/index.js';
import { checkFacts } from '../validation/snippet.js';

const State = Annotation.Root({
  language: Annotation(),
  code: Annotation(),
  confirmed: Annotation(),
  facts: Annotation(),
  attempts: Annotation(),
  reply: Annotation(),
  stopReason: Annotation(),
  check: Annotation(),
  flagged: Annotation(),
});

/**
 * Builds the shared loop: parse, generate, verify, then finish, retry once, or
 * flag. Explaining and optimizing differ only in the functions passed in.
 *
 * @param {object} task
 * @param {import('./model.js').Model} task.model
 * @param {(state: object) => object} task.buildRequest
 * @param {(state: object) => object} task.verify Returns a check for the state
 * @param {(check: object) => string[]} task.listProblems
 * @param {(state: object) => void} [task.checkParsed] Extra check after parsing
 */
export function buildCheckedGraph({ model, buildRequest, verify, listProblems, checkParsed }) {
  const parse = (state) => {
    const facts = analyze(state.language, state.code);
    checkFacts({ ...state, facts });
    checkParsed?.({ ...state, facts });
    return { facts, attempts: 0 };
  };

  const generate = async (state, config) => {
    const wasCutOff = state.stopReason === 'max_tokens';
    const failed = state.check ? listProblems(state.check) : [];
    const { parsed, stopReason } = await model.generate({
      ...buildRequest({ ...state, problems: wasCutOff ? ['It was cut off. Be brief.'] : failed }),
      code: state.code,
      language: state.language,
      signal: config.signal,
    });
    if (stopReason === 'refusal') {
      throw new AppError(
        422,
        'MODEL_DECLINED',
        'The AI model declined to answer for this snippet.',
      );
    }
    return { reply: parsed, stopReason, attempts: state.attempts + 1 };
  };

  const check = (state) => ({ check: state.reply ? verify(state) : null });

  const flag = (state) => {
    if (!state.reply) {
      throw new AppError(
        502,
        'UNUSABLE_REPLY',
        "The AI model's answer was incomplete. Try again, or use a shorter snippet.",
      );
    }
    return { flagged: true };
  };

  const chooseNext = (state) => {
    if (state.check && listProblems(state.check).length === 0) return END;
    return state.attempts < LIMITS.maxAttempts ? 'generate' : 'flag';
  };

  return new StateGraph(State)
    .addNode('parse', parse)
    .addNode('generate', generate)
    .addNode('verify', check)
    .addNode('flag', flag)
    .addEdge(START, 'parse')
    .addEdge('parse', 'generate')
    .addEdge('generate', 'verify')
    .addConditionalEdges('verify', chooseNext, ['generate', 'flag', END])
    .addEdge('flag', END)
    .compile();
}
