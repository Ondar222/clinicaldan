'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import adminCatalogService, {
  AdminCatalogError,
  isCatalogAuthError,
  type DoctorInput,
} from '../../services/adminCatalog';
import archimedService from '../../services/archimed';
import type { ArchimedDoctor } from '../../types/cms';
import { DoctorEditor } from '../ArchimedAdminPanel';
import { useAdminSession } from './AdminShell';
import {
  Alert,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  Input,
  PageHeader,
  Pagination,
  Spinner,
  StatCard,
  Toolbar,
  labelClass,
} from './ui';
import { doctorFullName, doctorPhotoUrl, normalizeText, upsertById } from './utils';

const PAGE_SIZE = 15;

function isCatalogMissing(error: unknown): boolean {
  return (
    error instanceof AdminCatalogError &&
    (error.status === 404 || error.status === 405 || error.status === 501)
  );
}

export default function AdminDoctorsPage() {
  const { isManager } = useAdminSession();
  const [doctors, setDoctors] = useState<ArchimedDoctor[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [backendMissing, setBackendMissing] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);

  const [editor, setEditor] = useState<{
    id?: number;
    initial: DoctorInput;
    currentPhotoUrl: string | null;
  } | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ArchimedDoctor | null>(null);

  const load = useCallback(async (force = false) => {
    setError(null);
    try {
      const list = force ? await archimedService.refreshDoctorsNow() : await archimedService.getDoctors();
      setDoctors(list);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Не удалось загрузить врачей.');
    }
  }, []);

  useEffect(() => {
    setLoading(true);
    void load().finally(() => setLoading(false));
  }, [load]);

  useEffect(() => archimedService.subscribeDoctors((list) => {
    if (Array.isArray(list) && list.length > 0) setDoctors(list);
  }), []);

  useEffect(() => {
    setPage(1);
  }, [query]);

  const filtered = useMemo(() => {
    const needle = normalizeText(query);
    return doctors.filter((doctor) => {
      if (!needle) return true;
      return normalizeText(
        [
          doctorFullName(doctor),
          doctor.type,
          doctor.branch,
          doctor.category,
          doctor.phone,
          ...(doctor.types ?? []).map((type) => type.name),
        ].join(' '),
      ).includes(needle);
    });
  }, [doctors, query]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const visible = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const branches = useMemo(
    () => new Set(doctors.map((doctor) => doctor.branch).filter(Boolean)).size,
    [doctors],
  );
  const specialities = useMemo(
    () => new Set(doctors.map((doctor) => doctor.type).filter(Boolean)).size,
    [doctors],
  );

  const openCreate = () => {
    setSaveError(null);
    setEditor({
      currentPhotoUrl: null,
      initial: { name: '', name1: '', name2: '', type: '', branch: '', category: '', phone: '', info: '' },
    });
  };

  const openEdit = (doctor: ArchimedDoctor) => {
    setSaveError(null);
    setEditor({
      id: doctor.id,
      currentPhotoUrl: doctorPhotoUrl(doctor),
      initial: {
        name: doctor.name ?? '',
        name1: doctor.name1 ?? '',
        name2: doctor.name2 ?? '',
        type: doctor.type ?? '',
        branch: doctor.branch ?? '',
        category: doctor.category ?? '',
        phone: doctor.phone ?? '',
        info: doctor.info ?? '',
      },
    });
  };

  const handleSave = async (input: DoctorInput) => {
    if (!editor) return;
    setBusy(true);
    setSaveError(null);
    try {
      const saved = editor.id
        ? await adminCatalogService.updateDoctor(editor.id, input)
        : await adminCatalogService.createDoctor(input);
      setDoctors((current) => upsertById(current, saved));
      setEditor(null);
      setNotice(editor.id ? 'Данные врача обновлены.' : 'Врач добавлен.');
      setBackendMissing(false);
    } catch (saveErrorValue) {
      if (isCatalogMissing(saveErrorValue)) {
        setBackendMissing(true);
        setSaveError(
          'Бэкенд пока не реализует CRUD врачей (/api/admin/catalog/doctors). Нужна доработка по ТЗ.',
        );
      } else if (isCatalogAuthError(saveErrorValue)) {
        setSaveError('Сессия истекла. Войдите снова.');
      } else {
        setSaveError(saveErrorValue instanceof Error ? saveErrorValue.message : 'Не удалось сохранить врача.');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    setSaveError(null);
    try {
      await adminCatalogService.deleteDoctor(deleteTarget.id);
      setDoctors((current) => current.filter((doctor) => doctor.id !== deleteTarget.id));
      setDeleteTarget(null);
      setNotice('Врач скрыт из справочника.');
      setBackendMissing(false);
    } catch (deleteError) {
      if (isCatalogMissing(deleteError)) {
        setBackendMissing(true);
        setError('Бэкенд пока не реализует удаление врачей (/api/admin/catalog/doctors/:id).');
      } else if (isCatalogAuthError(deleteError)) {
        setError('Сессия истекла. Войдите снова.');
      } else {
        setError(deleteError instanceof Error ? deleteError.message : 'Не удалось удалить врача.');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Врачи"
        description="Справочник специалистов. Изменения хранятся как оверрайды поверх Archimed."
        actions={
          isManager ? (
            <>
              <Button
                onClick={() => {
                  setRefreshing(true);
                  setError(null);
                  void load(true).finally(() => setRefreshing(false));
                }}
                disabled={refreshing}
              >
                {refreshing ? 'Обновляем…' : 'Обновить из Archimed'}
              </Button>
              <Button variant="primary" onClick={openCreate}>+ Добавить врача</Button>
            </>
          ) : undefined
        }
      />

      {notice && (
        <Alert tone="success" className="mb-4" onClose={() => setNotice(null)}>{notice}</Alert>
      )}
      {error && (
        <Alert tone="error" className="mb-4" onClose={() => setError(null)}>{error}</Alert>
      )}
      {backendMissing && (
        <Alert tone="warning" className="mb-4" onClose={() => setBackendMissing(false)}>
          Операция не выполнена: на бэкенде ещё нет CRUD-эндпоинтов справочника врачей. Передайте
          разработчику ТЗ <span className="font-mono">ADMIN_PANEL_BACKEND_TZ.md</span>.
        </Alert>
      )}

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Всего врачей" value={doctors.length} tone="primary" />
        <StatCard label="Специальностей" value={specialities} />
        <StatCard label="Отделений" value={branches} />
        <StatCard label="В фильтре" value={filtered.length} />
      </div>

      <Card>
        <Toolbar>
          <div>
            <label className={labelClass} htmlFor="doctors-search">Поиск</label>
            <Input
              id="doctors-search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="ФИО, специальность, отделение, телефон"
            />
          </div>
          <p className="text-xs text-gray-500">Найдено {filtered.length} из {doctors.length}.</p>
        </Toolbar>

        {loading ? (
          <Spinner label="Загружаем врачей…" />
        ) : visible.length === 0 ? (
          <EmptyState
            title="Врачи не найдены"
            description="Измените поисковый запрос или обновите справочник из Archimed."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="bg-gray-50 text-[11px] uppercase tracking-wide text-gray-500">
                <tr>
                  <th className="px-2.5 py-2.5 font-medium sm:px-3">Фото</th>
                  <th className="min-w-[140px] px-2.5 py-2.5 font-medium sm:min-w-[160px] sm:px-3">ФИО</th>
                  <th className="hidden px-2.5 py-2.5 font-medium md:table-cell sm:px-3">Отделение</th>
                  <th className="hidden px-2.5 py-2.5 font-medium lg:table-cell sm:px-3">Категория</th>
                  <th className="hidden px-2.5 py-2.5 font-medium lg:table-cell sm:px-3">Телефон</th>
                  {isManager && <th className="px-2.5 py-2.5 text-right font-medium sm:px-3">Действия</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {visible.map((doctor) => (
                  <tr key={doctor.id} className="hover:bg-gray-50">
                    <td className="px-2.5 py-2.5 sm:px-3">
                      <div className="h-10 w-10 overflow-hidden rounded-full border border-gray-200 bg-gray-100">
                        {doctorPhotoUrl(doctor) ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={doctorPhotoUrl(doctor) as string}
                            alt={doctorFullName(doctor)}
                            loading="lazy"
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center text-sm text-gray-400">
                            {(doctorFullName(doctor).charAt(0) || '—').toUpperCase()}
                          </div>
                        )}
                      </div>
                    </td>
                    <td className="px-2.5 py-2.5 sm:px-3">
                      <div className="font-medium text-gray-900">{doctorFullName(doctor) || '—'}</div>
                      <div className="text-xs text-gray-500">{doctor.type || '—'}</div>
                      {doctor.types && doctor.types.length > 0 && (
                        <div className="mt-0.5 text-[11px] text-gray-400">
                          {doctor.types.map((type) => type.name).join(', ')}
                        </div>
                      )}
                    </td>
                    <td className="hidden px-2.5 py-2.5 text-gray-600 md:table-cell sm:px-3">{doctor.branch || '—'}</td>
                    <td className="hidden px-2.5 py-2.5 text-gray-600 lg:table-cell sm:px-3">{doctor.category || '—'}</td>
                    <td className="hidden whitespace-nowrap px-2.5 py-2.5 text-gray-600 lg:table-cell sm:px-3">{doctor.phone || '—'}</td>
                    {isManager && (
                      <td className="px-2.5 py-2.5 text-right sm:px-3">
                        <div className="flex flex-wrap justify-end gap-1">
                          <Button size="sm" onClick={() => openEdit(doctor)}>Изменить</Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            className="text-red-600 hover:bg-red-50"
                            onClick={() => setDeleteTarget(doctor)}
                          >
                            Удалить
                          </Button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pagination page={safePage} totalPages={totalPages} onChange={setPage} />
      </Card>

      {editor && (
        <DoctorEditor
          key={`doctor-${editor.id ?? 'new'}`}
          initial={editor.initial}
          currentPhotoUrl={editor.currentPhotoUrl}
          onUploadPhoto={async (file) => adminCatalogService.uploadDoctorPhoto(file, file.name)}
          submitting={busy}
          error={saveError}
          onClose={() => {
            if (!busy) {
              setEditor(null);
              setSaveError(null);
            }
          }}
          onSubmit={(input) => void handleSave(input)}
        />
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Удалить врача?"
        message={
          <>
            Врач «{deleteTarget ? doctorFullName(deleteTarget) : ''}» будет скрыт из справочника и с
            сайта. Записи Archimed при этом не изменяются.
          </>
        }
        confirmLabel="Скрыть врача"
        busy={busy}
        onConfirm={() => void handleDelete()}
        onClose={() => {
          if (!busy) setDeleteTarget(null);
        }}
      />
    </div>
  );
}
