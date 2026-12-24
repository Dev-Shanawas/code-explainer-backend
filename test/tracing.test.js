import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { CallbackManager } from '@langchain/core/callbacks/manager';
import { disableTracing } from '../src/tracing.js';

const SETTINGS = [
  'LANGSMITH_TRACING',
  'LANGSMITH_TRACING_V2',
  'LANGCHAIN_TRACING',
  'LANGCHAIN_TRACING_V2',
  'LANGCHAIN_VERBOSE',
];

describe('disableTracing', () => {
  for (const name of SETTINGS) {
    it(`turns off LangChain's handlers when the host sets ${name}`, () => {
      process.env[name] = 'true';
      disableTracing();
      assert.equal(CallbackManager.configure()?.handlers.length ?? 0, 0);
      assert.equal(process.env[name], undefined);
    });
  }
});
