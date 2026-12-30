import { Injectable } from '@nestjs/common';

import { OccasionRepository } from '../../domain/occasion.repository';
import { loadOwnedOccasion } from '../services/occasion-access';

import { type OccasionWithTotals } from './list-occasions.use-case';

@Injectable()
export class GetOccasionUseCase {
  constructor(private readonly repo: OccasionRepository) {}

  async execute(id: string, userId: string): Promise<OccasionWithTotals> {
    const occasion = await loadOwnedOccasion(this.repo, id, userId);
    const [totals] = await this.repo.totalsFor([id]);
    return { occasion, totals };
  }
}
