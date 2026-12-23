/** Closed with 410 (lib/offer.ts, routing): the fee was guessed and led over nodes that do not exist. */
import { goneAnswer } from '@/lib/offer';
import { locked } from '@/lib/pass';

export const GET = locked('/api/v1/lightning/routing-fee', () => goneAnswer('Lightning fee estimates are not offered.'));
