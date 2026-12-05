'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import archimedService from '../../services/archimed';
import adminAppointmentsService, {
  type AdminAppointment,
} from '../../services/adminAppointments';
import certificateAdminService, {
  type AdminCertificate,
} from '../../services/certificateAdmin';
import type { ApiService, ArchimedDoctor } from '../../types/cms';
import { useAdminSession } from './AdminShell';
import {
  Alert,
  Badge,
  Card,
  EmptyState,
  PageHeader,
  SectionHeader,
  Spinner,
  StatCard,
} from './ui';
import {
  appointmentStatusMeta,
  certificateStatusMeta,
  formatDateShort,
  formatMoney,
  formatTime,
  todayIso,
} from './utils';

const QUICK_LINKS = [
  {
    href: '/personal-cabinet/appointments',
    title: 'Записи на приём',
    text: 'Создать, перенести или отменить запись пациента.',
  },
  {
    href: '/personal-cabinet/certificates',
    title: 'Сертификаты',
    text: 'Списание, возврат, история и блокировка.',
  },
  {
    href: '/personal-cabinet/doctors',
    title: 'Врачи',
    text: 'Справочник специалистов и отделений.',
  },
  {
    href: '/personal-cabinet/services',
    title: 'Услуги',
    text: 'Группы услуг и карточки услуг.',
  },
  {
    href: '/personal-cabinet/prices',
    title: 'Прайс',
    text: 'Цены, срочные услуги и выгрузка в CSV.',
  },
];

