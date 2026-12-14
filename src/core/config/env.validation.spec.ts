import 'reflect-metadata';
import { validateEnv } from './env.validation';

const valid = {
  DATABASE_URL: 'postgresql://user:pass@localhost:5435/db',
  MONGO_URL: 'mongodb://user:pass@localhost:27017/db?authSource=admin',
  REDIS_URL: 'redis://localhost:6379',
  PAYMENT_WEBHOOK_SECRET: 'x'.repeat(32),
};

describe('validateEnv', () => {
  it('accepts a complete environment and applies defaults', () => {
    const env = validateEnv(valid);

    expect(env.PORT).toBe(3000);
    expect(env.WEB_ORIGIN).toBeUndefined();
    expect(env.DATABASE_POOL_MAX).toBe(10);
    expect(env.AUTH_THROTTLE_LIMIT).toBe(5);
  });

  it('accepts a raised AUTH_THROTTLE_LIMIT and rejects zero', () => {
    expect(
      validateEnv({ ...valid, AUTH_THROTTLE_LIMIT: '1000' })
        .AUTH_THROTTLE_LIMIT,
    ).toBe(1000);
    expect(() => validateEnv({ ...valid, AUTH_THROTTLE_LIMIT: '0' })).toThrow(
      /AUTH_THROTTLE_LIMIT/,
    );
  });

  it('converts DATABASE_POOL_MAX from string to number', () => {
    expect(
      validateEnv({ ...valid, DATABASE_POOL_MAX: '25' }).DATABASE_POOL_MAX,
    ).toBe(25);
  });

  it('rejects a DATABASE_POOL_MAX of zero or not a number', () => {
    expect(() => validateEnv({ ...valid, DATABASE_POOL_MAX: '0' })).toThrow(
      /DATABASE_POOL_MAX/,
    );
    expect(() => validateEnv({ ...valid, DATABASE_POOL_MAX: 'many' })).toThrow(
      /DATABASE_POOL_MAX/,
    );
  });

  it('converts PORT from string to number', () => {
    expect(validateEnv({ ...valid, PORT: '4000' }).PORT).toBe(4000);
  });

  it('accepts WEB_ORIGIN when it is a URL', () => {
    const env = validateEnv({ ...valid, WEB_ORIGIN: 'http://localhost:3001' });

    expect(env.WEB_ORIGIN).toBe('http://localhost:3001');
  });

  it('rejects a short PAYMENT_WEBHOOK_SECRET', () => {
    expect(() =>
      validateEnv({ ...valid, PAYMENT_WEBHOOK_SECRET: 'short' }),
    ).toThrow(/PAYMENT_WEBHOOK_SECRET/);
  });

  it('reports every problem at once, not just the first', () => {
    expect(() => validateEnv({ PORT: 'abc' })).toThrow(
      /PORT[\s\S]*DATABASE_URL[\s\S]*MONGO_URL[\s\S]*REDIS_URL/,
    );
  });

  it('rejects a URL with the wrong scheme', () => {
    expect(() =>
      validateEnv({ ...valid, REDIS_URL: 'http://localhost:6379' }),
    ).toThrow(/REDIS_URL/);
  });

  it('rejects an invalid WEB_ORIGIN instead of silently ignoring it', () => {
    expect(() => validateEnv({ ...valid, WEB_ORIGIN: 'not-a-url' })).toThrow(
      /WEB_ORIGIN/,
    );
  });
});
