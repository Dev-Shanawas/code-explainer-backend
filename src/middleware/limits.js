import { rateLimit } from 'express-rate-limit';
import { AppError } from '../errors.js';
import { LIMITS } from '../limits.js';

const refuseWith = (code, message) => (_request, _response, next) =>
  next(new AppError(429, code, message));

export function loginLimiter() {
  return rateLimit({
    windowMs: LIMITS.loginWindowMs,
    limit: LIMITS.loginAttempts,
    skipSuccessfulRequests: true,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: refuseWith(
      'TOO_MANY_LOGINS',
      'Too many failed attempts. Wait 15 minutes and try again.',
    ),
  });
}

export function requestLimiter() {
  return rateLimit({
    windowMs: 60_000,
    limit: LIMITS.requestsPerMinute,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: refuseWith('TOO_MANY_REQUESTS', 'Too many requests. Wait a minute and try again.'),
  });
}

/** Limits how many requests one session can have running at once. */
export function concurrencyLimiter(limit = LIMITS.concurrentRequests) {
  const running = new Map();
  return (_request, response, next) => {
    const { id } = response.locals.session;
    const count = running.get(id) ?? 0;
    if (count >= limit) {
      next(
        new AppError(
          429,
          'TOO_MANY_AT_ONCE',
          `Only ${limit} snippets can run at once. Wait for one to finish.`,
        ),
      );
      return;
    }
    running.set(id, count + 1);
    response.once('close', () => {
      const remaining = running.get(id) - 1;
      if (remaining === 0) running.delete(id);
      else running.set(id, remaining);
    });
    next();
  };
}
