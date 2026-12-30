# Enums — Referencia para Frontend

Todos los enums que el backend envía y acepta. Los valores son **case-sensitive** y deben enviarse exactamente como aparecen aquí.

---

## AccountType

Tipo de cuenta financiera.

| Valor         | Descripción                                   |
| ------------- | --------------------------------------------- |
| `checking`    | Cuenta corriente                              |
| `savings`     | Cuenta de ahorros                             |
| `cash`        | Efectivo                                      |
| `credit_card` | Tarjeta de crédito (permite balance negativo) |
| `investment`  | Inversiones                                   |

**Nota:** Solo las cuentas `credit_card` permiten balance negativo.

**Uso:** campo `type` en `POST /accounts` y respuesta de cuentas.

---

## Currency

Moneda de la cuenta. Define la unidad del balance y de las transacciones asociadas.

| Valor | Descripción          |
| ----- | -------------------- |
| `PEN` | Sol peruano          |
| `USD` | Dólar estadounidense |
| `EUR` | Euro                 |

**Restricción:** las transferencias entre cuentas solo son válidas si ambas cuentas comparten la misma moneda. No hay conversión automática.

**Uso:** campo `currency` en `POST /accounts` y respuesta de cuentas.

---

## CategoryType

Tipo de categoría. Determina si la categoría aplica a ingresos o gastos.

| Valor     | Descripción          |
| --------- | -------------------- |
| `INCOME`  | Categoría de ingreso |
| `EXPENSE` | Categoría de gasto   |

**Uso:** campo `type` en `POST /categories` y filtro `?type=` en `GET /categories`.

---

## TransactionType

Tipo de transacción. Define cómo se comporta respecto al balance de la cuenta.

| Valor      | Efecto en balance                       | Descripción                              |
| ---------- | --------------------------------------- | ---------------------------------------- |
| `INCOME`   | Acredita (+) a la cuenta                | Ingreso de dinero                        |
| `EXPENSE`  | Debita (−) de la cuenta                 | Gasto de dinero                          |
| `TRANSFER` | Debita (−) origen, acredita (+) destino | Transferencia entre cuentas propias      |
| `DEBT`     | **Sin efecto**                          | Registro de deuda (le debemos a alguien) |
| `LOAN`     | **Sin efecto**                          | Registro de préstamo (alguien nos debe)  |

### Campos especiales por tipo

| Tipo     | `destinationAccountId` | `reference`   | `status`          | `remainingAmount` |
| -------- | ---------------------- | ------------- | ----------------- | ----------------- |
| INCOME   | —                      | opcional      | null              | null              |
| EXPENSE  | —                      | opcional      | null              | null              |
| TRANSFER | **requerido**          | opcional      | null              | null              |
| DEBT     | —                      | **requerido** | PENDING → SETTLED | monto pendiente   |
| LOAN     | —                      | **requerido** | PENDING → SETTLED | monto pendiente   |

**Uso:** campo `type` en `POST /transactions` y filtro `?type=` en `GET /transactions`.

---

## TransactionStatus

Estado de liquidación de una deuda o préstamo. Solo aplica cuando `type` es `DEBT` o `LOAN`.

| Valor     | Descripción                                                  |
| --------- | ------------------------------------------------------------ |
| `PENDING` | Pendiente — tiene saldo por liquidar (`remainingAmount > 0`) |
| `SETTLED` | Liquidada completamente — `remainingAmount = 0`              |

Para tipos INCOME, EXPENSE y TRANSFER, el campo `status` es siempre `null`.

**Uso:** filtro `?status=` en `GET /transactions` y campo en la respuesta.

---

## HabitFrequency

Frecuencia del hábito. Define cada cuánto se espera que el usuario lo complete.

| Valor    | Descripción                                        |
| -------- | -------------------------------------------------- |
| `DAILY`  | Se completa cada día                               |
| `WEEKLY` | Se completa X veces por semana                     |

**Uso:** campo `frequency` en `POST /habits` y `PATCH /habits/:id`.

---

## Language

Idioma de la interfaz del usuario.

| Valor | Descripción |
| ----- | ----------- |
| `es`  | Español     |
| `en`  | Inglés      |
| `pt`  | Portugués   |

**Default:** `es`

**Uso:** campo `language` en `PATCH /users/settings`.

