import Link from "next/link";

import type { AdminRole } from "@/lib/admin/context";
import { Brand } from "./Brand";

type NavItem = {
  label: string;
  href: string;
  key: string;
  roles?: AdminRole[];
};

const nav: NavItem[] = [
  { label: "Overview", href: "/admin", key: "overview" },
  { label: "Hosts", href: "/admin/hosts", key: "hosts" },
  { label: "Publish stays", href: "/admin/publishing", key: "publishing", roles: ["SUPER_ADMIN", "OPERATIONS_ADMIN"] },
  { label: "Signup security", href: "/admin/signup-security", key: "signup-security", roles: ["SUPER_ADMIN", "OPERATIONS_ADMIN"] },
  { label: "Properties", href: "/admin/properties", key: "properties" },
  { label: "Host reviews", href: "/admin/host-reviews", key: "host-reviews" },
  { label: "Calendars", href: "/admin/calendars", key: "calendars" },
  { label: "Reservations", href: "/admin/reservations", key: "reservations" },
  { label: "Booking health", href: "/admin/booking-health", key: "booking-health" },
  { label: "Email delivery", href: "/admin/notification-health", key: "notification-health", roles: ["SUPER_ADMIN", "OPERATIONS_ADMIN"] },
  { label: "Host reminders", href: "/admin/onboarding-reminders", key: "onboarding-reminders", roles: ["SUPER_ADMIN", "OPERATIONS_ADMIN"] },
  { label: "Reports", href: "/admin/reports", key: "reports" },
  { label: "Property taxes", href: "/admin/taxes", key: "taxes", roles: ["SUPER_ADMIN", "FINANCE_ADMIN"] },
  { label: "Site content", href: "/admin/content", key: "content", roles: ["SUPER_ADMIN", "OPERATIONS_ADMIN"] },
  { label: "Christmas campaign", href: "/admin/campaigns/horsehead-toys-for-tots", key: "campaigns", roles: ["SUPER_ADMIN", "OPERATIONS_ADMIN"] },
  { label: "Host app access", href: "/admin/host-app", key: "host-app", roles: ["SUPER_ADMIN", "PARTNER_ADMIN"] },
  { label: "Activity log", href: "/admin/audit", key: "audit" },
  { label: "Operations manual", href: "/admin/manual", key: "manual" },
  { label: "Technical manual", href: "/admin/technical-manual", key: "technical-manual", roles: ["SUPER_ADMIN", "OPERATIONS_ADMIN"] },
];

export function AdminSidebar({ active, roles }: { active: string; roles: AdminRole[] }) {
  const visibleNav = nav.filter(item => !item.roles || item.roles.some(role => roles.includes(role)));
  return (
    <aside className="admin-side">
      <Brand compact />
      <p className="admin-label">Find A Place team</p>
      <nav>
        {visibleNav.map(item => (
          <Link className={active === item.key ? "active" : ""} href={item.href} key={item.key}>
            {item.label}<span>›</span>
          </Link>
        ))}
      </nav>
      <Link href="/">← Booking marketplace</Link>
    </aside>
  );
}
