'use server';
import { redirect } from 'next/navigation';
import { headers } from 'next/headers';
import { createAdminClient } from '@/lib/supabase/admin';
import { campaignPath } from '@/lib/campaigns/horsehead';
import { codeDigest,digest,emailCode,freeEntryConfigured,makeCode,normalizeEmail,verifyCaptcha } from '@/lib/campaigns/horsehead-verification';
const statuses=['closed','rules_changed','invalid','invalid_code','already_entered','entered','sent','limited','captcha','unavailable'];
function finish(status:string):never{redirect(campaignPath+'?entry='+(statuses.includes(status)?status:'unavailable')+'#giveaway');}
function fields(form:FormData){const email=normalizeEmail(form.get('email'));const version=Number(form.get('rules_version'));return email&&Number.isSafeInteger(version)&&version>0&&form.get('accept')==='yes'?{email,version}:null;}
export async function requestFreeCode(form:FormData){
 if(!freeEntryConfigured())finish('unavailable');const f=fields(form);if(!f)finish('invalid');if(!await verifyCaptcha(form.get('cf-turnstile-response')))finish('captcha');
 let status='unavailable';try{const h=await headers();const ip=h.get('x-vercel-forwarded-for')?.split(',')[0]?.trim()||'unknown';const code=makeCode();const {data,error}=await createAdminClient().rpc('horsehead_issue_free_code',{p_email:f.email,p_digest:codeDigest(f.email,f.version,code),p_ip_digest:digest('ip:'+ip),p_rules_version:f.version});if(!error){if(data==='issued'){await emailCode(f.email,code);status='sent';}else status=String(data);}}catch{}return finish(status);
}
export async function enterFree(form:FormData){
 if(!freeEntryConfigured())finish('unavailable');const f=fields(form);const code=form.get('code');if(!f||typeof code!=='string'||!/^\d{8}$/.test(code))finish('invalid');
 let status='unavailable';try{const {data,error}=await createAdminClient().rpc('horsehead_accept_free_entry',{p_email:f.email,p_digest:codeDigest(f.email,f.version,code),p_rules_version:f.version});if(!error)status=String(data);}catch{}return finish(status);
}
