/** Closed with 410 (lib/offer.ts): our own points without a reason. Counts of an address: /api/v1/intelligence/activity/{addr}. */
import { goneAnswer } from '@/lib/offer';
import { locked } from '@/lib/pass';

export const GET = locked('/api/v1/intelligence/risk/[addr]', () => goneAnswer('Risk scores are not offered.'));
