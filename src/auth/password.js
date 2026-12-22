import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scryptAsync = promisify(scrypt);
const KEY_LENGTH = 64;
const HASH_PATTERN = /^scrypt:[0-9a-f]{32}:[0-9a-f]{128}$/;

/** Returns a salted hash that is safe to store in .env. */
export async function hashPassword(password) {
  const salt = randomBytes(16);
  const key = await scryptAsync(password, salt, KEY_LENGTH);
  return `scrypt:${salt.toString('hex')}:${key.toString('hex')}`;
}

export function isPasswordHash(value) {
  return HASH_PATTERN.test(value);
}

export async function verifyPassword(password, storedHash) {
  const [, salt, expected] = storedHash.split(':');
  const key = await scryptAsync(password, Buffer.from(salt, 'hex'), KEY_LENGTH);
  return timingSafeEqual(key, Buffer.from(expected, 'hex'));
}

/** Compares text without revealing, through timing, how much of it matched. */
export function safeEqual(left, right) {
  const digest = (value) => createHash('sha256').update(value).digest();
  return timingSafeEqual(digest(left), digest(right));
}
