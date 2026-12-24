import { HumanMessage, SystemMessage } from '@langchain/core/messages';
import { AppError } from '../errors.js';
import { connectClaude } from './claude.js';
import { connectOpenAI } from './openai.js';

/**
 * @typedef {object} ModelReply
 * @property {object|null} parsed Reply that fits the schema, or null
 * @property {'end_turn'|'max_tokens'|'refusal'|string} stopReason
 *
 * @typedef {object} Model
 * @property {(request: object) => Promise<ModelReply>} generate
 */

const PROVIDERS = {
  openai: { ...connectOpenAI, name: 'OpenAI', keySetting: 'OPENAI_API_KEY' },
  claude: { ...connectClaude, name: 'Claude', keySetting: 'ANTHROPIC_API_KEY' },
};

/**
 * Connects to the chosen provider through LangChain. The rest of the app knows
 * only this interface, so tests and sample mode can replace it.
 * @returns {Model}
 */
export function createModel({ provider, apiKey, model, baseUrl }) {
  const { createChat, readStopReason, ...details } = PROVIDERS[provider];

  return {
    async generate({ schema, rules, message, signal }) {
      const chat = createChat({ apiKey, model, baseUrl });
      const isOpenAI = provider === 'openai';
      const options = { method: 'jsonSchema', includeRaw: true, ...(isOpenAI && { strict: true }) };
      const structured = chat.withStructuredOutput(schema, options);
      try {
        const { raw, parsed } = await structured.invoke(
          [new SystemMessage(rules), new HumanMessage(message)],
          { signal },
        );
        const stopReason = readStopReason(raw);
        const checked = stopReason === 'end_turn' ? schema.safeParse(parsed) : { success: false };
        return { parsed: checked.success ? checked.data : null, stopReason };
      } catch (error) {
        const safeError = toAppError(error, signal, details);
        if (safeError instanceof AppError) safeError.provider = describeFailure(error);
        throw safeError;
      }
    },
  };
}

/**
 * Keeps what helps to diagnose a failure. The provider's message is left out,
 * because it can repeat the user's code.
 */
function describeFailure(error) {
  const identifier = (value) => (/^[\w.-]{1,100}$/.test(value ?? '') ? value : undefined);
  return {
    status: error.status,
    code: identifier(error.code) ?? identifier(error.cause?.code) ?? identifier(error.type),
    requestId: identifier(error.requestID ?? error.request_id),
  };
}

/** Turns provider errors into messages that are safe and useful to show. */
function toAppError(error, signal, { name, keySetting }) {
  if (signal?.aborted) return signal.reason instanceof Error ? signal.reason : error;
  if (error.status === 401 || error.status === 403) {
    return new AppError(
      502,
      'MODEL_AUTH',
      `${name} rejected the API key. Check ${keySetting} on the server.`,
    );
  }
  // OpenAI uses the same status for "no credit" and "too busy".
  if (error.code === 'insufficient_quota') {
    return new AppError(
      502,
      'MODEL_NO_CREDIT',
      `The ${name} account has no credit left. Add credit, then try again.`,
    );
  }
  if (error.status === 429 || error.status >= 500) {
    return new AppError(503, 'MODEL_BUSY', `${name} is busy right now. Try again in a moment.`);
  }
  if (error.status) {
    return new AppError(
      502,
      'MODEL_REJECTED',
      `${name} couldn't accept this request. Check the model name and your credit balance.`,
    );
  }
  return new AppError(
    502,
    'MODEL_UNREACHABLE',
    `Couldn't reach ${name}. Check your connection and try again.`,
  );
}