export default function AdminOverviewPage() {
  const { session, isManager, isAdmin } = useAdminSession();
  const [doctors, setDoctors] = useState<ArchimedDoctor[]>([]);
  const [services, setServices] = useState<ApiService[]>([]);
  const [appointments, setAppointments] = useState<AdminAppointment[]>([]);
  const [certificates, setCertificates] = useState<AdminCertificate[]>([]);
  const [certificateTotal, setCertificateTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [fallback, setFallback] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      setLoading(true);
      setError(null);
      const results = await Promise.allSettled([
        archimedService.getDoctors(),
        archimedService.getServices(),
        // Все записии клиники — только для администраторов.
        isAdmin
          ? adminAppointmentsService.list({ from: todayIso(), limit: 100 })
          : Promise.resolve(null),
        isManager
          ? certificateAdminService.listCertificates(
              { page: 1, limit: 8, includeFailed: true, includeUnsuccessful: true },
              { allowFallback: false },
            )
          : Promise.resolve(null),
      ]);
      if (cancelled) return;

      const [doctorsResult, servicesResult, appointmentsResult, certificatesResult] = results;
      if (doctorsResult.status === 'fulfilled') setDoctors(doctorsResult.value);
      if (servicesResult.status === 'fulfilled') setServices(servicesResult.value);
      if (appointmentsResult.status === 'fulfilled' && appointmentsResult.value) {
        setAppointments(appointmentsResult.value.data);
        setFallback(appointmentsResult.value.fallback);
      }
      if (certificatesResult.status === 'fulfilled' && certificatesResult.value) {
        setCertificates(certificatesResult.value.data);
        setCertificateTotal(certificatesResult.value.total);
      }

      if (results.some((result) => result.status === 'rejected')) {
        setError('Часть данных не удалось загрузить. Проверьте соединение с бэкендом.');
      }
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [isManager, isAdmin]);

  const { todayAppointments, nextAppointments } = useMemo(() => {
    const today = todayIso();
    const sorted = [...appointments].sort((a, b) =>
      `${a.date}T${a.time}`.localeCompare(`${b.date}T${b.time}`),
    );
    return {
      todayAppointments: sorted.filter((item) => item.date === today),
      nextAppointments: sorted.filter((item) => item.date > today).slice(0, 8),
    };
  }, [appointments]);

  const serviceGroups = useMemo(
    () => new Set(services.map((service) => service.group_id ?? 0)).size,
    [services],
  );

  const activeCertificates = certificates.filter(
    (cert) => cert.status === 'active' || cert.status === 'partially_used',
  );

  const greeting = (() => {
    const hour = new Date().getHours();
    if (hour < 6) return 'Доброй ночи';
    if (hour < 12) return 'Доброе утро';
    if (hour < 18) return 'Добрый день';
    return 'Добрый вечер';
  })();

  return (
    <div>
      <PageHeader
        title={`${greeting}, ${session.name.split(' ')[0] || 'сотрудник'}`}
        description={
          <>
            {isManager ? 'Полный доступ к записям, сертификатам и справочникам.' : 'Доступ к записям вашего профиля.'}
            {' '}
            {isAdmin && (
              <Link href="/personal-cabinet/appointments" className="font-medium text-primary hover:underline">
                Перейти к записям →
              </Link>
            )}
          </>
        }
        actions={
          isAdmin ? (
            <Link
              href="/personal-cabinet/appointments"
              className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-white hover:bg-primaryDark"
            >
              + Новая запись
            </Link>
          ) : undefined
        }
      />

      {error && (
        <Alert tone="warning" className="mb-5" onClose={() => setError(null)}>
          {error}
        </Alert>
      )}
      {fallback && (
        <Alert tone="info" className="mb-5">
          Записи показаны через резервный endpoint (только будущие приёмы). Расширенные фильтры
          появятся после обновления бэкенда.
        </Alert>
      )}

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          label="Записей сегодня"
          value={isAdmin ? todayAppointments.length : '—'}
          hint={isAdmin ? `Всего в списке: ${appointments.length}` : 'Только для администратора'}
          tone="primary"
        />
        <StatCard label="Врачи" value={doctors.length} hint="Справочник Archimed" />
        <StatCard label="Услуги" value={services.length} hint={`${serviceGroups} групп`} />
        <StatCard
          label="Сертификаты"
          value={isManager ? certificateTotal : '—'}
          hint={isManager ? `Активных в последних: ${activeCertificates.length}` : 'Недоступно для роли'}
        />
      </div>

      {isAdmin && (
      <div className="grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <SectionHeader
            title="Сегодня в клинике"
            subtitle={formatDateShort(todayIso())}
            actions={
              <Link href="/personal-cabinet/appointments" className="text-sm font-medium text-primary hover:underline">
                Все записи →
              </Link>
            }
          />
          {loading ? (
            <Spinner label="Загружаем записи…" />
          ) : todayAppointments.length === 0 ? (
            <EmptyState
              title="На сегодня записей нет"
              description="Список обновится автоматически при появлении новых талонов в Archimed."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead className="bg-gray-50 text-[11px] uppercase tracking-wide text-gray-500">
                  <tr>
                    <th className="px-3 py-2.5 font-medium">Время</th>
                    <th className="min-w-[110px] px-3 py-2.5 font-medium sm:min-w-[140px]">Пациент</th>
                    <th className="hidden min-w-[120px] px-3 py-2.5 font-medium sm:table-cell sm:min-w-[150px]">Врач</th>
                    <th className="px-3 py-2.5 font-medium">Статус</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {todayAppointments.slice(0, 10).map((appointment) => {
                    const status = appointmentStatusMeta(appointment.status_id, appointment.status_name);
                    return (
                      <tr key={appointment.id} className="hover:bg-gray-50">
                        <td className="whitespace-nowrap px-3 py-2.5 font-semibold text-dark">{formatTime(appointment.time)}</td>
                        <td className="px-3 py-2.5">
                          <div className="font-medium text-gray-900">{appointment.patient_name || '—'}</div>
                          <div className="text-xs text-gray-500">{appointment.patient_phone || '—'}</div>
                        </td>
                        <td className="hidden px-3 py-2.5 text-gray-700 sm:table-cell">{appointment.doctor_name || '—'}</td>
                        <td className="px-3 py-2.5">
                          <span className={`inline-flex whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium ${status.className}`}>
                            {status.label}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card>
          <SectionHeader title="Ближайшие приёмы" />
          {loading ? (
            <Spinner label="Загружаем…" />
          ) : nextAppointments.length === 0 ? (
            <EmptyState title="Будущих записей нет" />
          ) : (
            <ul className="divide-y divide-gray-100">
              {nextAppointments.map((appointment) => (
                <li key={appointment.id} className="px-5 py-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-dark">
                      {formatDateShort(appointment.date)}, {formatTime(appointment.time)}
                    </span>
                    <Badge tone="slate">{appointment.id}</Badge>
                  </div>
                  <p className="mt-0.5 truncate text-sm text-gray-700">{appointment.patient_name || 'Без имени'}</p>
                  <p className="truncate text-xs text-gray-500">{appointment.doctor_name || 'Врач не указан'}</p>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
      )}

      {isManager && (
        <Card className="mt-6">
          <SectionHeader
            title="Последние сертификаты"
            actions={
              <Link href="/personal-cabinet/certificates" className="text-sm font-medium text-primary hover:underline">
                Управлять →
              </Link>
            }
          />
          {loading ? (
            <Spinner label="Загружаем сертификаты…" />
          ) : certificates.length === 0 ? (
            <EmptyState title="Сертификатов пока нет" />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead className="bg-gray-50 text-[11px] uppercase tracking-wide text-gray-500">
                  <tr>
                    <th className="px-3 py-2.5 font-medium">Код</th>
                    <th className="min-w-[100px] px-3 py-2.5 font-medium sm:min-w-[130px]">Владелец</th>
                    <th className="hidden whitespace-nowrap px-3 py-2.5 font-medium sm:table-cell">Остаток</th>
                    <th className="px-3 py-2.5 font-medium">Статус</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {certificates.slice(0, 5).map((certificate) => {
                    const status = certificateStatusMeta(certificate.status);
                    return (
                      <tr key={certificate.code} className="hover:bg-gray-50">
                        <td className="px-3 py-2.5 font-mono text-xs font-medium text-dark">{certificate.code}</td>
                        <td className="px-3 py-2.5 text-gray-700">{certificate.customerName || '—'}</td>
                        <td className="hidden whitespace-nowrap px-3 py-2.5 text-gray-700 sm:table-cell">
                          {formatMoney(certificate.remainingAmount)} из {formatMoney(certificate.nominalAmount)}
                        </td>
                        <td className="px-3 py-2.5">
                          <span className={`inline-flex whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium ${status.className}`}>
                            {status.label}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      <div className="mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {QUICK_LINKS.filter((link) =>
          link.href === '/personal-cabinet/appointments' ? isAdmin : isManager,
        ).map((link) => (
          <Link
            key={link.href}
            href={link.href}
            className="group rounded-xl border border-gray-200 bg-white p-4 shadow-sm transition-colors hover:border-primary/40 hover:bg-primary/[0.02]"
          >
            <div className="flex items-center justify-between gap-2">
              <p className="font-semibold text-dark group-hover:text-primary">{link.title}</p>
              <span className="text-primary" aria-hidden="true">→</span>
            </div>
            <p className="mt-1 text-sm text-gray-500">{link.text}</p>
          </Link>
        ))}
      </div>
    </div>
  );
}
