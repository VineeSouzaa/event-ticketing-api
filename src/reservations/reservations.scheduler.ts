import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnApplicationShutdown,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { Env } from '../core/config/env.validation';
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
        this.running ??= this.sweep().finally(() => {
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

  private async sweep() {
    try {
      let released: number;
      do {
        released = await this.reservationsService.expireDue();
      } while (released > 0);
    } catch (error) {
      this.logger.error('Hold expiry sweep failed', error);
    }
  }
}
