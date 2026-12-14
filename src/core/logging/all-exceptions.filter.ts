import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { AppException } from '../errors/app-exception';
import { ERRORS } from '../errors/error-codes';
import { correlationContext } from './correlation-context';
import { LogWriterService } from './log-writer.service';

// why: every error response must carry the correlationId, including the ones Nest raises itself
// (401, 404, malformed body) and unexpected failures, so this catches everything. Business
// rejections are AppExceptions, so logging them here, once, replaces a writeLog next to each throw.
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  constructor(private readonly logWriter: LogWriterService) {}

  catch(exception: unknown, host: ArgumentsHost) {
    const http = host.switchToHttp();
    const request = http.getRequest<Request>();
    const response = http.getResponse<Response>();
    const correlationId = correlationContext.getStore()?.correlationId;

    const { status, body, event } = this.describe(exception);
    const id = request.params?.id;

    if (status >= 500) {
      this.logger.error(
        `Unhandled error on ${request.method} ${request.path}`,
        exception instanceof Error ? exception.stack : String(exception),
      );
    }

    this.logWriter.writeLog({
      event,
      level: status >= 500 ? 'error' : 'warn',
      reservationId: typeof id === 'string' ? id : undefined,
      data: {
        status,
        method: request.method,
        path:
          (request.route as { path?: string } | undefined)?.path ??
          request.path,
        details: body.details,
        ...(status >= 500 && exception instanceof Error
          ? { error: exception.message }
          : {}),
      },
    });

    response.status(status).json({ ...body, correlationId });
  }

  private describe(exception: unknown): {
    status: number;
    body: Record<string, unknown>;
    event: string;
  } {
    if (exception instanceof AppException) {
      return {
        status: exception.getStatus(),
        body: exception.getResponse() as Record<string, unknown>,
        event: exception.code,
      };
    }

    if (exception instanceof HttpException) {
      const payload = exception.getResponse();
      const status = exception.getStatus();

      return {
        status,
        body:
          typeof payload === 'object'
            ? (payload as Record<string, unknown>)
            : { statusCode: status, message: payload },
        event: `HTTP_${status}`,
      };
    }

    const { status, message } = ERRORS.INTERNAL_ERROR;

    return {
      status,
      body: { statusCode: status, code: 'INTERNAL_ERROR', message },
      event: 'INTERNAL_ERROR',
    };
  }
}
