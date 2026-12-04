# ТЗ для бэкенда: админ-панель клиники

Фронтенд кабинета `/personal-cabinet` разделён на страницы:

- `/personal-cabinet` — обзор;
- `/personal-cabinet/appointments` — записи;
- `/personal-cabinet/certificates` — сертификаты;
- `/personal-cabinet/doctors` — врачи;
- `/personal-cabinet/services` — услуги;
- `/personal-cabinet/prices` — прайс.

Часть эндпоинтов уже есть. Ниже — чего не хватает и в каком виде это ждёт
фронтенд. Все запросы идут с `credentials: 'include'` (HttpOnly-cookie сессии),
префикс `/api` добавляется прокси.

---

## 1. Роли и гарды

Сейчас в контроллерах жёстко перечислены роли:

```ts
@UseGuards(SessionAuthGuard, RolesGuard)
@Roles('admin', 'staff')
```

Из-за этого `manager` и `senior_manager` (`ADMIN_ROLES` в
`src/modules/user/roles.constants.ts`) не могут пользоваться админкой, хотя фронт
считает их сотрудниками с правами управления (`canManageCabinet`).

**Нужно:**

- использовать `ADMIN_ROLES` (или перечислить `admin`, `staff`, `manager`,
  `senior_manager`) для всех admin-эндпоинтов кабинета, справочников,
  сертификатов и записи;
- оставить `doctor` доступ только к своим записям (см. §3);
- `patient` не должен иметь доступа к `/api/admin/*` и `/api/admin/catalog/*`.

---

## 2. Справочники: врачи и услуги

Контракт и схема миграции уже описаны в `ADMIN_CATALOG_TZ.md`. Фронтенд вызывает:

| Метод | Путь | Тело | Ответ |
|---|---|---|---|
| POST | `/api/admin/catalog/doctors` | `DoctorInput` | `201` + врач |
| PATCH | `/api/admin/catalog/doctors/:id` | `Partial<DoctorInput>` | `200` + врач |
| DELETE | `/api/admin/catalog/doctors/:id` | — | `200` + `{ "success": true }` |
| POST | `/api/admin/catalog/services` | `ServiceInput` | `201` + услуга |
| PATCH | `/api/admin/catalog/services/:id` | `Partial<ServiceInput>` | `200` + услуга |
| DELETE | `/api/admin/catalog/services/:id` | — | `200` + `{ "success": true }` |

Дополнительно к старому ТЗ:

1. PATCH должен принимать **частичное тело**. Страница «Прайс» отправляет только
   `{ "base_cost": 1200, "cito_cost": 1500 }` и не должна затирать остальные поля.
2. Ответ PATCH обязан содержать актуальный полный объект, иначе фронт не сможет
   обновить строку без перезагрузки.
3. После create/update/delete вызывать `archimedService.invalidateAllCache()`.
4. Мержить оверрайды при чтении `/api/archimed/doctors`, `/api/archimed/services`,
   `/api/archimed/groupservices`, `/api/archimed/groupservices/:id`.
5. `DELETE` — мягкое скрытие (tombstone), записи Archimed не удаляем.
6. Для новых записей `id` не должен пересекаться с Archimed (sequence с 900000000).

Поля:

```ts
DoctorInput = {
  name?: string; name1?: string; name2?: string;
  type?: string; branch?: string; category?: string;
  phone?: string; info?: string;
}

ServiceInput = {
  name?: string; code?: string; altname?: string;
  group_name?: string; group_id?: number | null;
  base_cost?: number; cito_cost?: number; duration?: number;
  price_web_visible?: boolean; info?: string;
}
```

---

## 3. Записи на приём (talons)

Сейчас есть только:

- `GET /api/archimed/talons` — чтение;
- `GET /api/admin/appointments/upcoming` — будущие записи для кабинета.

Фронтенд страницы «Записи» вызывает новый контракт. Если endpoint вернёт
`404/405`, фронт автоматически откатится на `/upcoming` и покажет только будущие
записи. Нужны:

### 3.1 Список

