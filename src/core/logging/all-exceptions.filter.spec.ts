import {
  ArgumentsHost,
  HttpException,
  NotFoundException,
} from '@nestjs/common';
import { AppException } from '../errors/app-exception';
import { ERRORS } from '../errors/error-codes';
import { AllExceptionsFilter } from './all-exceptions.filter';
import { correlationContext } from './correlation-context';
import { LogWriterService } from './log-writer.service';

describe('AllExceptionsFilter', () => {
  const writeLog = jest.fn();

  const filter = new AllExceptionsFilter({
    writeLog,
  } as unknown as LogWriterService);

  const run = (exception: unknown) => {
    const json = jest.fn();
    const status = jest.fn().mockReturnValue({ json });

    const host = {
      switchToHttp: () => ({
        getRequest: () => ({
          method: 'GET',
          path: '/x',
          params: { id: 'res-1' },
        }),
        getResponse: () => ({ status }),
      }),
    } as unknown as ArgumentsHost;

    correlationContext.run({ correlationId: 'c'.repeat(32) }, () =>
      filter.catch(exception, host),
    );

    return { status, body: json.mock.calls[0][0] as Record<string, unknown> };
  };

  beforeEach(() => {
    writeLog.mockClear();
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  it('adds the correlationId to a business error and logs it as warn with the reservationId', () => {
    const code = Object.keys(ERRORS)[0] as keyof typeof ERRORS;
    const { status, body } = run(new AppException(code));

    expect(status).toHaveBeenCalledWith(ERRORS[code].status);
    expect(body.correlationId).toBe('c'.repeat(32));
    expect(writeLog).toHaveBeenCalledWith(
      expect.objectContaining({ level: 'warn', reservationId: 'res-1' }),
    );
  });

  it('adds the correlationId to a framework HttpException', () => {
    const { status, body } = run(new NotFoundException());

    expect(status).toHaveBeenCalledWith(404);
    expect(body.correlationId).toBe('c'.repeat(32));
    expect(writeLog).toHaveBeenCalledWith(
      expect.objectContaining({ event: 'HTTP_404', level: 'warn' }),
    );
  });

  it('turns an unknown error into a 500 without leaking its message', () => {
    const { status, body } = run(new Error('db password is hunter2'));

    expect(status).toHaveBeenCalledWith(500);
    expect(body.code).toBe('INTERNAL_ERROR');
    expect(JSON.stringify(body)).not.toContain('hunter2');
    expect(body.correlationId).toBe('c'.repeat(32));
    expect(writeLog).toHaveBeenCalledWith(
      expect.objectContaining({ event: 'INTERNAL_ERROR', level: 'error' }),
    );
  });

  it('keeps non-Http exceptions of any shape from escaping', () => {
    expect(() => run('a string')).not.toThrow();
    expect(() => run(new HttpException('teapot', 418))).not.toThrow();
  });
});
