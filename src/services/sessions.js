import { createHash, randomBytes } from 'node:crypto';

const digest = (token) => createHash('sha256').update(token).digest('hex');

/**
 * Keeps logged-in sessions in memory. Only a hash of each token is stored, and
 * deleting it logs that session out at once.
 */
export class SessionStore {
  #sessions = new Map();
  #lifetimeMs;
  #now;

  constructor(lifetimeMs, now = Date.now) {
    this.#lifetimeMs = lifetimeMs;
    this.#now = now;
  }

  /** Starts a session and returns the token that proves it. */
  create(username) {
    this.#removeExpired();
    const token = randomBytes(32).toString('base64url');
    this.#sessions.set(digest(token), { username, expiresAt: this.#now() + this.#lifetimeMs });
    return token;
  }

  /** @returns {{id: string, username: string}|null} */
  find(token) {
    const id = digest(token);
    const session = this.#sessions.get(id);
    if (!session || session.expiresAt <= this.#now()) return null;
    return { id, username: session.username };
  }

  remove(id) {
    this.#sessions.delete(id);
  }

  #removeExpired() {
    for (const [id, { expiresAt }] of this.#sessions) {
      if (expiresAt <= this.#now()) this.#sessions.delete(id);
    }
  }
}
