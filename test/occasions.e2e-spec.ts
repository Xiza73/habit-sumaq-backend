/* eslint-disable @typescript-eslint/no-unsafe-member-access */
/* eslint-disable @typescript-eslint/no-unsafe-argument */
import { type INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { Test } from '@nestjs/testing';

import cookieParser from 'cookie-parser';
import request from 'supertest';
import { DataSource, type EntityManager } from 'typeorm';

import { Currency } from '../src/common/enums/currency.enum';
import { AllExceptionsFilter } from '../src/common/filters/all-exceptions.filter';
import { JwtAuthGuard } from '../src/common/guards/jwt-auth.guard';
import { ResponseTransformInterceptor } from '../src/common/interceptors/response-transform.interceptor';
import { JwtAccessStrategy } from '../src/modules/auth/infrastructure/strategies/jwt-access.strategy';
import { DebtLoanSettlementComposer } from '../src/modules/debts-loans/application/services/debt-loan-settlement-composer';
import { buildDebtLoan } from '../src/modules/debts-loans/domain/__tests__/debt-loan.factory';
import { DebtLoanRepository } from '../src/modules/debts-loans/domain/debt-loan.repository';
import { DebtLoanPaymentRepository } from '../src/modules/debts-loans/domain/debt-loan-payment.repository';
import { OccasionDebtGenerator } from '../src/modules/occasions/application/services/occasion-debt-generator';
import { CreateOccasionUseCase } from '../src/modules/occasions/application/use-cases/create-occasion.use-case';
import { CreateOccasionExpenseUseCase } from '../src/modules/occasions/application/use-cases/create-occasion-expense.use-case';
import { DeleteOccasionUseCase } from '../src/modules/occasions/application/use-cases/delete-occasion.use-case';
import { DeleteOccasionExpenseUseCase } from '../src/modules/occasions/application/use-cases/delete-occasion-expense.use-case';
import { GetOccasionUseCase } from '../src/modules/occasions/application/use-cases/get-occasion.use-case';
import { ListOccasionExpensesUseCase } from '../src/modules/occasions/application/use-cases/list-occasion-expenses.use-case';
import { ListOccasionsUseCase } from '../src/modules/occasions/application/use-cases/list-occasions.use-case';
import { UpdateOccasionUseCase } from '../src/modules/occasions/application/use-cases/update-occasion.use-case';
import { UpdateOccasionExpenseUseCase } from '../src/modules/occasions/application/use-cases/update-occasion-expense.use-case';
import {
  buildExpense,
  buildOccasion,
  buildShare,
  buildTotals,
} from '../src/modules/occasions/domain/__tests__/occasion.factory';
import { OccasionRepository } from '../src/modules/occasions/domain/occasion.repository';
import { OccasionExpenseRepository } from '../src/modules/occasions/domain/occasion-expense.repository';
import { OccasionsController } from '../src/modules/occasions/presentation/occasions.controller';

import { buildPinoLoggerProviders } from './helpers/pino-logger-providers';

const TEST_JWT_SECRET = 'e2e-occasions-jwt-secret-min-32-chars';
const USER_ID = '00000000-0000-4000-8000-000000000001';
const OCCASION_ID = '00000000-0000-4000-9000-000000000050';
const EXPENSE_ID = '00000000-0000-4000-9000-000000000051';

describe('OccasionsController (e2e)', () => {
  let app: INestApplication;
  let token: string;

  const mockRepo: jest.Mocked<OccasionRepository> = {
    findByUserId: jest.fn().mockResolvedValue([]),
    findById: jest.fn().mockResolvedValue(null),
    totalsFor: jest.fn().mockResolvedValue([]),
    save: jest.fn().mockImplementation((o) => Promise.resolve(o)),
    softDeleteById: jest.fn(),
  } as unknown as jest.Mocked<OccasionRepository>;

  const mockExpenseRepo: jest.Mocked<OccasionExpenseRepository> = {
    findByOccasionId: jest.fn().mockResolvedValue([]),
    findById: jest.fn().mockResolvedValue(null),
    save: jest.fn().mockImplementation((e) => Promise.resolve(e)),
    saveWithShares: jest.fn().mockImplementation((e) => Promise.resolve(e)),
    softDeleteById: jest.fn(),
  } as unknown as jest.Mocked<OccasionExpenseRepository>;

  const mockDebtLoanRepo = {
    findBySourceOccasionShareIds: jest.fn().mockResolvedValue([]),
    softDelete: jest.fn(),
  } as unknown as jest.Mocked<DebtLoanRepository>;

  const mockPaymentRepo = {
    existsForDebtLoanIds: jest.fn().mockResolvedValue(false),
  } as unknown as jest.Mocked<DebtLoanPaymentRepository>;

  const mockComposer = {
    createLinked: jest.fn().mockResolvedValue(buildDebtLoan()),
  } as unknown as jest.Mocked<DebtLoanSettlementComposer>;

  const fakeManager = { tx: true } as unknown as EntityManager;
  const mockDataSource = {
    transaction: jest
      .fn()
      .mockImplementation(<T>(cb: (m: EntityManager) => Promise<T>) => cb(fakeManager)),
  } as unknown as DataSource;

  const mockConfigService = {
    get: jest.fn((key: string) => (key === 'jwt.accessSecret' ? TEST_JWT_SECRET : undefined)),
    getOrThrow: jest.fn((key: string) => {
      if (key === 'jwt.accessSecret') return TEST_JWT_SECRET;
      throw new Error(`Config key not found in test: ${key}`);
    }),
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [PassportModule, JwtModule.register({})],
      controllers: [OccasionsController],
      providers: [
        ListOccasionsUseCase,
        GetOccasionUseCase,
        CreateOccasionUseCase,
        UpdateOccasionUseCase,
        DeleteOccasionUseCase,
        ListOccasionExpensesUseCase,
        CreateOccasionExpenseUseCase,
        UpdateOccasionExpenseUseCase,
        DeleteOccasionExpenseUseCase,
        OccasionDebtGenerator,
        { provide: OccasionRepository, useValue: mockRepo },
        { provide: OccasionExpenseRepository, useValue: mockExpenseRepo },
        { provide: DebtLoanRepository, useValue: mockDebtLoanRepo },
        { provide: DebtLoanPaymentRepository, useValue: mockPaymentRepo },
        { provide: DebtLoanSettlementComposer, useValue: mockComposer },
        { provide: DataSource, useValue: mockDataSource },
        JwtAccessStrategy,
        { provide: ConfigService, useValue: mockConfigService },
        { provide: APP_GUARD, useClass: JwtAuthGuard },
        { provide: APP_FILTER, useClass: AllExceptionsFilter },
        { provide: APP_INTERCEPTOR, useClass: ResponseTransformInterceptor },
        ...buildPinoLoggerProviders([
          AllExceptionsFilter.name,
          CreateOccasionUseCase.name,
          DeleteOccasionUseCase.name,
          CreateOccasionExpenseUseCase.name,
          UpdateOccasionExpenseUseCase.name,
          DeleteOccasionExpenseUseCase.name,
        ]),
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    app.use(cookieParser());
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    await app.init();

    const jwtService = moduleRef.get(JwtService);
    token = jwtService.sign(
      { sub: USER_ID, email: 'user@test.com' },
      { secret: TEST_JWT_SECRET, expiresIn: '15m' },
    );
  });

  afterAll(() => app.close());

  beforeEach(() => {
    jest.clearAllMocks();
    mockRepo.save.mockImplementation((o) => Promise.resolve(o));
    mockRepo.findById.mockResolvedValue(buildOccasion({ id: OCCASION_ID, userId: USER_ID }));
    mockRepo.totalsFor.mockResolvedValue([buildTotals({ occasionId: OCCASION_ID })]);
    mockExpenseRepo.saveWithShares.mockImplementation((e) => Promise.resolve(e));
    mockExpenseRepo.save.mockImplementation((e) => Promise.resolve(e));
    mockDebtLoanRepo.findBySourceOccasionShareIds.mockResolvedValue([]);
    mockPaymentRepo.existsForDebtLoanIds.mockResolvedValue(false);
  });

  const auth = () => ({ Authorization: `Bearer ${token}` });

  describe('authentication', () => {
    it.each([
      ['GET', '/api/v1/occasions'],
      ['POST', '/api/v1/occasions'],
      ['GET', `/api/v1/occasions/${OCCASION_ID}/expenses`],
    ])('%s %s returns 401 without a token', async (method, path) => {
      await request(app.getHttpServer())[method.toLowerCase() as 'get' | 'post'](path).expect(401);
    });
  });

  describe('GET /occasions', () => {
    it('returns the occasion with its totals and a derived status', async () => {
      mockRepo.findByUserId.mockResolvedValueOnce([
        buildOccasion({ id: OCCASION_ID, userId: USER_ID, name: 'Cusco 2026' }),
      ]);
      mockRepo.totalsFor.mockResolvedValueOnce([
        buildTotals({
          occasionId: OCCASION_ID,
          expenseCount: 2,
          totalAmount: 560,
          myShare: 140,
          debtCount: 3,
          settledDebtCount: 1,
          pendingAmount: 240,
        }),
      ]);

      await request(app.getHttpServer())
        .get('/api/v1/occasions')
        .set(auth())
        .expect(200)
        .expect(({ body }) => {
          expect(body.data).toHaveLength(1);
          expect(body.data[0]).toMatchObject({
            id: OCCASION_ID,
            name: 'Cusco 2026',
            currency: Currency.PEN,
            status: 'OPEN',
            expenseCount: 2,
            totalAmount: 560,
            myShare: 140,
            pendingAmount: 240,
            // A calendar date, serialized as `YYYY-MM-DD`, never as an instant.
            startDate: '2026-12-20',
          });
        });
    });

    it('rejects an unknown status filter', async () => {
      await request(app.getHttpServer())
        .get('/api/v1/occasions?status=whatever')
        .set(auth())
        .expect(400);
    });
  });

  describe('POST /occasions', () => {
    it('creates one and answers with zero totals', async () => {
      await request(app.getHttpServer())
        .post('/api/v1/occasions')
        .set(auth())
        .send({ name: 'Cusco 2026', currency: 'PEN' })
        .expect(201)
        .expect(({ body }) => {
          expect(body.data).toMatchObject({
            name: 'Cusco 2026',
            currency: 'PEN',
            status: 'EMPTY',
            expenseCount: 0,
            pendingAmount: 0,
          });
        });
    });

    it.each([
      ['a missing name', { currency: 'PEN' }],
      ['an unknown currency', { name: 'Cusco', currency: 'XYZ' }],
      ['a malformed date', { name: 'Cusco', currency: 'PEN', startDate: '20-12-2026' }],
      ['an unexpected property', { name: 'Cusco', currency: 'PEN', hacked: true }],
    ])('rejects %s with 400', async (_label, body) => {
      await request(app.getHttpServer())
        .post('/api/v1/occasions')
        .set(auth())
        .send(body)
        .expect(400);
    });

    it('maps OCCS_011 to 400 when the end date precedes the start', async () => {
      await request(app.getHttpServer())
        .post('/api/v1/occasions')
        .set(auth())
        .send({
          name: 'Cusco',
          currency: 'PEN',
          startDate: '2026-12-24',
          endDate: '2026-12-20',
        })
        .expect(400)
        .expect(({ body }) => expect(body.error.code).toBe('OCCS_011'));
    });
  });

  describe('PATCH /occasions/:id', () => {
    it('maps OCCS_007 to 400 when the body carries a currency', async () => {
      // Declared in the DTO on purpose: `forbidNonWhitelisted` would otherwise
      // answer "property currency should not exist", which tells the client
      // nothing about WHY.
      await request(app.getHttpServer())
        .patch(`/api/v1/occasions/${OCCASION_ID}`)
        .set(auth())
        .send({ currency: 'USD' })
        .expect(400)
        .expect(({ body }) => expect(body.error.code).toBe('OCCS_007'));
    });

    it('maps OCCS_001 to 404 for an occasion owned by someone else', async () => {
      mockRepo.findById.mockResolvedValue(buildOccasion({ id: OCCASION_ID, userId: 'other-user' }));

      await request(app.getHttpServer())
        .patch(`/api/v1/occasions/${OCCASION_ID}`)
        .set(auth())
        .send({ name: 'Hack' })
        .expect(404)
        .expect(({ body }) => expect(body.error.code).toBe('OCCS_001'));
    });
  });

  describe('DELETE /occasions/:id', () => {
    it('answers 204 on a clean cascade', async () => {
      await request(app.getHttpServer())
        .delete(`/api/v1/occasions/${OCCASION_ID}`)
        .set(auth())
        .expect(204);
    });

    it('maps OCCS_008 to 409 when a generated debt has payments', async () => {
      mockExpenseRepo.findByOccasionId.mockResolvedValueOnce([
        buildExpense({ id: EXPENSE_ID, shares: [buildShare({ id: 'share-ana' })] }),
      ]);
      mockDebtLoanRepo.findBySourceOccasionShareIds.mockResolvedValueOnce([
        buildDebtLoan({ id: 'debt-ana', sourceOccasionShareId: 'share-ana' }),
      ]);
      mockPaymentRepo.existsForDebtLoanIds.mockResolvedValueOnce(true);

      await request(app.getHttpServer())
        .delete(`/api/v1/occasions/${OCCASION_ID}`)
        .set(auth())
        .expect(409)
        .expect(({ body }) => expect(body.error.code).toBe('OCCS_008'));
    });
  });

  describe('GET /occasions/:id/expenses', () => {
    it('mirrors the generated debt onto the share that produced it', async () => {
      mockExpenseRepo.findByOccasionId.mockResolvedValueOnce([
        buildExpense({
          id: EXPENSE_ID,
          occasionId: OCCASION_ID,
          amount: 200,
          shares: [
            buildShare({ id: 'share-me', reference: 'Mateo', amount: 100, isMe: true }),
            buildShare({ id: 'share-ana', reference: 'Ana', amount: 100 }),
          ],
        }),
      ]);
      mockDebtLoanRepo.findBySourceOccasionShareIds.mockResolvedValueOnce([
        buildDebtLoan({
          id: 'debt-ana',
          sourceOccasionShareId: 'share-ana',
          amount: 100,
          remainingAmount: 60,
        }),
      ]);

      await request(app.getHttpServer())
        .get(`/api/v1/occasions/${OCCASION_ID}/expenses`)
        .set(auth())
        .expect(200)
        .expect(({ body }) => {
          // Typed rather than destructured off an `any` body: the share array IS
          // the contract under test here, so it is worth naming.
          const [expense] = body.data as Array<{
            date: string;
            shares: unknown[];
          }>;
          expect(expense.date).toBe('2026-12-20');
          expect(expense.shares).toEqual([
            {
              id: 'share-me',
              reference: 'Mateo',
              amount: 100,
              isMe: true,
              debtLoanId: null,
              remainingAmount: null,
            },
            {
              id: 'share-ana',
              reference: 'Ana',
              amount: 100,
              isMe: false,
              debtLoanId: 'debt-ana',
              remainingAmount: 60,
            },
          ]);
        });
    });
  });

  describe('POST /occasions/:id/expenses', () => {
    const validBody = {
      description: 'Cena del viernes',
      amount: 200,
      date: '2026-12-20',
      shares: [
        { reference: 'Mateo', amount: 100, isMe: true },
        { reference: 'Ana', amount: 100 },
      ],
    };

    it('creates the expense and generates the debts', async () => {
      await request(app.getHttpServer())
        .post(`/api/v1/occasions/${OCCASION_ID}/expenses`)
        .set(auth())
        .send(validBody)
        .expect(201)
        .expect(({ body }) => {
          expect(body.data).toMatchObject({ description: 'Cena del viernes', amount: 200 });
          expect(body.data.shares).toHaveLength(2);
        });

      // One LOAN for Ana; the user's own share owes nobody.
      expect(mockComposer.createLinked).toHaveBeenCalledTimes(1);
      expect(mockComposer.createLinked).toHaveBeenCalledWith(
        fakeManager,
        expect.objectContaining({ reference: 'Ana', type: 'LOAN', amount: 100 }),
      );
    });

    it.each([
      [
        'OCCS_003',
        400,
        { ...validBody, shares: [{ reference: 'Ana', amount: 50 }] },
        'shares that do not add up',
      ],
      [
        'OCCS_005',
        400,
        {
          ...validBody,
          shares: [
            { reference: 'Mateo', amount: 100, isMe: true },
            { reference: 'Luis', amount: 100, isMe: true },
          ],
        },
        'two own shares',
      ],
      ['OCCS_009', 400, { ...validBody, paidBy: 'Mateo' }, 'the payer being the user'],
      [
        'OCCS_010',
        400,
        {
          ...validBody,
          shares: [
            { reference: 'Ana', amount: 100 },
            { reference: 'ANA', amount: 100 },
          ],
        },
        'duplicate participants',
      ],
    ])('maps %s to %s — %s', async (code, status, body, _label) => {
      await request(app.getHttpServer())
        .post(`/api/v1/occasions/${OCCASION_ID}/expenses`)
        .set(auth())
        .send(body)
        .expect(status)
        .expect(({ body: res }) => expect(res.error.code).toBe(code));
    });

    it('rejects an empty share list at the DTO layer', async () => {
      await request(app.getHttpServer())
        .post(`/api/v1/occasions/${OCCASION_ID}/expenses`)
        .set(auth())
        .send({ ...validBody, shares: [] })
        .expect(400);
    });

    it('creates a DEBT toward the payer when someone else paid', async () => {
      await request(app.getHttpServer())
        .post(`/api/v1/occasions/${OCCASION_ID}/expenses`)
        .set(auth())
        .send({ ...validBody, paidBy: 'Ana' })
        .expect(201);

      expect(mockComposer.createLinked).toHaveBeenCalledTimes(1);
      expect(mockComposer.createLinked).toHaveBeenCalledWith(
        fakeManager,
        expect.objectContaining({ reference: 'Ana', type: 'DEBT', amount: 100 }),
      );
    });
  });

  describe('PATCH /occasions/:id/expenses/:expenseId', () => {
    beforeEach(() => {
      mockExpenseRepo.findById.mockResolvedValue(
        buildExpense({
          id: EXPENSE_ID,
          userId: USER_ID,
          occasionId: OCCASION_ID,
          amount: 200,
          shares: [
            buildShare({ id: 'share-me', reference: 'Mateo', amount: 100, isMe: true }),
            buildShare({ id: 'share-ana', reference: 'Ana', amount: 100 }),
          ],
        }),
      );
    });

    it('maps OCCS_006 to 404 when the expense belongs to another occasion', async () => {
      mockExpenseRepo.findById.mockResolvedValue(
        buildExpense({ id: EXPENSE_ID, userId: USER_ID, occasionId: 'another-occasion' }),
      );

      await request(app.getHttpServer())
        .patch(`/api/v1/occasions/${OCCASION_ID}/expenses/${EXPENSE_ID}`)
        .set(auth())
        .send({ description: 'Otra cosa' })
        .expect(404)
        .expect(({ body }) => expect(body.error.code).toBe('OCCS_006'));
    });

    it('does not touch the debts for a description-only edit', async () => {
      await request(app.getHttpServer())
        .patch(`/api/v1/occasions/${OCCASION_ID}/expenses/${EXPENSE_ID}`)
        .set(auth())
        .send({ description: 'Cena del sábado' })
        .expect(200);

      expect(mockExpenseRepo.save).toHaveBeenCalled();
      expect(mockExpenseRepo.saveWithShares).not.toHaveBeenCalled();
      expect(mockComposer.createLinked).not.toHaveBeenCalled();
    });

    it('maps OCCS_008 to 409 when a debt to regenerate has payments', async () => {
      mockDebtLoanRepo.findBySourceOccasionShareIds.mockResolvedValueOnce([
        buildDebtLoan({ id: 'debt-ana', sourceOccasionShareId: 'share-ana' }),
      ]);
      mockPaymentRepo.existsForDebtLoanIds.mockResolvedValueOnce(true);

      await request(app.getHttpServer())
        .patch(`/api/v1/occasions/${OCCASION_ID}/expenses/${EXPENSE_ID}`)
        .set(auth())
        .send({ paidBy: 'Ana' })
        .expect(409)
        .expect(({ body }) => expect(body.error.code).toBe('OCCS_008'));
    });
  });

  describe('DELETE /occasions/:id/expenses/:expenseId', () => {
    it('answers 204 and closes the generated debts', async () => {
      mockExpenseRepo.findById.mockResolvedValue(
        buildExpense({
          id: EXPENSE_ID,
          userId: USER_ID,
          occasionId: OCCASION_ID,
          shares: [buildShare({ id: 'share-ana' })],
        }),
      );
      mockDebtLoanRepo.findBySourceOccasionShareIds.mockResolvedValueOnce([
        buildDebtLoan({ id: 'debt-ana', sourceOccasionShareId: 'share-ana' }),
      ]);

      await request(app.getHttpServer())
        .delete(`/api/v1/occasions/${OCCASION_ID}/expenses/${EXPENSE_ID}`)
        .set(auth())
        .expect(204);

      expect(mockDebtLoanRepo.softDelete).toHaveBeenCalledWith('debt-ana', fakeManager);
    });
  });
});
