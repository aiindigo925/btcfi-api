/** Closed with 410 (lib/offer.ts): the table of names was invented and is out of the code. */
import { goneAnswer } from '@/lib/offer';
import { locked } from '@/lib/pass';

export const GET = locked('/api/v1/intelligence/entity/[addr]', () => goneAnswer('Names of address owners are not offered.'));
