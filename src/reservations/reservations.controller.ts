import { Body, Controller, Headers, HttpCode, Post } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiHeader,
  ApiNotFoundResponse,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '@nestjs/authentication';

import { User } from '../core/entities/user.entity';
import { AppException } from '../core/errors/app-exception';
import { ErrorResponseDto } from '../core/errors/error-response.dto';
import { CreateReservationDto, ReservationDto } from './dto/reservations.dto';
import { ReservationsService } from './reservations.service';

// Upper bound for the client-supplied key; a UUID is 36 characters.
const IDEMPOTENCY_KEY_MAX_LENGTH = 128;

@ApiTags('reservations')
@ApiCookieAuth()
@Controller('reservations')
export class ReservationsController {
  constructor(private readonly reservationsService: ReservationsService) {}

  @Post()
  @HttpCode(201)
  @ApiHeader({
    name: 'Idempotency-Key',
    required: true,
    description:
      'Client-generated key (a UUID is recommended), unique per user. Retrying with the same key must not create a second hold.',
  })
  @ApiCreatedResponse({ type: ReservationDto })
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
  create(
    @CurrentUser() user: User,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Body() body: CreateReservationDto,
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
    return this.reservationsService.createHold(user.id, key, body);
  }
}
