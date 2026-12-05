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
  const [visible, setVisible] = useState(false);
  const isPassword = type === 'password';
  const inputType = isPassword && visible ? 'text' : type;

  return (
    <div>
      <label htmlFor={id} className="block text-xs font-medium text-gray-700 mb-0.5">
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          type={inputType}
          value={value}
          required={required}
          autoComplete={autoComplete}
          placeholder={placeholder}
          onChange={(event) => onChange(event.target.value)}
          className={`w-full py-2 text-sm border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary ${
            isPassword ? 'pr-10 pl-3' : 'px-3'
          }`}
        />
        {isPassword && (
          <button
            type="button"
            onClick={() => setVisible((prev) => !prev)}
            aria-label={visible ? 'Скрыть пароль' : 'Показать пароль'}
            className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-gray-400 hover:text-gray-600"
          >
            {visible ? (
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M3.98 8.223A10.477 10.477 0 001.934 12C3.226 16.338 7.244 19.5 12 19.5c.993 0 1.953-.138 2.863-.395M6.228 6.228A10.45 10.45 0 0112 4.5c4.756 0 8.773 3.162 10.065 7.498a10.523 10.523 0 01-4.293 5.774M6.228 6.228L3 3m3.228 3.228l3.65 3.65m7.894 7.894L21 21m-3.228-3.228l-3.65-3.65m0 0a3 3 0 10-4.243-4.243m4.242 4.242L9.88 9.88" />
              </svg>
            ) : (
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M2.036 12.322a1.012 1.012 0 010-.639C3.423 7.51 7.36 4.5 12 4.5c4.638 0 8.573 3.007 9.963 7.178.07.207.07.431 0 .639C20.577 16.49 16.64 19.5 12 19.5c-4.638 0-8.573-3.007-9.963-7.178z" />
                <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
              </svg>
            )}
          </button>
        )}
      </div>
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
    <div className="flex flex-col items-center justify-center bg-gradient-to-b from-[#fdf2f4] via-white to-[#fdf2f4] py-6 sm:py-8">
      <div className="w-full max-w-md mx-4">
        <p className="mb-3 text-sm text-gray-500">
          <Link href="/" className="hover:text-primary transition-colors">
            ← На главную
          </Link>
        </p>
        <div className="bg-white rounded-xl shadow-lg border border-gray-100 overflow-hidden">
          <div className="px-6 py-4 border-b border-gray-100 text-center">
            <h1 className="text-xl font-bold text-dark mb-1">
              Вход в личный кабинет
            </h1>
            <p className="text-sm text-gray-600">
              Выберите, как вы хотите войти: как пациент или как сотрудник клиники.
            </p>
          </div>

          <div className="p-4 sm:p-5">
            <div className="grid grid-cols-2 gap-2 mb-4">
              <button
                type="button"
                onClick={() => {
                  setRoleTab('patient');
                  setError(null);
                }}
                className={`px-4 py-2 rounded-lg border-2 text-sm font-semibold transition-colors ${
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
                className={`px-4 py-2 rounded-lg border-2 text-sm font-semibold transition-colors ${
                  roleTab === 'employee'
                    ? 'border-primary bg-primary/5 text-primary'
                    : 'border-gray-200 bg-gray-50 text-gray-600 hover:bg-gray-100'
                }`}
              >
                Сотрудник
              </button>
            </div>

            {error && (
              <div className="mb-4 p-2.5 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm">
                {error}
              </div>
            )}

            {roleTab === 'employee' && (
              <form onSubmit={(event) => void handleEmployeeLogin(event)} className="space-y-3">
                <p className="text-xs text-gray-500">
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
                  className="w-full flex items-center justify-center gap-2 px-5 py-2.5 text-sm bg-primary text-white rounded-md font-medium hover:bg-primaryDark disabled:opacity-60 disabled:cursor-not-allowed transition-colors"
                >
                  {submitting && <Spinner />}
                  {submitting ? 'Входим…' : 'Войти как сотрудник'}
                </button>
              </form>
            )}

            {roleTab === 'patient' && (
              <div>
                <div className="flex gap-2 mb-4 p-1 bg-gray-100 rounded-lg">
                  <button
                    type="button"
                    onClick={() => {
                      setPatientMode('login');
                      setError(null);
                    }}
                    className={`flex-1 px-3 py-1.5 rounded-md text-sm font-medium transition-colors ${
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
                    className={`flex-1 px-3 py-1.5 rounded-md text-sm font-medium transition-colors ${
                      patientMode === 'register'
                        ? 'bg-white text-dark shadow-sm'
                        : 'text-gray-600 hover:text-dark'
                    }`}
                  >
                    Регистрация
                  </button>
                </div>

                {patientMode === 'login' ? (
                  <form onSubmit={(event) => void handlePatientLogin(event)} className="space-y-3">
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
                      className="w-full flex items-center justify-center gap-2 px-5 py-2.5 text-sm bg-primary text-white rounded-md font-medium hover:bg-primaryDark disabled:opacity-60 disabled:cursor-not-allowed transition-colors"
                    >
                      {submitting && <Spinner />}
                      {submitting ? 'Входим…' : 'Войти как пациент'}
                    </button>
                  </form>
                ) : (
                  <form onSubmit={(event) => void handlePatientRegister(event)} className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
                      className="w-full flex items-center justify-center gap-2 px-5 py-2.5 text-sm bg-primary text-white rounded-md font-medium hover:bg-primaryDark disabled:opacity-60 disabled:cursor-not-allowed transition-colors"
                    >
                      {submitting && <Spinner />}
                      {submitting ? 'Регистрируем…' : 'Зарегистрироваться'}
                    </button>
                    <p className="text-xs text-gray-500 text-center">
                      После регистрации вы сможете видеть свои записи из Archimed в личном кабинете.
                    </p>
                  </form>
                )}
              </div>
            )}
          </div>

          <div className="px-5 py-2.5 bg-gray-50 border-t border-gray-100 text-xs text-gray-500 text-center">
            Нет аккаунта? Используйте вкладку «Регистрация». Вопросы по записи —{' '}
            <a href="tel:+79233176060" className="text-primary hover:underline">+7 (923) 317-60-60</a>.
          </div>
        </div>
      </div>
    </div>
  );
}
