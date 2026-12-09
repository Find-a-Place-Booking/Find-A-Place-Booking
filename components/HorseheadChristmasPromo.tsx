import Link from 'next/link';
import { getCampaign, state, campaignPath } from '@/lib/campaigns/horsehead';
import s from './HorseheadChristmasPromo.module.css';

export async function HorseheadChristmasPromo(){
  // This temporary promotion must never block the booking homepage.
  let campaign;
  try { campaign=await getCampaign(); } catch { return null; }
  if(!campaign || campaign.visibility!=='public' || state(campaign)!=='open')return null;
  return <aside className={`shell ${s.wrap}`} aria-label="Local Christmas fundraiser"><div className={s.promo}>
    <img src="/campaigns/horsehead-2026/lodge-mark.png" alt="" width={48} height={48} loading="lazy"/>
    <div className={s.copy}><span>Community Christmas · Horsehead Lake Lodge</span><strong>Toys for Tots Cabin Raffle &amp; Gift Wrap Drive</strong><p>Help bring Christmas cheer to local families.</p></div>
    <Link href={campaignPath} prefetch={false} className={s.link}>See the campaign <span aria-hidden="true">→</span></Link>
  </div></aside>;
}
