import { Repository } from 'typeorm';

import { Event, EventStatus } from '../core/entities/event.entity';

export type Cursor = { startsAt: string; id: string };

export type PublishedEventsFilter = {
  limit: number;
  cursor?: Cursor;
  category?: string;
  search?: string;
};

const escapeLike = (value: string) => value.replace(/[\\%_]/g, '\\$&');

const MIN_PRICE = `(SELECT MIN(t.price) FROM ticket_tiers t WHERE t.event_id = event.id)`;

export const findPublishedEvents = (
  events: Repository<Event>,
  { limit, cursor, category, search }: PublishedEventsFilter,
) => {
  const qb = events
    .createQueryBuilder('event')
    .addSelect(MIN_PRICE, 'min_price')
    .where('event.status = :status', { status: EventStatus.PUBLISHED })
    .andWhere('event.startsAt >= now()')
    .orderBy('event.startsAt', 'ASC')
    .addOrderBy('event.id', 'ASC')
    .limit(limit);

  if (cursor) {
    qb.andWhere('(event.startsAt, event.id) > (:startsAt, :id)', cursor);
  }

  if (category) {
    qb.andWhere('event.category = :category', { category });
  }

  if (search) {
    qb.andWhere(
      `(unaccent(event.name) ILIKE unaccent(:q)
        OR unaccent(event.category) ILIKE unaccent(:q)
        OR unaccent(event.venue) ILIKE unaccent(:q)
        OR unaccent(event.city) ILIKE unaccent(:q))`,
      { q: `%${escapeLike(search)}%` },
    );
  }

  return qb.getRawAndEntities<{ min_price: string | null }>();
};
