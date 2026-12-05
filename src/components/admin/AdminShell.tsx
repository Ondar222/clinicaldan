'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import authService, {
  canAccessCabinet,
  canManageCabinet,
  canViewAppointments,
  roleLabel,
  type SessionUser,
} from '../../services/auth';

interface AdminSessionValue {
  session: SessionUser;
  isManager: boolean;
  /** Просмотр всех записей клиники разрешён только администраторам. */
  isAdmin: boolean;
}

const AdminSessionContext = createContext<AdminSessionValue | null>(null);

export function useAdminSession(): AdminSessionValue {
  const value = useContext(AdminSessionContext);
  if (!value) {
    throw new Error('useAdminSession must be used inside AdminShell');
  }
  return value;
}

type NavIconName =
  | 'overview'
  | 'appointments'
  | 'doctors'
  | 'services'
  | 'prices'
  | 'certificates';

const NAV_ITEMS: Array<{
  href: string;
  label: string;
  icon: NavIconName;
  managerOnly?: boolean;
  adminOnly?: boolean;
}> = [
  { href: '/personal-cabinet', label: 'Обзор', icon: 'overview' },
  { href: '/personal-cabinet/appointments', label: 'Записи', icon: 'appointments', adminOnly: true },
  { href: '/personal-cabinet/certificates', label: 'Сертификаты', icon: 'certificates', managerOnly: true },
  { href: '/personal-cabinet/doctors', label: 'Врачи', icon: 'doctors', managerOnly: true },
  { href: '/personal-cabinet/services', label: 'Услуги и прайс', icon: 'services', managerOnly: true },
];

function NavIcon({ name, className = 'h-5 w-5' }: { name: NavIconName; className?: string }) {
  switch (name) {
    case 'overview':
      return (
        <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M4 5h6v6H4V5zm10 0h6v6h-6V5zM4 15h6v4H4v-4zm10 0h6v4h-6v-4z" />
        </svg>
      );
    case 'appointments':
      return (
        <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M8 3v3m8-3v3M4 8h16M5 5h14a1 1 0 011 1v13a1 1 0 01-1 1H5a1 1 0 01-1-1V6a1 1 0 011-1z" />
        </svg>
      );
    case 'doctors':
      return (
        <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M12 11a4 4 0 100-8 4 4 0 000 8zm-7 9a7 7 0 0114 0M19 5v4m2-2h-4" />
        </svg>
      );
    case 'services':
      return (
        <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" />
        </svg>
      );
    case 'prices':
      return (
        <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M7 7h.01M7 3h5a2 2 0 011.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A2 2 0 013 12V7a4 4 0 014-4z" />
        </svg>
      );
    case 'certificates':
      return (
        <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M20 12v8a1 1 0 01-1 1H5a1 1 0 01-1-1v-8M4 8h16v4H4V8zm4 0V5a1 1 0 011-1h6a1 1 0 011 1v3M12 12v5" />
        </svg>
      );
    default:
      return null;
  }
}

