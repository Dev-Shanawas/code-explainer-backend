/** Creates .env, or updates the login in it. */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { hashPassword } from '../src/auth/password.js';

const MINIMUM_PASSWORD_LENGTH = 8;
const pathTo = (name) => fileURLToPath(new URL(`../${name}`, import.meta.url));

function setValue(text, name, value) {
  const line = `${name}=${value}`;
  const pattern = new RegExp(`^${name}=.*$`, 'm');
  return pattern.test(text) ? text.replace(pattern, () => line) : `${text.trimEnd()}\n${line}\n`;
}

async function askForLogin() {
  let hidden = false;
  const output = new Writable({
    write(chunk, _encoding, done) {
      if (!hidden) process.stdout.write(chunk);
      done();
    },
  });
  const prompt = createInterface({ input: process.stdin, output, terminal: process.stdin.isTTY });
  const lines = prompt[Symbol.asyncIterator]();
  const ask = async (question) => {
    process.stdout.write(question);
    return (await lines.next()).value ?? '';
  };
  try {
    const username = (await ask('Username: ')).trim();
    hidden = true;
    const password = await ask('Password (hidden while you type): ');
    process.stdout.write('\n');
    return { username, password };
  } finally {
    prompt.close();
  }
}

const { username, password } = await askForLogin();
if (!/^[\w.@-]+$/.test(username)) {
  process.stderr.write('Use only letters, numbers and . _ @ - in the username.\n');
  process.exit(1);
}
if (password.length < MINIMUM_PASSWORD_LENGTH) {
  process.stderr.write(`Use at least ${MINIMUM_PASSWORD_LENGTH} characters in the password.\n`);
  process.exit(1);
}

const target = pathTo('.env');
let text = readFileSync(existsSync(target) ? target : pathTo('.env.example'), 'utf8');
text = setValue(text, 'APP_USERNAME', username);
text = setValue(text, 'APP_PASSWORD_HASH', await hashPassword(password));
writeFileSync(target, text, { mode: 0o600 });
process.stdout.write('Saved the login in .env. Add your OPENAI_API_KEY there next.\n');
