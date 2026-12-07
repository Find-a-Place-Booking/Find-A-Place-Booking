import Link from "next/link";
import { DashboardShell } from "@/components/DashboardShell";
import { GiftCardBuilder } from "@/components/GiftCardBuilder";
import { getPricingWorkspaceBySlug, promotionValueLabel, money } from "@/lib/host/pricing";
import { getHostAccountProfile } from "@/lib/host/profile";
import { createClient } from "@/lib/supabase/server";
import { absoluteUrl } from "@/lib/seo";
import { isCertificateEligible } from "./rules";
export const dynamic = "force-dynamic";
export default async function GiftCardPage({params}: {params: Promise<{slug: string}>}) {
  const {slug} = await params;
  const [{property,pricing},profile] = await Promise.all([getPricingWorkspaceBySlug(slug),getHostAccountProfile()]);
  const permission=await (await createClient()).rpc("can_manage_unit_pricing",{target_unit_id:property.unitId});
  const promos = pricing.promotion_codes.filter(p => isCertificateEligible(p)).map(p=>({id:p.id,code:p.code,label:p.label,discount:promotionValueLabel(p),terms:[p.eligible_check_in_start?`Check-in from ${p.eligible_check_in_start}`:"",p.eligible_check_in_end?`Check-in by ${p.eligible_check_in_end}`:"",p.minimum_nights?`${p.minimum_nights} night minimum`:"",p.minimum_lodging_cents?`${money(p.minimum_lodging_cents)} minimum lodging`:"",p.max_redemptions!==null?"Limited uses; subject to redemption availability":"",p.allow_with_public_special?"May combine with advertised specials":"Does not combine with advertised specials"].filter(Boolean)}));
  const route=`/host/rates/${encodeURIComponent(property.form.slug)}`;
  return <DashboardShell active="Rates & fees" title="Promotional gift cards" eyebrow={property.form.name || "Property pricing"}>
    <div className="admin-detail-back"><Link href={route}>← Property rates and promo codes</Link></div>
    {permission.error||permission.data!==true?<section className="panel"><h2>Pricing manager access required</h2><p>Ask the owner or authorized manager to create the gift card.</p></section>:property.status!=="PUBLISHED"?<section className="panel"><h2>Publish this property first</h2><p>Gift cards need a live property page. Finish your listing and return here when it is published.</p><Link href="/host/properties">Manage properties →</Link></section>:promos.length?<GiftCardBuilder slug={property.form.slug} propertyName={property.form.name||"Your stay"} url={absoluteUrl(`/stays/${encodeURIComponent(property.form.slug)}`)} promos={promos} canEmail={Boolean(profile.email)}/>:<section className="panel"><h2>Create a promo code first</h2><p>Use an active host-created lodging discount. Set the number of uses to one for a giveaway. A gift card cannot use the platform's limited introductory offer or an exhausted or expired code.</p><Link className="button button-small" href={route}>Manage promo codes</Link></section>}
  </DashboardShell>;
}
