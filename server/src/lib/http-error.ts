/** An error that is safe to show to the client: it maps to an HTTP status and a stable code. */
export class HttpError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'HttpError';
  }

  static badRequest(message: string, code = 'BAD_REQUEST') {
    return new HttpError(400, code, message);
  }
  static unauthorized(message = 'Please log in to continue', code = 'UNAUTHORIZED') {
    return new HttpError(401, code, message);
  }
  static forbidden(message = 'You do not have access to this', code = 'FORBIDDEN') {
    return new HttpError(403, code, message);
  }
  static notFound(message = 'Not found', code = 'NOT_FOUND') {
    return new HttpError(404, code, message);
  }
  static conflict(message: string, code = 'CONFLICT') {
    return new HttpError(409, code, message);
  }
}
