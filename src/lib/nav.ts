/**
 * Navigation, built from what the viewer can actually reach.
 *
 * The backend's module catalogue already names every frontend route — that is
 * deliberate on its side, so one catalogue drives both the permission model
 * and the navigation. This file adds an icon, an order, and the **sections**
 * the rail shows: a handful of headings (Sales & quotes, Projects, Teams &
 * work, Leave & people, HR, Finance, Zoho, Admin) that open to their pages, instead
 * of fifty rows in a column. A section with one page is a plain link.
 *
 * Every gate is the same as before; only the grouping changed. A section the
 * viewer can reach nothing in simply does not exist.
 */

import { AGENTS_ENABLED } from "@/lib/features";
import {
  Activity,
  AlarmClock,
  Bell,
  BookOpenText,
  Bot,
  Briefcase,
  Building2,
  CalendarClock,
  CalendarDays,
  BellRing,
  CalendarHeart,
  CalendarRange,
  ClipboardList,
  Coins,
  FilePen,
  FileSearch,
  FolderKanban,
  FolderLock,
  GaugeCircle,
  Gavel,
  Globe,
  HandCoins,
  IdCard,
  Inbox,
  KeyRound,
  LayoutList,
  ListChecks,
  MailSearch,
  Map as MapIcon,
  MapPinCheck,
  Network,
  NotebookPen,
  ReceiptText,
  Scale,
  ScanSearch,
  Settings,
  ShieldCheck,
  Sparkles,
  Sliders,
  Star,
  Store,
  Tag,
  Trophy,
  type LucideIcon,
  UserCheck,
  Users,
  UserSearch,
} from "lucide-react";
import { isHrViewer } from "@/lib/hr";
import { canSeeZoho } from "@/lib/zoho";
import type { Session } from "@/lib/session";

export interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
  /** Matched as a prefix so child routes keep the parent selected. */
  match?: string;
  /** A live count the rail fills in: the bell's unread number. */
  badge?: "unread";
  /** A small heading inside a long section (Admin: Access, Automations, System). */
  sub?: string;
}

export interface NavSection {
  key: string;
  label: string;
  icon: LucideIcon;
  items: NavItem[];
  /** Searchable (command palette) but not drawn in the rail. */
  hidden?: boolean;
}

export interface Nav {
  sections: NavSection[];
}

/** Every destination, once each, in rail order: for search and the guide. */
export function navItems(nav: Nav): NavItem[] {
  const seen = new Set<string>();
  return nav.sections
    .flatMap((s) => s.items)
    .filter((i) => (seen.has(i.href) ? false : (seen.add(i.href), true)));
}

