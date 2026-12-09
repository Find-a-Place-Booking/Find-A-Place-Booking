'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { getAdminContext,hasAnyAdminRole } from '@/lib/admin/context';
import { createAdminClient } from '@/lib/supabase/admin';
import { freeEntryConfigured } from '@/lib/campaigns/horsehead-verification';
import { adminPath,campaignPath,getCampaign,getMedia,officialDonation,parseCentral } from '@/lib/campaigns/horsehead';

export async function saveCampaign(form:FormData){
 const context=await getAdminContext();if(!hasAnyAdminRole(context,['SUPER_ADMIN','OPERATIONS_ADMIN']))redirect('/admin');
 let result='saved';let detail='';
 try{
  const c=await getCampaign();if(!c)throw new Error('Campaign not found');
  if(form.get('updated_at')!==c.updated_at)throw new Error('Another administrator updated this campaign. Reload before saving.');
  const read=(name:string,max=12000)=>{const v=form.get(name);if(typeof v!=='string'||v.length>max)throw new Error('Invalid '+name);return v.trim();};
  const required=(name:string,max:number)=>{const v=read(name,max);if(!v)throw new Error(name+' is required');return v;};
  const visibility=read('visibility',12);if(!['draft','public','archived'].includes(visibility))throw new Error('Invalid visibility');
  const starts_at=parseCentral(read('starts_at',16)),ends_at=parseCentral(read('ends_at',16));if(starts_at>=ends_at)throw new Error('Start must be before the deadline');
  const drawing_date=read('drawing_date',10);if(!/^2026-12-(0[1-9]|[12]\d|3[01])$/.test(drawing_date)||Number.isNaN(Date.parse(drawing_date))||new Date(drawing_date).toISOString().slice(0,10)!==drawing_date)throw new Error('Invalid drawing date');
  const deadline_approved=form.get('deadline_approved')==='yes';const free_approved=form.get('free_approved')==='yes';const rules=read('rules');
  if(free_approved&&!freeEntryConfigured())throw new Error('The independent email verification service is not configured.');
  if(free_approved&&(!deadline_approved||rules.length<100||form.get('free_attestation')!=='yes'))throw new Error('Confirm approved deadline and official free-entry rules before enabling.');
  const media=await getMedia();const photo_ids=[...new Set(form.getAll('photo_ids').filter((v):v is string=>typeof v==='string'))];if(photo_ids.length>8||photo_ids.some(id=>!media.photos.some(p=>p.id===id)))throw new Error('Select no more than eight verified lodge photos.');
  const photo_paths=photo_ids.map(id=>media.photos.find(p=>p.id===id)!.path);const candidates=new Set(form.getAll('photo_candidate'));if(photo_ids.some((id,i)=>!candidates.has(id+'|'+photo_paths[i])))throw new Error('Lodge photos changed. Review them again before saving.');
  const logo_path=form.get('logo_approved')==='yes'?media.logoPath:null;if(form.get('logo_approved')==='yes'&&(!logo_path||form.get('logo_candidate')!==logo_path))throw new Error('No lodge logo candidate is available.');
  // The organizer-provided flyer and its mark are included as static campaign assets. Additional listing photos remain opt-in.
  const amount=read('reported_donations',20);if(amount&&!/^\d{1,9}(\.\d{1,2})?$/.test(amount))throw new Error('Invalid reported donation total');
  const gifts=read('reported_gifts',12);if(gifts&&!/^\d{1,9}$/.test(gifts))throw new Error('Invalid gift count');
  const prize=required('prize',6000);const termsChanged=c.rules!==rules||c.prize!==prize||Date.parse(c.starts_at)!==Date.parse(starts_at)||Date.parse(c.ends_at)!==Date.parse(ends_at)||c.drawing_date!==drawing_date||c.deadline_approved!==deadline_approved;
  const patch={visibility,title:required('title',160),story:required('story',6000),prize,wrap_details:required('wrap_details',6000),beneficiary:required('beneficiary',6000),starts_at,ends_at,drawing_date,deadline_approved,donation_url:officialDonation(required('donation_url',2000)),logo_path,photo_ids,photo_paths,free_approved,rules,rules_version:termsChanged?c.rules_version+1:c.rules_version,result_update:read('result_update',6000),fundraising_update:read('fundraising_update',6000),reported_donation_cents:amount?Math.round(Number(amount)*100):null,reported_gifts:gifts?Number(gifts):null,updated_at:new Date().toISOString(),updated_by:context.profileId};
  const {data,error}=await createAdminClient().from('horsehead_christmas_campaign').update(patch).eq('slug',c.slug).eq('updated_at',c.updated_at).select('slug').maybeSingle();if(error||!data)throw new Error(error?.message?.includes('locked after the first entry')?'Entry rules, prize and dates are locked after the first entry.':'Save failed. Check dates and reload before retrying.');
  revalidatePath(campaignPath);revalidatePath(adminPath);revalidatePath('/');
 }catch(e){result='error';detail=e instanceof Error?e.message:'Unable to save campaign';}
 redirect(adminPath+'?'+result+'='+encodeURIComponent(detail||'1'));
}

export async function drawWinner(form:FormData){
 const context=await getAdminContext();if(!hasAnyAdminRole(context,['SUPER_ADMIN','OPERATIONS_ADMIN']))redirect('/admin');
 if(form.get('confirm_draw')!=='yes')redirect(adminPath+'?error='+encodeURIComponent('Confirm the approved free-entry drawing.'));
 const {data,error}=await createAdminClient().rpc('horsehead_draw_free_winner');revalidatePath(adminPath);
 const messages:Record<string,string>={not_ready:'The approved campaign has not reached the drawing date or is not public.',already_drawn:'A winner has already been selected.',no_entries:'There are no verified entries.'};
 if(error||data!=='drawn')redirect(adminPath+'?error='+encodeURIComponent(error?'Unable to draw winner.':messages[String(data)]||'Unable to draw winner.'));
 redirect(adminPath+'?saved=1');
}
