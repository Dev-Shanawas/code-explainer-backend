import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import request from 'supertest';
import { LIMITS } from '../src/limits.js';
import { createSampleModel, EXAMPLES } from '../src/samples/index.js';
import { FRONTEND, fakeModel, goodExplanation, LOGIN, PYTHON, testApp } from './helpers/fakes.js';

const body = { language: 'python', code: PYTHON };

async function loggedIn(model = fakeModel(goodExplanation()), overrides) {
  const app = testApp(model, overrides);
  const login = await request(app).post('/api/login').send(LOGIN).expect(200);
  return request.agent(app).set('Authorization', `Bearer ${login.body.token}`);
}

describe('login', () => {
  it('protects every endpoint that costs money', async () => {
    const model = fakeModel(goodExplanation());
    const app = testApp(model);
    for (const path of ['/api/explain', '/api/optimize']) {
      const response = await request(app).post(path).send(body).expect(401);
      assert.equal(response.body.error.code, 'NOT_LOGGED_IN');
    }
    assert.equal(model.requests.length, 0);
  });

  it('gives the same answer for a wrong name and a wrong password', async () => {
    const app = testApp(fakeModel({}));
    const wrongName = await request(app)
      .post('/api/login')
      .send({ ...LOGIN, username: 'x' })
      .expect(401);
    const wrongPassword = await request(app)
      .post('/api/login')
      .send({ ...LOGIN, password: 'x' })
      .expect(401);
    assert.deepEqual(wrongName.body, wrongPassword.body);
  });

  it('gives each login its own token and sets no cookie', async () => {
    const app = testApp(fakeModel({}));
    const first = await request(app).post('/api/login').send(LOGIN).expect(200);
    const second = await request(app).post('/api/login').send(LOGIN).expect(200);
    assert.notEqual(first.body.token, second.body.token);
    assert.equal(first.headers['set-cookie'], undefined);
  });

  it('refuses made-up and malformed tokens', async () => {
    const app = testApp(fakeModel({}));
    for (const value of [`Bearer ${'a'.repeat(43)}`, 'Bearer ', 'Basic abc', 'x']) {
      await request(app).post('/api/explain').set('Authorization', value).send(body).expect(401);
    }
  });

  it('blocks guessing after five failures, even with the right password', async () => {
    const app = testApp(fakeModel({}));
    for (let attempt = 0; attempt < LIMITS.loginAttempts; attempt += 1) {
      await request(app)
        .post('/api/login')
        .send({ ...LOGIN, password: 'wrong' })
        .expect(401);
    }
    await request(app).post('/api/login').send(LOGIN).expect(429);
  });

  it('ends the session on the server at logout', async () => {
    const agent = await loggedIn();
    await agent.post('/api/logout').expect(204);
    await agent.post('/api/explain').send(body).expect(401);
  });
});

