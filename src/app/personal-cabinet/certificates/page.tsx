import type { Metadata } from 'next';
import AdminCertificatesPage from '@/components/admin/AdminCertificatesPage';
import { pageMeta } from '@/app/seo';

export const metadata: Metadata = pageMeta('/personal-cabinet/certificates');

export default function Page() {
  return <AdminCertificatesPage />;
}
