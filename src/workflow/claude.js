import { ChatAnthropic } from '@langchain/anthropic';
import { LIMITS } from '../limits.js';

export const connectClaude = {
  createChat: ({ apiKey, model, baseUrl }) =>
    new ChatAnthropic({
      model,
      apiKey,
      anthropicApiUrl: baseUrl,
      maxTokens: LIMITS.maxOutputTokens,
      maxRetries: LIMITS.networkRetries,
      thinking: { type: 'adaptive' },
      outputConfig: { effort: LIMITS.reasoningEffort },
    }),

  readStopReason: (raw) => raw.response_metadata?.stop_reason ?? raw.additional_kwargs?.stop_reason,
};
