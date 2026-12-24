/** An error that is safe to show to the user. `provider`, if set, is only for the log. */
export class AppError extends Error {
  /**
   * @param {number} status HTTP status
   * @param {string} code Stable identifier for the frontend
   * @param {string} message Plain-English message
   * @param {object} [details] Extra fields for the response
   */
  constructor(status, code, message, details = {}) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}
