import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { hashPassword, safeEqual, verifyPassword } from '../src/auth/password.js';
import { loadConfig } from '../src/config.js';

const APP_PASSWORD_HASH = await hashPassword('correct');
const valid = { ANTHROPIC_API_KEY: 'key', APP_USERNAME: 'me', APP_PASSWORD_HASH };

describe('loadConfig', () => {
  it('uses safe defaults', () => {
    const config = loadConfig(valid);
    assert.equal(config.host, '127.0.0.1');
    assert.equal(config.model, 'claude-opus-5-6');
    assert.equal(config.sampleMode, false);
  });

  it('uses OpenAI when its key is set, and Claude otherwise', () => {
    assert.equal(loadConfig(valid).provider, 'claude');
    const both = loadConfig({ ...valid, OPENAI_API_KEY: 'open', OPENAI_MODEL: '' });
    assert.deepEqual([both.provider, both.apiKey, both.model], ['openai', 'open', 'gpt-6-luna']);
  });

  it('refuses to start without a login', () => {
    assert.throws(
      () => loadConfig({ ANTHROPIC_API_KEY: 'key' }),
      (error) => {
        assert.match(error.message, /APP_USERNAME/);
        assert.match(error.message, /APP_PASSWORD_HASH/);
        return true;
      },
    );
    assert.throws(
      () => loadConfig({ ...valid, APP_PASSWORD_HASH: 'plain-password' }),
      /APP_PASSWORD_HASH/,
    );
  });

  it('accepts exact frontend addresses only', () => {
    const load = (FRONTEND_ORIGIN) => loadConfig({ ...valid, FRONTEND_ORIGIN }).frontendOrigins;
    assert.deepEqual(load('https://a.example, https://b.example'), [
      'https://a.example',
      'https://b.example',
    ]);
    assert.ok(load('').includes('http://localhost:5173'));
    for (const bad of ['*', 'a.example', 'https://a.example/', 'https://a.example/app']) {
      assert.throws(() => load(bad), /FRONTEND_ORIGIN/);
    }
  });

  it('needs an API key only outside sample mode', () => {
    const withoutKey = { ...valid, ANTHROPIC_API_KEY: '' };
    assert.throws(() => loadConfig(withoutKey), /OPENAI_API_KEY/);
    assert.equal(loadConfig({ ...withoutKey, SAMPLE_MODE: 'true' }).sampleMode, true);
  });
});

describe('passwords', () => {
  it('accepts the right password only', async () => {
    assert.equal(await verifyPassword('correct', APP_PASSWORD_HASH), true);
    assert.equal(await verifyPassword('Correct', APP_PASSWORD_HASH), false);
  });

  it('salts each hash and compares text safely', async () => {
    assert.notEqual(await hashPassword('correct'), APP_PASSWORD_HASH);
    assert.equal(safeEqual('a', 'a'), true);
    assert.equal(safeEqual('a', 'a longer value'), false);
  });
});
