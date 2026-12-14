import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnApplicationShutdown,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { randomBytes } from 'crypto';

import { Env } from '../core/config/env.validation';
import { correlationContext } from '../core/logging/correlation-context';
import { ReservationsService } from './reservations.service';

@Injectable()
export class ReservationsScheduler
  implements OnApplicationBootstrap, OnApplicationShutdown
{
  private readonly logger = new Logger(ReservationsScheduler.name);
  private timer?: NodeJS.Timeout;
  private running?: Promise<void>;

  constructor(
    private readonly reservationsService: ReservationsService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  onApplicationBootstrap() {
    this.timer = setInterval(
      () => {
        this.running ??= this.sweepInContext().finally(() => {
          this.running = undefined;
        });
      },
      this.config.get('HOLD_SWEEP_INTERVAL_MS', { infer: true }),
    );
  }

  async onApplicationShutdown() {
    clearInterval(this.timer);
    await this.running;
  }

  // why: the sweep has no request, so it opens its own correlation context (one id per sweep).
  private sweepInContext() {
    return correlationContext.run(
      { correlationId: randomBytes(16).toString('hex') },
      () => this.sweep(),
    );
  }

  private async sweep() {
    try {
      let released: string[];

      do {
        released = await this.reservationsService.expireDue();
      } while (released.length > 0);
    } catch (error) {
      this.logger.error('Hold expiry sweep failed', error);
    }
  }
}
