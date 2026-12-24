import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { AppError } from '../src/errors.js';
import { errorHandler } from '../src/middleware/errors.js';

describe('errorHandler', () => {
  it('logs why the provider failed without sending it to the user', () => {
    const logged = [];
    const handle = errorHandler({ error: (_message, fields) => logged.push(fields) });
    const error = new AppError(502, 'MODEL_REJECTED', 'Not accepted.');
    error.provider = { status: 400, code: 'model_not_found', requestId: 'req_1' };
    let body;
    const response = {
      status: () => response,
      json: (value) => {
        body = value;
      },
    };
    handle(error, { path: '/explain' }, response, () => {});
    assert.deepEqual(logged[0].provider, error.provider);
    assert.deepEqual(body, { error: { code: 'MODEL_REJECTED', message: 'Not accepted.' } });
  });
});
