/** Scores real explanations against known answers. This calls the AI provider and costs money. */
import { CASES } from '../eval/cases.js';
import { grade } from '../eval/grade.js';
import { loadConfig } from '../src/config.js';
import { LIMITS } from '../src/limits.js';
import { createExplainer } from '../src/workflow/explain.js';
import { createModel } from '../src/workflow/model.js';

process.env.LANGSMITH_TRACING = 'false';
process.env.LANGCHAIN_TRACING_V2 = 'false';

const config = loadConfig({ ...process.env, SAMPLE_MODE: 'false' });
const explain = createExplainer(createModel(config));
let passed = 0;
for (const testCase of CASES) {
  const { name, language, code } = testCase;
  let failures;
  let text = '';
  try {
    const signal = AbortSignal.timeout(LIMITS.workflowTimeoutMs);
    const result = await explain({ language, code, confirmed: [] }, { signal });
    text = result.sentences.map((sentence) => sentence.text).join(' ');
    failures = grade(testCase, result);
  } catch (error) {
    failures = [error.message];
  }
  if (failures.length === 0) passed += 1;
  process.stdout.write(`${failures.length === 0 ? 'PASS' : 'FAIL'}  ${name}\n      ${text}\n`);
  for (const failure of failures) process.stdout.write(`      - ${failure}\n`);
}
process.stdout.write(`\n${passed} of ${CASES.length} passed with ${config.model}.\n`);
