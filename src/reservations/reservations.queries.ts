import { EntityManager } from 'typeorm';

import { TicketTier } from '../core/entities/ticket-tier.entity';
import { ReservationStatus } from './entities/reservation.entity';

export const lockUser = (manager: EntityManager, userId: string) =>
  manager.query('SELECT 1 FROM users WHERE id = $1 FOR NO KEY UPDATE', [
    userId,
  ]);

export const heldByUser = async (
  manager: EntityManager,
  userId: string,
  eventId: string,
) => {
  const [{ total }] = await manager.query<{ total: number }[]>(
    `SELECT COALESCE(SUM(r.quantity), 0)::int AS total
       FROM reservations r
       JOIN ticket_tiers t ON t.id = r.ticket_tier_id
      WHERE r.user_id = $1
        AND t.event_id = $2
        AND r.status IN ($3, $4)`,
    [userId, eventId, ReservationStatus.PENDING, ReservationStatus.PAID],
  );

  return total;
};

export const takeStock = async (
  manager: EntityManager,
  tierId: string,
  quantity: number,
) => {
  const result = await manager
    .createQueryBuilder()
    .update(TicketTier)
    .set({ available: () => 'available - :quantity' })
    .where('id = :id', { id: tierId })
    .andWhere('available >= :quantity', { quantity })
    .execute();

  return result.affected === 1;
};

export const returnToStock = (
  manager: EntityManager,
  tierId: string,
  quantity: number,
) => manager.increment(TicketTier, { id: tierId }, 'available', quantity);
