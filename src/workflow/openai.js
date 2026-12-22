import { ChatOpenAI } from '@langchain/openai';
import { LIMITS } from '../limits.js';

export const connectOpenAI = {
  createChat: ({ apiKey, model, baseUrl }) =>
    new ChatOpenAI({
      model,
      apiKey,
      configuration: { baseURL: baseUrl },
      useResponsesApi: true,
      maxTokens: LIMITS.maxOutputTokens,
      maxRetries: LIMITS.networkRetries,
      reasoning: { effort: LIMITS.reasoningEffort },
      // Asks OpenAI not to keep the reply for later retrieval.
      modelKwargs: { store: false },
    }),

  /** Uses Claude's names, so the workflow handles both providers the same way. */
  readStopReason(raw) {
    const { status, incomplete_details: details } = raw.response_metadata;
    if (raw.additional_kwargs?.refusal || details?.reason === 'content_filter') return 'refusal';
    if (details?.reason === 'max_output_tokens') return 'max_tokens';
    return status === 'completed' ? 'end_turn' : status;
  },
};
