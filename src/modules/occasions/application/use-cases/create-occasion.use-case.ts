import { randomUUID } from 'node:crypto';

import { Injectable } from '@nestjs/common';

import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';

import { Occasion } from '../../domain/occasion.entity';
import { OccasionRepository } from '../../domain/occasion.repository';
import { type CreateOccasionDto } from '../dto/create-occasion.dto';

@Injectable()
export class CreateOccasionUseCase {
  constructor(
    private readonly repo: OccasionRepository,
    @InjectPinoLogger(CreateOccasionUseCase.name)
    private readonly logger: PinoLogger,
  ) {}

  async execute(userId: string, dto: CreateOccasionDto): Promise<Occasion> {
    Occasion.assertDatesAreOrdered(dto.startDate ?? null, dto.endDate ?? null);

    const now = new Date();
    const occasion = new Occasion(
      randomUUID(),
      userId,
      dto.name,
      dto.notes ?? null,
      dto.currency,
      dto.startDate ?? null,
      dto.endDate ?? null,
      now,
      now,
    );

    const saved = await this.repo.save(occasion);

    this.logger.info(
      {
        event: 'occasion.created',
        occasionId: saved.id,
        userId,
        currency: saved.currency,
      },
      'occasion.created',
    );

    return saved;
  }
}
