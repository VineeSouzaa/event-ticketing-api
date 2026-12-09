import { Body, Controller, HttpCode, Post, UseGuards } from '@nestjs/common';
import { Public } from '@nestjs/authentication';
import {
  ApiBadRequestResponse,
  ApiHeader,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';

import { ErrorResponseDto } from '../core/errors/error-response.dto';
import { PaymentResultDto, PaymentWebhookDto } from './dto/payments.dto';
import { PaymentSignatureGuard } from './payment-signature.guard';
import { ReservationsService } from './reservations.service';

@ApiTags('payments')
@Controller('payments')
export class PaymentWebhookController {
  constructor(private readonly reservationsService: ReservationsService) {}

  @Post('webhook')
  @Public()
  @UseGuards(PaymentSignatureGuard)
  @HttpCode(200)
  @ApiHeader({
    name: 'x-payment-timestamp',
    required: true,
    description: 'Unix time in seconds, at most 5 minutes away from now.',
  })
  @ApiHeader({
    name: 'x-payment-signature',
    required: true,
    description: 'Hex HMAC-SHA256 of `timestamp.rawBody`.',
  })
  @ApiOkResponse({
    type: PaymentResultDto,
    description: 'Processed or already processed. Check `status`.',
  })
  @ApiBadRequestResponse({
    type: ErrorResponseDto,
    description: 'VALIDATION_FAILED',
  })
  @ApiUnauthorizedResponse({
    type: ErrorResponseDto,
    description: 'WEBHOOK_SIGNATURE_INVALID',
  })
  @ApiNotFoundResponse({
    type: ErrorResponseDto,
    description: 'RESERVATION_NOT_FOUND',
  })
  receive(@Body() body: PaymentWebhookDto): Promise<PaymentResultDto> {
    return this.reservationsService.settlePayment(
      body.reservationId,
      body.paymentId,
    );
  }
}
