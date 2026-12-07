"use server";
import { createHash } from "node:crypto";
import { getPricingWorkspaceBySlug, promotionValueLabel, money } from "@/lib/host/pricing";
import { getHostAccountProfile } from "@/lib/host/profile";
import { createClient } from "@/lib/supabase/server";
import { absoluteUrl } from "@/lib/seo";
import { brandedEmailHtml, bookingSender, escapeHtml, internalAlertRecipients } from "@/lib/notifications/transactional-email";
import { isCertificateEligible } from "./rules";
export async function emailGiftCard(input:{slug:string;promoId:string;recipient:string;message:string;theme:string}) {
  try {
    if(!input || typeof input.slug!=="string" || input.slug.length>120 || typeof input.promoId!=="string" || input.promoId.length>100) return {ok:false,message:"Invalid gift card."};
    const [{property,pricing},profile]=await Promise.all([getPricingWorkspaceBySlug(input.slug),getHostAccountProfile()]);
    const permission=await (await createClient()).rpc("can_manage_unit_pricing",{target_unit_id:property.unitId});
    if(permission.error||permission.data!==true)return {ok:false,message:"Pricing manager access is required."};
    const promo=pricing.promotion_codes.find(p=>p.id===input.promoId && isCertificateEligible(p));
    if(!promo || property.status!=="PUBLISHED" || !profile.email) return {ok:false,message:"This promotion is not available for a gift card."};
    const apiKey=process.env.RESEND_API_KEY?.trim();
    if(!apiKey) return {ok:false,message:"Email service is unavailable. You can still download the card."};
    const recipient=String(input.recipient||"").slice(0,60).trim(); const message=String(input.message||"").slice(0,140).trim();
    const propertyName=property.form.name||"Your stay"; const url=absoluteUrl(`/stays/${encodeURIComponent(property.form.slug)}`);
    const rules=[promo.eligible_check_in_start?`Check-in from ${promo.eligible_check_in_start}`:"",promo.eligible_check_in_end?`Check-in by ${promo.eligible_check_in_end}`:"",promo.minimum_nights?`${promo.minimum_nights} night minimum`:"",promo.minimum_lodging_cents?`${money(promo.minimum_lodging_cents)} minimum lodging`:"",promo.max_redemptions!==null?"Limited uses":"",promo.allow_with_public_special?"May combine with advertised specials":"Does not combine with advertised specials"].filter(Boolean).join(" · ");
    const subject=`Promotional gift card — ${propertyName}`;
    const text=[propertyName,promotionValueLabel(promo),recipient?`For ${recipient}`:"",message,`Code: ${promo.code}`,`Book: ${url}`,rules,"Complimentary promotional certificate. Lodging only; taxes and fees separate. No cash value. Subject to current eligibility, availability and checkout terms."].filter(Boolean).join("\n");
    const colors:Record<string,string>={natural:"#344e40",holiday:"#813e35",classic:"#354a56"}; const color=colors[input.theme]||colors.natural;
    const html=brandedEmailHtml({subject,html:`<div style="padding:24px;border:2px solid ${color};text-align:center;border-radius:12px"><h2>Promotional Gift Certificate</h2><p>${escapeHtml(propertyName)}</p><h1 style="color:${color}">${escapeHtml(promotionValueLabel(promo))}</h1>${recipient?`<p>For ${escapeHtml(recipient)}</p>`:""}${message?`<p>${escapeHtml(message)}</p>`:""}<p>Code: <strong>${escapeHtml(promo.code)}</strong></p><p><a href="${escapeHtml(url)}">View the stay</a></p><p>${escapeHtml(rules)}</p><p><small>Complimentary promotion. Lodging only; taxes and fees separate. No cash value. Subject to availability and checkout eligibility.</small></p></div>`});
    // Host account and internal recipients only; never accept an arbitrary address from the browser.
    const internal=internalAlertRecipients(); const addresses=[...new Set([profile.email.toLowerCase(),...(internal.length?internal:["findaplacebookingtech@gmail.com"])])];
    const key=createHash("sha256").update(JSON.stringify([profile.profileId,promo.id,new Date().toISOString().slice(0,10)])).digest("hex");
    // Resend idempotency prevents duplicate messages on immediate retries; BCC keeps addresses private.
    const res=await fetch("https://api.resend.com/emails",{method:"POST",headers:{Authorization:`Bearer ${apiKey}`,"Content-Type":"application/json","Idempotency-Key":`fap-gift-${key}`},body:JSON.stringify({from:bookingSender(),to:[addresses[0]],...(addresses.length>1?{bcc:addresses.slice(1)}:{}),subject,html,text}),signal:AbortSignal.timeout(12000)});
    if(res.status===409)return {ok:false,message:"An email for this promotion may already have been requested today. Download or copy the revised card instead."};
    if(!res.ok){console.error("[gift card email] provider rejected",res.status);return {ok:false,message:"Email was not accepted. Download the card or try again."};}
    return {ok:true,message:"Email accepted for delivery to your account and Find A Place."};
  } catch { return {ok:false,message:"Unable to send the email. You can still download the card."}; }
}
