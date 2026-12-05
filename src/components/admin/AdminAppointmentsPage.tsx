'use client';

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import archimedService from '../../services/archimed';
import adminAppointmentsService, {
  isAppointmentAuthError,
  isAppointmentBackendMissing,
  type AdminAppointment,
  type AppointmentInput,
  type AppointmentStatus,
} from '../../services/adminAppointments';
import type { ApiService, ArchimedDoctor } from '../../types/cms';
import { useAdminSession } from './AdminShell';
import {
  Alert,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  Field,
  FieldGrid,
  Input,
  Modal,
  PageHeader,
  Pagination,
  SectionHeader,
  Select,
  Spinner,
  Textarea,
  Toolbar,
  labelClass,
} from './ui';
import {
  appointmentStatusMeta,
  formatDateShort,
  formatTime,
  todayIso,
} from './utils';

const PAGE_SIZE = 15;

interface AppointmentEditorProps {
  initial?: AdminAppointment;
  doctors: ArchimedDoctor[];
  services: ApiService[];
  defaultDate: string;
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onSubmit: (input: AppointmentInput) => void;
  onDelete?: () => void;
}

function AppointmentEditor({
  initial,
  doctors,
  services,
  defaultDate,
  busy,
  error,
  onClose,
  onSubmit,
  onDelete,
}: AppointmentEditorProps) {
  const [form, setForm] = useState({
    patient_name: initial?.patient_name ?? '',
    patient_phone: initial?.patient_phone ?? '',
    patient_email: initial?.patient_email ?? '',
    date: initial?.date || defaultDate || todayIso(),
    time: initial?.time || '09:00',
    doctor_id: initial?.doctor_id ? String(initial.doctor_id) : '',
    service_id: initial?.service_id ? String(initial.service_id) : '',
    comment: initial?.comment ?? '',
  });
  const [validation, setValidation] = useState<string | null>(null);
  // Для записей Archimed услугу менять нельзя: API v5 не имеет методов записи
  // talonservices — остаётся только просмотр (данные ведёт регистратура в МИС).
  const isArchimed = initial?.source === 'archimed';

  const groups = useMemo(() => {
    const map = new Map<string, { id: number; name: string; services: ApiService[] }>();
    for (const service of services) {
      const key = String(service.group_id ?? 0);
      const group = map.get(key) ?? {
        id: Number(key),
        name: service.group_name || `Группа ${key}`,
        services: [],
      };
      group.services.push(service);
      map.set(key, group);
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name, 'ru'));
  }, [services]);

  const set = (key: keyof typeof form, value: string) =>
    setForm((current) => ({ ...current, [key]: value }));

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!form.patient_name.trim() || !form.patient_phone.trim()) {
      setValidation('Укажите имя и телефон пациента.');
      return;
    }
    if (!form.date || !form.time) {
      setValidation('Укажите дату и время приёма.');
      return;
    }
    setValidation(null);
    onSubmit({
      patient_name: form.patient_name,
      patient_phone: form.patient_phone,
      patient_email: form.patient_email,
      date: form.date,
      time: form.time,
      doctor_id: form.doctor_id ? Number(form.doctor_id) : null,
      service_id: form.service_id ? Number(form.service_id) : null,
      comment: form.comment,
    });
  };

  return (
    <Modal
      open
      title={initial ? `Запись №${initial.id}` : 'Новая запись'}
      description={initial ? 'Изменения сохранятся в кабинете и отправятся в Archimed.' : 'Создание записи на приём.'}
      onClose={onClose}
      size="lg"
      footer={
        <>
          {initial && onDelete && (
            <Button variant="ghost" className="mr-auto text-red-600 hover:bg-red-50" onClick={onDelete} disabled={busy}>
              Удалить запись
            </Button>
          )}
          <Button onClick={onClose} disabled={busy}>
            Отмена
          </Button>
          <Button type="submit" form="appointment-form" variant="primary" disabled={busy}>
            {busy ? 'Сохраняем…' : initial ? 'Сохранить изменения' : 'Создать запись'}
          </Button>
        </>
      }
    >
      <form id="appointment-form" onSubmit={handleSubmit} className="space-y-4">
        {(validation || error) && (
          <Alert tone="error">{validation || error}</Alert>
        )}

        <FieldGrid>
          <Field label="Имя пациента" htmlFor="appt-name" required>
            <Input
              id="appt-name"
              value={form.patient_name}
              onChange={(event) => set('patient_name', event.target.value)}
              placeholder="Фамилия Имя Отчество"
            />
          </Field>
          <Field label="Телефон" htmlFor="appt-phone" required>
            <Input
              id="appt-phone"
              value={form.patient_phone}
              onChange={(event) => set('patient_phone', event.target.value)}
              placeholder="+7 (___) ___-__-__"
            />
          </Field>
        </FieldGrid>

        <Field label="Email" htmlFor="appt-email" hint="Необязательно, для уведомлений.">
          <Input
            id="appt-email"
            type="email"
            value={form.patient_email}
            onChange={(event) => set('patient_email', event.target.value)}
          />
        </Field>

        <FieldGrid cols={2}>
          <Field label="Дата" htmlFor="appt-date" required>
            <Input
              id="appt-date"
              type="date"
              value={form.date}
              onChange={(event) => set('date', event.target.value)}
            />
          </Field>
          <Field label="Время" htmlFor="appt-time" required>
            <Input
              id="appt-time"
              type="time"
              value={form.time}
              onChange={(event) => set('time', event.target.value)}
            />
          </Field>
        </FieldGrid>

        <FieldGrid>
          <Field label="Врач" htmlFor="appt-doctor" hint="Справочник Archimed.">
            <Select id="appt-doctor" value={form.doctor_id} onChange={(event) => set('doctor_id', event.target.value)}>
              <option value="">Не выбран</option>
              {doctors.map((doctor) => (
                <option key={doctor.id} value={doctor.id}>
                  {[doctor.name, doctor.name1, doctor.name2].filter(Boolean).join(' ')}
                  {doctor.type ? ` — ${doctor.type}` : ''}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            label="Услуга"
            htmlFor="appt-service"
            hint={
              isArchimed
                ? 'Сохранится в кабинете: в Archimed услугу меняет только регистратура (API v5 это не позволяет).'
                : 'Справочник Archimed.'
            }
          >
            <Select
              id="appt-service"
              value={form.service_id}
              onChange={(event) => set('service_id', event.target.value)}
            >
              <option value="">Не выбрана</option>
              {groups.map((group) => (
                <optgroup key={group.id} label={group.name}>
                  {group.services.map((service) => (
                    <option key={service.id} value={service.id}>
                      {service.name}
                    </option>
                  ))}
                </optgroup>
              ))}
            </Select>
          </Field>
        </FieldGrid>

        <Field label="Комментарий" htmlFor="appt-comment">
          <Textarea
            id="appt-comment"
            rows={3}
            value={form.comment}
            onChange={(event) => set('comment', event.target.value)}
            placeholder="Пожелания пациента, причина обращения и т.п."
          />
        </Field>
      </form>
    </Modal>
  );
}

export default function AdminAppointmentsPage() {
  const { isManager, isAdmin } = useAdminSession();
  const [date, setDate] = useState(todayIso());
  const [allDates, setAllDates] = useState(false);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);

  const [rows, setRows] = useState<AdminAppointment[]>([]);
  const [statuses, setStatuses] = useState<AppointmentStatus[]>([]);
  const [doctors, setDoctors] = useState<ArchimedDoctor[]>([]);
  const [services, setServices] = useState<ApiService[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fallback, setFallback] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);

  const [editor, setEditor] = useState<{ mode: 'create' } | { mode: 'edit'; appointment: AdminAppointment } | null>(null);
  const [editorError, setEditorError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [cancelTarget, setCancelTarget] = useState<AdminAppointment | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<AdminAppointment | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const load = useCallback(async (silent = false) => {
    // Все записии клиники видны только администраторам — не дёргаем API зря.
    if (!isAdmin) {
      setRows([]);
      setLoading(false);
      return;
    }
    if (!silent) setLoading(true);
    setRefreshing(true);
    setError(null);
    try {
      const result = await adminAppointmentsService.list({
        date: allDates ? undefined : date,
        limit: 500,
      });
      setRows(result.data);
      setFallback(result.fallback);
    } catch (loadError) {
      if (isAppointmentAuthError(loadError)) {
        setError('Сессия истекла. Войдите снова.');
      } else {
        setError(loadError instanceof Error ? loadError.message : 'Не удалось загрузить записи.');
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [date, allDates, isAdmin]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const results = await Promise.allSettled([
        archimedService.getDoctors(),
        archimedService.getServices(),
        adminAppointmentsService.statuses(),
      ]);
      if (cancelled) return;
      if (results[0].status === 'fulfilled') setDoctors(results[0].value);
      if (results[1].status === 'fulfilled') setServices(results[1].value);
      if (results[2].status === 'fulfilled') setStatuses(results[2].value);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    setPage(1);
  }, [date, allDates, query, statusFilter]);

  const statusOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const status of statuses) {
      map.set(String(status.id), status.name);
    }
    for (const row of rows) {
      if (!map.has(String(row.status_id))) {
        map.set(String(row.status_id), appointmentStatusMeta(row.status_id, row.status_name).label);
      }
    }
    return Array.from(map.entries());
  }, [statuses, rows]);

  const filtered = useMemo(() => {
    const needle = query.toLowerCase().trim();
    return rows
      .filter((row) => {
        if (statusFilter && String(row.status_id) !== statusFilter) return false;
        if (!needle) return true;
        return [row.patient_name, row.patient_phone, row.doctor_name, row.doctor_specialty, row.service_name, String(row.id)]
          .join(' ')
          .toLowerCase()
          .includes(needle);
      })
      .sort((a, b) => `${b.date}T${b.time}`.localeCompare(`${a.date}T${a.time}`));
  }, [rows, query, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const visible = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const openCreate = () => {
    setEditorError(null);
    setEditor({ mode: 'create' });
  };

  const openEdit = (appointment: AdminAppointment) => {
    setEditorError(null);
    setEditor({ mode: 'edit', appointment });
  };

  const handleSave = async (input: AppointmentInput) => {
    if (!editor) return;
    setBusy(true);
    setEditorError(null);
    try {
      if (editor.mode === 'create') {
        await adminAppointmentsService.create(input);
        setNotice(`Запись для ${input.patient_name} создана.`);
      } else {
        const updated = await adminAppointmentsService.update(editor.appointment.id, input);
        setNotice(`Запись №${editor.appointment.id} обновлена.`);
        // Бэкенд мог сохранить изменение только локально (Archimed отклонил) —
        // показываем жёлтое предупреждение из archimed_sync_warning.
        if (updated.archimed_sync_warning) setWarning(updated.archimed_sync_warning);
      }
      setEditor(null);
      await load(true);
    } catch (saveError) {
      if (isAppointmentBackendMissing(saveError)) {
        setEditorError(
          'Бэкенд пока не поддерживает создание/изменение записей из кабинета. Нужны admin-endpoints /api/admin/appointments (см. ТЗ для бэкенда).',
        );
      } else if (isAppointmentAuthError(saveError)) {
        setEditorError('Сессия истекла. Войдите снова.');
      } else {
        setEditorError(saveError instanceof Error ? saveError.message : 'Не удалось сохранить запись.');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleCancel = async () => {
    if (!cancelTarget) return;
    setBusy(true);
    setActionError(null);
    try {
      await adminAppointmentsService.cancel(cancelTarget.id, cancelReason);
      setCancelTarget(null);
      setCancelReason('');
      setNotice(`Запись №${cancelTarget.id} отменена.`);
      await load(true);
    } catch (cancelError) {
      setActionError(
        isAppointmentBackendMissing(cancelError)
          ? 'Бэкенд пока не поддерживает отмену записей. Нужен endpoint POST /api/admin/appointments/:id/cancel.'
          : cancelError instanceof Error
            ? cancelError.message
            : 'Не удалось отменить запись.',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    setActionError(null);
    try {
      await adminAppointmentsService.remove(deleteTarget.id);
      setDeleteTarget(null);
      setEditor(null);
      setNotice(`Запись №${deleteTarget.id} удалена.`);
      await load(true);
    } catch (deleteError) {
      setActionError(
        isAppointmentBackendMissing(deleteError)
          ? 'Бэкенд пока не поддерживает удаление записей. Нужен endpoint DELETE /api/admin/appointments/:id.'
          : deleteError instanceof Error
            ? deleteError.message
            : 'Не удалось удалить запись.',
      );
    } finally {
      setBusy(false);
    }
  };

  if (!isAdmin) {
    return (
      <div>
        <PageHeader
          title="Записи на приём"
          description="Полный список записей клиники доступен только администраторам."
        />
        <Card>
          <EmptyState
            title="Недостаточно прав"
            description="Раздел «Записи» виден только администраторам. Если вам нужны записи — обратитесь к администратору клиники."
          />
        </Card>
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title="Записи на приём"
        description="Записи из Archimed — только просмотр. Созданные в кабинете можно изменять, отменять и удалять."
        actions={
          <>
            <Button onClick={() => void load()} disabled={refreshing}>
              {refreshing ? 'Обновляем…' : 'Обновить'}
            </Button>
            {isManager && (
              <Button variant="primary" onClick={openCreate}>
                + Новая запись
              </Button>
            )}
          </>
        }
      />

      {notice && (
        <Alert tone="success" className="mb-4" onClose={() => setNotice(null)}>
          {notice}
        </Alert>
      )}
      {warning && (
        <Alert tone="warning" className="mb-4" onClose={() => setWarning(null)}>
          {warning}
        </Alert>
      )}
      {error && (
        <Alert tone="error" className="mb-4" onClose={() => setError(null)}>
          {error}
        </Alert>
      )}
      {actionError && (
        <Alert tone="error" className="mb-4" onClose={() => setActionError(null)}>
          {actionError}
        </Alert>
      )}
      {fallback && (
        <Alert tone="info" className="mb-4">
          Показаны будущие записи через существующий endpoint. Фильтр по прошедшим датам и
          расширенный поиск заработают после обновления бэкенда.
        </Alert>
      )}
      <Alert tone="info" className="mb-4">
        Изменения в записях с меткой <span className="font-semibold">Archimed</span> отправляются в
        медицинскую систему. Если Archimed отклонит правку (например, приём уже завершён), бэкенд
        покажет причину. Записи с меткой <span className="font-semibold">Локальная</span> хранятся
        только в кабинете.
      </Alert>

      <Card>
        <Toolbar>
          <div className="flex flex-col gap-3 lg:flex-row lg:items-end">
            <div className="flex-1">
              <label className={labelClass} htmlFor="appointments-search">Поиск</label>
              <Input
                id="appointments-search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Пациент, телефон, врач, услуга или номер записи"
              />
            </div>
            <div className="w-full lg:w-44">
              <label className={labelClass} htmlFor="appointments-date">Дата</label>
              <Input
                id="appointments-date"
                type="date"
                value={date}
                disabled={allDates}
                onChange={(event) => setDate(event.target.value)}
              />
            </div>
            <div className="w-full lg:w-48">
              <label className={labelClass} htmlFor="appointments-status">Статус</label>
              <Select
                id="appointments-status"
                value={statusFilter}
                onChange={(event) => setStatusFilter(event.target.value)}
              >
                <option value="">Все статусы</option>
                {statusOptions.map(([id, name]) => (
                  <option key={id} value={id}>{name}</option>
                ))}
              </Select>
            </div>
            <div className="flex flex-wrap items-center gap-2 pb-0.5">
              <Button size="sm" onClick={() => { setAllDates(false); setDate(todayIso()); }}>
                Сегодня
              </Button>
              <label className="inline-flex items-center gap-2 rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-700">
                <input
                  type="checkbox"
                  checked={allDates}
                  onChange={(event) => setAllDates(event.target.checked)}
                  className="h-4 w-4 rounded border-gray-300 text-primary focus:ring-primary"
                />
                Все даты
              </label>
            </div>
          </div>
          <p className="text-xs text-gray-500">
            Найдено: {filtered.length}. Записей в загруженном списке: {rows.length}.
          </p>
        </Toolbar>

        {loading ? (
          <Spinner label="Загружаем записи…" />
        ) : visible.length === 0 ? (
          <EmptyState
            title="Записей не найдено"
            description="Измените дату или сбросьте фильтры."
            action={
              isManager ? (
                <Button onClick={openCreate} variant="primary">Создать запись</Button>
              ) : undefined
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="bg-gray-50 text-[11px] uppercase tracking-wide text-gray-500">
                <tr>
                  <th className="px-2.5 py-2.5 font-medium sm:px-3">Запись</th>
                  <th className="px-2.5 py-2.5 font-medium sm:px-3">Пациент</th>
                  <th className="hidden px-2.5 py-2.5 font-medium sm:table-cell sm:px-3">Врач</th>
                  <th className="hidden px-2.5 py-2.5 font-medium md:table-cell sm:px-3">Услуга</th>
                  <th className="px-2.5 py-2.5 font-medium sm:px-3">Статус</th>
                  {isManager && <th className="px-2.5 py-2.5 text-right font-medium sm:px-3">Действия</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {visible.map((appointment) => {
                  const status = appointmentStatusMeta(appointment.status_id, appointment.status_name);
                  return (
                    <tr key={appointment.id} className="align-top hover:bg-gray-50">
                      <td className="px-2.5 py-2.5 sm:px-3">
                        <div className="font-semibold whitespace-nowrap text-dark">{formatDateShort(appointment.date)}</div>
                        <div className="text-xs whitespace-nowrap text-gray-500">{formatTime(appointment.time)}</div>
                        <div className="font-mono text-[10px] text-gray-400">№{appointment.id}</div>
                      </td>
                      <td className="min-w-[120px] px-2.5 py-2.5 sm:min-w-[140px] sm:px-3">
                        <div className="font-medium text-gray-900">{appointment.patient_name || '—'}</div>
                        <div className="text-xs text-gray-500">{appointment.patient_phone || '—'}</div>
                        {appointment.patient_email && (
                          <div className="truncate text-xs text-gray-400">{appointment.patient_email}</div>
                        )}
                      </td>
                      <td className="hidden min-w-[140px] px-2.5 py-2.5 text-gray-700 sm:table-cell sm:min-w-[160px] sm:px-3">
                        {appointment.doctor_name || '—'}
                        {appointment.doctor_specialty && (
                          <div className="text-xs text-gray-500">{appointment.doctor_specialty}</div>
                        )}
                        {appointment.room_name && (
                          <div className="text-xs text-gray-400">Каб. {appointment.room_name}</div>
                        )}
                      </td>
                      <td className="hidden min-w-[120px] px-2.5 py-2.5 md:table-cell md:max-w-[180px] sm:px-3">
                        <span
                          className={`line-clamp-2 ${
                            appointment.service_id == null
                              ? 'italic text-gray-400'
                              : 'text-gray-600'
                          }`}
                        >
                          {appointment.service_name || 'Не указана'}
                        </span>
                      </td>
                      <td className="px-2.5 py-2.5 sm:px-3">
                        <span className={`inline-flex whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium ${status.className}`}>
                          {status.label}
                        </span>
                        <span
                          className={`mt-1 inline-flex whitespace-nowrap rounded-full px-1.5 py-0.5 text-[10px] font-medium ${
                            appointment.source === 'local' ? 'bg-amber-100 text-amber-800' : 'bg-blue-50 text-blue-600'
                          }`}
                        >
                          {appointment.source === 'local' ? 'Локальная' : 'Archimed'}
                        </span>
                      </td>
                      {isManager && (
                        <td className="px-2.5 py-2.5 text-right sm:px-3">
                          <div className="flex flex-wrap justify-end gap-1">
                            <Button size="sm" onClick={() => openEdit(appointment)}>Изменить</Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              className="text-red-600 hover:bg-red-50"
                              onClick={() => {
                                setActionError(null);
                                setCancelReason('');
                                setCancelTarget(appointment);
                              }}
                            >
                              Отменить
                            </Button>
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <Pagination page={safePage} totalPages={totalPages} onChange={setPage} />
      </Card>

      {isManager && editor && (
        <AppointmentEditor
          key={editor.mode === 'edit' ? `edit-${editor.appointment.id}` : 'create'}
          initial={editor.mode === 'edit' ? editor.appointment : undefined}
          doctors={doctors}
          services={services}
          defaultDate={allDates ? todayIso() : date}
          busy={busy}
          error={editorError}
          onClose={() => {
            if (!busy) {
              setEditor(null);
              setEditorError(null);
            }
          }}
          onSubmit={(input) => void handleSave(input)}
          onDelete={
            editor.mode === 'edit'
              ? () => {
                  setActionError(null);
                  setDeleteTarget(editor.appointment);
                }
              : undefined
          }
        />
      )}

      <Modal
        open={Boolean(cancelTarget)}
        title={cancelTarget ? `Отменить запись №${cancelTarget.id}?` : 'Отменить запись'}
        onClose={() => {
          if (!busy) setCancelTarget(null);
        }}
        size="sm"
        footer={
          <>
            <Button onClick={() => setCancelTarget(null)} disabled={busy}>Не отменять</Button>
            <Button variant="danger" onClick={() => void handleCancel()} disabled={busy}>
              {busy ? 'Отменяем…' : 'Отменить запись'}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <p className="text-sm text-gray-700">
            {cancelTarget?.patient_name || 'Пациент'} · {cancelTarget ? formatDateShort(cancelTarget.date) : ''}{' '}
            {cancelTarget ? formatTime(cancelTarget.time) : ''}
          </p>
          <Field label="Причина отмены" htmlFor="cancel-reason" hint="Необязательно. Попадёт в комментарий к талону.">
            <Textarea
              id="cancel-reason"
              rows={3}
              value={cancelReason}
              onChange={(event) => setCancelReason(event.target.value)}
              placeholder="Например: пациент перенёс приём по телефону"
            />
          </Field>
          {actionError && <Alert tone="error">{actionError}</Alert>}
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Удалить запись?"
        message={
          <>
            Запись №{deleteTarget?.id} ({deleteTarget?.patient_name}) будет удалена.
            {deleteTarget?.source === 'archimed'
              ? ' Талон также будет удалён в медицинской системе Archimed.'
              : ' Он хранится только в базе кабинета.'}
          </>
        }
        confirmLabel="Удалить"
        busy={busy}
        onConfirm={() => void handleDelete()}
        onClose={() => {
          if (!busy) setDeleteTarget(null);
        }}
      />
      {!isManager && (
        <p className="mt-3 text-xs text-gray-500">
          Для роли «Врач» доступны только записи, привязанные к вашему профилю Archimed.
        </p>
      )}
    </div>
  );
}
