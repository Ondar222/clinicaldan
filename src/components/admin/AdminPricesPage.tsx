'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import adminCatalogService, {
  AdminCatalogError,
  isCatalogAuthError,
} from '../../services/adminCatalog';
import archimedService from '../../services/archimed';
import type { ApiService } from '../../types/cms';
import { useAdminSession } from './AdminShell';
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  PageHeader,
  Spinner,
  StatCard,
  Toolbar,
  labelClass,
} from './ui';
import { downloadCsv, formatMoney, normalizeText, upsertById } from './utils';

function isCatalogMissing(error: unknown): boolean {
  return (
    error instanceof AdminCatalogError &&
    (error.status === 404 || error.status === 405 || error.status === 501)
  );
}

interface PriceDraft {
  base_cost: string;
  cito_cost: string;
}

export default function AdminPricesPage() {
  const { isManager } = useAdminSession();
  const [services, setServices] = useState<ApiService[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [backendMissing, setBackendMissing] = useState(false);
  const [query, setQuery] = useState('');
  const [onlyVisible, setOnlyVisible] = useState(false);

  const [editingId, setEditingId] = useState<number | null>(null);
  const [draft, setDraft] = useState<PriceDraft>({ base_cost: '', cito_cost: '' });
  const [savingId, setSavingId] = useState<number | null>(null);

  const load = useCallback(async (force = false) => {
    setError(null);
    try {
      const list = force ? await archimedService.refreshServicesNow() : await archimedService.getServices();
      setServices(list);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Не удалось загрузить прайс.');
    }
  }, []);

  useEffect(() => {
    setLoading(true);
    void load().finally(() => setLoading(false));
  }, [load]);

  const filtered = useMemo(() => {
    const needle = normalizeText(query);
    return services
      .filter((service) => {
        if (onlyVisible && service.price_web_visible === false) return false;
        if (!needle) return true;
        return normalizeText([service.name, service.code, service.group_name].join(' ')).includes(needle);
      })
      .sort((a, b) =>
        (a.group_name || '').localeCompare(b.group_name || '', 'ru') ||
        a.name.localeCompare(b.name, 'ru'),
      );
  }, [services, query, onlyVisible]);

  const grouped = useMemo(() => {
    const map = new Map<string, { name: string; items: ApiService[] }>();
    for (const service of filtered) {
      const key = String(service.group_id ?? 0);
      const group = map.get(key) ?? {
        name: service.group_name || 'Без группы',
        items: [],
      };
      group.items.push(service);
      map.set(key, group);
    }
    return Array.from(map.entries()).sort((a, b) => a[1].name.localeCompare(b[1].name, 'ru'));
  }, [filtered]);

  const average = useMemo(() => {
    if (filtered.length === 0) return 0;
    const sum = filtered.reduce((acc, service) => acc + Number(service.base_cost || 0), 0);
    return Math.round((sum / filtered.length) * 100) / 100;
  }, [filtered]);

  const startEdit = (service: ApiService) => {
    setEditingId(service.id);
    setDraft({
      base_cost: String(service.base_cost ?? 0),
      cito_cost: String(service.cito_cost ?? 0),
    });
  };

  const cancelEdit = () => {
    setEditingId(null);
    setDraft({ base_cost: '', cito_cost: '' });
  };

  const savePrice = async (service: ApiService) => {
    const base = Number(draft.base_cost.replace(',', '.'));
    const cito = Number(draft.cito_cost.replace(',', '.'));
    if (!Number.isFinite(base) || base < 0) {
      setError('Базовая цена должна быть неотрицательным числом.');
      return;
    }
    if (!Number.isFinite(cito) || cito < 0) {
      setError('Срочная цена должна быть неотрицательным числом.');
      return;
    }

    setSavingId(service.id);
    setError(null);
    try {
      const saved = await adminCatalogService.updateService(service.id, {
        base_cost: base,
        cito_cost: cito,
      });
      setServices((current) => upsertById(current, { ...service, ...saved, base_cost: base, cito_cost: cito }));
      setNotice(`Цена услуги «${service.name}» обновлена.`);
      setBackendMissing(false);
      cancelEdit();
    } catch (saveError) {
      if (isCatalogMissing(saveError)) {
        setBackendMissing(true);
      } else if (isCatalogAuthError(saveError)) {
        setError('Сессия истекла. Войдите снова.');
      } else {
        setError(saveError instanceof Error ? saveError.message : 'Не удалось сохранить цену.');
      }
    } finally {
      setSavingId(null);
    }
  };

  const exportCsv = () => {
    const rows: Array<Array<string | number>> = [
      ['Группа', 'Код', 'Услуга', 'Базовая цена', 'Срочная цена', 'Длительность, мин'],
      ...filtered.map((service) => [
        service.group_name || '',
        service.code || '',
        service.name || '',
        service.base_cost ?? 0,
        service.cito_cost ?? 0,
        service.duration ?? 0,
      ]),
    ];
    downloadCsv(`price-${new Date().toISOString().slice(0, 10)}.csv`, rows);
  };

  return (
    <div>
      <PageHeader
        title="Прайс"
        description="Цены услуг по группам. Изменения сохраняются как оверрайды поверх Archimed."
        actions={
          <>
            <Button onClick={exportCsv}>Экспорт CSV</Button>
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
          </>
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
          Изменение цен требует backend-endpoint <span className="font-mono">PATCH /api/admin/catalog/services/:id</span>.
          Передайте разработчику ТЗ <span className="font-mono">ADMIN_PANEL_BACKEND_TZ.md</span>.
        </Alert>
      )}

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Позиций в прайсе" value={filtered.length} tone="primary" />
        <StatCard label="Групп" value={grouped.length} />
        <StatCard label="Средняя цена" value={formatMoney(average)} />
        <StatCard
          label="Скрыто с сайта"
          value={services.filter((service) => service.price_web_visible === false).length}
        />
      </div>

      <Card>
        <Toolbar>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="flex-1">
              <label className={labelClass} htmlFor="prices-search">Поиск</label>
              <Input
                id="prices-search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Услуга, код или группа"
              />
            </div>
            <label className="inline-flex items-center gap-2 rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-700">
              <input
                type="checkbox"
                checked={onlyVisible}
                onChange={(event) => setOnlyVisible(event.target.checked)}
                className="h-4 w-4 rounded border-gray-300 text-primary focus:ring-primary"
              />
              Только на сайте
            </label>
          </div>
          <p className="text-xs text-gray-500">
            Найдено {filtered.length} из {services.length}.
            {isManager ? ' Нажмите «Изменить цену», чтобы отредактировать стоимость.' : ' Редактирование доступно только сотрудникам с правами управления.'}
          </p>
        </Toolbar>

        {loading ? (
          <Spinner label="Загружаем прайс…" />
        ) : grouped.length === 0 ? (
          <EmptyState
            title="Позиции не найдены"
            description="Измените поисковый запрос или обновите прайс из Archimed."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="bg-gray-50 text-[11px] uppercase tracking-wide text-gray-500">
                <tr>
                  <th className="min-w-[140px] px-2.5 py-2.5 font-medium sm:min-w-[180px] sm:px-3">Услуга</th>
                  <th className="hidden px-2.5 py-2.5 font-medium md:table-cell sm:px-3">Код</th>
                  <th className="px-2.5 py-2.5 font-medium sm:px-3">Базовая цена</th>
                  <th className="hidden px-2.5 py-2.5 font-medium md:table-cell sm:px-3">Срочная</th>
                  <th className="hidden px-2.5 py-2.5 font-medium lg:table-cell sm:px-3">Мин</th>
                  <th className="px-2.5 py-2.5 font-medium sm:px-3">Сайт</th>
                  {isManager && <th className="px-2.5 py-2.5 text-right font-medium sm:px-3">Прайс</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {grouped.map(([groupId, group]) => (
                  <FragmentGroup
                    key={groupId}
                    name={group.name}
                    count={group.items.length}
                    isManager={isManager}
                    editingId={editingId}
                    draft={draft}
                    savingId={savingId}
                    onDraftChange={setDraft}
                    onStartEdit={startEdit}
                    onCancelEdit={cancelEdit}
                    onSave={(service) => void savePrice(service)}
                    items={group.items}
                  />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

function FragmentGroup({
  name,
  count,
  items,
  isManager,
  editingId,
  draft,
  savingId,
  onDraftChange,
  onStartEdit,
  onCancelEdit,
  onSave,
}: {
  name: string;
  count: number;
  items: ApiService[];
  isManager: boolean;
  editingId: number | null;
  draft: PriceDraft;
  savingId: number | null;
  onDraftChange: (draft: PriceDraft) => void;
  onStartEdit: (service: ApiService) => void;
  onCancelEdit: () => void;
  onSave: (service: ApiService) => void;
}) {
  return (
    <>
      <tr className="bg-gray-50/80">
        <td colSpan={isManager ? 7 : 6} className="px-2.5 py-2 text-[11px] font-semibold uppercase tracking-wide text-gray-500 sm:px-3">
          {name} <span className="font-normal normal-case text-gray-400">· {count}</span>
        </td>
      </tr>
      {items.map((service) => {
        const editing = editingId === service.id;
        const saving = savingId === service.id;
        return (
          <tr key={service.id} className="hover:bg-gray-50">
            <td className="px-2.5 py-2.5 sm:px-3">
              <div className="font-medium text-gray-900">{service.name || '—'}</div>
              {service.altname && <div className="text-xs text-gray-500">{service.altname}</div>}
            </td>
            <td className="hidden whitespace-nowrap px-2.5 py-2.5 font-mono text-xs text-gray-500 md:table-cell sm:px-3">
              {service.code || '—'}
            </td>
            <td className="whitespace-nowrap px-2.5 py-2.5 sm:px-3">
              {editing ? (
                <Input
                  type="number"
                  min="0"
                  step="0.01"
                  className="w-24 sm:w-28"
                  value={draft.base_cost}
                  onChange={(event) => onDraftChange({ ...draft, base_cost: event.target.value })}
                  aria-label={`Базовая цена ${service.name}`}
                />
              ) : (
                <span className="font-medium text-gray-900">{formatMoney(service.base_cost)}</span>
              )}
            </td>
            <td className="hidden whitespace-nowrap px-2.5 py-2.5 md:table-cell sm:px-3">
              {editing ? (
                <Input
                  type="number"
                  min="0"
                  step="0.01"
                  className="w-24 sm:w-28"
                  value={draft.cito_cost}
                  onChange={(event) => onDraftChange({ ...draft, cito_cost: event.target.value })}
                  aria-label={`Срочная цена ${service.name}`}
                />
              ) : (
                <span className="text-gray-600">
                  {service.cito_cost ? formatMoney(service.cito_cost) : '—'}
                </span>
              )}
            </td>
            <td className="hidden whitespace-nowrap px-2.5 py-2.5 text-gray-600 lg:table-cell sm:px-3">{service.duration || '—'}</td>
            <td className="whitespace-nowrap px-2.5 py-2.5 sm:px-3">
              <Badge tone={service.price_web_visible === false ? 'gray' : 'green'}>
                {service.price_web_visible === false ? 'Скрыта' : 'На сайте'}
              </Badge>
            </td>
            {isManager && (
              <td className="whitespace-nowrap px-2.5 py-2.5 text-right sm:px-3">
                {editing ? (
                  <div className="flex flex-wrap justify-end gap-1">
                    <Button size="sm" variant="primary" onClick={() => onSave(service)} disabled={saving}>
                      {saving ? '…' : 'Сохранить'}
                    </Button>
                    <Button size="sm" variant="ghost" onClick={onCancelEdit} disabled={saving}>
                      Отмена
                    </Button>
                  </div>
                ) : (
                  <Button size="sm" onClick={() => onStartEdit(service)}>Изменить цену</Button>
                )}
              </td>
            )}
          </tr>
        );
      })}
    </>
  );
}