---

## Theme

Tema visual de la aplicación.

| Valor    | Descripción                                |
| -------- | ------------------------------------------ |
| `light`  | Modo claro                                 |
| `dark`   | Modo oscuro                                |
| `system` | Sigue la preferencia del sistema operativo |

**Default:** `system`

**Uso:** campo `theme` en `PATCH /users/settings`.

---

## DateFormat

Formato de fecha preferido por el usuario.

| Valor        | Ejemplo    |
| ------------ | ---------- |
| `DD/MM/YYYY` | 15/03/2026 |
| `MM/DD/YYYY` | 03/15/2026 |
| `YYYY-MM-DD` | 2026-03-15 |

**Default:** `DD/MM/YYYY`

**Uso:** campo `dateFormat` en `PATCH /users/settings`. El frontend debe formatear las fechas según esta preferencia.

---

## StartOfWeek

Primer día de la semana para calendarios y vistas semanales.

| Valor    | Descripción |
| -------- | ----------- |
| `monday` | Lunes       |
| `sunday` | Domingo     |

**Default:** `monday`

**Uso:** campo `startOfWeek` en `PATCH /users/settings`.

---

## Timezone

IANA timezone identifier. String validado server-side con `Intl.DateTimeFormat`, no es un enum cerrado.

**Ejemplos válidos:** `America/Lima`, `Europe/Madrid`, `Asia/Tokyo`, `UTC`, `America/Argentina/Buenos_Aires`.

**Default:** `UTC` (para usuarios pre-existentes; el frontend auto-detecta la zona real en el primer login post-deploy).

**Uso:** campo `timezone` en `PATCH /users/settings`. Consumido por cálculos "por día" (cleanup de quick-tasks, rangos calendario-alineados en reports).

---

## ReportPeriod

Rango temporal aceptado por los endpoints de `/reports/*-dashboard`.

| Valor   | Semántica                                                                                  |
| ------- | ------------------------------------------------------------------------------------------ |
| `week`  | Últimos 7 días (deslizante, independiente de timezone)                                     |
| `30d`   | Últimos 30 días (deslizante, independiente de timezone)                                    |
| `month` | Mes calendario actual en la timezone del usuario, desde el 1° a las 00:00 locales          |
| `3m`    | Mes actual + los dos meses anteriores, desde el 1° del mes más antiguo a las 00:00 locales |

**Default:** `month`

**Uso:** query param `?period=...` en `GET /reports/finances-dashboard` y `GET /reports/routines-dashboard`.

---

## HabitFrequency

Frecuencia de un hábito (cómo se mide el progreso).

| Valor    | Descripción                                            |
| -------- | ------------------------------------------------------ |
| `DAILY`  | El target aplica por día (reset a medianoche del user) |
| `WEEKLY` | El target aplica por semana ISO (lunes a domingo)      |

**Uso:** campo `frequency` en `POST /habits` y `PATCH /habits/:id`.

---

## TransactionType

Tipo de transacción.

| Valor      | Descripción                                                                           |
| ---------- | ------------------------------------------------------------------------------------- |
| `INCOME`   | Ingreso. Suma al balance de la cuenta                                                 |
| `EXPENSE`  | Gasto. Resta del balance                                                              |
| `TRANSFER` | Transferencia entre cuentas propias (ambas deben compartir moneda)                    |
| `DEBT`     | Deuda: alguien te debe algo / tú debes algo. Requiere `reference`. No afecta balance  |
| `LOAN`     | Préstamo dado por ti. Requiere `reference`. No afecta balance                         |

Los settlements (liquidaciones) se crean como `EXPENSE` o `INCOME` con `relatedTransactionId` apuntando al DEBT/LOAN original.

---

## TransactionStatus

Estado de ciclo de vida para transacciones `DEBT` / `LOAN`.

| Valor     | Descripción                                                      |
| --------- | ---------------------------------------------------------------- |
| `PENDING` | Queda saldo por liquidar (`remainingAmount > 0`)                 |
| `SETTLED` | Completamente liquidada (`remainingAmount = 0`)                  |

Transacciones `INCOME` / `EXPENSE` / `TRANSFER` tienen `status=null`.

## MonthlyServicesGroupBy

