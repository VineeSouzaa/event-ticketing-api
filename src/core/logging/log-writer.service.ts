import { BeforeApplicationShutdown, Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { correlationContext } from './correlation-context';
import { LogEntry } from './log-entry.schema';

const NO_CONTEXT_ID = 'none';

@Injectable()
export class LogWriterService implements BeforeApplicationShutdown {
  private readonly logger = new Logger(LogWriterService.name);
  private readonly pendingWrites = new Set<Promise<unknown>>();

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

    const write = this.logEntryModel
      .create({ ...logEntry, correlationId })
      .catch((error: unknown) => {
        this.logger.error(
          `Failed to write log entry "${logEntry.event}"`,
          error,
        );
      })
      .finally(() => this.pendingWrites.delete(write));

    this.pendingWrites.add(write);
  }

  // why: writes are fire-and-forget; closing Mongo first would drop them.
  async beforeApplicationShutdown(): Promise<void> {
    await Promise.allSettled(this.pendingWrites);
  }
}
