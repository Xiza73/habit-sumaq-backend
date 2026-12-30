import { Injectable } from '@nestjs/common';

import { DomainException } from '@common/exceptions/domain.exception';

import { type Occasion } from '../../domain/occasion.entity';
import { OccasionRepository } from '../../domain/occasion.repository';
import { type UpdateOccasionDto } from '../dto/update-occasion.dto';
import { loadOwnedOccasion } from '../services/occasion-access';

@Injectable()
export class UpdateOccasionUseCase {
  constructor(private readonly repo: OccasionRepository) {}

  async execute(id: string, userId: string, dto: UpdateOccasionDto): Promise<Occasion> {
    const occasion = await loadOwnedOccasion(this.repo, id, userId);

    // Rejected even when it matches the stored value. A client that keeps
    // sending the same currency is a client that believes it can change it,
    // and the day it sends a different one the failure should not be the first
    // time it finds out.
    if (dto.currency !== undefined) {
      throw new DomainException(
        'OCCASION_CURRENCY_IMMUTABLE',
        'La moneda de una ocasión no se puede cambiar',
      );
    }

    occasion.update({
      name: dto.name,
      notes: dto.notes,
      startDate: dto.startDate,
      endDate: dto.endDate,
    });

    return this.repo.save(occasion);
  }
}
