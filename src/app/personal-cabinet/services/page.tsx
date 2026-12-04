import type { Metadata } from 'next';
import AdminServicesPage from '@/components/admin/AdminServicesPage';
import { pageMeta } from '@/app/seo';

export const metadata: Metadata = pageMeta('/personal-cabinet/services');

export default function Page() {
  return <AdminServicesPage />;
}
