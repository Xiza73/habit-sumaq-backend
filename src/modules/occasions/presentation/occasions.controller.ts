import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';

import { CurrentUser } from '@common/decorators/current-user.decorator';
import { ApiResponse as ApiResponseDto } from '@common/dto/api-response.dto';

import { CreateOccasionDto } from '../application/dto/create-occasion.dto';
import { CreateOccasionExpenseDto } from '../application/dto/create-occasion-expense.dto';
import { GetOccasionsQueryDto } from '../application/dto/get-occasions-query.dto';
import { OccasionExpenseResponseDto } from '../application/dto/occasion-expense-response.dto';
import { OccasionResponseDto } from '../application/dto/occasion-response.dto';
import { UpdateOccasionDto } from '../application/dto/update-occasion.dto';
import { UpdateOccasionExpenseDto } from '../application/dto/update-occasion-expense.dto';
import { CreateOccasionUseCase } from '../application/use-cases/create-occasion.use-case';
import { CreateOccasionExpenseUseCase } from '../application/use-cases/create-occasion-expense.use-case';
import { DeleteOccasionUseCase } from '../application/use-cases/delete-occasion.use-case';
import { DeleteOccasionExpenseUseCase } from '../application/use-cases/delete-occasion-expense.use-case';
import { GetOccasionUseCase } from '../application/use-cases/get-occasion.use-case';
import { ListOccasionExpensesUseCase } from '../application/use-cases/list-occasion-expenses.use-case';
import { ListOccasionsUseCase } from '../application/use-cases/list-occasions.use-case';
import { UpdateOccasionUseCase } from '../application/use-cases/update-occasion.use-case';
import { UpdateOccasionExpenseUseCase } from '../application/use-cases/update-occasion-expense.use-case';

import type { JwtPayload } from '../../auth/application/dto/jwt-payload.dto';

@ApiTags('Occasions')
@ApiBearerAuth()
@Controller('occasions')
export class OccasionsController {
  constructor(
    private readonly listUseCase: ListOccasionsUseCase,
    private readonly getUseCase: GetOccasionUseCase,
    private readonly createUseCase: CreateOccasionUseCase,
    private readonly updateUseCase: UpdateOccasionUseCase,
    private readonly deleteUseCase: DeleteOccasionUseCase,
    private readonly listExpensesUseCase: ListOccasionExpensesUseCase,
    private readonly createExpenseUseCase: CreateOccasionExpenseUseCase,
    private readonly updateExpenseUseCase: UpdateOccasionExpenseUseCase,
    private readonly deleteExpenseUseCase: DeleteOccasionExpenseUseCase,
  ) {}

  @Get()
  @ApiOperation({
    summary: 'Lista las ocasiones del usuario con sus totales',
    description:
      'Orden: `startDate DESC NULLS LAST, createdAt DESC`. El `status` es DERIVADO de las ' +
      'deudas generadas, nunca almacenado — `open` incluye las vacías.',
  })
  @ApiResponse({ status: 200, type: [OccasionResponseDto] })
  async list(
    @CurrentUser() user: JwtPayload,
    @Query() query: GetOccasionsQueryDto,
  ): Promise<ApiResponseDto<OccasionResponseDto[]>> {
    const rows = await this.listUseCase.execute(user.sub, query.status ?? 'all');
    return ApiResponseDto.ok(
      rows.map(({ occasion, totals }) => OccasionResponseDto.fromDomain(occasion, totals)),
      'Listado obtenido',
    );
  }

