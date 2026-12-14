import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { Event, EventStatus } from '../core/entities/event.entity';
import {
  EventDetailDto,
  EventPageDto,
  EventSummaryDto,
  ListEventsQueryDto,
} from './dto/events.dto';
import { Cursor, findPublishedEvents } from './events.queries';

type Plain<T> = { [K in keyof T]: T[K] };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const encodeCursor = (cursor: Cursor) =>
  Buffer.from(JSON.stringify(cursor)).toString('base64url');

export function decodeCursor(raw: string): Cursor {
  try {
    const parsed = JSON.parse(
      Buffer.from(raw, 'base64url').toString(),
    ) as Cursor;

    if (
      typeof parsed.startsAt === 'string' &&
      !Number.isNaN(Date.parse(parsed.startsAt)) &&
      typeof parsed.id === 'string' &&
      UUID.test(parsed.id)
    ) {
      return parsed;
    }
  } catch {}

  throw new BadRequestException('Invalid cursor');
}

@Injectable()
export class EventsService {
  constructor(
    @InjectRepository(Event) private readonly events: Repository<Event>,
  ) {}

  async list(query: ListEventsQueryDto): Promise<EventPageDto> {
    const { entities, raw } = await findPublishedEvents(this.events, {
      limit: query.limit + 1,
      cursor: query.cursor ? decodeCursor(query.cursor) : undefined,
      category: query.category,
      search: query.q?.trim(),
    });

    const rows = entities.map((event, i) => ({
      event,
      minPrice: raw[i].min_price,
    }));

    const hasMore = rows.length > query.limit;
    const page = hasMore ? rows.slice(0, query.limit) : rows;
    const last = page.at(-1);

    return {
      items: page.map(({ event, minPrice }) => this.toSummary(event, minPrice)),
      nextCursor:
        hasMore && last
          ? encodeCursor({
              startsAt: last.event.startsAt.toISOString(),
              id: last.event.id,
            })
          : null,
    };
  }

  async findOne(id: string): Promise<EventDetailDto> {
    const event = await this.events.findOne({
      where: { id, status: EventStatus.PUBLISHED },
      relations: { ticketTiers: true },
      order: { ticketTiers: { price: 'ASC' } },
    });

    if (!event) {
      throw new NotFoundException('Event not found');
    }

    const tiers = event.ticketTiers.map(
      ({ id, name, price, totalQuantity, available }) => ({
        id,
        name,
        price,
        totalQuantity,
        available,
      }),
    );

    return {
      ...this.toSummary(event, tiers[0]?.price ?? null),
      description: event.description,
      tiers,
    };
  }

  private toSummary(
    event: Event,
    minPrice: string | null,
  ): Plain<EventSummaryDto> {
    return {
      id: event.id,
      name: event.name,
      category: event.category,
      startsAt: event.startsAt,
      venue: event.venue,
      city: event.city,
      imageUrl: event.imageUrl,
      minPrice,
    };
  }
}
