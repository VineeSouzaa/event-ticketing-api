import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { AuthenticationModule } from '@nestjs/authentication';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AuthModule } from './auth/auth.module';
import { validateEnv, Env } from './core/config/env.validation';
import { DatabaseModule } from './core/database/database.module';
import { LoggingModule } from './core/logging/logging.module';
import { EventsModule } from './events/events.module';
import { ReservationsModule } from './reservations/reservations.module';
import { TicketTierModule } from './ticket-tiers/ticket-tier.module';
import { MetricsModule } from './core/metrics/metrics.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnv }),
    AuthenticationModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => {
        const webOrigin = config.get('WEB_ORIGIN', { infer: true });

        return {
          allowInMemoryStorage: true,
          // why: without this the auth package refuses state-changing requests from the frontend as cross-site.
          session: { trustedOrigins: webOrigin ? [webOrigin] : [] },
        };
      },
    }),
    DatabaseModule,
    LoggingModule,
    AuthModule,
    EventsModule,
    ReservationsModule,
    TicketTierModule,
    MetricsModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
