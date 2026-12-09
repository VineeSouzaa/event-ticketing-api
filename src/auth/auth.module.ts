import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ThrottlerModule } from '@nestjs/throttler';
import { TypeOrmModule } from '@nestjs/typeorm';

import { Env } from '../core/config/env.validation';
import { User } from '../core/entities/user.entity';
import { AuthController } from './auth.controller';
import { CredentialsService } from './credentials.service';
import { SessionAuth } from './session-auth.provider';
import { UsersRepository } from './users.repository';

@Module({
  imports: [
    TypeOrmModule.forFeature([User]),
    // Per-IP limit on sign-up / sign-in. See AUTH_THROTTLE_LIMIT in core/config/env.validation.ts.
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => [
        {
          ttl: 60_000,
          limit: config.get('AUTH_THROTTLE_LIMIT', { infer: true }),
        },
      ],
    }),
  ],
  controllers: [AuthController],
  providers: [CredentialsService, SessionAuth, UsersRepository],
})
export class AuthModule {}
