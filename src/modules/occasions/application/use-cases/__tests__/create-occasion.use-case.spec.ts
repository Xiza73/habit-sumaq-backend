import { type PinoLogger } from 'nestjs-pino';

import { buildMockPinoLogger } from '@common/__tests__/pino-logger.mock';
import { Currency } from '@common/enums/currency.enum';

import {
  buildOccasionRepoMock,
  type OccasionRepoMock,
} from '../../../domain/__tests__/occasion.mocks';
import { type CreateOccasionDto } from '../../dto/create-occasion.dto';
import { CreateOccasionUseCase } from '../create-occasion.use-case';

describe('CreateOccasionUseCase', () => {
  let repo: OccasionRepoMock;
  let logger: ReturnType<typeof buildMockPinoLogger>;
  let useCase: CreateOccasionUseCase;

  const USER = 'user-1';
  const dto = (over: Partial<CreateOccasionDto> = {}): CreateOccasionDto => ({
    name: 'Cusco 2026',
    currency: Currency.PEN,
    ...over,
  });

  beforeEach(() => {
    repo = buildOccasionRepoMock();
    logger = buildMockPinoLogger();
    useCase = new CreateOccasionUseCase(repo, logger as unknown as PinoLogger);
  });

  it('persists the occasion with the given currency', async () => {
    const created = await useCase.execute(USER, dto({ currency: Currency.USD }));

    expect(created.currency).toBe(Currency.USD);
    expect(created.userId).toBe(USER);
    expect(repo.save).toHaveBeenCalledTimes(1);
  });

  it('defaults the optional fields to null rather than undefined', async () => {
    // `undefined` would reach the ORM as "do not set this column", which is the
    // same as null on insert but not on a later save — null is the honest value.
    const created = await useCase.execute(USER, dto());

    expect(created.notes).toBeNull();
    expect(created.startDate).toBeNull();
    expect(created.endDate).toBeNull();
  });

  it('keeps the dates as YYYY-MM-DD strings, never parsing them into a Date', async () => {
    // Parsed into a `Date`, a postgres `date` lands on local midnight and the
    // day shifts whenever server and user disagree on timezone.
    const created = await useCase.execute(
      USER,
      dto({ startDate: '2026-12-20', endDate: '2026-12-24' }),
    );

    expect(created.startDate).toBe('2026-12-20');
    expect(created.endDate).toBe('2026-12-24');
  });

  it('rejects an end date before the start date, before writing anything', async () => {
    await expect(
      useCase.execute(USER, dto({ startDate: '2026-12-24', endDate: '2026-12-20' })),
    ).rejects.toMatchObject({ code: 'OCCASION_DATES_OUT_OF_ORDER', errorCode: 'OCCS_011' });

    expect(repo.save).not.toHaveBeenCalled();
  });

  it('logs the creation', async () => {
    const created = await useCase.execute(USER, dto());

    expect(logger.info).toHaveBeenCalledWith(
      expect.objectContaining({ event: 'occasion.created', occasionId: created.id, userId: USER }),
      'occasion.created',
    );
  });
});
