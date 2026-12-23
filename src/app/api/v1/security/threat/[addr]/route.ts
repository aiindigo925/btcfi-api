/** Closed with 410 (lib/offer.ts): what can really be seen: /api/v1/intelligence/patterns/{addr}. */
import { goneAnswer } from '@/lib/offer';
import { locked } from '@/lib/pass';

export const GET = locked('/api/v1/security/threat/[addr]', () => goneAnswer('Threat levels are not offered.'));
