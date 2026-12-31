import { ApiProperty } from '@nestjs/swagger';

import { Currency } from '@common/enums/currency.enum';

import { OccasionStatus } from '../../domain/enums/occasion-status.enum';
import { type Occasion } from '../../domain/occasion.entity';
import { type OccasionTotals } from '../../domain/occasion.repository';

/**
 * Derives the status from the totals. Lives here, beside the DTO that exposes
 * it, because nothing else in the module needs it — the whole point of a
 * derived state is that it is computed at the edge and never stored.
 */
export function deriveOccasionStatus(totals: OccasionTotals): OccasionStatus {
  if (totals.expenseCount === 0) return OccasionStatus.EMPTY;
  return totals.debtCount > totals.settledDebtCount ? OccasionStatus.OPEN : OccasionStatus.SETTLED;
}

export class OccasionResponseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ format: 'uuid' })
  userId: string;

  @ApiProperty({ example: 'Cusco 2026' })
  name: string;

  @ApiProperty({ example: 'Cuatro días', nullable: true })
  notes: string | null;

  @ApiProperty({ enum: Currency })
  currency: Currency;

  @ApiProperty({ example: '2026-12-20', nullable: true, description: 'Fecha calendario.' })
  startDate: string | null;

  @ApiProperty({ example: '2026-12-24', nullable: true, description: 'Fecha calendario.' })
  endDate: string | null;

  @ApiProperty({
    enum: OccasionStatus,
    description: 'DERIVADO de las deudas generadas, nunca almacenado.',
  })
  status: OccasionStatus;

  @ApiProperty({ example: 7 })
  expenseCount: number;

  @ApiProperty({ example: 560.0, description: 'Suma de los gastos de la ocasión.' })
  totalAmount: number;

  @ApiProperty({ example: 140.0, description: 'Lo que te tocó a ti.' })
  myShare: number;

  @ApiProperty({ example: 7, description: 'Deudas que la ocasión generó.' })
  debtCount: number;

  @ApiProperty({ example: 4 })
  settledDebtCount: number;

  @ApiProperty({
    example: 240.0,
    description:
      'Suma de `remainingAmount` de las deudas generadas — NO del total, que incluye lo que ' +
      'pagaste tú y nunca le debiste a nadie.',
  })
  pendingAmount: number;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt: Date;

  @ApiProperty({ type: String, format: 'date-time' })
  updatedAt: Date;

  static fromDomain(occasion: Occasion, totals: OccasionTotals): OccasionResponseDto {
    const dto = new OccasionResponseDto();
    dto.id = occasion.id;
    dto.userId = occasion.userId;
    dto.name = occasion.name;
    dto.notes = occasion.notes;
    dto.currency = occasion.currency;
    dto.startDate = occasion.startDate;
    dto.endDate = occasion.endDate;
    dto.status = deriveOccasionStatus(totals);
    dto.expenseCount = totals.expenseCount;
    dto.totalAmount = totals.totalAmount;
    dto.myShare = totals.myShare;
    dto.debtCount = totals.debtCount;
    dto.settledDebtCount = totals.settledDebtCount;
    dto.pendingAmount = totals.pendingAmount;
    dto.createdAt = occasion.createdAt;
    dto.updatedAt = occasion.updatedAt;
    return dto;
  }
}
