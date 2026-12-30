import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

import { IsEnum, IsOptional, IsString, Length, Matches } from 'class-validator';

import { Currency } from '@common/enums/currency.enum';

/** `YYYY-MM-DD`. Rejects `2026-13-45` shapes, not real calendar validity. */
const ISO_DATE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

export class CreateOccasionDto {
  @ApiProperty({ example: 'Cusco 2026', minLength: 1, maxLength: 120 })
  @IsString()
  @Length(1, 120)
  name: string;

  @ApiProperty({
    enum: Currency,
    description:
      'Moneda de la ocasión. INMUTABLE después de crearla: las deudas se agrupan por ' +
      '`(reference, currency)`, así que dos monedas en una ocasión partirían a la misma ' +
      'persona en dos grupos y harían que el total sumara peras con manzanas.',
  })
  @IsEnum(Currency)
  currency: Currency;

  @ApiPropertyOptional({ example: 'Cuatro días', maxLength: 500, nullable: true })
  @IsOptional()
  @IsString()
  @Length(0, 500)
  notes?: string | null;

  @ApiPropertyOptional({ example: '2026-12-20', description: 'Fecha calendario `YYYY-MM-DD`.' })
  @IsOptional()
  @Matches(ISO_DATE, { message: 'startDate debe tener formato YYYY-MM-DD' })
  startDate?: string | null;

  @ApiPropertyOptional({ example: '2026-12-24', description: 'Fecha calendario `YYYY-MM-DD`.' })
  @IsOptional()
  @Matches(ISO_DATE, { message: 'endDate debe tener formato YYYY-MM-DD' })
  endDate?: string | null;
}
