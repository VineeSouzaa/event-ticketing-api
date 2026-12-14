import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TicketTier } from '../core/entities/ticket-tier.entity';
import { TicketTierController } from './ticket-tier.controller';
import { TicketTierService } from './ticket-tier.service';

@Module({
  imports: [TypeOrmModule.forFeature([TicketTier])],
  controllers: [TicketTierController],
  providers: [TicketTierService],
})
export class TicketTierModule {}
