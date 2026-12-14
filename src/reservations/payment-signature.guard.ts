import {
  CanActivate,
  ExecutionContext,
  Injectable,
  RawBodyRequest,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';
import { createHmac, timingSafeEqual } from 'node:crypto';

import { Env } from '../core/config/env.validation';
import { AppException } from '../core/errors/app-exception';

const TOLERANCE_SECONDS = 5 * 60;

export const signPayment = (
  secret: string,
  timestamp: string,
  body: Buffer | string,
) =>
  createHmac('sha256', secret)
    .update(`${timestamp}.`)
    .update(body)
    .digest('hex');

@Injectable()
export class PaymentSignatureGuard implements CanActivate {
  constructor(private readonly config: ConfigService<Env, true>) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context
      .switchToHttp()
      .getRequest<RawBodyRequest<Request>>();

    const timestamp = request.header('x-payment-timestamp') ?? '';
    const received = Buffer.from(request.header('x-payment-signature') ?? '');
    const age = Math.abs(Date.now() / 1000 - Number(timestamp));

    const expected = Buffer.from(
      signPayment(
        this.config.get('PAYMENT_WEBHOOK_SECRET', { infer: true }),
        timestamp,
        request.rawBody ?? '',
      ),
    );

    if (
      !timestamp ||
      !(age <= TOLERANCE_SECONDS) ||
      received.length !== expected.length ||
      !timingSafeEqual(received, expected)
    ) {
      throw new AppException('WEBHOOK_SIGNATURE_INVALID');
    }

    return true;
  }
}
