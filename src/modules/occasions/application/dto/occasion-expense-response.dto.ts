import { ApiProperty } from '@nestjs/swagger';

import { type OccasionExpense } from '../../domain/occasion-expense.entity';

/**
 * What the generated debt looks like from the occasion's side, keyed by the
 * share that produced it. `null` for a share that generated none.
 */
export interface ShareDebtMirror {
  debtLoanId: string;
  remainingAmount: number;
}

export class OccasionShareResponseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ example: 'Ana' })
  reference: string;

  @ApiProperty({ example: 140.0 })
  amount: number;

  @ApiProperty({ example: false })
  isMe: boolean;

  @ApiProperty({
    format: 'uuid',
    nullable: true,
    description:
      'Deuda generada por esta parte. `null` cuando no generó ninguna: la tuya, o la de un ' +
      'tercero en un gasto que pagó otro.',
  })
  debtLoanId: string | null;

  @ApiProperty({
    example: 140.0,
    nullable: true,
    description:
      'Espeja `remainingAmount` de la deuda. Es lo que permite mostrar el avance sin una ' +
      'segunda llamada.',
  })
  remainingAmount: number | null;
}

export class OccasionExpenseResponseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ format: 'uuid' })
  occasionId: string;

  @ApiProperty({ example: 'Cena del viernes' })
  description: string;

  @ApiProperty({ example: 560.0 })
  amount: number;

  @ApiProperty({ example: '2026-12-20', description: 'Fecha calendario.' })
  date: string;

  @ApiProperty({ format: 'uuid', nullable: true })
  categoryId: string | null;

  @ApiProperty({
    example: null,
    nullable: true,
    description: 'Quién puso la plata. `null` = pagaste tú.',
  })
  paidBy: string | null;

  @ApiProperty({ type: [OccasionShareResponseDto] })
  shares: OccasionShareResponseDto[];

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt: Date;

  @ApiProperty({ type: String, format: 'date-time' })
  updatedAt: Date;

  static fromDomain(
    expense: OccasionExpense,
    /** Generated debts by share id. A share with no entry generated none. */
    debtsByShareId: ReadonlyMap<string, ShareDebtMirror>,
  ): OccasionExpenseResponseDto {
    const dto = new OccasionExpenseResponseDto();
    dto.id = expense.id;
    dto.occasionId = expense.occasionId;
    dto.description = expense.description;
    dto.amount = expense.amount;
    dto.date = expense.date;
    dto.categoryId = expense.categoryId;
    dto.paidBy = expense.paidBy;
    dto.createdAt = expense.createdAt;
    dto.updatedAt = expense.updatedAt;
    dto.shares = expense.shares.map((share) => {
      const mirror = debtsByShareId.get(share.id) ?? null;
      const shareDto = new OccasionShareResponseDto();
      shareDto.id = share.id;
      shareDto.reference = share.reference;
      shareDto.amount = share.amount;
      shareDto.isMe = share.isMe;
      shareDto.debtLoanId = mirror?.debtLoanId ?? null;
      shareDto.remainingAmount = mirror?.remainingAmount ?? null;
      return shareDto;
    });
    return dto;
  }
}
