'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import authService, {
  canAccessCabinet,
  roleLabel,
  type SessionUser,
} from '../services/auth';

type RoleTab = 'patient' | 'employee';
type PatientMode = 'login' | 'register';

function Spinner() {
  return (
    <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-white" />
  );
}

function Field({
  id,
  label,
  type = 'text',
  value,
  onChange,
  autoComplete,
  placeholder,
  required = true,
}: {
  id: string;
  label: string;
  type?: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete?: string;
  placeholder?: string;
  required?: boolean;
}) {
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium text-gray-700 mb-1">
        {label}
      </label>
      <input
        id={id}
        type={type}
        value={value}
        required={required}
        autoComplete={autoComplete}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
        className="w-full px-4 py-2.5 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary"
      />
    </div>
  );
}

export default function LoginPage() {
  const router = useRouter();
  const [roleTab, setRoleTab] = useState<RoleTab>('patient');
  const [patientMode, setPatientMode] = useState<PatientMode>('login');
  const [currentUser, setCurrentUser] = useState<SessionUser | null>(null);
  const [checkingSession, setCheckingSession] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Общие поля входа
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  // Регистрация пациента
  const [lastName, setLastName] = useState('');
  const [firstName, setFirstName] = useState('');
  const [middleName, setMiddleName] = useState('');
  const [phone, setPhone] = useState('');
  const [registerEmail, setRegisterEmail] = useState('');
  const [registerPassword, setRegisterPassword] = useState('');
  const [registerPasswordRepeat, setRegisterPasswordRepeat] = useState('');

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const user = await authService.getCurrentUser();
        if (!cancelled) setCurrentUser(user);
      } catch {
        // Если бекенд недоступен, просто показываем форму входа.
      } finally {
        if (!cancelled) setCheckingSession(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const goToCabinet = (user: SessionUser) => {
    if (user.role === 'patient') {
      router.push('/patient');
    } else if (canAccessCabinet(user)) {
      router.push('/personal-cabinet');
    } else {
      router.push('/');
    }
  };

  const handleLogout = async () => {
    await authService.logout();
    setCurrentUser(null);
    setError(null);
  };

  const finishLogin = (user: SessionUser) => {
    setCurrentUser(user);
    goToCabinet(user);
  };

  const handleEmployeeLogin = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const result = await authService.login({ email, password });
      if (!canAccessCabinet(result.user)) {
        await authService.logout();
        setError('У этого аккаунта нет доступа к панели сотрудника. Выберите вход для пациента.');
        return;
      }
      finishLogin(result.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось войти');
    } finally {
      setSubmitting(false);
    }
  };

  const handlePatientLogin = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const result = await authService.login({ email, password });
      if (result.user.role !== 'patient') {
        await authService.logout();
        setError('Это вход для пациентов. Сотрудникам нужно выбрать вкладку «Сотрудник».');
        return;
      }
      finishLogin(result.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось войти');
    } finally {
      setSubmitting(false);
    }
  };

  const handlePatientRegister = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);

    if (registerPassword.length < 6) {
      setError('Пароль должен содержать минимум 6 символов');
      return;
    }
    if (registerPassword !== registerPasswordRepeat) {
      setError('Пароли не совпадают');
      return;
    }

    setSubmitting(true);
    try {
      const result = await authService.register({
        lastName,
        firstName,
        middleName,
        phone,
        email: registerEmail,
        password: registerPassword,
      });
      finishLogin(result.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось зарегистрироваться');
    } finally {
      setSubmitting(false);
    }
  };

  if (checkingSession) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center bg-gradient-to-b from-[#fdf2f4] via-white to-[#fdf2f4]">
        <p className="text-gray-600">Проверяем сессию…</p>
      </div>
    );
  }

  if (currentUser) {
    return (
      <div className="min-h-[60vh] bg-gradient-to-b from-[#fdf2f4] via-white to-[#fdf2f4] py-16">
        <div className="container mx-auto px-4">
          <div className="max-w-md mx-auto bg-white rounded-xl shadow-lg p-8 border border-gray-100 text-center">
            <h1 className="text-2xl font-bold text-dark mb-2">Вы уже вошли</h1>
            <p className="text-gray-600 mb-6">
              {currentUser.name} · {roleLabel(currentUser.role)}
            </p>
            <div className="space-y-3">
              <button
                type="button"
                onClick={() => goToCabinet(currentUser)}
                className="w-full px-5 py-3 bg-primary text-white rounded-md font-medium hover:bg-primaryDark transition-colors"
              >
                Перейти в личный кабинет
              </button>
              <button
                type="button"
                onClick={() => void handleLogout()}
                className="w-full px-5 py-3 border border-gray-300 text-gray-700 rounded-md font-medium hover:bg-gray-50 transition-colors"
              >
                Выйти и войти другим аккаунтом
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[70vh] bg-gradient-to-b from-[#fdf2f4] via-white to-[#fdf2f4] py-12 sm:py-16">
      <div className="container mx-auto px-4">
        <div className="max-w-2xl mx-auto bg-white rounded-xl shadow-lg border border-gray-100 overflow-hidden">
          <div className="p-6 sm:p-8 border-b border-gray-100">
            <h1 className="text-2xl sm:text-3xl font-bold text-dark mb-2">
              Вход в личный кабинет
            </h1>
            <p className="text-gray-600">
              Выберите, как вы хотите войти: как пациент или как сотрудник клиники.
            </p>
          </div>

          <div className="p-4 sm:p-6">
            <div className="grid grid-cols-2 gap-2 sm:gap-3 mb-6">
              <button
                type="button"
                onClick={() => {
                  setRoleTab('patient');
                  setError(null);
                }}
                className={`px-4 py-3 rounded-lg border-2 font-semibold transition-colors ${
                  roleTab === 'patient'
                    ? 'border-primary bg-primary/5 text-primary'
                    : 'border-gray-200 bg-gray-50 text-gray-600 hover:bg-gray-100'
                }`}
              >
                Пациент
              </button>
              <button
                type="button"
                onClick={() => {
                  setRoleTab('employee');
                  setError(null);
                }}
                className={`px-4 py-3 rounded-lg border-2 font-semibold transition-colors ${
                  roleTab === 'employee'
                    ? 'border-primary bg-primary/5 text-primary'
                    : 'border-gray-200 bg-gray-50 text-gray-600 hover:bg-gray-100'
                }`}
              >
                Сотрудник
              </button>
            </div>

            {error && (
              <div className="mb-5 p-3 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm">
                {error}
              </div>
            )}

            {roleTab === 'employee' && (
              <form onSubmit={(event) => void handleEmployeeLogin(event)} className="space-y-4">
                <p className="text-sm text-gray-500">
                  Для администраторов, врачей и сотрудников клиники.
                </p>
                <Field
                  id="employee-email"
                  label="Email или логин"
                  value={email}
                  onChange={setEmail}
                  autoComplete="username"
                  placeholder="admin@clinicaldan.ru"
                />
                <Field
                  id="employee-password"
                  label="Пароль"
                  type="password"
                  value={password}
                  onChange={setPassword}
                  autoComplete="current-password"
                />
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full flex items-center justify-center gap-2 px-5 py-3 bg-primary text-white rounded-md font-medium hover:bg-primaryDark disabled:opacity-60 disabled:cursor-not-allowed transition-colors"
                >
                  {submitting && <Spinner />}
                  {submitting ? 'Входим…' : 'Войти как сотрудник'}
                </button>
              </form>
            )}

            {roleTab === 'patient' && (
              <div>
                <div className="flex gap-2 mb-5 p-1 bg-gray-100 rounded-lg">
                  <button
                    type="button"
                    onClick={() => {
                      setPatientMode('login');
                      setError(null);
                    }}
                    className={`flex-1 px-3 py-2 rounded-md text-sm font-medium transition-colors ${
                      patientMode === 'login'
                        ? 'bg-white text-dark shadow-sm'
                        : 'text-gray-600 hover:text-dark'
                    }`}
                  >
                    Вход
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPatientMode('register');
                      setError(null);
                    }}
                    className={`flex-1 px-3 py-2 rounded-md text-sm font-medium transition-colors ${
                      patientMode === 'register'
                        ? 'bg-white text-dark shadow-sm'
                        : 'text-gray-600 hover:text-dark'
                    }`}
                  >
                    Регистрация
                  </button>
                </div>

                {patientMode === 'login' ? (
                  <form onSubmit={(event) => void handlePatientLogin(event)} className="space-y-4">
                    <Field
                      id="patient-email"
                      label="Email"
                      type="email"
                      value={email}
                      onChange={setEmail}
                      autoComplete="username"
                      placeholder="patient@example.com"
                    />
                    <Field
                      id="patient-password"
                      label="Пароль"
                      type="password"
                      value={password}
                      onChange={setPassword}
                      autoComplete="current-password"
                    />
                    <button
                      type="submit"
                      disabled={submitting}
                      className="w-full flex items-center justify-center gap-2 px-5 py-3 bg-primary text-white rounded-md font-medium hover:bg-primaryDark disabled:opacity-60 disabled:cursor-not-allowed transition-colors"
                    >
                      {submitting && <Spinner />}
                      {submitting ? 'Входим…' : 'Войти как пациент'}
                    </button>
                  </form>
                ) : (
                  <form onSubmit={(event) => void handlePatientRegister(event)} className="space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <Field
                        id="register-lastName"
                        label="Фамилия"
                        value={lastName}
                        onChange={setLastName}
                        autoComplete="family-name"
                      />
                      <Field
                        id="register-firstName"
                        label="Имя"
                        value={firstName}
                        onChange={setFirstName}
                        autoComplete="given-name"
                      />
                    </div>
                    <Field
                      id="register-middleName"
                      label="Отчество (если есть)"
                      value={middleName}
                      onChange={setMiddleName}
                      autoComplete="additional-name"
                      required={false}
                    />
                    <Field
                      id="register-phone"
                      label="Телефон"
                      type="tel"
                      value={phone}
                      onChange={setPhone}
                      autoComplete="tel"
                      placeholder="+7 (923) 000-00-00"
                    />
                    <Field
                      id="register-email"
                      label="Email"
                      type="email"
                      value={registerEmail}
                      onChange={setRegisterEmail}
                      autoComplete="email"
                      placeholder="patient@example.com"
                    />
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <Field
                        id="register-password"
                        label="Пароль"
                        type="password"
                        value={registerPassword}
                        onChange={setRegisterPassword}
                        autoComplete="new-password"
                        placeholder="Минимум 6 символов"
                      />
                      <Field
                        id="register-password-repeat"
                        label="Повторите пароль"
                        type="password"
                        value={registerPasswordRepeat}
                        onChange={setRegisterPasswordRepeat}
                        autoComplete="new-password"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="w-full flex items-center justify-center gap-2 px-5 py-3 bg-primary text-white rounded-md font-medium hover:bg-primaryDark disabled:opacity-60 disabled:cursor-not-allowed transition-colors"
                    >
                      {submitting && <Spinner />}
                      {submitting ? 'Регистрируем…' : 'Зарегистрироваться'}
                    </button>
                    <p className="text-xs text-gray-500">
                      После регистрации вы сможете видеть свои записи из Archimed в личном кабинете.
                    </p>
                  </form>
                )}
              </div>
            )}
          </div>

          <div className="px-6 sm:px-8 py-4 bg-gray-50 border-t border-gray-100 text-sm text-gray-500">
            Пациентам: если у вас нет аккаунта, используйте вкладку «Регистрация». Вопросы по
            записи — <a href="tel:+79233176060" className="text-primary hover:underline">+7 (923) 317-60-60</a>.
          </div>
        </div>

        <p className="max-w-2xl mx-auto mt-6 text-center text-sm text-gray-500">
          <Link href="/" className="hover:text-primary transition-colors">
            ← Вернуться на главную
          </Link>
        </p>
      </div>
    </div>
  );
}
