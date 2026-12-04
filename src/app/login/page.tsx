import PageFallback from '@/components/PageFallback';
import { Suspense } from 'react';
import type { Metadata } from 'next';
import LoginPage from '@/components/LoginPage';
import { pageMeta } from '@/app/seo';

export const metadata: Metadata = pageMeta('/login');

export default function Page() {
  return (
    <Suspense fallback={<PageFallback />}>
      <LoginPage />
    </Suspense>
  );
}
