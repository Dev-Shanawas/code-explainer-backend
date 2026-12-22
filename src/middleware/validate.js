import { AppError } from '../errors.js';

/** Validates the JSON body and stores the result in response.locals.body. */
export function validateBody(schema) {
  return (request, response, next) => {
    const result = schema.safeParse(request.body);
    if (!result.success) {
      return next(
        new AppError(
          400,
          'BAD_REQUEST',
          'The request is missing something or has the wrong format.',
        ),
      );
    }
    response.locals.body = result.data;
    return next();
  };
}
