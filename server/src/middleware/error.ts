import type { ErrorRequestHandler, RequestHandler } from 'express';
import { ZodError } from 'zod';
import type { ApiError } from '@ipl/shared';
import { HttpError } from '../lib/http-error';
import { logger } from '../lib/logger';

export const notFoundHandler: RequestHandler = (_req, _res, next) => {
  next(HttpError.notFound('Route not found'));
};

/** Single place that turns any thrown error into the uniform ApiError body. Never leaks internals. */
export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  let status = 500;
  let body: ApiError = { error: { code: 'INTERNAL', message: 'Something went wrong. Please try again.' } };

  if (err instanceof ZodError) {
    const fields: Record<string, string[]> = {};
    for (const issue of err.issues) {
      const key = issue.path.join('.') || '_';
      (fields[key] ??= []).push(issue.message);
    }
    status = 400;
    body = { error: { code: 'VALIDATION', message: err.issues[0]?.message ?? 'Invalid input', fields } };
  } else if (err instanceof HttpError) {
    status = err.status;
    body = { error: { code: err.code, message: err.message } };
  } else if (err?.type === 'entity.parse.failed') {
    status = 400;
    body = { error: { code: 'BAD_JSON', message: 'Request body is not valid JSON' } };
  } else if (err?.type === 'entity.too.large') {
    status = 413;
    body = { error: { code: 'TOO_LARGE', message: 'Request body is too large' } };
  } else if (err?.name === 'CastError') {
    status = 400;
    body = { error: { code: 'BAD_ID', message: 'Invalid id' } };
  }

  if (status >= 500) logger.error({ err, path: req.path }, 'Unhandled error');
  res.status(status).json(body);
};