export function buildNav(session: Session): Nav {
  const { can, roles, isHr } = session;
  const sections: NavSection[] = [];
  const add = (key: string, label: string, icon: LucideIcon, items: NavItem[], hidden?: boolean) => {
    if (items.length) sections.push({ key, label, icon, items, hidden });
  };

  add("overview", "Overview", GaugeCircle, [
    { label: "Overview", href: "/dashboard", icon: GaugeCircle, match: "/dashboard" },
  ]);
  // Everybody's, and gated on nothing: the API scopes notifications to the
  // caller. Top level, because its number is the one thing in the rail that
  // changes without anybody navigating.
  add("notifications", "Notifications", Bell, [
    { label: "Notifications", href: "/notifications", icon: Bell, match: "/notifications", badge: "unread" },
  ]);

  // ── Sales & quotes: the presales day ─────────────────────────────────
  const sales: NavItem[] = [];
  if (can("quotes")) sales.push({ label: "Quotes", href: "/quotes", icon: ReceiptText, match: "/quotes" });
  if (can("quote_requests")) {
    sales.push({ label: "Quote requests", href: "/quote-requests", icon: FilePen, match: "/quote-requests" });
    // Who sells what to us: the same prices as on the costings, so the same grant.
    sales.push({ label: "Suppliers", href: "/suppliers", icon: Store, match: "/suppliers" });
  }
  if (can("proposals", "my_tasks")) {
    sales.push({ label: "Proposals", href: "/proposals/my-tasks", icon: ListChecks, match: "/proposals" });
  }
  if (can("enquiry_analysis")) {
    sales.push({ label: "Enquiries", href: "/enquiries", icon: ScanSearch, match: "/enquiries" });
  }
  if (can("quote_comparison")) {
    sales.push({ label: "Comparisons", href: "/comparisons", icon: Scale, match: "/comparisons" });
  }
  // Tenders read from the Ariba supplier portal, beside Proposals.
  if (can("proposals", "my_tasks")) {
    sales.push({ label: "Ariba tenders", href: "/tenders", icon: Gavel, match: "/tenders" });
  }
  // What came in through the contact form on hamdaz.com.
  if (can("website_enquiries")) {
    sales.push({ label: "Website enquiries", href: "/website-enquiries", icon: Globe, match: "/website-enquiries" });
  }
  add("sales", "Sales & quotes", ReceiptText, sales);

  // ── Projects: the board first, since "what is mine" is the daily question ─
  if (can("projects")) {
    add("projects", "Projects", FolderKanban, [
      { label: "My project work", href: "/projects/board", icon: FolderKanban, match: "/projects/board" },
      { label: "All projects", href: "/projects", icon: LayoutList, match: "/projects" },
      { label: "Portfolio", href: "/projects/portfolio", icon: MapIcon, match: "/projects/portfolio" },
      { label: "What moved", href: "/projects/activity", icon: Activity, match: "/projects/activity" },
    ]);
  }

  // ── Teams & work: the team, its reports, and what is due ─────────────
  const work: NavItem[] = [];
  if (can("teams")) work.push({ label: "Teams", href: "/teams", icon: Users, match: "/teams" });
  // The module grant is the only gate: who may read *whose* report is decided
  // per report by the backend.
  if (can("reports")) work.push({ label: "Reports", href: "/reports", icon: NotebookPen, match: "/reports" });
  // Meetings, overdue tasks and status reminders have no catalogue entry: the
  // API answers each person with their own, so everybody gets them.
  work.push(
    { label: "Meetings", href: "/meetings", icon: CalendarRange, match: "/meetings" },
    { label: "Overdue tasks", href: "/followups", icon: AlarmClock, match: "/followups" },
    { label: "Status reminders", href: "/reminders", icon: CalendarClock, match: "/reminders" },
  );
  // Hidden while agents are paused (lib/features).
  if (AGENTS_ENABLED) work.push({ label: "Agents", href: "/agents", icon: Bot, match: "/agents" });
  if (can("assignment", "labels")) {
    work.push({ label: "Labels", href: "/assignment/labels", icon: Tag, sub: "Work assignment" });
  }
  if (can("assignment", "policy")) {
    work.push({ label: "Assignment policy", href: "/assignment/policy", icon: Sliders, sub: "Work assignment" });
  }
  // The analytics router has no module guard of its own; it only means
  // anything beside the rest of the assignment work.
  if (can("assignment")) {
    work.push({
      label: "User analytics",
      href: "/assignment/user-analytics",
      icon: Trophy,
      match: "/assignment/user-analytics",
      sub: "Work assignment",
    });
  }
  add("work", "Teams & work", Users, work);

  // ── Leave & people: everybody's own HR things ────────────────────────
  const people: NavItem[] = [];
  if (can("leave")) {
    people.push(
      { label: "My leave", href: "/leave", icon: CalendarDays, match: "/leave" },
      { label: "Who is off", href: "/leave/calendar", icon: CalendarRange },
    );
  }
  // The year's holidays, open to everybody. HR edits the same page from the
  // HR section, so it is listed once per person, not twice.
  if (!isHrViewer(session)) {
    people.push({ label: "Holidays", href: "/hr/calendar", icon: CalendarHeart, match: "/hr/calendar" });
  }
  // A team's manager or a super user: the API's rule, mirrored. Staff check
  // in from the link IT Support sends them, which needs no menu.
  if (roles.is_admin || session.teams.some((t) => t.role_keys.includes("team_manager"))) {
    people.push({ label: "Attendance", href: "/attendance", icon: MapPinCheck, match: "/attendance" });
  }
  if (can("directory")) {
    people.push({ label: "Directory", href: "/directory", icon: Building2, match: "/directory" });
  }
  // Both endpoints narrow themselves to the caller's own rows.
  if (can("hr", "my_reviews")) {
    people.push({ label: "Reviews to write", href: "/hr/my-reviews", icon: Star, match: "/hr/my-reviews" });
  }
  if (can("hr", "my_record")) {
    people.push({ label: "My HR record", href: "/hr/me", icon: IdCard, match: "/hr/me" });
  }
  add("people", "Leave & people", CalendarDays, people);

  // ── HR proper: membership of the HR team, not a module grant ─────────
  // `isHrViewer` also admits the super admin and the CEO, who can open every
  // one of these screens. Leave requests and rules stay on the bare `isHr`.
  const hr: NavItem[] = [];
  if (isHrViewer(session)) {
    hr.push(
      { label: "Staff", href: "/hr/staff", icon: Users, match: "/hr/staff" },
      { label: "Organisation", href: "/hr/organisation", icon: Network, match: "/hr/organisation" },
      { label: "Staff documents", href: "/hr/people", icon: FolderLock, match: "/hr/people" },
      { label: "Job openings", href: "/hr/openings", icon: Briefcase, match: "/hr/openings" },
      { label: "Applications", href: "/hr/applications", icon: UserSearch, match: "/hr/applications" },
      // Not a prefix on "/hr": that would swallow "Reviews to write".
      { label: "Review cycles", href: "/hr/reviews", icon: ClipboardList, match: "/hr/reviews" },
      { label: "Holiday calendar", href: "/hr/calendar", icon: CalendarHeart, match: "/hr/calendar" },
      { label: "Phone notifications", href: "/hr/phone-notifications", icon: BellRing, match: "/hr/phone-notifications" },
    );
  }
  if (can("leave") && isHr) {
    hr.push(
      { label: "Leave requests", href: "/leave/requests", icon: ListChecks },
      { label: "Leave rules", href: "/leave/settings", icon: CalendarDays },
    );
  }
  add("hr", "HR", Briefcase, hr);

  // Finance is payroll: the backend's `/payroll/me` says who reads it. One page,
  // with its sections as tabs on the page itself.
  if (session.payroll.can_view) {
    add("payroll", "Finance", HandCoins, [
      { label: "Finance", href: "/payroll", icon: HandCoins, match: "/payroll" },
    ]);
  }
  // The company's Zoho figures, for the CEO and the super admins.
  if (canSeeZoho(session)) {
    add("zoho", "Zoho", BookOpenText, [{ label: "Zoho", href: "/zoho", icon: BookOpenText, match: "/zoho" }]);
  }

  // ── Admin: never granted to a team; the endpoints check the role ─────
  const admin: NavItem[] = [];
  if (roles.is_admin) {
    // Not a prefix match: "Who holds what" lives under it.
    admin.push(
      { label: "Roles", href: "/admin/roles", icon: ShieldCheck, sub: "Access" },
      {
        label: "Who holds what",
        href: "/admin/roles/assignments",
        icon: UserCheck,
        match: "/admin/roles/assignments",
        sub: "Access",
      },
    );
  }
  if (roles.is_super_admin) {
    admin.push(
      { label: "Module access", href: "/admin/access", icon: KeyRound, match: "/admin/access", sub: "Access" },
      { label: "Who may do what", href: "/admin/permissions", icon: KeyRound, match: "/admin/permissions", sub: "Access" },
      // The parts that run without anybody asking.
      { label: "IT Support agent", href: "/admin/it-support", icon: Bot, match: "/admin/it-support", sub: "Automations" },
      { label: "Mail watch", href: "/admin/mail-watch", icon: MailSearch, match: "/admin/mail-watch", sub: "Automations" },
      { label: "Quote watch", href: "/admin/quote-watch", icon: FileSearch, match: "/admin/quote-watch", sub: "Automations" },
      { label: "Greetings", href: "/admin/greetings", icon: CalendarHeart, match: "/admin/greetings", sub: "Automations" },
      { label: "Agent", href: "/admin/quote-agent", icon: Sparkles, match: "/admin/quote-agent", sub: "Automations" },
      { label: "Follow-ups", href: "/admin/followups", icon: AlarmClock, match: "/admin/followups", sub: "Automations" },
      { label: "Status reminders", href: "/admin/reminders", icon: CalendarClock, match: "/admin/reminders", sub: "Automations" },
      { label: "BCD checks", href: "/admin/bcd", icon: CalendarClock, match: "/admin/bcd", sub: "Automations" },
      { label: "Task calendar", href: "/admin/calendar", icon: CalendarClock, match: "/admin/calendar", sub: "Automations" },
      { label: "Ariba reader", href: "/admin/ariba", icon: Gavel, match: "/admin/ariba", sub: "Automations" },
      { label: "Proposals sync", href: "/admin/mirror", icon: Inbox, match: "/admin/mirror", sub: "Automations" },
      { label: "System", href: "/admin/console", icon: Activity, match: "/admin/console", sub: "System" },
      { label: "AI usage", href: "/admin/ai-usage", icon: Coins, match: "/admin/ai-usage", sub: "System" },
      { label: "Form templates", href: "/admin/templates", icon: LayoutList, match: "/admin/templates", sub: "System" },
      // Who a filed report is mailed to, for every team.
      { label: "Report settings", href: "/admin/reports", icon: NotebookPen, match: "/admin/reports", sub: "System" },
    );
  }
  add("admin", "Admin", ShieldCheck, admin);

  // The account menu at the foot of the rail has these; kept here so search
  // still finds them.
  add(
    "you",
    "You",
    Settings,
    [
      { label: "Settings", href: "/settings", icon: Settings, match: "/settings" },
      { label: "My profile", href: `/admin/users/${session.user.id}`, icon: Users },
    ],
    true,
  );

  return { sections };
}

