import { Injectable, Logger } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';

import { TicketTier } from '../core/entities/ticket-tier.entity';
import { AppException } from '../core/errors/app-exception';
import { CreateReservationDto, ReservationDto } from './dto/reservations.dto';
import { Reservation, ReservationStatus } from './entities/reservation.entity';

export const MAX_TICKETS_PER_USER_PER_EVENT = 6;

export const HOLD_TTL_MS = 10 * 60 * 1000;

const toDto = (reservation: ReservationDto): ReservationDto => ({
  id: reservation.id,
  ticketTierId: reservation.ticketTierId,
  quantity: reservation.quantity,
  status: reservation.status,
  expiresAt: reservation.expiresAt,
  createdAt: reservation.createdAt,
});

export type CreateHoldResult = {
  reservation: ReservationDto;
  replayed: boolean;
};

export type SettlementResult = {
  reservationId: string;
  status: ReservationStatus;
};

const lockUser = (manager: EntityManager, userId: string) =>
  manager.query('SELECT 1 FROM users WHERE id = $1 FOR NO KEY UPDATE', [
    userId,
  ]);

const heldByUser = async (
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

const takeStock = async (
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

const returnStock = (
  manager: EntityManager,
  tierId: string,
  quantity: number,
) => manager.increment(TicketTier, { id: tierId }, 'available', quantity);

@Injectable()
export class ReservationsService {
  private readonly logger = new Logger(ReservationsService.name);

  constructor(private readonly dataSource: DataSource) {}

  createHold(
    userId: string,
    idempotencyKey: string,
    input: CreateReservationDto,
  ): Promise<CreateHoldResult> {
    return this.dataSource.transaction('READ COMMITTED', async (manager) => {
      // why: serializes the holds of one user. It protects two rules: the per-event limit, and the
      // idempotency lookup below (an in-flight duplicate waits here, then finds the original).
      // Every path that creates a reservation must take it first.
      await lockUser(manager, userId);

      const original = await manager.findOne(Reservation, {
        where: { userId, idempotencyKey },
      });
      if (original) {
        if (
          original.ticketTierId !== input.ticketTierId.toLowerCase() ||
          original.quantity !== input.quantity
        ) {
          throw new AppException('IDEMPOTENCY_KEY_REUSED');
        }
        return { reservation: toDto(original), replayed: true };
      }

      const tier = await manager.findOne(TicketTier, {
        select: { id: true, eventId: true },
        where: { id: input.ticketTierId },
      });
      if (!tier) {
        throw new AppException('TICKET_TIER_NOT_FOUND');
      }

      const total = await heldByUser(manager, userId, tier.eventId);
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

      if (!(await takeStock(manager, tier.id, input.quantity))) {
        throw new AppException('SOLD_OUT');
      }

      return {
        reservation: toDto({
          id: generated.id,
          ticketTierId: tier.id,
          quantity: input.quantity,
          status: ReservationStatus.PENDING,
          expiresAt,
          createdAt: generated.createdAt,
        }),
        replayed: false,
      };
    });
  }

  cancel(userId: string, reservationId: string): Promise<ReservationDto> {
    return this.dataSource.transaction('READ COMMITTED', async (manager) => {
      const cancelled = await manager.update(
        Reservation,
        { id: reservationId, userId, status: ReservationStatus.PENDING },
        { status: ReservationStatus.CANCELLED, expiresAt: null },
      );
      const reservation = await manager.findOne(Reservation, {
        where: { id: reservationId, userId },
      });
      if (!reservation) {
        throw new AppException('RESERVATION_NOT_FOUND');
      }
      if (cancelled.affected === 1) {
        await returnStock(
          manager,
          reservation.ticketTierId,
          reservation.quantity,
        );
      } else if (reservation.status !== ReservationStatus.CANCELLED) {
        throw new AppException('INVALID_RESERVATION_STATE');
      }
      return toDto(reservation);
    });
  }

  settlePayment(
    reservationId: string,
    paymentId: string,
  ): Promise<SettlementResult> {
    return this.dataSource.transaction('READ COMMITTED', async (manager) => {
      const owner = await manager.findOne(Reservation, {
        select: { id: true, userId: true },
        where: { id: reservationId },
      });
      if (!owner) {
        throw new AppException('RESERVATION_NOT_FOUND');
      }
      // why: always the user before the reservation, the same order as createHold, or two late
      // payments can deadlock.
      await lockUser(manager, owner.userId);

      const paid = await manager.update(
        Reservation,
        { id: reservationId, status: ReservationStatus.PENDING },
        {
          status: ReservationStatus.PAID,
          paidAt: new Date(),
          expiresAt: null,
          paymentId,
        },
      );
      if (paid.affected === 1) {
        return { reservationId, status: ReservationStatus.PAID };
      }

      const reservation = await manager.findOneOrFail(Reservation, {
        where: { id: reservationId },
        lock: { mode: 'pessimistic_write' },
      });
      if (
        reservation.status === ReservationStatus.PAID ||
        reservation.status === ReservationStatus.REFUND_REQUIRED
      ) {
        if (reservation.paymentId !== paymentId) {
          this.logger.warn(
            `Second charge to refund: reservation ${reservationId}, payment ${paymentId}`,
          );
        }
        return { reservationId, status: reservation.status };
      }

      const status = await this.settleReleased(manager, reservation);
      await manager.update(
        Reservation,
        { id: reservationId },
        {
          status,
          paymentId,
          paidAt: status === ReservationStatus.PAID ? new Date() : null,
          expiresAt: null,
        },
      );
      return { reservationId, status };
    });
  }

  expireDue(limit = 100): Promise<number> {
    return this.dataSource.transaction('READ COMMITTED', async (manager) => {
      const due = await manager.query<
        { id: string; tierId: string; quantity: number }[]
      >(
        `SELECT id, ticket_tier_id AS "tierId", quantity
           FROM reservations
          WHERE status = $1 AND expires_at <= now()
          ORDER BY expires_at
          LIMIT $2
            FOR UPDATE SKIP LOCKED`,
        [ReservationStatus.PENDING, limit],
      );
      if (due.length === 0) {
        return 0;
      }
      await manager.update(
        Reservation,
        due.map((row) => row.id),
        {
          status: ReservationStatus.EXPIRED,
          expiresAt: null,
        },
      );

      const perTier = new Map<string, number>();
      for (const { tierId, quantity } of due) {
        perTier.set(tierId, (perTier.get(tierId) ?? 0) + quantity);
      }
      // why: a fixed tier order keeps two instances sweeping at once from deadlocking.
      for (const [tierId, quantity] of [...perTier].sort(([a], [b]) =>
        a.localeCompare(b),
      )) {
        await returnStock(manager, tierId, quantity);
      }
      return due.length;
    });
  }

  private async settleReleased(
    manager: EntityManager,
    reservation: Reservation,
  ): Promise<ReservationStatus> {
    const refund = (reason: string) => {
      this.logger.warn(
        `Refund required for reservation ${reservation.id}: ${reason}`,
      );
      return ReservationStatus.REFUND_REQUIRED;
    };
    if (reservation.status === ReservationStatus.CANCELLED) {
      return refund('paid after cancel');
    }
    const tier = await manager.findOneByOrFail(TicketTier, {
      id: reservation.ticketTierId,
    });
    const held = await heldByUser(manager, reservation.userId, tier.eventId);
    if (held + reservation.quantity > MAX_TICKETS_PER_USER_PER_EVENT) {
      return refund('user limit');
    }
    if (!(await takeStock(manager, tier.id, reservation.quantity))) {
      return refund('sold out');
    }
    return ReservationStatus.PAID;
  }
}
