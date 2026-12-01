#!/usr/bin/env node
// Creates the admin login secrets. Run:  npm run hash-password
// The password is typed (hidden), never passed on the command line (it would stay in shell history).
import crypto from 'node:crypto';
import readline from 'node:readline';
import bcrypt from 'bcryptjs';

const MIN_LENGTH = 10;

// Piped (non-interactive) input: one shared line reader, so no line is lost between questions.
let pipedLines;
function nextPipedLine() {
  if (!pipedLines) {
    const queue = [];
    const waiting = [];
    const rl = readline.createInterface({ input: process.stdin });
    rl.on('line', (l) => (waiting.length ? waiting.shift()(l) : queue.push(l)));
    rl.on('close', () => { while (waiting.length) waiting.shift()(''); });
    pipedLines = () => new Promise((res) => (queue.length ? res(queue.shift()) : waiting.push(res)));
  }
  return pipedLines();
}

function ask(question) {
  return new Promise((resolve) => {
    if (!process.stdin.isTTY) {
      process.stdout.write(question);
      nextPipedLine().then((line) => { process.stdout.write('\n'); resolve(line); });
      return;
    }
    process.stdout.write(question);
    const stdin = process.stdin;
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding('utf8');
    let value = '';
    const onData = (ch) => {
      if (ch === '\r' || ch === '\n' || ch === '\u0004') {
        stdin.setRawMode(false);
        stdin.pause();
        stdin.off('data', onData);
        process.stdout.write('\n');
        resolve(value);
      } else if (ch === '\u0003') {
        process.stdout.write('\n');
        process.exit(130);
      } else if (ch === '\u007f' || ch === '\b') {
        value = value.slice(0, -1);
      } else {
        value += ch;
      }
    };
    stdin.on('data', onData);
  });
}

const pw = await ask(`New admin password (min ${MIN_LENGTH} characters, hidden): `);
if (pw.length < MIN_LENGTH) {
  console.error(`Too short: use at least ${MIN_LENGTH} characters.`);
  process.exit(1);
}
const again = await ask('Type it again: ');
if (again !== pw) {
  console.error('The two passwords do not match.');
  process.exit(1);
}

const hash = await bcrypt.hash(pw, 12);
const b64 = Buffer.from(hash).toString('base64');
const secret = crypto.randomBytes(48).toString('base64url');

console.log(`
Put these in Coolify (Environment Variables) or in your local .env file:

ADMIN_PASSWORD_HASH=${b64}
JWT_SECRET=${secret}

- ADMIN_PASSWORD_HASH is the bcrypt hash, base64-encoded (no '$' signs, safe for Coolify and docker-compose).
- JWT_SECRET: keep it secret. Changing it logs the admin out everywhere.
- Never commit these values to GitHub.
`);
process.exit(0);