export function isActive(pathname: string, item: NavItem): boolean {
  if (item.match) return pathname === item.match || pathname.startsWith(`${item.match}/`);
  return pathname === item.href;
}

/**
 * The one item a path selects. Prefixes overlap ("/projects" and
 * "/projects/board"), so the longest match wins and only one row lights up.
 */
export function activeItem(pathname: string, items: NavItem[]): NavItem | undefined {
  let best: NavItem | undefined;
  for (const item of items) {
    if (!isActive(pathname, item)) continue;
    const length = (item.match ?? item.href).length;
    if (!best || length > (best.match ?? best.href).length) best = item;
  }
  return best;
}

/**
 * A label for a route, for the tab strip.
 *
 * Dynamic segments are the interesting case: "/teams/presales" should read
 * "presales", not "Team detail", since the whole point of a tab is telling two
 * of them apart.
 */
const STATIC_LABELS: Record<string, string> = {
  "/dashboard": "Overview",
  "/agents": "My agents",
  "/agents/new": "New agent",
  "/teams": "Teams",
  "/directory": "Directory",
  "/leave": "My leave",
  "/leave/request": "Request leave",
  "/leave/calendar": "Who is off",
  "/meetings": "Meetings",
  "/projects": "All projects",
  "/projects/board": "My project work",
  "/projects/portfolio": "Portfolio",
  "/projects/activity": "What moved",
  "/reports": "Reports",
  "/reports/new": "New report",
  "/reports/overview": "Reporting overview",
  "/leave/requests": "Leave requests",
  "/leave/settings": "Leave rules",
  "/proposals/my-tasks": "My proposals",
  "/quotes": "Quotes",
  "/quote-requests": "Quote requests",
  "/quote-requests/new": "New quote",
  "/quote-requests/queue": "Ready for Zoho",
  "/enquiries": "Enquiry analyses",
  "/admin/templates": "Form templates",
  "/admin/reports": "Report settings",
  "/admin/console": "System",
  "/admin/mirror": "Proposals sync",
  "/admin/mail-watch": "Mail watch",
  "/admin/quote-watch": "Quote watch",
  "/admin/greetings": "Greetings",
  "/admin/quote-agent": "Agent",
  "/admin/it-support": "IT Support agent",
  "/admin/permissions": "Who may do what",
  "/notifications": "Notifications",
  "/payroll": "Payroll & invoicing",
  "/zoho": "Zoho",
  "/comparisons": "Comparisons",
  "/comparisons/new": "New comparison",
  "/admin/roles": "Roles",
  "/admin/roles/assignments": "Who holds what",
  "/admin/access": "Module access",
  "/settings": "Settings",
  "/assignment/labels": "Labels",
  "/assignment/policy": "Assignment policy",
  "/assignment/user-analytics": "User analytics",
  "/hr/openings": "Job openings",
  "/hr/applications": "Applications",
  "/hr/people": "Staff documents",
  "/hr/reviews": "Review cycles",
  "/hr/my-reviews": "Reviews to write",
  "/hr/me": "My HR record",
  "/hr/calendar": "Holidays & notices",
  "/hr/phone-notifications": "Phone notifications",
  "/hr/organisation": "Organisation",
  "/attendance": "Attendance",
};

