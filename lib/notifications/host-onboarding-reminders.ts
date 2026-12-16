import type { SupabaseClient } from "@supabase/supabase-js";
import { brandedEmailHtml, escapeHtml, bookingSender } from "@/lib/notifications/transactional-email";

export const remindersEnabled = () => process.env.HOST_ONBOARDING_REMINDERS_ENABLED === "true";
export type ReminderSource = { organization_id:string; property_id:string|null; draft_id:string|null; label:string; recipient:string; profile_id:string; blockers:string[]; organization_name:string; activity_at:string };
export type ReminderQueue = ReminderSource & { paused:boolean; next_stage:number; next_due_at:string|null; last_status:string|null; last_sent_at:string|null };
type Claim = { id:string; organization_id:string; property_id:string|null; draft_id:string|null; recipient:string; stage:number };
const greetings = ["Your listing is waiting for you", "Need a hand finishing your listing?", "We're here to help you get listed", "A final check-in about your listing"];
export function reminderMessage(row:ReminderSource, stage:number) {
 const subject = greetings[stage-1] || greetings[0];
 const link = "https://www.findaplacebooking.com/host";
 const label = row.label.replace(/[\r\n]/g," ").slice(0,200);
 const intro = ["You started setting up a listing on Find A Place Booking, and we'd love to help you get it ready for guests.","We noticed your listing is still in setup. Here are a few items you may need to finish.","If you're having trouble completing your listing, our team is happy to help.","This is our last automatic reminder about your unfinished listing. You're welcome to finish it whenever you're ready."][stage-1] || "You can continue setting up your listing at any time.";
 const blockers = row.blockers.slice(0,10);
 const text = ["Hi there,",intro,`Listing: ${label}`,...(blockers.length?["Items to check:",...blockers.map(b=>`- ${b}`)]:["Review your listing status in the host dashboard."]),`Continue setup: ${link}`,"If you would rather stop these reminders, reply and we'll pause them.","Find A Place Booking"].join("\n\n");
 const html = brandedEmailHtml({subject,preheader:subject,html:`<p>Hi there,</p><p>${escapeHtml(intro)}</p><p><strong>Listing:</strong> ${escapeHtml(label)}</p>${blockers.length?`<p>Items to check:</p><ul>${blockers.map(b=>`<li>${escapeHtml(b)}</li>`).join("")}</ul>`:"<p>Review your listing status in the host dashboard.</p>"}<p><a href="${link}">Continue setting up your listing</a></p><p>Need help, or prefer to stop these reminders? Reply to this email.</p>`});
 return {subject,text,html};
}
async function source(admin:SupabaseClient, org:string) {
 const {data,error}=await admin.from("host_onboarding_reminder_sources").select("*").eq("organization_id",org).maybeSingle();
 if(error) throw Error("Unable to verify current listing eligibility.");
 return data as ReminderSource|null;
}
async function verified(admin:SupabaseClient,row:ReminderSource) {
 const {data,error}=await admin.auth.admin.getUserById(row.profile_id);
 if(error) return false;
 const user=data.user;
 return Boolean(user?.email_confirmed_at && user.email?.trim().toLowerCase()===row.recipient && !user.is_anonymous && (!user.banned_until || Date.parse(user.banned_until)<=Date.now()));
}
export async function sendHostReminder(admin:SupabaseClient,org:string,manual=false) {
 if(!remindersEnabled()) return "DISABLED";
 const apiKey=process.env.RESEND_API_KEY?.trim();
 const domain=process.env.EMAIL_DOMAIN?.trim();
 const support=process.env.EMAIL_FROM_SUPPORT?.trim();
 if(!apiKey||!domain||!support) throw Error("Reminder email sender or support reply address is not configured.");
 const from=bookingSender();
 const before=await source(admin,org);
 if(!before || !await verified(admin,before)) return "INELIGIBLE";
 const {data,error}=await admin.rpc("claim_host_onboarding_reminder",{target_organization:org,manual_send:manual});
 if(error) throw Error("Unable to reserve reminder delivery.");
 const claim=(data as Claim[]|null)?.[0];
 if(!claim) return "NOT_DUE";
 const finish=async(status:string,extra:Record<string,unknown>={})=>{
  const {error}=await admin.from("host_onboarding_reminder_deliveries").update({status,...extra}).eq("id",claim.id).eq("status","CLAIMED");
  if(error) throw Error("Reminder result requires reconciliation.");
  return status;
 };
 let current:ReminderSource|null;
 try {
  current=await source(admin,org);
  const pause=await admin.from("host_onboarding_reminder_pauses").select("organization_id").eq("organization_id",org).maybeSingle();
  if(pause.error) throw Error("Unable to verify pause status.");
  if(!current || pause.data || current.recipient!==claim.recipient || current.property_id!==claim.property_id || current.draft_id!==claim.draft_id || !await verified(admin,current)) return await finish("SKIPPED",{last_error:"Listing or recipient changed before dispatch; review before resuming."});
 } catch {return await finish("UNKNOWN",{last_error:"Eligibility recheck interrupted; no automatic retry."});}
 const email=reminderMessage(current,claim.stage);
 let response:Response;
 try {
  response=await fetch("https://api.resend.com/emails",{method:"POST",headers:{Authorization:`Bearer ${apiKey}`,"Content-Type":"application/json","Idempotency-Key":`fap-host-reminder-${claim.id}`},body:JSON.stringify({from,to:[claim.recipient],reply_to:`${support}@${domain}`,...email}),cache:"no-store",signal:AbortSignal.timeout(8000)});
 } catch {return await finish("UNKNOWN",{last_error:"Provider response unavailable; check Resend before any resend."});}
 const payload=await response.json().catch(()=>({})) as {id?:string};
 if(!response.ok||!payload.id) return await finish(response.status>=400&&response.status<500&&response.status!==408&&response.status!==409&&response.status!==429?"FAILED":"UNKNOWN",{last_error:`Provider HTTP ${response.status}; review before any resend.`});
 return await finish("SENT",{sent_at:new Date().toISOString(),provider_message_id:payload.id,last_error:null});
}
export async function runHostReminders(admin:SupabaseClient) {
 if(!remindersEnabled()) return {enabled:false,checked:0,sent:0};
 const {data,error}=await admin.from("host_onboarding_reminder_queue").select("organization_id").eq("paused",false).lte("next_due_at",new Date().toISOString()).order("next_due_at").limit(25);
 if(error) throw Error("Unable to load onboarding reminder queue.");
 let checked=0,sent=0,failed=0,attempted=0;
 const start=Date.now();
 for(const row of data??[]){if(attempted>=5||Date.now()-start>30_000)break;try{const status=await sendHostReminder(admin,row.organization_id);checked++;if(!["INELIGIBLE","NOT_DUE","DISABLED"].includes(status))attempted++;if(status==="SENT")sent++;if(["FAILED","UNKNOWN"].includes(status))failed++;}catch{checked++;attempted++;failed++;console.error("[onboarding reminders] dispatch failed; review delivery record");}}
 return {enabled:true,checked,sent,failed};
}
