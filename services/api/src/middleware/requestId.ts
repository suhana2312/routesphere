import { NextFunction, Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';

declare global {
  namespace Express {
    interface Request {
      requestId: string;
      correlationId: string;
    }
  }
}

export function requestIdMiddleware(req: Request, res: Response, next: NextFunction): void {
  const incomingId = req.header('x-request-id') || req.header('x-correlation-id');
  const id = incomingId && /^[a-zA-Z0-9_-]{8,100}$/.test(incomingId) ? incomingId : uuidv4();
  req.requestId = id;
  req.correlationId = id;
  res.setHeader('X-Request-Id', id);
  res.setHeader('X-Correlation-Id', id);
  next();
}
