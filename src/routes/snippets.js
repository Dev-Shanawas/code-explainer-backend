import { Router } from 'express';
import { LIMITS } from '../limits.js';
import { concurrencyLimiter, requestLimiter } from '../middleware/limits.js';
import { requireLogin } from '../middleware/security.js';
import { validateBody } from '../middleware/validate.js';
import { EXAMPLES } from '../samples/index.js';
import { ResultCache } from '../services/cache.js';
import { snippetRequestSchema } from '../validation/schemas.js';
import { checkSecrets, checkSize } from '../validation/snippet.js';
import { createExplainer } from '../workflow/explain.js';
import { createOptimizer } from '../workflow/optimize.js';

export function snippetRoutes({ model, logger }) {
  const router = Router();
  const cache = new ResultCache(LIMITS.cacheEntries);
  const guards = [
    requireLogin,
    requestLimiter(),
    concurrencyLimiter(),
    validateBody(snippetRequestSchema),
  ];

  const handle = (task, run) => async (_request, response) => {
    const { language, code: rawCode, confirmed } = response.locals.body;
    const code = checkSize(rawCode);
    checkSecrets(code, confirmed);

    const key = ResultCache.key(task, language, code);
    const saved = cache.get(key);
    if (saved) return response.json(saved);

    const startedAt = Date.now();
    const signal = AbortSignal.any([
      AbortSignal.timeout(LIMITS.workflowTimeoutMs),
      abortOnDisconnect(response),
    ]);
    const result = await runWithSignal(
      () => run({ language, code, confirmed }, { signal }),
      signal,
    );
    if (result.status === 'checked') cache.set(key, result);
    logger.info('snippet finished', {
      task,
      language,
      characters: code.length,
      status: result.status,
      milliseconds: Date.now() - startedAt,
    });
    return response.json(result);
  };

  router.get('/examples', requireLogin, (_request, response) => response.json(EXAMPLES));
  router.post('/explain', guards, handle('explain', createExplainer(model)));
  router.post('/optimize', guards, handle('optimize', createOptimizer(model)));
  return router;
}

/** Stops paying for an answer nobody is waiting for. */
function abortOnDisconnect(response) {
  const controller = new AbortController();
  response.once('close', () => {
    if (!response.writableFinished) controller.abort();
  });
  return controller.signal;
}

/** Reports a timeout as a timeout, whatever error the libraries throw for it. */
async function runWithSignal(run, signal) {
  try {
    return await run();
  } catch (error) {
    throw signal.aborted ? signal.reason : error;
  }
}
