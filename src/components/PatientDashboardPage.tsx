'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import authService, {
  canAccessCabinet,
  roleLabel,
  type SessionUser,
} from '../services/auth';

interface PatientAppointment {
  id: number;
  patient_name: string;
  date: string;
  time: string;
  doctor_id: number | null;
  doctor_name: string;
  service_id: number | null;
  service_name: string;
  status_id: number;
  status: string;
}

function todayIso(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

function formatDate(value?: string): string {
  if (!value) return 'Дата не указана';
  const [year, month, day] = value.split('-').map(Number);
  if (!year || !month || !day) return value;
  return new Date(year, month - 1, day).toLocaleDateString('ru-RU', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

function AppointmentCard({ appointment }: { appointment: PatientAppointment }) {
  const isPast = appointment.date < todayIso();
  return (
    <div className="p-5 sm:p-6 hover:bg-gray-50 transition-colors">
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2 mb-2">
            <span className="text-lg font-semibold text-dark">
              {formatDate(appointment.date)}
              {appointment.time ? `, ${appointment.time}` : ''}
            </span>
            <span
              className={`px-2 py-0.5 text-xs font-medium rounded-full ${
                isPast ? 'bg-gray-100 text-gray-700' : 'bg-green-100 text-green-800'
              }`}
            >
              {appointment.status || (isPast ? 'Прошедшая запись' : 'Запись')}
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1 text-sm text-gray-600">
            <p>
              <span className="font-medium">Врач:</span> {appointment.doctor_name}
            </p>
            <p>
              <span className="font-medium">Услуга:</span> {appointment.service_name}
            </p>
            <p>
              <span className="font-medium">Номер записи:</span> {appointment.id}
            </p>
          </div>
        </div>
        {!isPast && (
          <Link
            href="tel:+79233176060"
            className="shrink-0 px-4 py-2 text-sm border border-primary text-primary rounded-md hover:bg-primary hover:text-white transition-colors text-center"
          >
            Связаться с клиникой
          </Link>
        )}
      </div>
    </div>
  );
}

export default function PatientDashboardPage() {
  const router = useRouter();
  const [session, setSession] = useState<SessionUser | null>(null);
  const [checking, setChecking] = useState(true);
  const [appointments, setAppointments] = useState<PatientAppointment[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const user = await authService.getCurrentUser();
        if (!cancelled) setSession(user);
      } catch {
        if (!cancelled) setSession(null);
      } finally {
        if (!cancelled) setChecking(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!session || session.role !== 'patient') return;
    let cancelled = false;
    void (async () => {
      setLoading(true);
      setError(null);
      try {
        const response = await fetch('/api/patient/appointments', {
          method: 'GET',
          credentials: 'include',
          headers: { Accept: 'application/json' },
        });
        if (response.status === 401 || response.status === 403) {
          if (!cancelled) {
            setSession(null);
            setError('Сессия истекла. Войдите снова.');
          }
          return;
        }
        if (!response.ok) {
          throw new Error(`Не удалось загрузить записи (HTTP ${response.status})`);
        }
        const json = await response.json().catch(() => null);
        const rows: unknown[] = Array.isArray(json)
          ? json
          : Array.isArray((json as { data?: unknown[] } | null)?.data)
            ? (json as { data: unknown[] }).data
            : [];
        if (!cancelled) setAppointments(rows as PatientAppointment[]);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Не удалось загрузить записи');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [session]);

  const { upcoming, history } = useMemo(() => {
    const today = todayIso();
    const upcomingRows = appointments
      .filter((item) => item.date && item.date >= today)
      .sort((a, b) => `${a.date}T${a.time}`.localeCompare(`${b.date}T${b.time}`));
    const historyRows = appointments
      .filter((item) => !item.date || item.date < today)
      .sort((a, b) => `${b.date}T${b.time}`.localeCompare(`${a.date}T${a.time}`));
    return { upcoming: upcomingRows, history: historyRows };
  }, [appointments]);

  const handleLogout = async () => {
    await authService.logout();
    router.push('/login');
  };

  if (checking) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center bg-gradient-to-b from-[#fdf2f4] via-white to-[#fdf2f4]">
        <p className="text-gray-600">Проверяем сессию…</p>
      </div>
    );
  }

  if (!session || session.role !== 'patient') {
    return (
      <div className="min-h-[60vh] bg-gradient-to-b from-[#fdf2f4] via-white to-[#fdf2f4] py-16">
        <div className="container mx-auto px-4">
          <div className="max-w-md mx-auto bg-white rounded-xl shadow-lg p-8 border border-gray-100 text-center">
            <h1 className="text-2xl font-bold text-dark mb-2">Личный кабинет пациента</h1>
            <p className="text-gray-600 mb-6">
              {session
                ? `Вы вошли как ${session.name} (${roleLabel(session.role)}). Для кабинета пациента нужен аккаунт пациента.`
                : 'Войдите или зарегистрируйтесь, чтобы увидеть свои записи.'}
            </p>
            <div className="space-y-3">
              {session && canAccessCabinet(session) && (
                <Link
                  href="/personal-cabinet"
                  className="block w-full px-5 py-3 bg-primary text-white rounded-md font-medium hover:bg-primaryDark transition-colors"
                >
                  Перейти в панель сотрудника
                </Link>
              )}
              <Link
                href="/login"
                className="block w-full px-5 py-3 border border-gray-300 text-gray-700 rounded-md font-medium hover:bg-gray-50 transition-colors"
              >
                {session ? 'Войти другим аккаунтом' : 'Войти или зарегистрироваться'}
              </Link>
              {session && (
                <button
                  type="button"
                  onClick={() => void handleLogout()}
                  className="w-full px-5 py-3 text-gray-600 rounded-md font-medium hover:bg-gray-50 transition-colors"
                >
                  Выйти
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-b from-[#fdf2f4] via-white to-[#fdf2f4] py-10 sm:py-12">
      <div className="container mx-auto px-4">
        <div className="mb-8 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold text-dark mb-2">Личный кабинет пациента</h1>
            <p className="text-lg text-gray-600">{session.name}</p>
            <p className="text-sm text-gray-500">
              {[session.phone, session.email].filter(Boolean).join(' · ')}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="px-5 py-3 border border-gray-300 text-gray-700 rounded-md font-medium hover:bg-gray-50 transition-colors"
          >
            Выйти
          </button>
        </div>

        {error && (
          <div className="mb-6 p-4 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-8">
          <div className="bg-white rounded-lg shadow p-5 border border-gray-100">
            <p className="text-sm text-gray-500">Предстоящие записи</p>
            <p className="mt-1 text-2xl font-semibold text-dark">{upcoming.length}</p>
          </div>
          <div className="bg-white rounded-lg shadow p-5 border border-gray-100">
            <p className="text-sm text-gray-500">Всего записей</p>
            <p className="mt-1 text-2xl font-semibold text-dark">{appointments.length}</p>
          </div>
          <div className="bg-white rounded-lg shadow p-5 border border-gray-100">
            <p className="text-sm text-gray-500">Источник данных</p>
            <p className="mt-1 text-2xl font-semibold text-dark">Archimed</p>
          </div>
        </div>

        <section className="bg-white rounded-lg shadow-lg overflow-hidden mb-8">
          <div className="px-6 py-4 bg-primary text-white">
            <h2 className="text-xl font-semibold">Предстоящие записи</h2>
          </div>
          {loading ? (
            <div className="p-8 text-center text-gray-600">Загрузка записей…</div>
          ) : upcoming.length === 0 ? (
            <div className="p-8 text-center text-gray-500">
              Предстоящих записей нет. Записаться можно на сайте или по телефону клиники.
            </div>
          ) : (
            <div className="divide-y divide-gray-200">
              {upcoming.map((appointment) => (
                <AppointmentCard key={appointment.id} appointment={appointment} />
              ))}
            </div>
          )}
        </section>

        <section className="bg-white rounded-lg shadow-lg overflow-hidden">
          <div className="px-6 py-4 bg-gray-700 text-white">
            <h2 className="text-xl font-semibold">История записей</h2>
          </div>
          {loading ? (
            <div className="p-8 text-center text-gray-600">Загрузка записей…</div>
          ) : history.length === 0 ? (
            <div className="p-8 text-center text-gray-500">Прошедших записей не найдено.</div>
          ) : (
            <div className="divide-y divide-gray-200">
              {history.map((appointment) => (
                <AppointmentCard key={appointment.id} appointment={appointment} />
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
