import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, beforeEach, describe, it } from 'node:test';
import { explanationReplySchema, optimizationReplySchema } from '../src/validation/schemas.js';
import { createModel } from '../src/workflow/model.js';
import { goodExplanation } from './helpers/fakes.js';

const PROVIDERS = {
  claude: {
    model: 'claude-opus-5-6',
    path: '',
    reply: (text, stopReason) => ({
      id: 'msg_1',
      type: 'message',
      role: 'assistant',
      model: 'claude-opus-5-6',
      content: text === null ? [] : [{ type: 'text', text }],
      stop_reason: stopReason,
      usage: { input_tokens: 1, output_tokens: 1 },
    }),
    checkRequest(body) {
      assert.equal(body.output_config.format.type, 'json_schema');
      assert.equal(body.output_config.effort, 'low');
      assert.match(JSON.stringify(body.system), /rules/);
      assert.equal(body.messages.length, 1);
    },
  },
  openai: {
    model: 'gpt-6-luna',
    path: '/v1',
    reply: (text, stopReason) => ({
      id: 'resp_1',
      object: 'response',
      created_at: 1,
      model: 'gpt-6-luna',
      status: stopReason === 'max_tokens' ? 'incomplete' : 'completed',
      incomplete_details: stopReason === 'max_tokens' ? { reason: 'max_output_tokens' } : null,
      output: [
        {
          id: 'msg_1',
          type: 'message',
          role: 'assistant',
          status: 'completed',
          content: [
            stopReason === 'refusal'
              ? { type: 'refusal', refusal: 'No.' }
              : { type: 'output_text', text, annotations: [] },
          ],
        },
      ],
      usage: { input_tokens: 1, output_tokens: 1, total_tokens: 2 },
    }),
    checkRequest(body) {
      assert.equal(body.text.format.type, 'json_schema');
      assert.equal(body.text.format.strict, true);
      assert.equal(body.reasoning.effort, 'low');
      assert.equal(body.max_output_tokens, 16_000);
      assert.equal(body.store, false);
      const [rules, message] = body.input;
      assert.match(rules.role, /system|developer/);
      assert.match(JSON.stringify(rules), /rules/);
      assert.equal(message.role, 'user');
    },
  },
};

/** Runs the real LangChain connectors against a local stand-in for each API. */
for (const [provider, { model: modelName, path, reply, checkRequest }] of Object.entries(
  PROVIDERS,
)) {
  describe(`${provider} connector`, () => {
    let server;
    let respond;
    let received;
    let model;

    before(async () => {
      server = createServer(async (request, response) => {
        let body = '';
        for await (const chunk of request) body += chunk;
        received.push(JSON.parse(body));
        respond(response);
      });
      await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
      const baseUrl = `http://127.0.0.1:${server.address().port}${path}`;
      model = createModel({ provider, apiKey: 'test', model: modelName, baseUrl });
    });
    after(() => {
      server.closeAllConnections();
      server.close();
    });
    beforeEach(() => {
      received = [];
    });

    const send = (status, body) => (response) => {
      response.statusCode = status;
      response.setHeader('content-type', 'application/json');
      response.end(JSON.stringify(body));
    };
    const message = (text, stopReason = 'end_turn') => send(200, reply(text, stopReason));
    const failure = (status, code) =>
      send(status, { type: 'error', error: { type: 'x', code, message: 'secret detail' } });
    const ask = ({ signal, schema = explanationReplySchema } = {}) =>
      model.generate({ schema, rules: 'rules', message: 'code', signal });

    it('asks for the schema, keeps rules separate and offers no tools', async () => {
      respond = message(JSON.stringify(goodExplanation()));
      const { parsed, stopReason } = await ask();
      assert.equal(stopReason, 'end_turn');
      assert.deepEqual(parsed, goodExplanation());
      checkRequest(received[0]);
      assert.ok(!received[0].tools?.length);
    });

    it('accepts the optimization schema', async () => {
      const optimization = { changed: false, code: '', summary: 'Already fine.', risks: null };
      respond = message(JSON.stringify(optimization));
      const { parsed } = await ask({ schema: optimizationReplySchema });
      assert.deepEqual(parsed, optimization);
    });

    it('discards cut-off, refused and wrongly shaped answers', async () => {
      respond = message('{"sentences":[{"te', 'max_tokens');
      assert.deepEqual(await ask(), { parsed: null, stopReason: 'max_tokens' });
      respond = message(null, 'refusal');
      assert.deepEqual(await ask(), { parsed: null, stopReason: 'refusal' });
      respond = message('{"sentences":"none"}');
      assert.deepEqual(await ask(), { parsed: null, stopReason: 'end_turn' });
    });

    it('explains a bad key without repeating provider details', async () => {
      respond = failure(401);
      await assert.rejects(ask(), (error) => {
        assert.equal(error.code, 'MODEL_AUTH');
        assert.doesNotMatch(error.message, /secret detail/);
        return true;
      });
      assert.equal(received.length, 1);
    });

    it('keeps the status, code and request ID for the log, but not the message', async () => {
      respond = (response) => {
        response.setHeader('request-id', 'req_1');
        response.setHeader('x-request-id', 'req_1');
        failure(400, 'model_not_found')(response);
      };
      await assert.rejects(ask(), (error) => {
        assert.equal(error.code, 'MODEL_REJECTED');
        assert.equal(error.provider.status, 400);
        assert.equal(error.provider.requestId, 'req_1');
        assert.ok(error.provider.code);
        assert.doesNotMatch(JSON.stringify(error), /secret detail/);
        return true;
      });
    });

    it('retries a busy server, then says it is busy', async () => {
      respond = failure(503);
      await assert.rejects(ask(), { code: 'MODEL_BUSY' });
      assert.ok(received.length > 1 && received.length <= 3, `${received.length} requests`);
    });

    it('stops when the time limit passes', async () => {
      respond = () => {};
      await assert.rejects(ask({ signal: AbortSignal.timeout(50) }), { name: 'TimeoutError' });
    });

    if (provider === 'openai') {
      it('says when the account has no credit, without retrying', async () => {
        respond = failure(429, 'insufficient_quota');
        await assert.rejects(ask(), { code: 'MODEL_NO_CREDIT' });
        assert.equal(received.length, 1);
      });
    }
  });
}
