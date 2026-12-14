import { plainToInstance, Type } from 'class-transformer';
import {
  IsInt,
  IsOptional,
  IsUrl,
  MinLength,
  Max,
  Min,
  validateSync,
} from 'class-validator';

const url = (protocols: string[]) => ({
  protocols,
  require_protocol: true,
  require_tld: false,
});

export class Env {
  @IsInt()
  @Min(1)
  @Max(65535)
  @Type(() => Number)
  PORT = 3000;

  @IsOptional()
  @IsUrl(url(['http', 'https']))
  WEB_ORIGIN?: string;

  @IsUrl(url(['postgres', 'postgresql']))
  DATABASE_URL!: string;

  @IsInt()
  @Min(1)
  @Max(90)
  @Type(() => Number)
  DATABASE_POOL_MAX = 10;

  @IsInt()
  @Min(1)
  @Max(100_000)
  @Type(() => Number)
  AUTH_THROTTLE_LIMIT = 5;

  @IsUrl(url(['mongodb', 'mongodb+srv']))
  MONGO_URL!: string;

  @IsUrl(url(['redis', 'rediss']))
  REDIS_URL!: string;

  @MinLength(32)
  PAYMENT_WEBHOOK_SECRET!: string;

  @IsInt()
  @Min(100)
  @Type(() => Number)
  HOLD_SWEEP_INTERVAL_MS = 5000;
}

export function validateEnv(raw: Record<string, unknown>): Env {
  const env = plainToInstance(Env, raw, { exposeDefaultValues: true });
  const errors = validateSync(env);

  if (errors.length > 0) {
    const lines = errors.map(
      (error) =>
        `  - ${error.property}: ${Object.values(error.constraints ?? {}).join('; ')}`,
    );

    throw new Error(`Invalid environment configuration:\n${lines.join('\n')}`);
  }

  return env;
}
