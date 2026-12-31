import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  IsUUID,
  Length,
  Matches,
  ValidateNested,
} from 'class-validator';

const ISO_DATE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

/**
 * One person's part of the expense.
 *
 * `reference` is used AS-IS as the `debts_loans.reference` of the generated
 * row — grouping for display happens at the SQL `unaccent` layer, same as any
 * manually created debt, so an occasion debt groups uniformly with the rest of
 * that person's debts.
 */
export class OccasionShareDto {
  @ApiProperty({ example: 'Ana', minLength: 1, maxLength: 100 })
  @IsString()
  @Length(1, 100)
  reference: string;

  @ApiProperty({
    example: 140.0,
    description:
      'Monto FIJO, nunca porcentaje. "Dividir en partes iguales" es una ayuda del cliente ' +
      'que reparte el total y deja cada parte editable; acá llegan números.',
  })
  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  amount: number;

  @ApiPropertyOptional({
    default: false,
    description: 'Tu propia parte. Como máximo una por gasto, y no genera deuda.',
  })
  @IsOptional()
  @IsBoolean()
  isMe?: boolean;
}

export class CreateOccasionExpenseDto {
  @ApiProperty({ example: 'Cena del viernes', minLength: 1, maxLength: 200 })
  @IsString()
  @Length(1, 200)
  description: string;

  @ApiProperty({ example: 560.0, description: 'Debe ser igual a `sum(shares[].amount)`.' })
  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  amount: number;

  @ApiProperty({ example: '2026-12-20', description: 'Fecha calendario `YYYY-MM-DD`.' })
  @Matches(ISO_DATE, { message: 'date debe tener formato YYYY-MM-DD' })
  date: string;

  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  @IsOptional()
  @IsUUID()
  categoryId?: string | null;

  @ApiPropertyOptional({
    example: 'Ana',
    maxLength: 100,
    nullable: true,
    description:
      'Quién puso la plata. `null` (u omitido) = pagaste tú, y cada participante que no seas ' +
      'tú genera un `LOAN` a tu favor. Con un nombre, tu parte genera un `DEBT` hacia esa ' +
      'persona y las partes de los demás no generan deuda.',
  })
  @IsOptional()
  @IsString()
  @Length(1, 100)
  paidBy?: string | null;

  @ApiProperty({ type: [OccasionShareDto], minItems: 1 })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => OccasionShareDto)
  shares: OccasionShareDto[];
}
