'use client';

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import certificateAdminService, {
  CertificateApiError,
  isCertificateBackendMissing,
  type AdminCertificate,
  type CertificateRedeemOperation,
  type CreateCertificateRequest,
} from '../../services/certificateAdmin';
import { useAdminSession } from './AdminShell';
import {
  Alert,
  Badge,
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
  Select,
  Spinner,
  StatCard,
  Textarea,
  Toolbar,
  labelClass,
} from './ui';
import {
  bankStatusMeta,
  certificateStatusMeta,
  formatDateShort,
  formatDateTime,
  formatMoney,
  normalizeText,
} from './utils';

const PAGE_SIZE = 20;

const STATUS_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'active', label: 'Активен' },
  { value: 'partially_used', label: 'Частично использован' },
  { value: 'used', label: 'Использован' },
  { value: 'expired', label: 'Истёк' },
  { value: 'blocked', label: 'Заблокирован' },
  { value: 'paid', label: 'Оплачен' },
  { value: 'pending', label: 'Ожидает оплаты' },
  { value: 'failed', label: 'Ошибка оплаты' },
];

function isAuthError(error: unknown): boolean {
  return error instanceof CertificateApiError && (error.status === 401 || error.status === 403);
}

function describeError(error: unknown, fallback: string): string {
  if (isAuthError(error)) return 'Сессия истекла. Войдите снова.';
  if (isCertificateBackendMissing(error)) {
    return 'Бэкенд пока не поддерживает это действие. Передайте разработчику ТЗ ADMIN_PANEL_BACKEND_TZ.md.';
  }
  return error instanceof Error ? error.message : fallback;
}

