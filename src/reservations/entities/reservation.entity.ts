import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import { TicketTier } from '../../core/entities/ticket-tier.entity';
import { User } from '../../core/entities/user.entity';

export enum ReservationStatus {
  PENDING = 'pending',
  PAID = 'paid',
  EXPIRED = 'expired',
  CANCELLED = 'cancelled',
  REFUND_REQUIRED = 'refund_required',
}

@Entity('reservations')
@Index(['status', 'expiresAt'])
@Check('"quantity" >= 1 AND "quantity" <= 6')
@Unique('UQ_reservations_user_idempotency_key', ['userId', 'idempotencyKey'])
export class Reservation {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'ticket_tier_id' })
  ticketTierId: string;

  @ManyToOne(() => TicketTier)
  @JoinColumn({ name: 'ticket_tier_id' })
  ticketTier: TicketTier;

  @Column({ name: 'user_id' })
  userId: string;

  @ManyToOne(() => User)
  @JoinColumn({ name: 'user_id' })
  user: User;

  @Column({ type: 'int' })
  quantity: number;

  @Column({
    type: 'enum',
    enum: ReservationStatus,
    default: ReservationStatus.PENDING,
  })
  status: ReservationStatus;

  @Column({ name: 'idempotency_key' })
  idempotencyKey: string;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @Column({ name: 'expires_at', type: 'timestamptz', nullable: true })
  expiresAt: Date | null;

  @Column({ name: 'paid_at', type: 'timestamptz', nullable: true })
  paidAt: Date | null;

  @Column({ name: 'payment_id', type: 'varchar', nullable: true })
  paymentId: string | null;
}