```
GET /api/admin/appointments
  ?date=YYYY-MM-DD        // конкретный день
  &from=YYYY-MM-DD        // диапазон
  &to=YYYY-MM-DD
  &statusId=2
  &query=Иванов           // пациент, телефон, врач, услуга, id
  &page=1
  &limit=200
```

Ответ:

```json
{
  "data": [
    {
      "id": 12345,
      "patient_name": "Иванов Иван Иванович",
      "patient_phone": "+7 923 000-00-00",
      "patient_email": "ivanov@example.com",
      "date": "2026-12-04",
      "time": "09:30",
      "doctor_id": 101,
      "doctor_name": "Петрова Анна Сергеевна",
      "service_id": 555,
      "service_name": "УЗИ",
      "room_name": "204",
      "status_id": 2,
      "status_name": "Подтверждена",
      "source": "archimed",
      "comment": "Пожелания пациента",
      "created_at": "2026-12-01T10:00:00Z",
      "updated_at": "2026-12-02T12:00:00Z"
    }
  ],
  "total": 1,
  "page": 1,
  "limit": 200
}
```

Обязательны `id`, `date` (`YYYY-MM-DD`), `time` (`HH:mm`), `status_id`,
`source` (`archimed` | `local`). Остальные поля могут быть пустыми, но лучше
отдавать `doctor_name` и `service_name`, чтобы таблица не показывала прочерки.

Для роли `doctor` бэкенд фильтрует записи по `archimedDoctorId` (как уже сделано
в `getTalons`). Мутации для `doctor` запрещены (`403`).

**Важно:** изменять, отменять и удалять можно только локальные записи
(`source = "local"`). Записи `source = "archimed"` доступны только для чтения:
бэкенд отвечает `409`/`403` на мутации, фронт скрывает кнопки и показывает
пояснение. Это осознанное ограничение, пока не подключён write-API Archimed.

### 3.2 Статусы

```
GET /api/admin/appointment-statuses
```

```json
{ "data": [ { "id": 1, "name": "Новая" }, { "id": 2, "name": "Подтверждена" } ] }
```

Если справочник статусов недоступен, можно вернуть пустой массив — фронт соберёт
статусы из строк списка.

### 3.3 Создание

```
POST /api/admin/appointments
Content-Type: application/json
```

```json
{
  "patient_name": "Иванов Иван Иванович",
  "patient_phone": "+7 923 000-00-00",
  "patient_email": "ivanov@example.com",
  "date": "2026-12-04",
  "begintime": "09:30",
  "doctor_id": 101,
  "service_id": 555,
  "comment": "Первичный приём"
}
```

Ответ `201` — объект записи в формате §3.1.

### 3.4 Изменение

```
PATCH /api/admin/appointments/:id
```

Тело — те же поля, что при создании, но любое поле может отсутствовать
(частичное обновление). Ответ `200` — обновлённая запись. Допустимо только для
`source = "local"`.

### 3.5 Отмена

```
POST /api/admin/appointments/:id/cancel
{ "reason": "Пациент перенёс приём по телефону" }
```

Ответ `200`:

```json
{ "success": true, "message": "Запись отменена" }
```

Отмена не удаляет талон: меняется статус на «Отменена», причина пишется в
комментарий/историю. Допустимо только для `source = "local"`.

### 3.6 Удаление

```
DELETE /api/admin/appointments/:id
```

Ответ `200`: `{ "success": true }`. Допустимо только для `source = "local"`
(мягкое удаление, `is_deleted = true`).

### 3.7 Куда писать данные

1. **Основной путь** — Archimed write API, если он доступен в используемой
   версии (`POST/PUT/DELETE` талонов). Тогда бэкенд проксирует запросы и
   инвалидирует кэш.
2. **Если write API Archimed недоступен** — завести локальную таблицу
   `admin_appointments` (тот же контракт) и:
   - мержить локальные записи в список;
   - помечать их `source = 'local'`;
   - отдавать клинике уведомление/задачу на ручной перенос в Archimed;
   - не терять записи при рестарте.

