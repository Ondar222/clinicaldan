import type { Metadata } from 'next';
import AdminDoctorsPage from '@/components/admin/AdminDoctorsPage';
import { pageMeta } from '@/app/seo';

export const metadata: Metadata = pageMeta('/personal-cabinet/doctors');

export default function Page() {
  return <AdminDoctorsPage />;
}