export default function AdminShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [session, setSession] = useState<SessionUser | null>(null);
  const [status, setStatus] = useState<'checking' | 'ready' | 'denied'>('checking');

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const user = await authService.getCurrentUser();
        if (cancelled) return;
        if (!user || !canAccessCabinet(user)) {
          setStatus('denied');
          return;
        }
        setSession(user);
        setStatus('ready');
      } catch {
        if (!cancelled) setStatus('denied');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (status !== 'denied') return;
    router.replace('/login');
  }, [status, router]);

  if (status === 'checking') {
    return (
      <div className="flex min-h-[60vh] items-center justify-center bg-gray-50">
        <div className="flex items-center gap-3 text-sm text-gray-600">
          <span className="h-5 w-5 animate-spin rounded-full border-2 border-gray-300 border-t-primary" />
          Проверяем сессию…
        </div>
      </div>
    );
  }

  if (status !== 'ready' || !session) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 bg-gray-50 px-4 text-center">
        <p className="text-gray-700">Для доступа к панели нужно войти.</p>
        <Link
          href="/login"
          className="rounded-md bg-primary px-5 py-2.5 text-sm font-medium text-white hover:bg-primaryDark"
        >
          Перейти ко входу
        </Link>
      </div>
    );
  }

  const isManager = canManageCabinet(session);
  const isAdmin = canViewAppointments(session);
  const items = NAV_ITEMS.filter(
    (item) =>
      (!item.managerOnly || isManager) && (!item.adminOnly || isAdmin),
  );

  const handleLogout = async () => {
    await authService.logout();
    router.replace('/login');
  };

  return (
    <AdminSessionContext.Provider value={{ session, isManager, isAdmin }}>
      <div className="min-h-[70vh] bg-gray-50">
        <div className="mx-auto w-full max-w-7xl px-3 py-5 sm:px-4 lg:px-6 lg:py-8">
          <div className="lg:flex lg:gap-7">
            <aside className="lg:w-60 lg:shrink-0">
              <div className="rounded-xl border border-gray-200 bg-white p-3 shadow-sm lg:sticky lg:top-4 lg:p-4">
                <div className="flex items-center justify-between gap-2 lg:block">
                  <Link href="/personal-cabinet" className="flex min-w-0 items-center gap-2.5">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full border border-gray-200 bg-white">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src="/Logo.png" alt="" className="h-full w-full object-contain" />
                    </span>
                    <span className="block min-w-0">
                      <span className="block truncate text-sm font-bold text-dark">Клиника Алдан</span>
                      <span className="block text-xs text-gray-500">Панель сотрудника</span>
                    </span>
                  </Link>
                  <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[11px] font-medium text-gray-600 lg:hidden">
                    {roleLabel(session.role)}
                  </span>
                </div>

                <nav className="mt-3 flex gap-1 overflow-x-auto pb-1 lg:mt-5 lg:flex-col lg:overflow-visible lg:pb-0">
                  {items.map((item) => {
                    const active =
                      item.href === '/personal-cabinet'
                        ? pathname === item.href
                        : pathname.startsWith(item.href);
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        className={
                          active
                            ? 'flex shrink-0 items-center gap-2 rounded-lg bg-primary px-3 py-2 text-sm font-medium text-white'
                            : 'flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-gray-600 transition-colors hover:bg-gray-100 hover:text-gray-900'
                        }
                      >
                        <NavIcon name={item.icon} className="h-4 w-4 shrink-0" />
                        <span className="whitespace-nowrap">{item.label}</span>
                      </Link>
                    );
                  })}
                </nav>

                <div className="mt-5 hidden border-t border-gray-100 pt-4 lg:block">
                  <div className="flex items-center gap-2.5 rounded-lg bg-gray-50 p-2.5">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full border border-gray-200 bg-white">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src="/Logo.png" alt="" className="h-full w-full object-contain" />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-dark">{session.name}</p>
                      <p className="truncate text-xs text-gray-500">{roleLabel(session.role)}</p>
                    </div>
                  </div>
                  <div className="mt-2 flex flex-col gap-0.5">
                    <Link
                      href="/"
                      className="flex items-center gap-2 rounded-md px-2.5 py-1.5 text-xs font-medium text-gray-600 transition-colors hover:bg-gray-100 hover:text-gray-900"
                    >
                      <svg className="h-3.5 w-3.5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M10.5 19.5L3 12m0 0l7.5-7.5M3 12h18" />
                      </svg>
                      Вернуться на сайт
                    </Link>
                    <button
                      type="button"
                      onClick={() => void handleLogout()}
                      className="flex items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs font-medium text-red-600 transition-colors hover:bg-red-50"
                    >
                      <svg className="h-3.5 w-3.5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 9V5.25A2.25 2.25 0 0013.5 3h-6a2.25 2.25 0 00-2.25 2.25v13.5A2.25 2.25 0 007.5 21h6a2.25 2.25 0 002.25-2.25V15m3 0l3-3m0 0l-3-3m3 3H9" />
                      </svg>
                      Выйти из аккаунта
                    </button>
                  </div>
                </div>
              </div>
            </aside>

            <main className="mt-4 min-w-0 flex-1 lg:mt-0">
              <div className="mb-3 flex items-center justify-between gap-3 lg:hidden">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-dark">{session.name}</p>
                  <p className="text-xs text-gray-500">{roleLabel(session.role)}</p>
                </div>
                <div className="flex items-center gap-1.5">
                  <Link
                    href="/"
                    className="rounded-md border border-gray-300 bg-white px-2.5 py-1.5 text-xs font-medium text-gray-700"
                  >
                    На сайт
                  </Link>
                  <button
                    type="button"
                    onClick={() => void handleLogout()}
                    className="rounded-md border border-gray-300 bg-white px-2.5 py-1.5 text-xs font-medium text-red-600"
                  >
                    Выйти
                  </button>
                </div>
              </div>
              {children}
            </main>
          </div>
        </div>
      </div>
    </AdminSessionContext.Provider>
  );
}
