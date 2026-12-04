import type { Metadata } from 'next';
import AdminAppointmentsPage from '@/components/admin/AdminAppointmentsPage';
import { pageMeta } from '@/app/seo';

export const metadata: Metadata = pageMeta('/personal-cabinet/appointments');

export default function Page() {
  return <AdminAppointmentsPage />;
}
