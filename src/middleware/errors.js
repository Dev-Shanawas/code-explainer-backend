import { AppError } from '../errors.js';

export function notFound(_request, _response, next) {
  next(new AppError(404, 'NOT_FOUND', 'This address does not exist.'));
}

/** Sends every failure in one shape and keeps internal details in the log. */
export function errorHandler(logger) {
  // Express recognizes an error handler by its four parameters.
  return (error, request, response, _next) => {
    if (response.headersSent || response.destroyed) return;
    const known = toAppError(error);
    if (known.status >= 500) {
      logger.error('request failed', {
        path: request.path,
        code: known.code,
        cause: error.name,
        provider: error.provider,
      });
    }
    response.status(known.status).json({
      error: { code: known.code, message: known.message, ...known.details },
    });
  };
}

function toAppError(error) {
  if (error instanceof AppError) return error;
  if (error.name === 'TimeoutError') {
    return new AppError(
      504,
      'TIMEOUT',
      'The AI model took too long to answer. Try again, or use a shorter snippet.',
    );
  }
  if (error.type === 'entity.too.large') {
    return new AppError(413, 'TOO_LARGE', 'This snippet is too large. Try a smaller part.');
  }
  if (error.type === 'entity.parse.failed') {
    return new AppError(400, 'BAD_REQUEST', 'The request is not valid JSON.');
  }
  return new AppError(500, 'INTERNAL', 'Something went wrong on the server. Try again.');
}