Важно: нельзя молча создавать запись только в локальной БД, если клиника считает,
что пациент записан в Archimed. Нужна явная пометка источника в ответе и в UI.

### 3.8 Расширить существующий `/upcoming`

`GET /api/admin/appointments/upcoming` сейчас доступен `doctor/admin/staff`.
Добавить `manager` и `senior_manager`, иначе у этих ролей сломается резервный
режим.

---

## 4. Сертификаты

Уже есть и работают:

- `GET /api/certificate/admin/list`
- `GET /api/certificate/admin/staff-dashboard`
- `POST /api/certificate/admin/redeem`
- `POST /api/certificate/admin/:code/spend`
- `GET /api/certificate/admin/history/:code`
- `POST /api/certificate/admin/refund`

Фронтенд дополнительно вызывает:

### 4.1 Выпуск сертификата сотрудником

```
POST /api/certificate/admin/create
```

```json
{
  "nominalAmount": 5000,
  "customerName": "Иванов Иван",
  "customerPhone": "+7 923 000-00-00",
  "customerEmail": "ivanov@example.com",
  "expiresAt": "2027-12-31",
  "notifyEmail": true
}
```

Ответ `201`:

```json
{
  "message": "Сертификат выпущен",
  "certificate": { "id": 1, "code": "CERT-2026-0001", "nominalAmount": 5000, "remainingAmount": 5000, "status": "active", "customerName": "Иванов Иван" },
  "paymentUrl": null
}
```

Требования:

- `nominalAmount > 0`;
- генерировать уникальный `code`;
- при `notifyEmail: true` отправить письмо (ошибку почты не ронять в 500 —
  вернуть сертификат и предупреждение);
- если сертификат выпускается без оплаты, статус `active` и
  `remainingAmount = nominalAmount`.

### 4.2 Блокировка / разблокировка

```
POST /api/certificate/admin/:code/block
POST /api/certificate/admin/:code/unblock
```

Ответ `200`:

```json
{ "certificate": { "...": "полный объект сертификата" } }
```

Блокировка запрещает `redeem`/`spend`. Разблокировка возвращает прежний статус
(`active`/`partially_used`) в зависимости от остатка.

### 4.3 Удаление

```
DELETE /api/certificate/admin/:code
```

Ответ `200`: `{ "success": true }`.

Удаление — только для ошибочно созданных сертификатов. Если по сертификату были
списания, вернуть `409` с понятным сообщением, а не удалять историю.

### 4.4 Роли

Контроллер `certificate` сейчас закрыт `@Roles('admin', 'staff')`. Добавить
`manager` и `senior_manager` (см. §1), иначе фронт покажет раздел, а запросы
вернут `403`.

---

## 5. Формат ошибок

Использовать существующую обёртку:

```json
{ "statusCode": 400, "message": "Сумма списания больше остатка", "payload": null }
```

- `400` — валидация;
- `401` — нет/истекла сессия;
- `403` — роль без прав;
- `404` — объект не найден;
- `409` — конфликт (например, удаление сертификата с историей).

`message` может быть строкой или массивом строк — фронт обрабатывает оба варианта.

---

## 6. Чек-лист приёмки

- [ ] `manager` и `senior_manager` проходят во все admin-эндпоинты.
- [ ] `doctor` видит только свои записи, мутации получают `403`.
- [ ] CRUD врачей/услуг сохраняет частичный PATCH и возвращает полный объект.
- [ ] Изменения справочников сразу видны в `/api/archimed/*` без ожидания TTL.
- [ ] `GET /api/admin/appointments` поддерживает дату, диапазон, статус, поиск и пагинацию.
- [ ] Создание/изменение/отмена/удаление записи работают и отражаются в Archimed
      либо явно помечены как локальные.
- [ ] Выпуск, блокировка, разблокировка и удаление сертификата работают по контракту §4.
- [ ] Ошибки не возвращают `500` на штатных ситуациях (нет прав, не найдено,
      недостаточно средств на сертификате).
