"use server";
import { redirect } from "next/navigation";
import { getAdminContext, hasAnyAdminRole } from "@/lib/admin/context";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendHostReminder } from "@/lib/notifications/host-onboarding-reminders";
export async function updateReminder(form:FormData){
 const context=await getAdminContext();
 if(!hasAnyAdminRole(context,["SUPER_ADMIN","OPERATIONS_ADMIN"])) throw Error("Not authorized");
 const id=String(form.get("organization")||"");const operation=String(form.get("operation")||"");
 if(!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id)||!["pause","resume","send"].includes(operation))throw Error("Invalid action");
 const admin=createAdminClient();let result="Saved";
 try{
  if(operation==="send")result=await sendHostReminder(admin,id,true);
  else if(operation==="pause") {const {error}=await admin.from("host_onboarding_reminder_pauses").upsert({organization_id:id,paused_by:context.profileId,paused_at:new Date().toISOString()},{onConflict:"organization_id",ignoreDuplicates:true});if(error)throw Error("Pause failed");}
  else {const {error}=await admin.from("host_onboarding_reminder_pauses").delete().eq("organization_id",id);if(error)throw Error("Resume failed");}
 }catch{result="Action failed; check the delivery history before retrying.";}
 redirect(`/admin/onboarding-reminders?result=${encodeURIComponent(result)}`);
}
