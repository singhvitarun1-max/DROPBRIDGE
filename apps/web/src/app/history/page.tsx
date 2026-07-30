import type { Metadata } from 'next';
import { HistoryClient } from './history-client';

export const metadata: Metadata = {
  title: 'History',
  description: 'Your recent transfers and paired devices, stored only on this device.',
};

export default function HistoryPage() {
  return <HistoryClient />;
}
