import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { logger } from './logger.js';
import { createSampleModel } from './samples/index.js';
import { createModel } from './workflow/model.js';

// LangSmith would send every prompt to another service, so it stays off.
process.env.LANGSMITH_TRACING = 'false';
process.env.LANGCHAIN_TRACING_V2 = 'false';

function start() {
  let config;
  try {
    config = loadConfig(process.env);
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
    return;
  }

  const model = config.sampleMode ? createSampleModel() : createModel(config);
  const server = createApp({ config, model, logger }).listen(config.port, config.host, (error) => {
    if (error) {
      logger.error('could not start', { cause: error.code });
      process.exitCode = 1;
      return;
    }
    logger.info('ready', {
      url: `http://${config.host}:${server.address().port}`,
      frontends: config.frontendOrigins,
      mode: config.sampleMode ? 'sample' : config.model,
    });
  });

  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.once(signal, () => server.close());
  }
}

start();
