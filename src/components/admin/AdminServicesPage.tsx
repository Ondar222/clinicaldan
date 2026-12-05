'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import adminCatalogService, {
  AdminCatalogError,
  isCatalogAuthError,
  type ServiceInput,
} from '../../services/adminCatalog';
import archimedService from '../../services/archimed';
import type { ApiService } from '../../types/cms';
import { ServiceEditor } from '../ArchimedAdminPanel';
import { useAdminSession } from './AdminShell';
import {
  Alert,
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  Input,
  PageHeader,
  Pagination,
  Select,
  Spinner,
  StatCard,
  Toolbar,
  labelClass,
} from './ui';
import { formatMoney, normalizeText, upsertById } from './utils';

const PAGE_SIZE = 15;

function isCatalogMissing(error: unknown): boolean {
  return (
    error instanceof AdminCatalogError &&
    (error.status === 404 || error.status === 405 || error.status === 501)
  );
}

export default function AdminServicesPage() {
  const { isManager } = useAdminSession();
  const [services, setServices] = useState<ApiService[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [backendMissing, setBackendMissing] = useState(false);

  const [query, setQuery] = useState('');
  const [groupFilter, setGroupFilter] = useState('');
  const [visibilityFilter, setVisibilityFilter] = useState('');
  const [page, setPage] = useState(1);

  const [editor, setEditor] = useState<{ id?: number; initial: ServiceInput } | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ApiService | null>(null);

  const load = useCallback(async (force = false) => {
    setError(null);
    try {
      const list = force ? await archimedService.refreshServicesNow() : await archimedService.getServices();
      setServices(list);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Не удалось загрузить услуги.');
    }
  }, []);

  useEffect(() => {
    setLoading(true);
    void load().finally(() => setLoading(false));
  }, [load]);

  useEffect(() => {
    setPage(1);
  }, [query, groupFilter, visibilityFilter]);

  const groups = useMemo(() => {
    const map = new Map<string, string>();
    for (const service of services) {
      const id = String(service.group_id ?? 0);
      if (!map.has(id)) map.set(id, service.group_name || `Группа ${id}`);
    }
    return Array.from(map.entries()).sort((a, b) => a[1].localeCompare(b[1], 'ru'));
  }, [services]);

  const filtered = useMemo(() => {
    const needle = normalizeText(query);
    return services
      .filter((service) => {
        if (groupFilter && String(service.group_id ?? 0) !== groupFilter) return false;
        if (visibilityFilter === 'visible' && service.price_web_visible === false) return false;
        if (visibilityFilter === 'hidden' && service.price_web_visible !== false) return false;
        if (!needle) return true;
        return normalizeText(
          [service.name, service.code, service.altname, service.group_name, service.info].join(' '),
        ).includes(needle);
      })
      .sort((a, b) =>
        (a.group_name || '').localeCompare(b.group_name || '', 'ru') ||
        a.name.localeCompare(b.name, 'ru'),
      );
  }, [services, query, groupFilter, visibilityFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const visible = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const openCreate = () => {
    setSaveError(null);
    setEditor({
      initial: {
        name: '',
        code: '',
        altname: '',
        group_name: '',
        group_id: null,
        base_cost: 0,
        cito_cost: 0,
        duration: 0,
        price_web_visible: true,
        info: '',
      },
    });
  };

  const openEdit = (service: ApiService) => {
    setSaveError(null);
    setEditor({
      id: service.id,
      initial: {
        name: service.name ?? '',
        code: service.code ?? '',
        altname: service.altname ?? '',
        group_name: service.group_name ?? '',
        group_id: service.group_id ?? null,
        base_cost: service.base_cost ?? 0,
        cito_cost: service.cito_cost ?? 0,
        duration: service.duration ?? 0,
        price_web_visible: service.price_web_visible !== false,
        info: service.info ?? '',
      },
    });
  };

  const handleSave = async (input: ServiceInput) => {
    if (!editor) return;
    setBusy(true);
    setSaveError(null);
    try {
      const saved = editor.id
        ? await adminCatalogService.updateService(editor.id, input)
        : await adminCatalogService.createService(input);
      setServices((current) => upsertById(current, saved));
      setEditor(null);
      setNotice(editor.id ? 'Услуга обновлена.' : 'Услуга добавлена.');
      setBackendMissing(false);
    } catch (saveErrorValue) {
      if (isCatalogMissing(saveErrorValue)) {
        setBackendMissing(true);
        setSaveError(
          'Бэкенд пока не реализует CRUD услуг (/api/admin/catalog/services). Нужна доработка по ТЗ.',
        );
      } else if (isCatalogAuthError(saveErrorValue)) {
        setSaveError('Сессия истекла. Войдите снова.');
      } else {
        setSaveError(saveErrorValue instanceof Error ? saveErrorValue.message : 'Не удалось сохранить услугу.');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    setError(null);
    try {
      await adminCatalogService.deleteService(deleteTarget.id);
      setServices((current) => current.filter((service) => service.id !== deleteTarget.id));
      setDeleteTarget(null);
      setNotice('Услуга скрыта из справочника.');
      setBackendMissing(false);
    } catch (deleteError) {
      if (isCatalogMissing(deleteError)) {
        setBackendMissing(true);
        setError('Бэкенд пока не реализует удаление услуг (/api/admin/catalog/services/:id).');
      } else if (isCatalogAuthError(deleteError)) {
        setError('Сессия истекла. Войдите снова.');
      } else {
        setError(deleteError instanceof Error ? deleteError.message : 'Не удалось удалить услугу.');
      }
    } finally {
      setBusy(false);
    }
  };

  const toggleVisibility = async (service: ApiService) => {
    if (!isManager) return;
    setBusy(true);
    setError(null);
    try {
      const saved = await adminCatalogService.updateService(service.id, {
        price_web_visible: service.price_web_visible === false,
      });
      setServices((current) => upsertById(current, { ...service, ...saved }));
      setBackendMissing(false);
    } catch (toggleError) {
      if (isCatalogMissing(toggleError)) {
        setBackendMissing(true);
      } else {
        setError(toggleError instanceof Error ? toggleError.message : 'Не удалось изменить видимость услуги.');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Услуги и прайс"
        description="Справочник услуг Archimed: группы, коды, цены, длительность и публикация на сайте."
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
              <Button variant="primary" onClick={openCreate}>+ Добавить услугу</Button>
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
          Операция не выполнена: на бэкенде ещё нет CRUD-эндпоинтов справочника услуг. Передайте
          разработчику ТЗ <span className="font-mono">ADMIN_PANEL_BACKEND_TZ.md</span>.
        </Alert>
      )}

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Всего услуг" value={services.length} tone="primary" />
        <StatCard label="Групп" value={groups.length} />
      </div>

      <Card>
        <Toolbar>
          <div className="flex flex-col gap-3 lg:flex-row lg:items-end">
            <div className="flex-1">
              <label className={labelClass} htmlFor="services-search">Поиск</label>
              <Input
                id="services-search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Название, код, группа"
              />
            </div>
            <div className="w-full lg:w-60">
              <label className={labelClass} htmlFor="services-group">Группа</label>
              <Select
                id="services-group"
                value={groupFilter}
                onChange={(event) => setGroupFilter(event.target.value)}
              >
                <option value="">Все группы</option>
                {groups.map(([id, name]) => (
                  <option key={id} value={id}>{name}</option>
                ))}
              </Select>
            </div>
            <div className="w-full lg:w-52">
              <label className={labelClass} htmlFor="services-visibility">Публикация</label>
              <Select
                id="services-visibility"
                value={visibilityFilter}
                onChange={(event) => setVisibilityFilter(event.target.value)}
              >
                <option value="">Все услуги</option>
                <option value="visible">На сайте</option>
                <option value="hidden">Скрытые</option>
              </Select>
            </div>
          </div>
          <p className="text-xs text-gray-500">Найдено {filtered.length} из {services.length}.</p>
        </Toolbar>

        {loading ? (
          <Spinner label="Загружаем услуги…" />
        ) : visible.length === 0 ? (
          <EmptyState
            title="Услуги не найдены"
            description="Измените фильтры или обновите справочник из Archimed."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="bg-gray-50 text-[11px] uppercase tracking-wide text-gray-500">
                <tr>
                  <th className="min-w-[140px] px-2.5 py-2.5 font-medium sm:min-w-[180px] sm:px-3">Услуга</th>
                  <th className="hidden px-2.5 py-2.5 font-medium lg:table-cell sm:px-3">Группа</th>
                  <th className="hidden px-2.5 py-2.5 font-medium md:table-cell sm:px-3">Код</th>
                  <th className="px-2.5 py-2.5 font-medium sm:px-3">Цена</th>
                  <th className="hidden px-2.5 py-2.5 font-medium md:table-cell sm:px-3">Срочная</th>
                  <th className="hidden px-2.5 py-2.5 font-medium lg:table-cell sm:px-3">Мин</th>
                  <th className="px-2.5 py-2.5 font-medium sm:px-3">Сайт</th>
                  {isManager && <th className="px-2.5 py-2.5 text-right font-medium sm:px-3">Действия</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {visible.map((service) => (
                  <tr key={service.id} className="hover:bg-gray-50">
                    <td className="px-2.5 py-2.5 sm:px-3">
                      <div className="font-medium text-gray-900">{service.name || '—'}</div>
                      {service.altname && (
                        <div className="text-xs text-gray-500">{service.altname}</div>
                      )}
                    </td>
                    <td className="hidden px-2.5 py-2.5 text-gray-600 lg:table-cell sm:px-3">{service.group_name || '—'}</td>
                    <td className="hidden whitespace-nowrap px-2.5 py-2.5 font-mono text-xs text-gray-500 md:table-cell sm:px-3">
                      {service.code || '—'}
                    </td>
                    <td className="whitespace-nowrap px-2.5 py-2.5 font-medium text-gray-900 sm:px-3">
                      {formatMoney(service.base_cost)}
                    </td>
                    <td className="hidden whitespace-nowrap px-2.5 py-2.5 text-gray-600 md:table-cell sm:px-3">
                      {service.cito_cost ? formatMoney(service.cito_cost) : '—'}
                    </td>
                    <td className="hidden whitespace-nowrap px-2.5 py-2.5 text-gray-600 lg:table-cell sm:px-3">
                      {service.duration || '—'}
                    </td>
                    <td className="whitespace-nowrap px-2.5 py-2.5 sm:px-3">
                      <Badge tone={service.price_web_visible === false ? 'gray' : 'green'}>
                        {service.price_web_visible === false ? 'Скрыта' : 'На сайте'}
                      </Badge>
                    </td>
                    {isManager && (
                      <td className="px-2.5 py-2.5 text-right sm:px-3">
                        <div className="flex flex-wrap justify-end gap-1">
                          <Button size="sm" onClick={() => openEdit(service)}>Изменить</Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => void toggleVisibility(service)}
                            disabled={busy}
                          >
                            {service.price_web_visible === false ? 'Показать' : 'Скрыть'}
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            className="text-red-600 hover:bg-red-50"
                            onClick={() => setDeleteTarget(service)}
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
        <ServiceEditor
          key={`service-${editor.id ?? 'new'}`}
          initial={editor.initial}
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
        title="Удалить услугу?"
        message={
          <>
            Услуга «{deleteTarget?.name}» будет скрыта из справочника и с сайта. Данные Archimed
            при этом не изменяются.
          </>
        }
        confirmLabel="Скрыть услугу"
        busy={busy}
        onConfirm={() => void handleDelete()}
        onClose={() => {
          if (!busy) setDeleteTarget(null);
        }}
      />
    </div>
  );
}
