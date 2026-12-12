"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export async function linkRentalConfigurations(form: FormData) {
  const unitId=String(form.get("unitId")??""), other=String(form.get("otherUnitId")??""), slug=String(form.get("slug")??"").slice(0,150);
  const path="/host/properties/"+encodeURIComponent(slug);
  if(!uuid.test(unitId)||!uuid.test(other)||form.get("confirm")!=="on"||unitId===other) redirect(path+"?configuration_error="+encodeURIComponent("Select a different listing and confirm shared inventory.")+"#rental-configurations");
  const supabase=await createClient();
  const {error}=await supabase.rpc("link_rental_configurations",{target_unit_id:unitId,other_unit_id:other});
  if(error) redirect(path+"?configuration_error="+encodeURIComponent(error.message||"Could not link listings.")+"#rental-configurations");
  revalidatePath("/host/properties");revalidatePath("/host/calendar");revalidatePath("/stays");revalidatePath("/stays/[slug]","page");revalidatePath("/host/properties/[slug]","page");
  redirect(path+"?configuration=linked#rental-configurations");
}

export async function unlinkRentalConfiguration(form: FormData) {
  const unitId=String(form.get("unitId")??""), slug=String(form.get("slug")??"").slice(0,150);
  const path="/host/properties/"+encodeURIComponent(slug);
  if(!uuid.test(unitId)||form.get("confirm")!=="on") redirect(path+"?configuration_error="+encodeURIComponent("Confirm that the listings can be rented independently.")+"#rental-configurations");
  const supabase=await createClient();
  const {error}=await supabase.rpc("unlink_rental_configuration",{target_unit_id:unitId});
  if(error) redirect(path+"?configuration_error="+encodeURIComponent(error.message||"Could not unlink listing.")+"#rental-configurations");
  revalidatePath("/host/properties");revalidatePath("/host/calendar");revalidatePath("/stays");revalidatePath("/stays/[slug]","page");revalidatePath("/host/properties/[slug]","page");
  redirect(path+"?configuration=unlinked#rental-configurations");
}