describe('explain and optimize', () => {
  it('explains code', async () => {
    const response = await (await loggedIn()).post('/api/explain').send(body).expect(200);
    assert.equal(response.body.status, 'checked');
    assert.equal(response.body.sentences.length, 2);
  });

  it('reuses a saved result for the same code', async () => {
    const model = fakeModel(goodExplanation());
    const agent = await loggedIn(model);
    await agent.post('/api/explain').send(body).expect(200);
    await agent
      .post('/api/explain')
      .send({ ...body, code: PYTHON.replaceAll('\n', '\r\n') })
      .expect(200);
    assert.equal(model.requests.length, 1);
  });

  it('refuses malformed requests', async () => {
    const agent = await loggedIn();
    await agent
      .post('/api/explain')
      .send({ ...body, language: 'ruby' })
      .expect(400);
    await agent.post('/api/explain').type('json').send('{oops').expect(400);
    await agent
      .post('/api/explain')
      .send({ ...body, code: 'x'.repeat(200_000) })
      .expect(413);
  });

  it('asks for confirmation as data the page can act on', async () => {
    const code = 'function a(b) {\n  const c = 1;\n  return `${b}`;\n}';
    const response = await (
      await loggedIn()
    )
      .post('/api/explain')
      .send({ ...body, code })
      .expect(409);
    assert.equal(response.body.error.kind, 'language');
    assert.equal(response.body.error.suggestedLanguage, 'javascript');
  });

  it('limits requests per minute', async () => {
    const agent = await loggedIn();
    for (let count = 0; count < LIMITS.requestsPerMinute; count += 1) {
      await agent.post('/api/explain').send(body).expect(200);
    }
    const response = await agent.post('/api/explain').send(body).expect(429);
    assert.equal(response.body.error.code, 'TOO_MANY_REQUESTS');
  });

  it('limits how many run at once', async () => {
    let release;
    const waiting = new Promise((resolve) => (release = resolve));
    const model = fakeModel(async () => {
      await waiting;
      return { parsed: goodExplanation(), stopReason: 'end_turn' };
    });
    const agent = await loggedIn(model);
    const send = (index) =>
      agent.post('/api/explain').send({ ...body, code: `${PYTHON}# ${index}\n` });
    const running = [1, 2].map((index) => send(index).then((response) => response.status));
    while (model.requests.length < 2) await new Promise((resolve) => setTimeout(resolve, 5));
    await send(3).expect(429);
    release();
    assert.deepEqual(await Promise.all(running), [200, 200]);
    await send(4).expect(200);
  });

  it('hides unexpected errors', async () => {
    const agent = await loggedIn(fakeModel(new Error('database password is hunter2')));
    const response = await agent.post('/api/explain').send(body).expect(500);
    assert.doesNotMatch(JSON.stringify(response.body), /hunter2/);
  });
});

describe('other protections', () => {
  it('lets only the listed frontend call it from a browser', async () => {
    const agent = await loggedIn();
    const allowed = await agent.post('/api/explain').set('Origin', FRONTEND).send(body).expect(200);
    assert.equal(allowed.headers['access-control-allow-origin'], FRONTEND);
    for (const origin of ['https://evil.example', `${FRONTEND}.evil.example`, 'null']) {
      const refused = await agent.post('/api/explain').set('Origin', origin).send(body).expect(403);
      assert.equal(refused.headers['access-control-allow-origin'], undefined);
    }
  });

  it('answers the browser check that comes before each request', async () => {
    const response = await request(testApp(fakeModel({})))
      .options('/api/explain')
      .set('Origin', FRONTEND)
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'authorization,content-type')
      .expect(204);
    assert.match(response.headers['access-control-allow-headers'], /Authorization/);
  });

  it('lets the frontend read error messages', async () => {
    const response = await request(testApp(fakeModel({})))
      .post('/api/explain')
      .set('Origin', FRONTEND)
      .send(body)
      .expect(401);
    assert.equal(response.headers['access-control-allow-origin'], FRONTEND);
  });

  it('sends security headers and reports its health', async () => {
    const response = await request(testApp(fakeModel({})))
      .get('/health')
      .expect(200);
    assert.match(response.headers['content-security-policy'], /default-src 'none'/);
    assert.equal(response.headers['x-powered-by'], undefined);
  });

  it('returns JSON for unknown addresses', async () => {
    const response = await request(testApp(fakeModel({})))
      .get('/api/nothing')
      .expect(404);
    assert.equal(response.body.error.code, 'NOT_FOUND');
  });
});

describe('sample mode', () => {
  it('has a checked answer for every built-in example', async () => {
    const agent = await loggedIn(createSampleModel(), { sampleMode: true });
    for (const { language, code } of EXAMPLES) {
      const explanation = await agent.post('/api/explain').send({ language, code }).expect(200);
      assert.equal(explanation.body.status, 'checked', JSON.stringify(explanation.body.sentences));
      const optimization = await agent.post('/api/optimize').send({ language, code }).expect(200);
      assert.equal(optimization.body.status, 'checked');
    }
  });

  it('says so when asked about other code', async () => {
    const agent = await loggedIn(createSampleModel(), { sampleMode: true });
    const response = await agent.post('/api/explain').send(body).expect(422);
    assert.equal(response.body.error.code, 'SAMPLE_ONLY');
  });
});
