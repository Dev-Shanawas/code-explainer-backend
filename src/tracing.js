/** Settings that make LangChain send prompts to LangSmith or print them. */
const TRACING_SETTINGS = [
  'LANGSMITH_TRACING',
  'LANGSMITH_TRACING_V2',
  'LANGCHAIN_TRACING',
  'LANGCHAIN_TRACING_V2',
  'LANGCHAIN_VERBOSE',
];

/**
 * Keeps users' code out of LangSmith and the log, whatever the host has set.
 * The settings are removed because LangChain treats some "false" values as on.
 */
export function disableTracing(environment = process.env) {
  for (const name of TRACING_SETTINGS) delete environment[name];
}
