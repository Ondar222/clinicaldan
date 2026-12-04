/**
 * Записи на приём для админ-панели.
 *
 * Чтение использует расширенный endpoint /api/admin/appointments. Если бэкенд
 * ещё не задеплоил его, автоматически откатываемся на существующий
 * /api/admin/appointments/upcoming (только будущие записи).
 *
 * Создание/изменение/отмена/удаление требуют новых admin-endpoints — до их
 * появления запросы возвращают AdminAppointmentError со статусом 404/405,
 * а интерфейс показывает понятное объяснение.
 */
import { toIsoDate } from '../components/admin/utils';

export interface AdminAppointment {
  id: number;
  /** archimed — талон из Archimed (read-only), local — запись, созданная в кабинете. */
  source: 'archimed' | 'local';
  patient_name: string;
  patient_phone: string;
  patient_email?: string;
  /** YYYY-MM-DD */
  date: string;
  /** HH:mm */
  time: string;
  doctor_id: number | null;
  doctor_name: string;
  /** Специализация врача из Archimed — помогает понять профиль приёма,
   *  когда конкретная услуга к талону не прикреплена. */
  doctor_specialty?: string;
  service_id: number | null;
  service_name?: string;
  room_name?: string;
  status_id: number;
  status_name?: string;
  comment?: string;
  created_at?: string;
  updated_at?: string;
  /** Предупреждение от бэкенда: изменение сохранено только в кабинете,
   *  в Archimed применить не удалось (перенос сохранён только в админке). */
  archimed_sync_warning?: string;
}

export interface AppointmentInput {
  patient_name: string;
  patient_phone: string;
  patient_email?: string;
  date: string;
  time: string;
  doctor_id?: number | null;
  service_id?: number | null;
  comment?: string;
}

export interface AppointmentListParams {
  date?: string;
  from?: string;
  to?: string;
  statusId?: number;
  query?: string;
  page?: number;
  limit?: number;
}

export interface AppointmentListResult {
  data: AdminAppointment[];
  total: number;
  page: number;
  limit: number;
  /** true — данные получены через резервный /upcoming. */
  fallback: boolean;
}

export interface AppointmentStatus {
  id: number;
  name: string;
}

export class AdminAppointmentError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'AdminAppointmentError';
    this.status = status;
  }
}

export function isAppointmentBackendMissing(error: unknown): boolean {
  return (
    error instanceof AdminAppointmentError &&
    (error.status === 404 || error.status === 405 || error.status === 501)
  );
}

export function isAppointmentAuthError(error: unknown): boolean {
  return (
    error instanceof AdminAppointmentError &&
    (error.status === 401 || error.status === 403)
  );
}

const API_BASE = '/api';

function asString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function asNumber(value: unknown): number | null {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

type RawAppointment = Record<string, unknown> & {
  docs?: Array<{ id?: number | string; name?: string; type?: string }>;
  doctor?: { id?: number | string; name?: string; type?: string };
  service?: { id?: number | string; name?: string };
};

export function normalizeAppointment(raw: RawAppointment): AdminAppointment {
  const doc = Array.isArray(raw.docs) ? raw.docs[0] : raw.doctor;
  const service = raw.service;
  const date = toIsoDate(
    asString(raw.preferred_date) || asString(raw.date),
  ) ?? '';
  const time = (asString(raw.preferred_time) || asString(raw.begintime)).slice(0, 5);
  const statusName =
    asString(raw.status_name) || asString(raw.status) || undefined;

  return {
    id: Number(raw.id ?? 0),
    source: raw.source === 'local' ? 'local' : 'archimed',
    patient_name: asString(raw.patient_name),
    patient_phone: asString(raw.patient_phone),
    patient_email: asString(raw.patient_email) || undefined,
    date,
    time,
    doctor_id: asNumber(raw.doctor_id) ?? asNumber(doc?.id),
    doctor_name: asString(raw.doctor_name) || asString(doc?.name),
    doctor_specialty: asString(raw.doctor_specialty) || asString(doc?.type) || undefined,
    service_id: asNumber(raw.service_id) ?? asNumber(service?.id),
    service_name:
      asString(raw.service_name) || asString(service?.name) || undefined,
    room_name:
      asString(raw.room_name) || asString(raw.room) || undefined,
    status_id: Number(raw.status_id ?? 0),
    status_name: statusName,
    comment: asString(raw.comment) || asString(raw.comments) || asString(raw.info) || undefined,
    created_at: asString(raw.created_at) || asString(raw.creation_datetime) || undefined,
    updated_at: asString(raw.updated_at) || asString(raw.update_datetime) || undefined,
    archimed_sync_warning: asString(raw.archimed_sync_warning) || undefined,
  };
}

function errorMessageFrom(status: number, payload: unknown): string {
  if (payload && typeof payload === 'object') {
    const message = (payload as { message?: unknown }).message;
    if (Array.isArray(message)) return message.map(String).join('; ');
    if (typeof message === 'string' && message.trim()) return message;
    const error = (payload as { error?: unknown }).error;
    if (typeof error === 'string' && error.trim()) return error;
  }
  if (typeof payload === 'string' && payload.trim()) return payload;
  return `Не удалось выполнить действие (HTTP ${status})`;
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    credentials: 'include',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      ...init.headers,
    },
  });

  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    throw new AdminAppointmentError(
      response.status,
      errorMessageFrom(response.status, payload),
    );
  }

  if (payload && typeof payload === 'object' && 'data' in payload) {
    return (payload as { data: T }).data;
  }
  return payload as T;
}

