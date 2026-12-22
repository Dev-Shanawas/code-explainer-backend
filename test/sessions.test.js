import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { SessionStore } from '../src/services/sessions.js';

describe('SessionStore', () => {
  it('finds a session until it expires', () => {
    let now = 0;
    const sessions = new SessionStore(1000, () => now);
    const token = sessions.create('me');
    now = 999;
    assert.equal(sessions.find(token).username, 'me');
    now = 1000;
    assert.equal(sessions.find(token), null);
  });

  it('removes only the chosen session', () => {
    const sessions = new SessionStore(1000);
    const [first, second] = [sessions.create('me'), sessions.create('me')];
    sessions.remove(sessions.find(first).id);
    assert.equal(sessions.find(first), null);
    assert.ok(sessions.find(second));
  });
});
