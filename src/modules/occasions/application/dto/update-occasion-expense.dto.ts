import { ApiPropertyOptional } from '@nestjs/swagger';

import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  IsUUID,
  Length,
  Matches,
  ValidateNested,
} from 'class-validator';

import { OccasionShareDto } from './create-occasion-expense.dto';

const ISO_DATE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

/**
 * PATCH body. Everything optional.
 *
 * Touching `amount`, `shares` or `paidBy` REGENERATES the debts this expense
 * produced — the old share rows are replaced and the cascade takes their debts
 * with them. `description`, `date` and `categoryId` cannot change who owes
 * what, so they leave the debts alone.
 *
 * `amount` and `shares` are coupled, but no special rule enforces it: the use
 * case re-runs `sum(shares) == amount` over the merged result, so sending one
 * without the other simply fails that check with `OCCS_003` and a message that
 * says what is wrong. One invariant, checked in one place.
 */
export class UpdateOccasionExpenseDto {
  @ApiPropertyOptional({ example: 'Cena del viernes', minLength: 1, maxLength: 200 })
  @IsOptional()
  @IsString()
  @Length(1, 200)
  description?: string;

  @ApiPropertyOptional({ example: 560.0 })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  amount?: number;

  @ApiPropertyOptional({ example: '2026-12-20' })
  @IsOptional()
  @Matches(ISO_DATE, { message: 'date debe tener formato YYYY-MM-DD' })
  date?: string;

  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  @IsOptional()
  @IsUUID()
  categoryId?: string | null;

  @ApiPropertyOptional({ example: 'Ana', maxLength: 100, nullable: true })
  @IsOptional()
  @IsString()
  @Length(1, 100)
  paidBy?: string | null;

  @ApiPropertyOptional({ type: [OccasionShareDto], minItems: 1 })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => OccasionShareDto)
  shares?: OccasionShareDto[];
}
