import 'server-only';
import type { Campaign } from './horsehead';

// Dedicated, organizer-supplied hosted payment links. Never use lodging checkout.
const links = {
  'one': 'https://buy.stripe.com/00wdR93M8dVt04cbot0kE00',
  'three': 'https://buy.stripe.com/fZu00jeqM4kT5ow78d0kE01',
} as const;

type SaleWindow = Pick<Campaign, 'visibility' | 'deadline_approved' | 'starts_at' | 'ends_at'>;
export function paidTicketSalesOpen(c: SaleWindow | null, now = Date.now()): boolean {
  if (!c || c.visibility !== 'public' || !c.deadline_approved) return false;
  const start = Date.parse(c.starts_at);
  const end = Date.parse(c.ends_at);
  return Number.isFinite(start) && Number.isFinite(end) && start < end && now >= start && now < end;
}
export function paidTicketTarget(tier: string): string | null {
  return tier === 'one' || tier === 'three' ? links[tier] : null;
}
