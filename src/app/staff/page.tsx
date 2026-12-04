import { redirect } from 'next/navigation';

// Содержимое бывшей страницы /staff теперь находится в админ-панели
// (вкладка «Панель сотрудника»).
export default function Page() {
  redirect('/personal-cabinet');
}
