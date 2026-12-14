import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { TicketTier } from '../core/entities/ticket-tier.entity';

@Injectable()
export class TicketTierService {
  constructor(private readonly dataSource: DataSource) {}

  public async getByEvent(eventId: string): Promise<TicketTier[]> {
    return this.dataSource.getRepository(TicketTier).find({
      where: { eventId },
      order: { price: 'ASC' },
    });
  }
}
