import { campaignPath, getCampaign } from '@/lib/campaigns/horsehead';
import { paidTicketSalesOpen, paidTicketTarget } from '@/lib/campaigns/horsehead-paid-tickets';

export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'no-store, max-age=0', 'X-Robots-Tag': 'noindex, nofollow', 'Referrer-Policy': 'no-referrer' };
const unavailable = () => new Response(null, { status: 303, headers: { ...headers, Location: campaignPath + '#raffle' } });
export async function GET(_request: Request, { params }: { params: Promise<{ tier: string }> }) {
  const { tier } = await params;
  const target = paidTicketTarget(tier);
  if (!target) return new Response('Ticket option not found', { status: 404, headers });
  try {
    const campaign = await getCampaign();
    if (!paidTicketSalesOpen(campaign)) return unavailable();
    return new Response(null, { status: 303, headers: { ...headers, Location: target } });
  } catch {
    return unavailable();
  }
}
