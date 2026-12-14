import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_FILTER } from '@nestjs/core';
import { MongooseModule } from '@nestjs/mongoose';
import { Env } from '../config/env.validation';
import { LogEntry, LogEntrySchema } from './log-entry.schema';
import { LogWriterService } from './log-writer.service';
import { AllExceptionsFilter } from './all-exceptions.filter';
import { CorrelationIdMiddleware } from './correlation-id.middleware';

@Module({
  imports: [
    MongooseModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        uri: config.get('MONGO_URL', { infer: true }),
        serverSelectionTimeoutMS: 2000,
      }),
    }),
    MongooseModule.forFeature([
      { name: LogEntry.name, schema: LogEntrySchema },
    ]),
  ],
  providers: [
    LogWriterService,
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
  ],
  exports: [LogWriterService],
})
export class LoggingModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(CorrelationIdMiddleware).forRoutes('*');
  }
}
