import { HttpStatus } from '@nestjs/common';

type ErrorDefinition = { status: HttpStatus; message: string };

export const ERRORS = {
  VALIDATION_FAILED: {
    status: HttpStatus.BAD_REQUEST,
    message: 'The request is invalid.',
  },
  RATE_LIMITED: {
    status: HttpStatus.TOO_MANY_REQUESTS,
    message: 'Too many requests. Try again shortly.',
  },
  INTERNAL_ERROR: {
    status: HttpStatus.INTERNAL_SERVER_ERROR,
    message: 'Something went wrong on our side.',
  },
  SERVICE_UNAVAILABLE: {
    status: HttpStatus.SERVICE_UNAVAILABLE,
    message: 'A required service is temporarily unavailable.',
  },

  EVENT_NOT_FOUND: {
    status: HttpStatus.NOT_FOUND,
    message: 'Event not found.',
  },
  TICKET_TIER_NOT_FOUND: {
    status: HttpStatus.NOT_FOUND,
    message: 'Ticket tier not found.',
  },
  EVENT_NOT_ON_SALE: {
    status: HttpStatus.CONFLICT,
    message: 'This event is not on sale.',
  },

  IDEMPOTENCY_KEY_REQUIRED: {
    status: HttpStatus.BAD_REQUEST,
    message: 'The Idempotency-Key header is required.',
  },
  IDEMPOTENCY_KEY_REUSED: {
    status: HttpStatus.UNPROCESSABLE_ENTITY,
    message: 'This Idempotency-Key was already used with a different request.',
  },
  SOLD_OUT: {
    status: HttpStatus.CONFLICT,
    message: 'Not enough tickets left in this tier.',
  },
  USER_EVENT_LIMIT_EXCEEDED: {
    status: HttpStatus.CONFLICT,
    message: 'Ticket limit per user for this event exceeded.',
  },

  RESERVATION_NOT_FOUND: {
    status: HttpStatus.NOT_FOUND,
    message: 'Reservation not found.',
  },
  RESERVATION_EXPIRED: {
    status: HttpStatus.CONFLICT,
    message: 'The hold on this reservation has expired.',
  },
  INVALID_RESERVATION_STATE: {
    status: HttpStatus.CONFLICT,
    message: 'This action is not allowed in the reservation current state.',
  },

  WEBHOOK_SIGNATURE_INVALID: {
    status: HttpStatus.UNAUTHORIZED,
    message: 'The webhook signature is invalid.',
  },
} as const satisfies Record<string, ErrorDefinition>;

export type ErrorCode = keyof typeof ERRORS;

export const ERROR_CODES = Object.keys(ERRORS) as ErrorCode[];