/**
 * Бэкенд отдаёт списки и как { data: [...] }, и (после автораспаковки в
 * request()) как голый массив — нормализуем оба варианта.
 */
function rowsFrom(json: unknown): RawAppointment[] {
  if (Array.isArray(json)) return json as RawAppointment[];
  if (json && typeof json === 'object' && Array.isArray((json as { data?: unknown }).data)) {
    return (json as { data: RawAppointment[] }).data;
  }
  return [];
}

async function fetchUpcomingFallback(
  params: AppointmentListParams,
): Promise<AppointmentListResult> {
  const limit = Math.min(Math.max(params.limit ?? 500, 1), 500);
  const json = await request<unknown>(`/admin/appointments/upcoming?limit=${limit}`);

  const rows = rowsFrom(json).map(normalizeAppointment);
  const filtered = rows.filter((row) => {
    if (params.date && row.date !== params.date) return false;
    if (params.from && row.date < params.from) return false;
    if (params.to && row.date > params.to) return false;
    if (params.statusId && row.status_id !== params.statusId) return false;
    if (params.query) {
      const needle = params.query.toLowerCase().trim();
      const haystack = [
        row.patient_name,
        row.patient_phone,
        row.doctor_name,
        row.service_name,
        String(row.id),
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(needle)) return false;
    }
    return true;
  });

  return {
    data: filtered,
    total: filtered.length,
    page: 1,
    limit,
    fallback: true,
  };
}

const adminAppointmentsService = {
  async list(params: AppointmentListParams = {}): Promise<AppointmentListResult> {
    const search = new URLSearchParams();
    if (params.date) search.set('date', params.date);
    if (params.from) search.set('from', params.from);
    if (params.to) search.set('to', params.to);
    if (params.statusId) search.set('statusId', String(params.statusId));
    if (params.query) search.set('query', params.query);
    search.set('page', String(params.page ?? 1));
    search.set('limit', String(params.limit ?? 200));

    try {
      const json = await request<unknown>(`/admin/appointments?${search.toString()}`);
      const rows = rowsFrom(json).map(normalizeAppointment);
      const total = json && typeof json === 'object' && 'total' in json && typeof (json as { total: number }).total === 'number'
        ? (json as { total: number }).total
        : rows.length;
      return {
        data: rows,
        total: Number(total),
        page: Number((json as { page?: number })?.page ?? 1),
        limit: Number((json as { limit?: number })?.limit ?? params.limit ?? rows.length),
        fallback: false,
      };
    } catch (error) {
      if (!isAppointmentBackendMissing(error)) throw error;
      return fetchUpcomingFallback(params);
    }
  },

  async statuses(): Promise<AppointmentStatus[]> {
    try {
      const json = await request<{ data?: AppointmentStatus[] }>(
        '/admin/appointment-statuses',
      );
      return (json.data ?? []).filter(
        (row) => row && Number.isFinite(Number(row.id)),
      );
    } catch (error) {
      if (isAppointmentBackendMissing(error)) return [];
      throw error;
    }
  },

  async create(input: AppointmentInput): Promise<AdminAppointment> {
    const raw = await request<RawAppointment>('/admin/appointments', {
      method: 'POST',
      body: JSON.stringify(toPayload(input)),
    });
    return normalizeAppointment(raw);
  },

  async update(id: number, input: AppointmentInput): Promise<AdminAppointment> {
    const raw = await request<RawAppointment>(`/admin/appointments/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(toPayload(input)),
    });
    return normalizeAppointment(raw);
  },

  async cancel(id: number, reason?: string): Promise<void> {
    await request<unknown>(`/admin/appointments/${id}/cancel`, {
      method: 'POST',
      body: JSON.stringify({ reason: reason?.trim() || undefined }),
    });
  },

  async remove(id: number): Promise<void> {
    await request<unknown>(`/admin/appointments/${id}`, {
      method: 'DELETE',
    });
  },
};

function toPayload(input: AppointmentInput) {
  return {
    patient_name: input.patient_name.trim(),
    patient_phone: input.patient_phone.trim(),
    patient_email: input.patient_email?.trim() || undefined,
    date: input.date,
    begintime: input.time,
    doctor_id: input.doctor_id ?? undefined,
    service_id: input.service_id ?? undefined,
    comment: input.comment?.trim() || undefined,
  };
}

export default adminAppointmentsService;