Cómo el usuario quiere agrupar la lista de servicios mensuales en el web. Persistido en `user_settings.monthlyServicesGroupBy`. Default: `none`.

| Valor       | Descripción                                  |
| ----------- | -------------------------------------------- |
| `none`      | Sin agrupar (lista plana)                    |
| `status`    | Por estado: atrasado / pendiente / al día    |
| `frequency` | Por cadencia (ver `MonthlyServiceFrequency`) |
| `category`  | Por categoría asignada                       |

## MonthlyServicesOrderBy

Campo por el que se ordena la lista de servicios mensuales. Persistido en `user_settings.monthlyServicesOrderBy`. Default: `name`.

| Valor             | Descripción                                                |
| ----------------- | ---------------------------------------------------------- |
| `name`            | Alfabético por nombre                                      |
| `dueDay`          | Por día aproximado de vencimiento                          |
| `nextDuePeriod`   | Por próximo período a pagar (atrasados primero en `asc`)   |
| `estimatedAmount` | Por monto estimado                                         |
| `createdAt`       | Por fecha de creación                                      |

## MonthlyServicesOrderDir

Dirección del orden. Persistido en `user_settings.monthlyServicesOrderDir`. Default: `asc`.

| Valor  | Descripción      |
| ------ | ---------------- |
| `asc`  | Ascendente       |
| `desc` | Descendente      |

## MonthlyServiceFrequency

Cadencia de cobro de un `MonthlyService`. No es un enum de Postgres — es un
entero con `CHECK ("frequencyMonths" IN (1, 3, 6, 12))`. Inmutable después de
la creación.

| Valor | Descripción  |
| ----- | ------------ |
| `1`   | Mensual      |
| `3`   | Trimestral   |
| `6`   | Semestral    |
| `12`  | Anual        |

Default al crear: `1`. El frontend muestra el chip de cadencia solo cuando
`frequencyMonths !== 1` (mensual = caso por defecto, no agrega ruido visual).

---

## IntervalUnit

Unidad de cadencia de una `Chore` (tarea recurrente no diaria). Persistido como `VARCHAR + CHECK`
en la columna `chores.intervalUnit` — NO es un Postgres ENUM.

| Valor    | Descripción       |
| -------- | ----------------- |
| `days`   | Cada N días       |
| `weeks`  | Cada N semanas    |
| `months` | Cada N meses      |
| `years`  | Cada N años       |

**Aritmética:** sumar meses/años clampea el día cuando el target tiene menos días (ej: Jan 31 +
1 mes = Feb 28; Feb 29 + 1 año = Feb 28 si el año target no es bisiesto).

**Uso:** campo `intervalUnit` en `POST /chores` y `PATCH /chores/:id`, junto con `intervalValue`
(entero positivo) que indica la cantidad de unidades.

---

## AlertType

Tipo de alerta in-app surfaceada por `GET /alerts`. Las alertas se recomputan al vuelo —
no hay tabla persistida — así que este enum vive en el dominio (`AlertType`) y se exporta
tal cual al frontend.

| Valor                 | Policy     | Descripción                                                              |
| --------------------- | ---------- | ------------------------------------------------------------------------ |
| `service-due-today`   | per-day    | Servicio a pagar este mes, sin pagar, y hoy **es** su `dueDay` aproximado (o no tiene y el período está cerrando) |
| `service-past-due-day`| per-day    | Ídem pero hoy **ya pasó** el `dueDay`, dentro del mismo mes            |
| `service-overdue`     | persistent | Servicio cuyo `nextDuePeriod` es anterior al mes actual                  |
| `habits-midday`       | per-day    | ≥1 hábito DAILY sin completar Y hora local del usuario ≥ 12:00           |
| `budget-unlogged`     | per-day    | Budget del mes con `remaining > 0` y ≥2 días consecutivos sin movimientos (hasta hoy) Y hora local del usuario ≥ 12:00 |
| `chore-overdue`       | persistent | Chore activo cuyo `nextDueDate < today`                                  |
| `chore-due-today`     | per-day    | Chore activo cuyo `nextDueDate == today`                                 |
| `reminder-due`        | per-day    | Recordatorio con fecha, pendiente, cuya fecha (y hora, si tiene) ya llegó |

- **Per-day**: el usuario puede cerrarlas (`POST /alerts/:id/dismiss`) — vuelven a
  medianoche en su TZ.
