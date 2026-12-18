import type { NextFunction, Request, Response } from 'express';
import type { ZodType } from 'zod';

/** Parses req.body with the given schema; replaces it with the parsed (trimmed, typed) value. */
export const validateBody =
  <T>(schema: ZodType<T>) =>
  (req: Request, _res: Response, next: NextFunction) => {
    req.body = schema.parse(req.body ?? {}); // ZodError is turned into a 400 by the error handler
    next();
  };
