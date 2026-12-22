import express from 'express';
import { LIMITS } from './limits.js';
import { errorHandler, notFound } from './middleware/errors.js';
import { allowFrontends, readSession, securityHeaders } from './middleware/security.js';
import { sessionRoutes } from './routes/session.js';
import { snippetRoutes } from './routes/snippets.js';
import { withDailyBudget } from './services/budget.js';
import { SessionStore } from './services/sessions.js';

/**
 * Builds the API without starting it, so tests can use it directly.
 * @param {object} options
 * @param {ReturnType<import('./config.js').loadConfig>} options.config
 * @param {import('./workflow/model.js').Model} options.model
 * @param {typeof import('./logger.js').logger} options.logger
 */
export function createApp({ config, model, logger }) {
  const app = express();
  const sessions = new SessionStore(LIMITS.sessionMs);
  app.disable('x-powered-by');
  app.set('trust proxy', config.trustProxyHops);

  app.use(securityHeaders());
  // Hosts call this to see whether the server is running.
  app.get('/health', (_request, response) => response.json({ status: 'ok' }));

  const api = express.Router();
  api.use(allowFrontends(config.frontendOrigins));
  api.use((_request, response, next) => {
    response.set('Cache-Control', 'no-store');
    next();
  });
  api.use(readSession(sessions));
  api.use(express.json({ limit: LIMITS.requestBody }));
  api.use(sessionRoutes({ config, sessions }));
  api.use(snippetRoutes({ model: withDailyBudget(model, config.dailyCallLimit), logger }));

  app.use('/api', api);
  app.use(notFound);
  app.use(errorHandler(logger));
  return app;
}