export function labelFor(pathname: string): string {
  const known = STATIC_LABELS[pathname];
  if (known) return known;

  const parts = pathname.split("/").filter(Boolean);
  if (parts.length === 0) return "Hamdaz";

  if (parts[0] === "teams" && parts.length >= 2) {
    const tail = parts[2];
    return tail ? `${parts[1]} · ${tail}` : parts[1];
  }
  // An id is not a name, but it is at least unique, and the screen behind it
  // replaces this the moment it knows better.
  if (parts[0] === "quotes") return `Quote ${short(parts[1])}`;
  if (parts[0] === "enquiries") return "Enquiry analysis";
  if (parts[0] === "reports") return `Report ${short(parts[1])}`;
  // A project's own tabs read as "Project 4f2a… · plan", the same convention
  // the team routes use — two open projects have to be tellable apart.
  if (parts[0] === "projects" && parts.length >= 2) {
    const tail = parts[2];
    return tail ? `Project ${short(parts[1])} · ${tail}` : `Project ${short(parts[1])}`;
  }
  if (parts[0] === "comparisons") return `Comparison ${short(parts[1])}`;
  if (parts[0] === "agents") return "Agent";
  if (parts[0] === "directory") return `Person ${short(parts[1])}`;
  if (parts[0] === "admin" && parts[1] === "users") return `User ${short(parts[2])}`;
  if (parts[0] === "assignment" && parts[1] === "runs") return `Run ${short(parts[2])}`;
  // HR's four detail routes. Named by what the id points at rather than by the
  // section, because two open tabs of the same section are the normal case
  // here — comparing candidates is the whole job.
  if (parts[0] === "hr" && parts.length >= 3) {
    if (parts[1] === "openings") return `Opening ${short(parts[2])}`;
    if (parts[1] === "applications") return `Candidate ${short(parts[2])}`;
    if (parts[1] === "people") return `Person ${short(parts[2])}`;
    if (parts[1] === "reviews") return `Cycle ${short(parts[2])}`;
  }

  const last = parts[parts.length - 1];
  return last.charAt(0).toUpperCase() + last.slice(1).replace(/-/g, " ");
}

/** Enough of an identifier to tell two tabs apart, without filling the tab. */
function short(value: string | undefined): string {
  if (!value) return "";
  return value.length > 8 ? `${value.slice(0, 6)}…` : value;
}
