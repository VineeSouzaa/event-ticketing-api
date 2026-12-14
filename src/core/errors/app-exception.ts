import { HttpException } from '@nestjs/common';
import { ERRORS, ErrorCode } from './error-codes';

export class AppException extends HttpException {
  constructor(
    readonly code: ErrorCode,
    options: { message?: string; details?: Record<string, unknown> } = {},
  ) {
    const { status, message } = ERRORS[code];

    super(
      {
        statusCode: status,
        code,
        message: options.message ?? message,
        details: options.details,
      },
      status,
    );
  }
}
