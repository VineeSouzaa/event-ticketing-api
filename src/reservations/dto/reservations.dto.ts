import { ApiProperty } from '@nestjs/swagger';
import { IsInt, IsUUID, Max, Min } from 'class-validator';

import { ReservationStatus } from '../entities/reservation.entity';

// Per-request bounds. The same 1..6 range is enforced by a CHECK on reservations.quantity, so this
// validation is the friendly error and the database is the guarantee.
export const MIN_QUANTITY_PER_REQUEST = 1;
export const MAX_QUANTITY_PER_REQUEST = 6;

export class CreateReservationDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  ticketTierId: string;

  @ApiProperty({
    minimum: MIN_QUANTITY_PER_REQUEST,
    maximum: MAX_QUANTITY_PER_REQUEST,
  })
  @IsInt()
  @Min(MIN_QUANTITY_PER_REQUEST)
  @Max(MAX_QUANTITY_PER_REQUEST)
  quantity: number;
}

export class ReservationDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ format: 'uuid' })
  ticketTierId: string;

  @ApiProperty()
  quantity: number;

  @ApiProperty({ enum: ReservationStatus, enumName: 'ReservationStatus' })
  status: ReservationStatus;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description: 'When the hold is released if not paid. Set while pending.',
  })
  expiresAt: Date | null;

  @ApiProperty()
  createdAt: Date;
}
