import { readFileSync } from 'node:fs';
import { AppError } from '../errors.js';

const samples = JSON.parse(readFileSync(new URL('./samples.json', import.meta.url), 'utf8'));

/** Examples offered on the page, without their saved answers. */
export const EXAMPLES = samples.map(({ title, language, code }) => ({ title, language, code }));

/**
 * A stand-in for the AI model that returns written-in-advance answers for the
 * built-in examples. They still go through the full workflow and its checks.
 * @returns {import('../workflow/model.js').Model}
 */
export function createSampleModel() {
  return {
    async generate({ task, code, language, schema }) {
      const sample = samples.find(
        (item) => item.language === language && item.code.trim() === code.trim(),
      );
      if (!sample) {
        throw new AppError(
          422,
          'SAMPLE_ONLY',
          'Sample mode only works with the built-in examples. Add an API key on the server to explain your own code.',
        );
      }
      return { parsed: schema.parse(sample[task]), stopReason: 'end_turn' };
    },
  };
}
