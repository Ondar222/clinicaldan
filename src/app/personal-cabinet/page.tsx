import type { Metadata } from 'next';
import AdminOverviewPage from '@/components/admin/AdminOverviewPage';
import { pageMeta } from '@/app/seo';

export const metadata: Metadata = pageMeta('/personal-cabinet');

export default function Page() {
  return <AdminOverviewPage />;
}
