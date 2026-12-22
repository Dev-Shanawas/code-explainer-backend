import { AppError } from '../errors.js';

/** Wraps a model so that calls beyond the daily limit are refused. */
export function withDailyBudget(model, limit, now = Date.now) {
  let day = '';
  let used = 0;
  return {
    async generate(request) {
      const today = new Date(now()).toISOString().slice(0, 10);
      if (today !== day) {
        day = today;
        used = 0;
      }
      if (used >= limit) {
        throw new AppError(
          429,
          'DAILY_LIMIT',
          "Today's limit for AI calls has been reached. Try again tomorrow.",
        );
      }
      used += 1;
      return model.generate(request);
    },
  };
}
