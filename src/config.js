import { z } from 'zod';
import { isPasswordHash } from './auth/password.js';

const flag = z
  .enum(['true', 'false', ''])
  .default('false')
  .transform((value) => value === 'true');

const DEFAULT_FRONTENDS = 'http://localhost:5173,http://127.0.0.1:5173';

/** A comma-separated list of exact origins. A wildcard is never accepted. */
const originList = z
  .string()
  .default('')
  .transform((value) => (value.trim() || DEFAULT_FRONTENDS).split(',').map((item) => item.trim()))
  .refine(
    (origins) => origins.every((item) => URL.canParse(item) && new URL(item).origin === item),
    'must be addresses such as https://app.example.com, with no path or slash at the end',
  );

const modelName = (fallback) =>
  z
    .string()
    .trim()
    .default('')
    .transform((value) => value || fallback);

const environmentSchema = z.object({
  OPENAI_API_KEY: z.string().trim().default(''),
  OPENAI_MODEL: modelName('gpt-6-luna'),
  ANTHROPIC_API_KEY: z.string().trim().default(''),
  CLAUDE_MODEL: modelName('claude-opus-5-6'),
  APP_USERNAME: z.string().trim().min(1, 'is not set'),
  APP_PASSWORD_HASH: z.string().refine(isPasswordHash, 'is not set or is not a valid hash'),
  SAMPLE_MODE: flag,
  HOST: z.string().default('127.0.0.1'),
  PORT: z.coerce.number().int().min(0).max(65_535).default(3000),
  DAILY_CALL_LIMIT: z.coerce.number().int().positive().default(200),
  FRONTEND_ORIGIN: originList,
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(0),
});

/**
 * Reads and validates settings. Throws one message listing every problem, so
 * the server never starts with a missing password or key.
 */
export function loadConfig(environment) {
  const parsed = environmentSchema.safeParse(environment);
  const problems = parsed.success
    ? []
    : parsed.error.issues.map((issue) => `${issue.path.join('.')} ${describe(issue)}`);

  if (parsed.success && !parsed.data.SAMPLE_MODE && !chooseModel(parsed.data).apiKey) {
    problems.push('OPENAI_API_KEY is not set (or set ANTHROPIC_API_KEY or SAMPLE_MODE=true)');
  }
  if (problems.length > 0) {
    throw new Error(
      `Cannot start:\n- ${problems.join('\n- ')}\nRun "npm run setup" to create a login, then edit .env, or set these in your host's settings.`,
    );
  }

  const values = parsed.data;
  return Object.freeze({
    ...chooseModel(values),
    username: values.APP_USERNAME,
    passwordHash: values.APP_PASSWORD_HASH,
    sampleMode: values.SAMPLE_MODE,
    host: values.HOST,
    port: values.PORT,
    dailyCallLimit: values.DAILY_CALL_LIMIT,
    frontendOrigins: values.FRONTEND_ORIGIN,
    trustProxyHops: values.TRUST_PROXY_HOPS,
  });
}



/** Uses OpenAI when its key is set, and Claude otherwise. */
function chooseModel(values) {
  return values.OPENAI_API_KEY
    ? { provider: 'openai', apiKey: values.OPENAI_API_KEY, model: values.OPENAI_MODEL }
    : { provider: 'claude', apiKey: values.ANTHROPIC_API_KEY, model: values.CLAUDE_MODEL };
}

function describe(issue) {
  return issue.code === 'invalid_type' ? 'is not set or has the wrong type' : issue.message;
}
