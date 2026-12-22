import cors from 'cors';
import helmet from 'helmet';
import { AppError } from '../errors.js';

/** The API returns only JSON, so browsers may load nothing from it. */
export function securityHeaders() {
  return helmet({
    contentSecurityPolicy: {
      useDefaults: false,
      directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] },
    },
  });
}

/** Lets only the listed frontends call the API from a browser. */
export function allowFrontends(origins) {
  const refuseOthers = (request, _response, next) => {
    const { origin } = request.headers;
    if (!origin || origins.includes(origin)){
      return next();
    }
    return next(new AppError(403, 'UNKNOWN_ORIGIN', 'This website is not allowed to use the API.'));
  };
  return [
    refuseOthers,
    cors({
      origin: origins,
      methods: ['GET', 'POST'],
      allowedHeaders: ['Authorization', 'Content-Type'],
      maxAge: 600,
    }),
  ];
}

/** Finds the session for the token in the Authorization header, if any. */
export function readSession(sessions) {
  return (request, response, next) => {
    const token = request.headers.authorization?.match(/^Bearer ([\w-]{43})$/)?.[1];
    response.locals.session = token ? sessions.find(token) : null;
    next();
  };
}

export function requireLogin(_request, response, next) {
  if (response.locals.session) return next();
  return next(new AppError(401, 'NOT_LOGGED_IN', 'Log in to continue.'));
}
