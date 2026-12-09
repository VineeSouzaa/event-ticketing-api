import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';

import { TicketTier } from '../core/entities/ticket-tier.entity';
import { AppException } from '../core/errors/app-exception';
import { CreateReservationDto, ReservationDto } from './dto/reservations.dto';
import { Reservation, ReservationStatus } from './entities/reservation.entity';

export const MAX_TICKETS_PER_USER_PER_EVENT = 6;

export const HOLD_TTL_MS = 10 * 60 * 1000;

@Injectable()
export class ReservationsService {
  constructor(private readonly dataSource: DataSource) {}

  createHold(
    userId: string,
    idempotencyKey: string,
    input: CreateReservationDto,
  ): Promise<ReservationDto> {
    return this.dataSource.transaction('READ COMMITTED', async (manager) => {
      // why: serializes the holds of one user, so the per-event limit cannot be passed by a race.
      await manager.query(
        'SELECT 1 FROM users WHERE id = $1 FOR NO KEY UPDATE',
        [userId],
      );

      const tier = await manager.findOne(TicketTier, {
        select: { id: true, eventId: true },
        where: { id: input.ticketTierId },
      });
      if (!tier) {
        throw new AppException('TICKET_TIER_NOT_FOUND');
      }

      const [{ total }] = await manager.query<{ total: number }[]>(
        `SELECT COALESCE(SUM(r.quantity), 0)::int AS total
           FROM reservations r
           JOIN ticket_tiers t ON t.id = r.ticket_tier_id
          WHERE r.user_id = $1
            AND t.event_id = $2
            AND r.status IN ($3, $4)`,
        [
          userId,
          tier.eventId,
          ReservationStatus.PENDING,
          ReservationStatus.PAID,
        ],
      );
      if (total + input.quantity > MAX_TICKETS_PER_USER_PER_EVENT) {
        throw new AppException('USER_EVENT_LIMIT_EXCEEDED', {
          details: {
            limit: MAX_TICKETS_PER_USER_PER_EVENT,
            alreadyHeld: total,
          },
        });
      }

      const expiresAt = new Date(Date.now() + HOLD_TTL_MS);
      const inserted = await manager.insert(Reservation, {
        ticketTierId: tier.id,
        userId,
        quantity: input.quantity,
        status: ReservationStatus.PENDING,
        expiresAt,
        idempotencyKey,
      });
      const generated = inserted.generatedMaps[0] as Pick<
        Reservation,
        'id' | 'createdAt'
      >;

      const decremented = await manager
        .createQueryBuilder()
        .update(TicketTier)
        .set({ available: () => 'available - :quantity' })
        .where('id = :id', { id: tier.id })
        .andWhere('available >= :quantity', { quantity: input.quantity })
        .execute();
      if (decremented.affected !== 1) {
        throw new AppException('SOLD_OUT');
      }

      return {
        id: generated.id,
        ticketTierId: tier.id,
        quantity: input.quantity,
        status: ReservationStatus.PENDING,
        expiresAt,
        createdAt: generated.createdAt,
      };
    });
  }
}
