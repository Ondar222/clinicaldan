import { redirect } from 'next/navigation';

// Прайс — часть страницы «Услуги и прайс» (/personal-cabinet/services).
export default function Page() {
  redirect('/personal-cabinet/services');
}