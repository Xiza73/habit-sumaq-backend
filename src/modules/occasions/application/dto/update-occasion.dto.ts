import { ApiPropertyOptional } from '@nestjs/swagger';

import { IsEnum, IsOptional, IsString, Length, Matches } from 'class-validator';

import { Currency } from '@common/enums/currency.enum';

const ISO_DATE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

/**
 * PATCH /occasions/:id body. Everything optional.
 *
 * `currency` is declared here ON PURPOSE even though it cannot be changed. The
 * global pipe runs `forbidNonWhitelisted`, so leaving it out would reject the
 * request with "property currency should not exist" — technically a 400, but
 * useless to a client that naively PATCHes the whole object back. Declaring it
 * lets the use case answer `OCCASION_CURRENCY_IMMUTABLE` and say why.
 */
export class UpdateOccasionDto {
  @ApiPropertyOptional({ example: 'Cusco 2026', minLength: 1, maxLength: 120 })
  @IsOptional()
  @IsString()
  @Length(1, 120)
  name?: string;

  @ApiPropertyOptional({ maxLength: 500, nullable: true })
  @IsOptional()
  @IsString()
  @Length(0, 500)
  notes?: string | null;

  @ApiPropertyOptional({ example: '2026-12-20' })
  @IsOptional()
  @Matches(ISO_DATE, { message: 'startDate debe tener formato YYYY-MM-DD' })
  startDate?: string | null;

  @ApiPropertyOptional({ example: '2026-12-24' })
  @IsOptional()
  @Matches(ISO_DATE, { message: 'endDate debe tener formato YYYY-MM-DD' })
  endDate?: string | null;

  @ApiPropertyOptional({
    enum: Currency,
    description: 'NO editable. Mandarla devuelve 400 `OCCS_007`.',
  })
  @IsOptional()
  @IsEnum(Currency)
  currency?: Currency;
}
