import { ApiPropertyOptional } from '@nestjs/swagger';

import { IsIn, IsOptional } from 'class-validator';

export type OccasionStatusFilter = 'open' | 'settled' | 'all';

export class GetOccasionsQueryDto {
  @ApiPropertyOptional({
    enum: ['open', 'settled', 'all'],
    default: 'all',
    description:
      'Filtra por el estado DERIVADO. `open` incluye las vacías (`EMPTY`): una ocasión recién ' +
      'creada está abierta, no liquidada.',
  })
  @IsOptional()
  @IsIn(['open', 'settled', 'all'])
  status?: OccasionStatusFilter;
}
