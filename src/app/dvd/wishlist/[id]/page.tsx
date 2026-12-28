import type { Metadata } from 'next';
import { DvdWishlistDetailPageClient } from '@/components/dvd/DvdWishlistDetailPageClient';

export const metadata: Metadata = {
  manifest: '/dvd/manifest.webmanifest',
};

interface DvdWishlistDetailPageProps {
  params: Promise<{ id: string }>;
}

export default async function DvdWishlistDetailPage({
  params,
}: DvdWishlistDetailPageProps) {
  const { id } = await params;
  return <DvdWishlistDetailPageClient wishlistId={id} />;
}
