import PageFallback from '@/components/PageFallback';
import { Suspense } from 'react';
import type { Metadata } from 'next';
import PatientDashboardPage from '@/components/PatientDashboardPage';
import { pageMeta } from '@/app/seo';

export const metadata: Metadata = pageMeta('/patient');

export default function Page() {
  return (
    <Suspense fallback={<PageFallback />}>
      <PatientDashboardPage />
    </Suspense>
  );
}
