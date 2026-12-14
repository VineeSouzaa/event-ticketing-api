import { Controller, Get, Param, ParseUUIDPipe } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { TicketTierService } from './ticket-tier.service';

@ApiTags('Tickets')
@ApiCookieAuth()
@Controller('ticket-tiers')
export class TicketTierController {
  constructor(private readonly ticketTierService: TicketTierService) {}

  @Get(':eventId')
  getTicketTiersByEvent(@Param('eventId', ParseUUIDPipe) eventId: string) {
    return this.ticketTierService.getByEvent(eventId);
  }
}
