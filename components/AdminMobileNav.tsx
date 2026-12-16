import Link from "next/link";

import { signOutAdmin } from "@/app/auth/actions";
import type { AdminRole } from "@/lib/admin/context";

type MobileLink = [label: string, href: string, key: string, roles?: AdminRole[]];

const links: MobileLink[] = [
  ["Overview", "/admin", "overview"],
  ["Hosts", "/admin/hosts", "hosts"],
  ["Publish stays", "/admin/publishing", "publishing", ["SUPER_ADMIN", "OPERATIONS_ADMIN"]],
  ["Signup security", "/admin/signup-security", "signup-security", ["SUPER_ADMIN", "OPERATIONS_ADMIN"]],
  ["Properties", "/admin/properties", "properties"],
  ["Host reviews", "/admin/host-reviews", "host-reviews"],
  ["Calendars", "/admin/calendars", "calendars"],
  ["Reservations", "/admin/reservations", "reservations"],
  ["Booking health", "/admin/booking-health", "booking-health"],
  ["Email delivery", "/admin/notification-health", "notification-health", ["SUPER_ADMIN", "OPERATIONS_ADMIN"]],
  ["Host reminders", "/admin/onboarding-reminders", "onboarding-reminders", ["SUPER_ADMIN", "OPERATIONS_ADMIN"]],
  ["Reports", "/admin/reports", "reports"],
  ["Property taxes", "/admin/taxes", "taxes", ["SUPER_ADMIN", "FINANCE_ADMIN"]],
  ["Site content", "/admin/content", "content", ["SUPER_ADMIN", "OPERATIONS_ADMIN"]],
  ["Christmas campaign", "/admin/campaigns/horsehead-toys-for-tots", "campaigns", ["SUPER_ADMIN", "OPERATIONS_ADMIN"]],
  ["Host app access", "/admin/host-app", "host-app", ["SUPER_ADMIN", "PARTNER_ADMIN"]],
  ["Activity log", "/admin/audit", "audit"],
  ["Operations manual", "/admin/manual", "manual"],
  ["Technical manual", "/admin/technical-manual", "technical-manual", ["SUPER_ADMIN", "OPERATIONS_ADMIN"]],
];

export function AdminMobileNav({ active, roles }: { active: string; roles: AdminRole[] }) {
  const visibleLinks = links.filter(([, , , requiredRoles]) => !requiredRoles || requiredRoles.some(role => roles.includes(role)));
  const activeLabel = visibleLinks.find(([, , key]) => key === active)?.[0] ?? "Admin";
  return (
    <details className="internal-mobile-nav admin-mobile-nav">
      <summary><span>Admin menu</span><strong>{activeLabel}</strong><b aria-hidden="true">⌄</b></summary>
      <nav>
        {visibleLinks.map(([label, href, key]) => (
          <Link className={active === key ? "active" : ""} href={href} key={key}>
            {label}<span>›</span>
          </Link>
        ))}
        <Link href="/">Booking marketplace<span>↗</span></Link>
        <form action={signOutAdmin}><button className="internal-mobile-signout" type="submit">Sign out<span>›</span></button></form>
      </nav>
    </details>
  );
}
