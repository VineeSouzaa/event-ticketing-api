import { Injectable, NestMiddleware } from '@nestjs/common';
import type { Request, Response, NextFunction } from 'express';
import { randomBytes } from 'crypto';
import { correlationContext } from './correlation-context';

const VALID_CORRELATION_ID = /^[a-f0-9]{32}$/;

@Injectable()
export class CorrelationIdMiddleware implements NestMiddleware {
  use(req: Request, res: Response, next: NextFunction) {
    const incoming = req.header('x-correlation-id');

    const correlationId =
      incoming && VALID_CORRELATION_ID.test(incoming)
        ? incoming
        : randomBytes(16).toString('hex');

    res.setHeader('x-correlation-id', correlationId);
    correlationContext.run({ correlationId }, next);
  }
}
