import Link from "next/link";
import { AdminShell } from "@/components/AdminShell";
import { getAdminContext } from "@/lib/admin/context";
import { OperationsManual } from "@/components/OperationsManual";
export const dynamic="force-dynamic";
export default async function Manual(){const context=await getAdminContext();return <AdminShell active="manual" eyebrow="Internal reference · v1" title="Operations manual" context={context}><p>Staff-only guidance for routine support. Current software checks and the reservation's accepted policies take priority. Do not publish internal legal drafts or promise unverified capabilities.</p><OperationsManual/><p><Link href="/admin/operations">Open listing attention queue →</Link></p></AdminShell>;}