export default function AdminCertificatesPage() {
  const { isManager } = useAdminSession();
  const [certificates, setCertificates] = useState<AdminCertificate[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [backendMissing, setBackendMissing] = useState(false);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);

  const [selected, setSelected] = useState<AdminCertificate | null>(null);
  const [history, setHistory] = useState<CertificateRedeemOperation[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);

  const [redeemTarget, setRedeemTarget] = useState<AdminCertificate | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<AdminCertificate | null>(null);
  const [blurTarget, setBlurTarget] = useState<AdminCertificate | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const requestPage = (targetPage: number) =>
      certificateAdminService.listCertificates(
        {
          query: query.trim() || undefined,
          page: targetPage,
          limit: 20,
          includeFailed: true,
          includeUnsuccessful: true,
        },
        { allowFallback: false },
      );

    try {
      const first = await requestPage(1);
      const pageCount = Math.min(Math.max(1, Math.ceil(first.total / 20)), 25);
      const rest =
        pageCount > 1
          ? await Promise.all(
              Array.from({ length: pageCount - 1 }, (_, index) => requestPage(index + 2)),
            )
          : [];
      const seen = new Set<string>();
      const all: AdminCertificate[] = [];
      for (const certificate of [first, ...rest].flatMap((result) => result.data)) {
        if (seen.has(certificate.code)) continue;
        seen.add(certificate.code);
        all.push(certificate);
      }
      setCertificates(all);
      setTotal(first.total);
    } catch (loadError) {
      setError(describeError(loadError, 'Не удалось загрузить сертификаты.'));
      setCertificates([]);
      setTotal(0);
    } finally {
      setLoading(false);
    }
  }, [query]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    setPage(1);
  }, [query, statusFilter]);

  const filtered = useMemo(() => {
    if (!statusFilter) return certificates;
    return certificates.filter((certificate) => certificate.status === statusFilter);
  }, [certificates, statusFilter]);

  const totals = useMemo(() => {
    const active = certificates.filter(
      (certificate) => certificate.status === 'active' || certificate.status === 'partially_used',
    );
    const activeRemaining = active.reduce(
      (sum, certificate) => sum + Number(certificate.remainingAmount || 0),
      0,
    );
    const sold = certificates.reduce(
      (sum, certificate) => sum + Number(certificate.nominalAmount || 0),
      0,
    );
    return { active: active.length, activeRemaining, sold };
  }, [certificates]);

  const updateLocal = (updated: AdminCertificate) => {
    setCertificates((current) =>
      current.map((certificate) => (certificate.code === updated.code ? { ...certificate, ...updated } : certificate)),
    );
    setSelected((current) => (current && current.code === updated.code ? { ...current, ...updated } : current));
  };

  const openHistory = async (certificate: AdminCertificate) => {
    setSelected(certificate);
    setHistoryOpen(true);
    setHistory([]);
    setHistoryError(null);
    setHistoryLoading(true);
    try {
      const rows = await certificateAdminService.getCertificateHistory(certificate.code);
      setHistory(rows);
    } catch (historyLoadError) {
      setHistoryError(describeError(historyLoadError, 'Не удалось загрузить историю.'));
    } finally {
      setHistoryLoading(false);
    }
  };

  const handleCreate = async (payload: CreateCertificateRequest) => {
    setBusy(true);
    setActionError(null);
    try {
      const result = await certificateAdminService.createCertificate(payload);
      setCertificates((current) => [result.certificate, ...current]);
      setCreateOpen(false);
      setNotice(result.message || `Сертификат ${result.certificate.code} выпущен.`);
      setBackendMissing(false);
      await load();
    } catch (createError) {
      setBackendMissing(isCertificateBackendMissing(createError));
      setActionError(describeError(createError, 'Не удалось выпустить сертификат.'));
    } finally {
      setBusy(false);
    }
  };

  const handleRedeem = async (payload: {
    writeOffAmount: number;
    reason: string;
    serviceName: string;
    notifyEmail: boolean;
  }) => {
    if (!redeemTarget) return;
    setBusy(true);
    setActionError(null);
    try {
      const result = await certificateAdminService.redeemCertificate({
        code: redeemTarget.code,
        writeOffAmount: payload.writeOffAmount,
        reason: payload.reason,
        serviceName: payload.serviceName || undefined,
        notifyEmail: payload.notifyEmail,
      });
      updateLocal(result.certificate);
      setRedeemTarget(null);
      setNotice(result.message || `Списание по сертификату ${redeemTarget.code} выполнено.`);
      setBackendMissing(false);
    } catch (redeemError) {
      setBackendMissing(isCertificateBackendMissing(redeemError));
      setActionError(describeError(redeemError, 'Не удалось выполнить списание.'));
    } finally {
      setBusy(false);
    }
  };

  const handleRefund = async (operation: CertificateRedeemOperation, amount: number, reason: string) => {
    setBusy(true);
    setActionError(null);
    try {
      const result = await certificateAdminService.refundCertificate({
        operationId: operation.id,
        amount,
        certificateCode: operation.certificateCode,
        reason: reason || undefined,
      });
      updateLocal(result.certificate);
      setNotice(result.message || 'Возврат выполнен.');
      setBackendMissing(false);
      if (selected) {
        const rows = await certificateAdminService.getCertificateHistory(selected.code);
        setHistory(rows);
      }
    } catch (refundError) {
      setBackendMissing(isCertificateBackendMissing(refundError));
      setHistoryError(describeError(refundError, 'Не удалось выполнить возврат.'));
    } finally {
      setBusy(false);
    }
  };

  const handleToggleBlocked = async () => {
    if (!blurTarget) return;
    setBusy(true);
    setActionError(null);
    try {
      const blocked = blurTarget.status !== 'blocked';
      const updated = await certificateAdminService.setCertificateBlocked(blurTarget.code, blocked);
      updateLocal(updated);
      setNotice(
        blocked
          ? `Сертификат ${blurTarget.code} заблокирован.`
          : `Сертификат ${blurTarget.code} разблокирован.`,
      );
      setBlurTarget(null);
      setBackendMissing(false);
    } catch (blockError) {
      setBackendMissing(isCertificateBackendMissing(blockError));
      setActionError(describeError(blockError, 'Не удалось изменить блокировку.'));
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    setActionError(null);
    try {
      await certificateAdminService.deleteCertificate(deleteTarget.code);
      setCertificates((current) => current.filter((certificate) => certificate.code !== deleteTarget.code));
      setTotal((current) => Math.max(0, current - 1));
      setDeleteTarget(null);
      setNotice(`Сертификат ${deleteTarget.code} удалён.`);
      setBackendMissing(false);
    } catch (deleteError) {
      setBackendMissing(isCertificateBackendMissing(deleteError));
      setActionError(describeError(deleteError, 'Не удалось удалить сертификат.'));
    } finally {
      setBusy(false);
    }
  };

  if (!isManager) {
    return (
      <div>
        <PageHeader title="Сертификаты" description="Управление подарочными сертификатами." />
        <Alert tone="warning">
          Раздел доступен только сотрудникам с правами управления (admin, staff, manager).
        </Alert>
      </div>
    );
  }

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const visibleCertificates = filtered.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE,
  );

  return (
    <div>
      <PageHeader
        title="Сертификаты"
        description="Выпуск, списание, возврат, блокировка и история операций."
        actions={
          <>
            <Button onClick={() => void load()} disabled={loading}>Обновить</Button>
            <Button
              variant="primary"
              onClick={() => {
                setActionError(null);
                setCreateOpen(true);
              }}
            >
              + Выпустить сертификат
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
      {actionError && (
        <Alert tone="error" className="mb-4" onClose={() => setActionError(null)}>{actionError}</Alert>
      )}
      {backendMissing && (
        <Alert tone="warning" className="mb-4" onClose={() => setBackendMissing(false)}>
          Бэкенд пока не поддерживает часть операций с сертификатами. Передайте разработчику ТЗ
          {' '}<span className="font-mono">ADMIN_PANEL_BACKEND_TZ.md</span>.
        </Alert>
      )}

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Всего сертификатов" value={total || certificates.length} tone="primary" />
        <StatCard label="Активных" value={totals.active} />
        <StatCard label="Остаток по активным" value={formatMoney(totals.activeRemaining)} />
        <StatCard label="Номинал в списке" value={formatMoney(totals.sold)} />
      </div>

      <Card>
        <Toolbar>
          <div className="flex flex-col gap-3 lg:flex-row lg:items-end">
            <div className="flex-1">
              <label className={labelClass} htmlFor="certificates-search">Поиск</label>
              <Input
                id="certificates-search"
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setPage(1);
                }}
                placeholder="Номер сертификата, имя, телефон или email"
              />
            </div>
            <div className="w-full lg:w-56">
              <label className={labelClass} htmlFor="certificates-status">Статус</label>
              <Select
                id="certificates-status"
                value={statusFilter}
                onChange={(event) => setStatusFilter(event.target.value)}
              >
                <option value="">Все статусы</option>
                {STATUS_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>{option.label}</option>
                ))}
              </Select>
            </div>
          </div>
          <p className="text-xs text-gray-500">Показано {filtered.length} из {total}.</p>
        </Toolbar>

        {loading ? (
          <Spinner label="Загружаем сертификаты…" />
        ) : filtered.length === 0 ? (
          <EmptyState
            title="Сертификаты не найдены"
            description="Измените поисковый запрос или выпустите новый сертификат."
            action={
              <Button variant="primary" onClick={() => setCreateOpen(true)}>
                Выпустить сертификат
              </Button>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="bg-gray-50 text-[11px] uppercase tracking-wide text-gray-500">
                <tr>
                  <th className="px-2.5 py-2.5 font-medium sm:px-3">Код</th>
                  <th className="min-w-[110px] px-2.5 py-2.5 font-medium sm:min-w-[140px] sm:px-3">Владелец</th>
                  <th className="hidden px-2.5 py-2.5 font-medium md:table-cell sm:px-3">Номинал</th>
                  <th className="px-2.5 py-2.5 font-medium sm:px-3">Остаток</th>
                  <th className="px-2.5 py-2.5 font-medium sm:px-3">Статус</th>
                  <th className="hidden px-2.5 py-2.5 font-medium lg:table-cell sm:px-3">Оплата</th>
                  <th className="hidden px-2.5 py-2.5 font-medium xl:table-cell sm:px-3">Создан</th>
                  <th className="px-2.5 py-2.5 text-right font-medium sm:px-3">Действия</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {visibleCertificates.map((certificate) => {
                  const status = certificateStatusMeta(certificate.status);
                  const bank = bankStatusMeta(
                    certificate.payment?.bankStatus,
                    certificate.payment?.bankStatusName,
                  );
                  const blocked = certificate.status === 'blocked';
                  const disabled = certificate.status === 'used' || certificate.status === 'expired';
                  return (
                    <tr key={certificate.code} className="align-top hover:bg-gray-50">
                      <td className="px-2.5 py-2.5 sm:px-3">
                        <button
                          type="button"
                          onClick={() => void openHistory(certificate)}
                          className="font-mono text-xs font-semibold text-primary hover:underline"
                        >
                          {certificate.code}
                        </button>
                      </td>
                      <td className="px-2.5 py-2.5 sm:px-3">
                        <div className="font-medium text-gray-900">{certificate.customerName || '—'}</div>
                        <div className="text-xs text-gray-500">{certificate.customerPhone || ''}</div>
                      </td>
                      <td className="hidden whitespace-nowrap px-2.5 py-2.5 text-gray-700 md:table-cell sm:px-3">
                        {formatMoney(certificate.nominalAmount)}
                      </td>
                      <td className="whitespace-nowrap px-2.5 py-2.5 font-medium text-gray-900 sm:px-3">
                        {formatMoney(certificate.remainingAmount)}
                      </td>
                      <td className="px-2.5 py-2.5 sm:px-3">
                        <span className={`inline-flex whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium ${status.className}`}>
                          {status.label}
                        </span>
                      </td>
                      <td className="hidden px-2.5 py-2.5 lg:table-cell sm:px-3">
                        <Badge tone={bank.className.includes('green') ? 'green' : bank.className.includes('amber') ? 'amber' : bank.className.includes('red') ? 'red' : 'slate'}>
                          {bank.label}
                        </Badge>
                      </td>
                      <td className="hidden whitespace-nowrap px-2.5 py-2.5 text-xs text-gray-500 xl:table-cell sm:px-3">
                        {formatDateShort(certificate.createdAt)}
                      </td>
                      <td className="px-2.5 py-2.5 text-right sm:px-3">
                        <div className="flex flex-wrap justify-end gap-1">
                          <Button
                            size="sm"
                            variant="primary"
                            disabled={disabled || blocked}
                            onClick={() => {
                              setActionError(null);
                              setRedeemTarget(certificate);
                            }}
                          >
                            Списать
                          </Button>
                          <Button size="sm" onClick={() => void openHistory(certificate)}>
                            История
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => {
                              setActionError(null);
                              setBlurTarget(certificate);
                            }}
                          >
                            {blocked ? 'Разблокировать' : 'Блокировать'}
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            className="text-red-600 hover:bg-red-50"
                            onClick={() => {
                              setActionError(null);
                              setDeleteTarget(certificate);
                            }}
                          >
                            Удалить
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <Pagination page={safePage} totalPages={totalPages} onChange={setPage} />
      </Card>

      {createOpen && (
        <CreateCertificateModal
          busy={busy}
          error={actionError}
          onClose={() => {
            if (!busy) {
              setCreateOpen(false);
              setActionError(null);
            }
          }}
          onSubmit={(payload) => void handleCreate(payload)}
        />
      )}

      {redeemTarget && (
        <RedeemCertificateModal
          certificate={redeemTarget}
          busy={busy}
          error={actionError}
          onClose={() => {
            if (!busy) {
              setRedeemTarget(null);
              setActionError(null);
            }
          }}
          onSubmit={(payload) => void handleRedeem(payload)}
        />
      )}

      <Modal
        open={historyOpen}
        title={selected ? `История · ${selected.code}` : 'История сертификата'}
        description={
          selected
            ? `Номинал ${formatMoney(selected.nominalAmount)}, остаток ${formatMoney(selected.remainingAmount)}`
            : undefined
        }
        onClose={() => {
          if (!busy) {
            setHistoryOpen(false);
            setSelected(null);
          }
        }}
        size="xl"
      >
        {selected && (
          <div className="mb-4 grid gap-2 rounded-lg border border-gray-200 bg-gray-50 p-3 text-sm sm:grid-cols-2">
            <p><span className="text-gray-500">Клиент:</span> {selected.customerName || '—'}</p>
            <p><span className="text-gray-500">Телефон:</span> {selected.customerPhone || '—'}</p>
            <p><span className="text-gray-500">Email:</span> {selected.customerEmail || '—'}</p>
            <p><span className="text-gray-500">Действует до:</span> {formatDateShort(selected.expiresAt)}</p>
          </div>
        )}
        {historyError && (
          <Alert tone="error" className="mb-3" onClose={() => setHistoryError(null)}>{historyError}</Alert>
        )}
        {historyLoading ? (
          <Spinner label="Загружаем историю…" />
        ) : history.length === 0 ? (
          <EmptyState title="Операций пока нет" description="Списания по этому сертификату не производились." />
        ) : (
          <ul className="divide-y divide-gray-100">
            {history.map((operation) => (
              <HistoryRow
                key={operation.id}
                operation={operation}
                busy={busy}
                onRefund={(amount, reason) => void handleRefund(operation, amount, reason)}
              />
            ))}
          </ul>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(blurTarget)}
        title={blurTarget?.status === 'blocked' ? 'Разблокировать сертификат?' : 'Заблокировать сертификат?'}
        message={
          <>
            Сертификат {blurTarget?.code} будет{' '}
            {blurTarget?.status === 'blocked' ? 'снова доступен для списания.' : 'недоступен для списания до разблокировки.'}
          </>
        }
        confirmLabel={blurTarget?.status === 'blocked' ? 'Разблокировать' : 'Заблокировать'}
        tone="primary"
        busy={busy}
        onConfirm={() => void handleToggleBlocked()}
        onClose={() => {
          if (!busy) setBlurTarget(null);
        }}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Удалить сертификат?"
        message={
          <>
            Сертификат {deleteTarget?.code} будет удалён без возможности восстановления. История
            операций также станет недоступна.
          </>
        }
        confirmLabel="Удалить"
        busy={busy}
        onConfirm={() => void handleDelete()}
        onClose={() => {
          if (!busy) setDeleteTarget(null);
        }}
      />
    </div>
  );
}

function CreateCertificateModal({
  busy,
  error,
  onClose,
  onSubmit,
}: {
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onSubmit: (payload: CreateCertificateRequest) => void;
}) {
  const [nominal, setNominal] = useState('5000');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [expiresAt, setExpiresAt] = useState('');
  const [notifyEmail, setNotifyEmail] = useState(true);
  const [validation, setValidation] = useState<string | null>(null);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const amount = Number(nominal.replace(',', '.'));
    if (!Number.isFinite(amount) || amount <= 0) {
      setValidation('Укажите положительный номинал сертификата.');
      return;
    }
    setValidation(null);
    onSubmit({
      nominalAmount: amount,
      customerName: name.trim() || undefined,
      customerPhone: phone.trim() || undefined,
      customerEmail: email.trim() || undefined,
      expiresAt: expiresAt || undefined,
      notifyEmail,
    });
  };

  return (
    <Modal
      open
      title="Выпустить сертификат"
      description="Сертификат будет создан сразу, без оплаты через банк."
      onClose={onClose}
      size="lg"
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>Отмена</Button>
          <Button type="submit" form="create-certificate-form" variant="primary" disabled={busy}>
            {busy ? 'Выпускаем…' : 'Выпустить'}
          </Button>
        </>
      }
    >
      <form id="create-certificate-form" onSubmit={handleSubmit} className="space-y-4">
        {(validation || error) && <Alert tone="error">{validation || error}</Alert>}
        <FieldGrid>
          <Field label="Номинал, ₽" htmlFor="cert-nominal" required>
            <Input
              id="cert-nominal"
              type="number"
              min="1"
              step="1"
              value={nominal}
              onChange={(event) => setNominal(event.target.value)}
            />
          </Field>
          <Field label="Действует до" htmlFor="cert-expires" hint="Необязательно.">
            <Input
              id="cert-expires"
              type="date"
              value={expiresAt}
              onChange={(event) => setExpiresAt(event.target.value)}
            />
          </Field>
        </FieldGrid>
        <Field label="Имя клиента" htmlFor="cert-name">
          <Input id="cert-name" value={name} onChange={(event) => setName(event.target.value)} />
        </Field>
        <FieldGrid>
          <Field label="Телефон" htmlFor="cert-phone">
            <Input id="cert-phone" value={phone} onChange={(event) => setPhone(event.target.value)} />
          </Field>
          <Field label="Email" htmlFor="cert-email">
            <Input id="cert-email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} />
          </Field>
        </FieldGrid>
        <label className="flex items-center gap-2 text-sm text-gray-700">
          <input
            type="checkbox"
            checked={notifyEmail}
            onChange={(event) => setNotifyEmail(event.target.checked)}
            className="h-4 w-4 rounded border-gray-300 text-primary focus:ring-primary"
          />
          Отправить сертификат клиенту на email
        </label>
      </form>
    </Modal>
  );
}

function RedeemCertificateModal({
  certificate,
  busy,
  error,
  onClose,
  onSubmit,
}: {
  certificate: AdminCertificate;
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onSubmit: (payload: { writeOffAmount: number; reason: string; serviceName: string; notifyEmail: boolean }) => void;
}) {
  const [amount, setAmount] = useState(String(certificate.remainingAmount));
  const [reason, setReason] = useState('');
  const [serviceName, setServiceName] = useState('');
  const [notifyEmail, setNotifyEmail] = useState(true);
  const [validation, setValidation] = useState<string | null>(null);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const value = Number(amount.replace(',', '.'));
    if (!Number.isFinite(value) || value <= 0) {
      setValidation('Сумма списания должна быть больше 0.');
      return;
    }
    if (value > certificate.remainingAmount) {
      setValidation(`Сумма не может превышать остаток ${formatMoney(certificate.remainingAmount)}.`);
      return;
    }
    setValidation(null);
    onSubmit({ writeOffAmount: value, reason: reason.trim(), serviceName: serviceName.trim(), notifyEmail });
  };

  return (
    <Modal
      open
      title={`Списание · ${certificate.code}`}
      description={`Доступно: ${formatMoney(certificate.remainingAmount)} из ${formatMoney(certificate.nominalAmount)}`}
      onClose={onClose}
      size="lg"
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>Отмена</Button>
          <Button type="submit" form="redeem-certificate-form" variant="primary" disabled={busy}>
            {busy ? 'Списываем…' : 'Списать'}
          </Button>
        </>
      }
    >
      <form id="redeem-certificate-form" onSubmit={handleSubmit} className="space-y-4">
        {(validation || error) && <Alert tone="error">{validation || error}</Alert>}
        <FieldGrid>
          <Field label="Сумма списания, ₽" htmlFor="redeem-amount" required>
            <Input
              id="redeem-amount"
              type="number"
              min="0.01"
              step="0.01"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
            />
          </Field>
          <Field label="Услуга" htmlFor="redeem-service" hint="Необязательно.">
            <Input
              id="redeem-service"
              value={serviceName}
              onChange={(event) => setServiceName(event.target.value)}
              placeholder="Например: УЗИ"
            />
          </Field>
        </FieldGrid>
        <Field label="Основание" htmlFor="redeem-reason" hint="Например: номер заказа или визита.">
          <Textarea
            id="redeem-reason"
            rows={3}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
          />
        </Field>
        <label className="flex items-center gap-2 text-sm text-gray-700">
          <input
            type="checkbox"
            checked={notifyEmail}
            onChange={(event) => setNotifyEmail(event.target.checked)}
            className="h-4 w-4 rounded border-gray-300 text-primary focus:ring-primary"
          />
          Уведомить клиента по email
        </label>
      </form>
    </Modal>
  );
}

function HistoryRow({
  operation,
  busy,
  onRefund,
}: {
  operation: CertificateRedeemOperation;
  busy: boolean;
  onRefund: (amount: number, reason: string) => void;
}) {
  const [refundOpen, setRefundOpen] = useState(false);
  const [amount, setAmount] = useState(String(operation.writeOffAmount));
  const [reason, setReason] = useState('');
  const [validation, setValidation] = useState<string | null>(null);

  const handleRefund = () => {
    const value = Number(amount.replace(',', '.'));
    if (!Number.isFinite(value) || value <= 0) {
      setValidation('Сумма возврата должна быть больше 0.');
      return;
    }
    setValidation(null);
    onRefund(value, reason.trim());
    setRefundOpen(false);
  };

  return (
    <li className="py-3">
      <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-start">
        <div className="min-w-0">
          <p className="font-medium text-dark">
            −{formatMoney(operation.writeOffAmount)}
            <span className="ml-2 text-xs font-normal text-gray-500">
              остаток после: {formatMoney(operation.remainingAmountAfter)}
            </span>
          </p>
          <p className="text-xs text-gray-500">
            {formatDateTime(operation.createdAt)}
            {operation.adminName ? ` · ${operation.adminName}` : ''}
          </p>
          {(operation.reason || operation.serviceName) && (
            <p className="mt-1 text-sm text-gray-600">
              {[operation.serviceName, operation.reason].filter(Boolean).join(' · ')}
            </p>
          )}
        </div>
        <Button size="sm" onClick={() => setRefundOpen((current) => !current)} disabled={busy}>
          {refundOpen ? 'Скрыть' : 'Вернуть'}
        </Button>
      </div>
      {refundOpen && (
        <div className="mt-3 rounded-lg border border-gray-200 bg-gray-50 p-3">
          {validation && <Alert tone="error" className="mb-2">{validation}</Alert>}
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
            <div className="w-full sm:w-40">
              <label className={labelClass} htmlFor={`refund-amount-${operation.id}`}>Сумма, ₽</label>
              <Input
                id={`refund-amount-${operation.id}`}
                type="number"
                min="0.01"
                step="0.01"
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
              />
            </div>
            <div className="flex-1">
              <label className={labelClass} htmlFor={`refund-reason-${operation.id}`}>Причина</label>
              <Input
                id={`refund-reason-${operation.id}`}
                value={reason}
                onChange={(event) => setReason(event.target.value)}
              />
            </div>
            <Button variant="primary" onClick={handleRefund} disabled={busy}>Вернуть</Button>
          </div>
          <p className="mt-1 text-xs text-gray-500">
            Возврат отменяет списание и увеличивает остаток сертификата.
          </p>
        </div>
      )}
    </li>
  );
}
