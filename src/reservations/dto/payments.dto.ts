import { ApiProperty } from '@nestjs/swagger';
import { IsEnum, IsString, IsUUID, Length } from 'class-validator';

import { ReservationStatus } from '../entities/reservation.entity';

export enum PaymentMethod {
  PIX = 'pix',
  CARD = 'card',
}

export class PaymentWebhookDto {
  @ApiProperty({ maxLength: 128 })
  @IsString()
  @Length(1, 128)
  paymentId: string;

  @ApiProperty({ format: 'uuid', required: true })
  @IsUUID()
  reservationId: string;

  @ApiProperty({ enum: PaymentMethod, enumName: 'PaymentMethod' })
  @IsEnum(PaymentMethod)
  method: PaymentMethod;
}

export class PaymentResultDto {
  @ApiProperty({ format: 'uuid' })
  reservationId: string;

  @ApiProperty({ enum: ReservationStatus, enumName: 'ReservationStatus' })
  status: ReservationStatus;
}
