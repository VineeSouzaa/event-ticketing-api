import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { correlationContext } from './correlation-context';
import { LogEntry } from './log-entry.schema';

const NO_CONTEXT_ID = 'none';

@Injectable()
export class LogWriterService {
  private readonly logger = new Logger(LogWriterService.name);

  constructor(
    @InjectModel(LogEntry.name) private readonly logEntryModel: Model<LogEntry>,
  ) {}

  writeLog(logEntry: Omit<LogEntry, 'correlationId'>): void {
    let correlationId = correlationContext.getStore()?.correlationId;

    if (!correlationId) {
      this.logger.warn(
        `Log "${logEntry.event}" written outside a correlation context`,
      );
      correlationId = NO_CONTEXT_ID;
    }

    this.logEntryModel
      .create({ ...logEntry, correlationId })
      .catch((error: unknown) => {
        this.logger.error(
          `Failed to write log entry "${logEntry.event}"`,
          error,
        );
      });
  }
}