- **Persistent**: no se pueden cerrar manualmente — `POST /:id/dismiss` → `409 ALR_001`.
  Se van solas al resolverse la condición.

**Uso:** campo `type` en `AlertResponseDto`. Ver shape completa en [api-reference.md → Alerts](api-reference.md#alerts-notificaciones-in-app).

---

## TaskStatus

Ciclo de vida de una task dentro de una sección. Reemplaza al booleano `completed`, que
necesitaba un tercer valor.

| Valor | Descripción |
| ----- | ----------- |
| `PENDING` | Sin empezar o en curso. Es el default |
| `IN_REVIEW` | Terminada pero en validación. **Nunca** la barre el cleanup semanal |
| `DONE` | Hecha. Elegible para el cleanup semanal cuando pase la semana |

Los estados son **lineales**: se valida algo antes de darlo por hecho. Un flag al lado del
booleano habría permitido `completed && inReview`, una combinación sin significado que cada
consumidor tendría que prohibir a mano.

`IN_REVIEW` **no** es un sabor de terminada, y esa es la parte que importa: el cleanup semanal
borra físicamente las tasks DONE con `completedAt` anterior al inicio de semana. Una task que
estás verificando tiene que sobrevivir ese barrido, así que `completedAt` se sella **solo** al
entrar a DONE y se limpia al salir — incluso volviendo a IN_REVIEW.

**Uso:** campo `status` en `TaskResponseDto` y en el body de `PATCH /tasks/:id`.

---

## AlertSeverity

Severidad visual de la alerta. Driver del color del ícono y del orden por defecto en el
popover (warnings antes que infos).

| Valor     | Descripción                                                          |
| --------- | -------------------------------------------------------------------- |
| `info`    | Recordatorio neutral (servicios due hoy, hábitos mediodía, budget sin registrar) |
| `warning` | Atención requerida (overdues)                                        |

**Uso:** campo `severity` en `AlertResponseDto`.

---

## DebtLoanType

Dirección de la obligación en el módulo `debts_loans` (introducido en el refactor
v1.0.0 `accounts-to-modular-finance`, Phase A3-B). Replaza el subset DEBT/LOAN
del enum `TransactionType` del módulo legacy.

| Valor  | Descripción                                                                        |
| ------ | ---------------------------------------------------------------------------------- |
| `DEBT` | El usuario DEBE dinero a alguien. Settle real-payment DEBITA el currency pool.     |
| `LOAN` | El usuario PRESTÓ dinero a alguien. Settle real-payment ACREDITA el currency pool. |

**Uso:** campo `type` en `DebtLoanResponseDto` y `CreateDebtLoanDto`. Endpoints bajo `/debts`.

---

## DebtLoanStatus

Estado de ciclo de vida de un debt o loan.

| Valor     | Descripción                                                                                                                       |
| --------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `PENDING` | Queda al menos un `remainingAmount > 0`. Los settles parciales reducen `remainingAmount` y mantienen `PENDING` hasta llegar a 0. |
| `SETTLED` | `remainingAmount = 0`. Solo se puede editar `amount` (y por encima de lo ya liquidado).                                          |

**Uso:** campo `status` en `DebtLoanResponseDto` y filtros de query (`?status=pending|settled|all`).

## OccasionStatus

Cómo va una ocasión. **Derivado, nunca almacenado**: sale de las deudas que la ocasión generó.

| Valor | Descripción |
| ----- | ----------- |
| `EMPTY` | La ocasión existe pero todavía no tiene gastos |
| `OPEN` | Queda al menos una deuda generada sin liquidar |
| `SETTLED` | Tiene gastos y ninguna deuda pendiente |

No hay botón de cerrar y no hay columna `status`. Una columna almacenada se desincronizaría la
primera vez que el usuario liquida una deuda **desde Debts and Loans** — que es exactamente el
flujo que el módulo existe para habilitar. Un estado derivado no puede mentir sobre sus filas.

Caso de borde: una ocasión donde todo lo pagó otro y donde el usuario no participó genera cero
deudas, así que sale `SETTLED`. Es correcto — a través de esta app no se debe nada.

**Uso:** campo `status` en `OccasionResponseDto` y query `?status=` en `GET /occasions`.

---
