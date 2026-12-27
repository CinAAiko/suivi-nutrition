import type { Metadata } from 'next';
import { DvdDetailPageClient } from '@/components/dvd/DvdDetailPageClient';

export const metadata: Metadata = {
  manifest: '/dvd/manifest.webmanifest',
};

interface DvdDetailPageProps {
  params: Promise<{ id: string }>;
}

export default async function DvdDetailPage({ params }: DvdDetailPageProps) {
  const { id } = await params;
  return <DvdDetailPageClient itemId={id} />;
}
