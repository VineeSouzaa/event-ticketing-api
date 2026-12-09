import {
  Body,
  Controller,
  Headers,
  HttpStatus,
  Post,
  Res,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiHeader,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { CurrentUser } from '@nestjs/authentication';
import type { Response } from 'express';

import { User } from '../core/entities/user.entity';
import { AppException } from '../core/errors/app-exception';
import { ErrorResponseDto } from '../core/errors/error-response.dto';
import { CreateReservationDto, ReservationDto } from './dto/reservations.dto';
import { ReservationsService } from './reservations.service';

const IDEMPOTENCY_KEY_MAX_LENGTH = 128;

@ApiTags('reservations')
@ApiCookieAuth()
@Controller('reservations')
export class ReservationsController {
  constructor(private readonly reservationsService: ReservationsService) {}

  @Post()
  @ApiHeader({
    name: 'Idempotency-Key',
    required: true,
    description:
      'Client-generated key (a UUID is recommended), unique per user, one per purchase attempt. Retrying with the same key and body returns the original reservation without creating a second hold; a new attempt needs a new key.',
  })
  @ApiCreatedResponse({ type: ReservationDto, description: 'Hold created' })
  @ApiOkResponse({
    type: ReservationDto,
    description:
      'Replay: the original reservation with its current status, which may no longer be pending. Check `status`.',
  })
  @ApiUnprocessableEntityResponse({
    type: ErrorResponseDto,
    description: 'IDEMPOTENCY_KEY_REUSED',
  })
  @ApiBadRequestResponse({
    type: ErrorResponseDto,
    description: 'VALIDATION_FAILED or IDEMPOTENCY_KEY_REQUIRED',
  })
  @ApiNotFoundResponse({
    type: ErrorResponseDto,
    description: 'TICKET_TIER_NOT_FOUND',
  })
  @ApiConflictResponse({
    type: ErrorResponseDto,
    description: 'SOLD_OUT or USER_EVENT_LIMIT_EXCEEDED',
  })
  async create(
    @CurrentUser() user: User,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Body() body: CreateReservationDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<ReservationDto> {
    const key = idempotencyKey?.trim();
    if (!key) {
      throw new AppException('IDEMPOTENCY_KEY_REQUIRED');
    }
    if (key.length > IDEMPOTENCY_KEY_MAX_LENGTH) {
      throw new AppException('VALIDATION_FAILED', {
        message: `Idempotency-Key must be at most ${IDEMPOTENCY_KEY_MAX_LENGTH} characters.`,
      });
    }
    const { reservation, replayed } = await this.reservationsService.createHold(
      user.id,
      key,
      body,
    );
    res.status(replayed ? HttpStatus.OK : HttpStatus.CREATED);
    return reservation;
  }
}
