/** Writes one JSON object per line. Never pass code or prompts to it. */
function write(stream, level, message, fields) {
  stream.write(
    `${JSON.stringify({ time: new Date().toISOString(), level, message, ...fields })}\n`,
  );
}

export const logger = {
  info: (message, fields = {}) => write(process.stdout, 'info', message, fields),
  error: (message, fields = {}) => write(process.stderr, 'error', message, fields),
};

export const silentLogger = { info() {}, error() {} };
