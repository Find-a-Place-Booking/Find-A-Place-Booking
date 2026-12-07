import type { PromotionCode } from "@/lib/host/pricing";
export function isCertificateEligible(p:PromotionCode, today=new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Chicago",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date())) {
  if (!p.is_active || p.code.toUpperCase().startsWith("FAP25-") || !p.code || (p.max_redemptions!==null && p.redemption_count>=p.max_redemptions) || (p.eligible_check_in_end && p.eligible_check_in_end<today)) return false;
  if(p.discount_type==="PERCENT") return Number(p.percent_bps)>0 && Number(p.percent_bps)<10000;
  // Fixed discounts must leave a positive lodging amount even at the minimum.
  return Number(p.amount_cents)>0 && Number(p.minimum_lodging_cents)>Number(p.amount_cents);
}
