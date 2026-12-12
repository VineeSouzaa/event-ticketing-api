import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { Reservation } from './entities/reservation.entity';
import { PaymentWebhookController } from './payment-webhook.controller';
import { ReservationsController } from './reservations.controller';
import { ReservationsScheduler } from './reservations.scheduler';
import { ReservationsService } from './reservations.service';
import { LoggingModule } from '../core/logging/logging.module';

@Module({
  imports: [TypeOrmModule.forFeature([Reservation]), LoggingModule],
  controllers: [ReservationsController, PaymentWebhookController],
  providers: [ReservationsService, ReservationsScheduler],
})
export class ReservationsModule {}
