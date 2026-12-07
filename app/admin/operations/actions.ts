"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getAdminContext, hasAnyAdminRole } from "@/lib/admin/context";
import { createClient } from "@/lib/supabase/server";
export async function finishAndPublish(form:FormData){
  const context=await getAdminContext();
  if(!hasAnyAdminRole(context,["SUPER_ADMIN","OPERATIONS_ADMIN"])) redirect("/admin/operations?error=Role%20required");
  const propertyId=String(form.get("propertyId")||"");const note=String(form.get("note")||"").trim().slice(0,500);
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(propertyId)||!note||form.get("confirm")!=="yes") redirect("/admin/operations?error=Confirm%20the%20property%20and%20enter%20a%20review%20note.");
  const supabase=await createClient();
  const {error}=await supabase.rpc("admin_finish_and_publish_listing",{target_property_id:propertyId,completion_note:note});
  if(error){console.error("[admin finish publish]",error.code);redirect(`/admin/operations?error=${encodeURIComponent(error.message.slice(0,450))}`);}
  for(const path of ["/","/stays","/deals","/admin","/admin/operations","/admin/properties",`/admin/properties/${propertyId}`,"/host/properties"])revalidatePath(path);
  redirect("/admin/operations?saved=Listing%20published");
}

// This is not publication. Enable the flag only after every other current database
// publication check succeeds; the publish RPC independently rechecks everything.
export async function prepareLiveCheckout(form:FormData){
  const context=await getAdminContext();
  if(!hasAnyAdminRole(context,["SUPER_ADMIN","OPERATIONS_ADMIN"])) redirect("/admin/operations?error=Role%20required");
  const propertyId=String(form.get("propertyId")||""); const note=String(form.get("note")||"").trim().slice(0,500);
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(propertyId)||!note||form.get("confirm")!=="yes") redirect("/admin/operations?error=Confirmation%20and%20review%20note%20required");
  const supabase=await createClient();
  const [{data:property,error:propertyError},{data:issues,error:issuesError}]=await Promise.all([supabase.from("properties").select("status,live_checkout_enabled").eq("id",propertyId).maybeSingle(),supabase.rpc("admin_property_publication_issues",{target_property_id:propertyId})]);
  if(propertyError||issuesError||!property||!["DRAFT","PENDING_REVIEW","CHANGES_REQUESTED","APPROVED"].includes(property.status)||property.live_checkout_enabled||!Array.isArray(issues)||issues.length!==1||issues[0]!=="Enable live checkout after verifying property setup") redirect("/admin/operations?error=Other%20readiness%20checks%20must%20pass%20first");
  const {error}=await supabase.rpc("set_property_live_checkout",{target_property_id:propertyId,enabled:true,change_reason:note});
  if(error) redirect(`/admin/operations?error=${encodeURIComponent(error.message.slice(0,450))}`);
  revalidatePath("/admin/operations");revalidatePath(`/admin/properties/${propertyId}`);
  redirect("/admin/operations?saved=Live%20checkout%20prepared.%20Review%20and%20publish%20separately.");
}