  @Get(':id')
  @ApiOperation({ summary: 'Obtiene una ocasión por id' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: OccasionResponseDto })
  @ApiResponse({ status: 404, description: 'OCCS_001: ocasión no encontrada' })
  async getById(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<ApiResponseDto<OccasionResponseDto>> {
    const { occasion, totals } = await this.getUseCase.execute(id, user.sub);
    return ApiResponseDto.ok(OccasionResponseDto.fromDomain(occasion, totals), 'Obtenida');
  }

  @Post()
  @ApiOperation({
    summary: 'Crea una ocasión',
    description: 'La `currency` queda fijada acá y no se puede cambiar después.',
  })
  @ApiResponse({ status: 201, type: OccasionResponseDto })
  @ApiResponse({ status: 400, description: 'OCCS_011: endDate anterior a startDate' })
  async create(
    @CurrentUser() user: JwtPayload,
    @Body() body: CreateOccasionDto,
  ): Promise<ApiResponseDto<OccasionResponseDto>> {
    const occasion = await this.createUseCase.execute(user.sub, body);
    // A brand-new occasion has no expenses, so its totals are zero by
    // definition — no aggregate query needed to say so.
    return ApiResponseDto.ok(
      OccasionResponseDto.fromDomain(occasion, {
        occasionId: occasion.id,
        expenseCount: 0,
        totalAmount: 0,
        myShare: 0,
        debtCount: 0,
        settledDebtCount: 0,
        pendingAmount: 0,
      }),
      'Ocasión creada',
    );
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Actualiza una ocasión',
    description: '`currency` NO es editable.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: OccasionResponseDto })
  @ApiResponse({ status: 400, description: 'OCCS_007: la moneda no se puede cambiar' })
  @ApiResponse({ status: 400, description: 'OCCS_011: endDate anterior a startDate' })
  @ApiResponse({ status: 404, description: 'OCCS_001: ocasión no encontrada' })
  async update(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: UpdateOccasionDto,
  ): Promise<ApiResponseDto<OccasionResponseDto>> {
    const occasion = await this.updateUseCase.execute(id, user.sub, body);
    const { totals } = await this.getUseCase.execute(id, user.sub);
    return ApiResponseDto.ok(OccasionResponseDto.fromDomain(occasion, totals), 'Actualizada');
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Soft-deletea una ocasión, sus gastos y las deudas que generaron',
    description:
      'Rechaza con 409 si alguna de esas deudas tiene pagos registrados: borrarla estaría ' +
      'borrando dinero que efectivamente se movió.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 204, description: 'Borrada en cascada' })
  @ApiResponse({ status: 409, description: 'OCCS_008: hay deudas con pagos registrados' })
  @ApiResponse({ status: 404, description: 'OCCS_001: ocasión no encontrada' })
  async delete(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.deleteUseCase.execute(id, user.sub);
  }

  @Get(':id/expenses')
  @ApiOperation({
    summary: 'Lista los gastos de la ocasión con sus participantes',
    description:
      'Cada parte trae `debtLoanId` y `remainingAmount` de la deuda que generó, para mostrar ' +
      'el avance sin una segunda llamada. `null` cuando no generó deuda.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: [OccasionExpenseResponseDto] })
  @ApiResponse({ status: 404, description: 'OCCS_001: ocasión no encontrada' })
  async listExpenses(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<ApiResponseDto<OccasionExpenseResponseDto[]>> {
    const rows = await this.listExpensesUseCase.execute(id, user.sub);
    return ApiResponseDto.ok(
      rows.map(({ expense, debtsByShareId }) =>
        OccasionExpenseResponseDto.fromDomain(expense, debtsByShareId),
      ),
      'Listado obtenido',
    );
  }

  @Post(':id/expenses')
  @ApiOperation({
    summary: 'Registra un gasto y genera sus deudas en la misma transacción',
    description:
      'El reparto se guarda como montos FIJOS, nunca porcentajes. `paidBy` nulo = pagaste tú ' +
      '(cada participante genera un `LOAN` a tu favor); con un nombre, tu parte genera un ' +
      '`DEBT` hacia esa persona y las de los demás no generan deuda.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 201, type: OccasionExpenseResponseDto })
  @ApiResponse({ status: 400, description: 'OCCS_003: las partes no suman el total' })
  @ApiResponse({ status: 400, description: 'OCCS_005: más de una parte marcada como tuya' })
  @ApiResponse({ status: 400, description: 'OCCS_009: quien pagó es tu propia parte' })
  @ApiResponse({ status: 400, description: 'OCCS_010: participantes repetidos' })
  @ApiResponse({ status: 404, description: 'OCCS_001: ocasión no encontrada' })
  async createExpense(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: CreateOccasionExpenseDto,
  ): Promise<ApiResponseDto<OccasionExpenseResponseDto>> {
    const { expense, debtsByShareId } = await this.createExpenseUseCase.execute(id, user.sub, body);
    return ApiResponseDto.ok(
      OccasionExpenseResponseDto.fromDomain(expense, debtsByShareId),
      'Gasto registrado',
    );
  }

  @Patch(':id/expenses/:expenseId')
  @ApiOperation({
    summary: 'Actualiza un gasto, regenerando sus deudas si hace falta',
    description:
      'Tocar `amount`, `shares` o `paidBy` regenera las deudas. `description`, `date` y ' +
      '`categoryId` no pueden cambiar quién le debe qué a quién, así que las dejan intactas.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiParam({ name: 'expenseId', format: 'uuid' })
  @ApiResponse({ status: 200, type: OccasionExpenseResponseDto })
  @ApiResponse({ status: 409, description: 'OCCS_008: hay deudas con pagos registrados' })
  @ApiResponse({ status: 404, description: 'OCCS_006: gasto no encontrado' })
  async updateExpense(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('expenseId', ParseUUIDPipe) expenseId: string,
    @Body() body: UpdateOccasionExpenseDto,
  ): Promise<ApiResponseDto<OccasionExpenseResponseDto>> {
    const { expense, debtsByShareId } = await this.updateExpenseUseCase.execute(
      id,
      expenseId,
      user.sub,
      body,
    );
    return ApiResponseDto.ok(
      OccasionExpenseResponseDto.fromDomain(expense, debtsByShareId),
      'Gasto actualizado',
    );
  }

  @Delete(':id/expenses/:expenseId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Borra un gasto y las deudas que generó' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiParam({ name: 'expenseId', format: 'uuid' })
  @ApiResponse({ status: 204, description: 'Borrado en cascada' })
  @ApiResponse({ status: 409, description: 'OCCS_008: hay deudas con pagos registrados' })
  @ApiResponse({ status: 404, description: 'OCCS_006: gasto no encontrado' })
  async deleteExpense(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('expenseId', ParseUUIDPipe) expenseId: string,
  ): Promise<void> {
    await this.deleteExpenseUseCase.execute(id, expenseId, user.sub);
  }
}
