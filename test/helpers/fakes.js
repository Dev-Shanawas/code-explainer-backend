import { silentLogger } from '../../src/logger.js';
import { createApp } from '../../src/app.js';
import { hashPassword } from '../../src/auth/password.js';

export const FRONTEND = 'https://app.example.com';
export const LOGIN = { username: 'tester', password: 'correct horse battery' };
const passwordHash = await hashPassword(LOGIN.password);

export const PYTHON =
  'def total(items):\n    result = 0\n    for item in items:\n        result += item\n    return result\n';

/** An explanation of PYTHON that passes every check. */
export function goodExplanation(overrides = {}) {
  return {
    sentences: [
      {
        text: 'The function `total` adds up `items`.',
        startLine: 1,
        endLine: 5,
        names: ['total', 'items'],
      },
      {
        text: 'It adds each `item` to `result`.',
        startLine: 3,
        endLine: 4,
        names: ['item', 'result'],
      },
    ],
    complexity: { time: 'O(n)', space: 'O(1)', reason: 'It visits each of the n items once.' },
    limitation: null,
    ...overrides,
  };
}

export function explanationCiting(name) {
  const reply = goodExplanation();
  reply.sentences[1].names = [name];
  return reply;
}

/**
 * A model that returns the given replies in order and repeats the last one.
 * A reply can be an object, an Error, or a function of the request.
 */
export function fakeModel(...replies) {
  const requests = [];
  return {
    requests,
    async generate(request) {
      const reply = replies[Math.min(requests.length, replies.length - 1)];
      requests.push(request);
      if (reply instanceof Error) throw reply;
      if (typeof reply === 'function') return reply(request);
      return { stopReason: 'end_turn', ...('parsed' in reply ? reply : { parsed: reply }) };
    },
  };
}

export function testApp(model, overrides = {}) {
  const config = {
    username: LOGIN.username,
    passwordHash,
    sampleMode: false,
    dailyCallLimit: 100,
    frontendOrigins: [FRONTEND],
    trustProxyHops: 0,
    ...overrides,
  };
  return createApp({ config, model, logger: silentLogger });
}
