import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';

@Schema({
  collection: 'logs',
  versionKey: false,
  bufferCommands: false,
  timestamps: { createdAt: true, updatedAt: false },
})
export class LogEntry {
  @Prop({ required: true })
  event: string;

  @Prop({ required: true })
  level: 'info' | 'warn' | 'error';

  @Prop({ required: true, index: true })
  correlationId: string;

  @Prop()
  userId?: string;

  @Prop({ index: true })
  reservationId?: string;

  @Prop({ type: Object })
  data?: Record<string, unknown>;
}

export const LogEntrySchema = SchemaFactory.createForClass(LogEntry);

LogEntrySchema.index(
  { createdAt: 1 },
  { expireAfterSeconds: 60 * 60 * 24 * 10 },
);
