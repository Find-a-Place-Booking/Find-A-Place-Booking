import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { runHostReminders } from "@/lib/notifications/host-onboarding-reminders";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export const maxDuration=60;
export async function GET(request:NextRequest){
 const secret=process.env.CRON_SECRET;
 if(!secret||request.headers.get("authorization")!==`Bearer ${secret}`)return NextResponse.json({error:"Unauthorized"},{status:401});
 try{return NextResponse.json(await runHostReminders(createAdminClient()));}
 catch{console.error("[onboarding reminders] queue unavailable");return NextResponse.json({error:"Reminder processing failed"},{status:500});}
}
