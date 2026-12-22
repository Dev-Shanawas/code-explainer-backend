import { Router } from 'express';
import { safeEqual, verifyPassword } from '../auth/password.js';
import { AppError } from '../errors.js';
import { loginLimiter } from '../middleware/limits.js';
import { requireLogin } from '../middleware/security.js';
import { validateBody } from '../middleware/validate.js';
import { loginRequestSchema } from '../validation/schemas.js';

export function sessionRoutes({ config, sessions }) {
  const router = Router();
  const { username: expectedUsername, passwordHash, sampleMode } = config;

  router.get('/session', (_request, response) => {
    response.json({ username: response.locals.session?.username ?? null, sampleMode });
  });

  router.post(
    '/login',
    loginLimiter(),
    validateBody(loginRequestSchema),
    async (_request, response) => {
      const { username, password } = response.locals.body;
      // Check both every time, so the response time doesn't reveal which was wrong.
      const passwordMatches = await verifyPassword(password, passwordHash);
      if (!safeEqual(username, expectedUsername) || !passwordMatches) {
        throw new AppError(401, 'BAD_LOGIN', 'The username or password is incorrect.');
      }
      const token = sessions.create(expectedUsername);
      response.json({ token, username: expectedUsername, sampleMode });
    },
  );

  router.post('/logout', requireLogin, (_request, response) => {
    sessions.remove(response.locals.session.id);
    response.status(204).end();
  });

  return router;
}
