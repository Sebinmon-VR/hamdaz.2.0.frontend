/**
 * Navigation, built from what the viewer can actually reach.
 *
 * The backend's module catalogue already names every frontend route — that is
 * deliberate on its side, so one catalogue drives both the permission model
 * and the navigation. This file adds only an icon, an order, and the split
 * between the pill bar and the overflow menu behind the grid button.
 *
 * The pill bar holds the six places people work. Everything else — the
 * directory, the HR queue, administration, settings — lives in the menu,
 * because a pill row that wraps is a pill row that has stopped being one.
 */

import { AGENTS_ENABLED } from "@/lib/features";
import {
  Activity,
  AlarmClock,
  Bell,
  Bot,
  Briefcase,
  Building2,
  CalendarClock,
  CalendarDays,
  CalendarHeart,
  CalendarRange,
  ClipboardList,
  Coins,
  FilePen,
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
  Sliders,
  Star,
  Tag,
  Trophy,
  type LucideIcon,
  UserCheck,
  Users,
  UserSearch,
} from "lucide-react";
import { isHrViewer } from "@/lib/hr";
import type { Session } from "@/lib/session";

export interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
  /** Matched as a prefix so child routes keep the parent selected. */
  match?: string;
  /**
   * `hr` and `admin` are static words. `unread` is a live count the rail fills
   * in — the one place navigation shows a number that changes without anybody
   * navigating, which is the whole point of a bell.
   */
  badge?: "hr" | "admin" | "unread";
}

export interface NavGroup {
  label: string;
  items: NavItem[];
}

export interface Nav {
  /** The pill bar across the top. */
  primary: NavItem[];
  /** Grouped, behind the grid button. */
  more: NavGroup[];
}

export function buildNav(session: Session): Nav {
  const { can, roles, isHr } = session;

  const primary: NavItem[] = [
    { label: "Overview", href: "/dashboard", icon: GaugeCircle, match: "/dashboard" },
  ];
  if (can("quotes")) {
    primary.push({ label: "Quotes", href: "/quotes", icon: ReceiptText, match: "/quotes" });
  }
  if (can("proposals", "my_tasks")) {
    primary.push({
      label: "Proposals",
      href: "/proposals/my-tasks",
      icon: ListChecks,
      match: "/proposals",
    });
  }
  if (can("quote_requests")) {
    primary.push({
      label: "Quote requests",
      href: "/quote-requests",
      icon: FilePen,
      match: "/quote-requests",
    });
  }
  if (can("enquiry_analysis")) {
    primary.push({
      label: "Enquiries",
      href: "/enquiries",
      icon: ScanSearch,
      match: "/enquiries",
    });
  }
  if (can("quote_comparison")) {
    primary.push({
      label: "Comparisons",
      href: "/comparisons",
      icon: Scale,
      match: "/comparisons",
    });
  }
  if (can("leave")) {
    primary.push({ label: "Leave", href: "/leave", icon: CalendarDays, match: "/leave" });
  }
  if (can("teams")) {
    primary.push({ label: "Teams", href: "/teams", icon: Users, match: "/teams" });
  }
  // Projects earns a pill for the same reason Reports does: moving your own
  // work along is a daily act for everybody on a project, not an occasional
  // errand, and a daily act two clicks deep is one people stop doing.
  //
  // It lands on the board rather than the list, because the question somebody
  // arrives with is "what is mine" far more often than "what exists" — and
  // the module gate is the only one asked here, since who may see *which*
  // project is decided per project by the backend and cannot be answered from
  // a session.
  if (can("projects")) {
    primary.push({
      label: "Projects",
      href: "/projects/board",
      icon: FolderKanban,
      match: "/projects",
    });
  }
  // Reports earns a pill rather than a menu entry because filing one is a daily
  // act for everybody who has the module, not an occasional errand — and a
  // daily act two clicks deep is one people stop doing. The reading side of it
  // (the overview, another team's) hangs off this screen; the module grant is
  // the only gate, since who may read *whose* is decided per report by the
  // backend and cannot be answered here.
  if (can("reports")) {
    primary.push({
      label: "Reports",
      href: "/reports",
      icon: NotebookPen,
      match: "/reports",
    });
  }
  const more: NavGroup[] = [];

  // What came in through the contact form on hamdaz.com. In the menu rather
  // than the bar: a new one announces itself on the bell, and the people who
  // answer them are a few, not everybody.
  if (can("website_enquiries")) {
    more.push({
      label: "Sales",
      items: [
        {
          label: "Website enquiries",
          href: "/website-enquiries",
          icon: Globe,
          match: "/website-enquiries",
        },
      ],
    });
  }

  // Tenders read from the Ariba supplier portal. Beside Proposals rather than
  // a pill of its own: people look at it when a tender comes in, not daily.
  if (can("proposals", "my_tasks")) {
    more.push({
      label: "Tenders",
      items: [{ label: "Ariba tenders", href: "/tenders", icon: Gavel, match: "/tenders" }],
    });
  }

  // The reading side of projects. The board is the pill above; these are the
  // three views nobody needs every day — everything the team runs, the
  // portfolio in figures, and what actually moved.
  if (can("projects")) {
    const projects: NavItem[] = [
      { label: "All projects", href: "/projects", icon: FolderKanban, match: "/projects" },
      { label: "Portfolio", href: "/projects/portfolio", icon: MapIcon, match: "/projects/portfolio" },
      { label: "What moved", href: "/projects/activity", icon: Activity, match: "/projects/activity" },
    ];
    more.push({ label: "Projects", items: projects });
  }

  const assignment: NavItem[] = [];
  if (can("assignment", "labels")) {
    assignment.push({ label: "Labels", href: "/assignment/labels", icon: Tag });
  }
  if (can("assignment", "policy")) {
    assignment.push({ label: "Assignment policy", href: "/assignment/policy", icon: Sliders });
  }
  // The analytics router has no module guard of its own — it is open to any
  // signed-in user, and the real gate is whether the team has a policy. Kept
  // beside the rest of the assignment work all the same, since that is the
  // only place it means anything.
  if (can("assignment")) {
    assignment.push({
      label: "User analytics",
      href: "/assignment/user-analytics",
      icon: Trophy,
      match: "/assignment/user-analytics",
    });
  }
  if (assignment.length) more.push({ label: "Work assignment", items: assignment });

  // Meetings has **no catalogue entry**, so there is no `can("meetings")` to
  // ask. That is not an oversight to work around: its endpoints take a bare
  // `CurrentUser` and read the caller's own mailbox, so like leave and quotes
  // it is open to everybody who is signed in. Listed unconditionally for that
  // reason — and worth a catalogue entry on the backend so this file does not
  // have to be the one place that knows.
  const people: NavItem[] = [
    // Everybody's, and gated on nothing: the API scopes notifications to the
    // caller in the query itself and has no route that takes a user id, so
    // there is no permission here to check.
    {
      label: "Notifications",
      href: "/notifications",
      icon: Bell,
      match: "/notifications",
      badge: "unread",
    },
    // Everybody's own, gated on nothing: an agent works for the person who
    // made it. Here rather than in the bar across the top — agents are
    // something to build if you want one, not a page everybody is sent to.
    // Hidden while agents are paused (lib/features).
    ...(AGENTS_ENABLED ? [{ label: "Agents", href: "/agents", icon: Bot, match: "/agents" }] : []),
    {
      label: "Meetings",
      href: "/meetings",
      icon: CalendarRange,
      match: "/meetings",
    },
    // Everybody's, like the bell: the API answers each person with the
    // follow-ups sent to them, and a team's only to its managers and leads.
    {
      label: "Overdue tasks",
      href: "/followups",
      icon: AlarmClock,
      match: "/followups",
    },
    // The status reminders sent to the viewer: tasks due soon, and the status
    // they gave. Everybody's, like the overdue list beside it.
    {
      label: "Status reminders",
      href: "/reminders",
      icon: CalendarClock,
      match: "/reminders",
    },
  ];
  if (can("directory")) {
    people.push({ label: "Directory", href: "/directory", icon: Building2, match: "/directory" });
  }
  if (can("leave")) {
    people.push({ label: "Who is off", href: "/leave/calendar", icon: CalendarRange });
    if (isHr) {
      people.push({
        label: "Leave requests",
        href: "/leave/requests",
        icon: ListChecks,
        badge: "hr",
      });
      people.push({
        label: "Leave rules",
        href: "/leave/settings",
        icon: CalendarDays,
        badge: "hr",
      });
    }
  }
  // Attendance, for whoever sets it up and reads it: a team's manager or a
  // super user. Not a module grant: the API's rule is the team manager role
  // (or an admin role), and this mirrors it. Staff check in from the link
  // IT Support sends them in Teams, which needs no menu.
  if (roles.is_admin || session.teams.some((t) => t.role_keys.includes("team_manager"))) {
    people.push({ label: "Attendance", href: "/attendance", icon: MapPinCheck, match: "/attendance" });
  }
  // The two HR pages that are not HR's. Both endpoints behind them take a
  // bare session and narrow themselves to the caller's own rows, so everybody
  // gets them — and everybody needs them, since being nominated to write a
  // review is the one HR task that lands on an ordinary colleague.
  if (can("hr", "my_reviews")) {
    people.push({
      label: "Reviews to write",
      href: "/hr/my-reviews",
      icon: Star,
      match: "/hr/my-reviews",
    });
  }
  if (can("hr", "my_record")) {
    people.push({ label: "My HR record", href: "/hr/me", icon: IdCard, match: "/hr/me" });
  }
  // The year's holidays. Open to everybody, and no grant gates it: the API
  // reads with a bare session. HR reaches the same page from the HR group,
  // where it is the editor, so it is listed once per person, not twice.
  if (!isHrViewer(session)) {
    people.push({ label: "Holidays", href: "/hr/calendar", icon: CalendarHeart, match: "/hr/calendar" });
  }
  if (people.length) more.push({ label: "People", items: people });

  // HR proper: the personnel files, gated on membership of the HR team rather
  // than on a module grant, because that is what the backend checks. Kept as
  // its own group instead of folded into "People" — an offer letter and a
  // colleague's phone number do not belong under one heading, and the group
  // simply not existing is the clearest way to say the whole area is closed.
  //
  // `isHrViewer` rather than the bare `isHr` used above for leave: the HR
  // module also admits the super admin and the CEO, and a super admin who
  // could open every one of these screens but could not see them in the menu
  // would be a puzzle rather than a safeguard.
  if (isHrViewer(session)) {
    more.push({
      label: "HR",
      items: [
        { label: "Job openings", href: "/hr/openings", icon: Briefcase, match: "/hr/openings", badge: "hr" },
        {
          label: "Applications",
          href: "/hr/applications",
          icon: UserSearch,
          match: "/hr/applications",
          badge: "hr",
        },
        { label: "Staff", href: "/hr/staff", icon: Users, match: "/hr/staff", badge: "hr" },
        {
          // The chart behind the website's Our People page, and each face's photo and details.
          label: "Organisation",
          href: "/hr/organisation",
          icon: Network,
          match: "/hr/organisation",
          badge: "hr",
        },
        {
          label: "Holiday calendar",
          href: "/hr/calendar",
          icon: CalendarHeart,
          match: "/hr/calendar",
          badge: "hr",
        },
        {
          label: "Staff documents",
          href: "/hr/people",
          icon: FolderLock,
          match: "/hr/people",
          badge: "hr",
        },
        {
          label: "Review cycles",
          href: "/hr/reviews",
          icon: ClipboardList,
          // Not a prefix on "/hr" — that would swallow "Reviews to write" and
          // "My HR record", which are not this entry and are not HR-only.
          match: "/hr/reviews",
          badge: "hr",
        },
      ],
    });
  }

  // Payroll: not a module grant either. The backend's `/payroll/me` says who
  // reads it — the Accounts team, super admins, the CEO and the payroll access
  // list — and the entry simply does not exist for anybody else. One entry:
  // payroll is a single page whose sections (months, employees, gratuity,
  // settings, access) are a rail on the page itself.
  if (session.payroll.can_view) {
    more.push({
      label: "Payroll",
      items: [{ label: "Payroll & invoicing", href: "/payroll", icon: HandCoins, match: "/payroll" }],
    });
  }

  // Admin modules are never granted to a team — reaching them depends on a
  // global admin role, and the endpoints enforce that themselves. Hiding them
  // here only spares an admin-less person a guaranteed 403.
  const admin: NavItem[] = [];
  if (roles.is_admin) {
    admin.push({
      label: "Roles",
      href: "/admin/roles",
      // Not a prefix match: "Who holds what" is its own rail entry below and
      // both would light up at once if this swallowed the whole subtree.
      icon: ShieldCheck,
      badge: "admin",
    });
    // Granting somebody their first role is the common administrative task and
    // was two hops away behind the roles catalogue. It is a destination.
    admin.push({
      label: "Who holds what",
      href: "/admin/roles/assignments",
      icon: UserCheck,
      match: "/admin/roles/assignments",
      badge: "admin",
    });
  }
  if (roles.is_super_admin) {
    admin.push({
      label: "Module access",
      href: "/admin/access",
      icon: KeyRound,
      match: "/admin/access",
      badge: "admin",
    });
    // Reading a template is open to any signed-in user, but only a super admin
    // creates or changes one — and reading it is only useful if you can.
    admin.push({
      label: "Form templates",
      href: "/admin/templates",
      icon: LayoutList,
      match: "/admin/templates",
      badge: "admin",
    });
    // Who a filed report is mailed to, which template each team files, and the
    // log of what actually went out. Not gated on the `reports` module grant:
    // this decides the rule for every team, so it belongs to the person who
    // administers the company rather than to anybody who happens to file one.
    admin.push({
      label: "Reports",
      href: "/admin/reports",
      icon: NotebookPen,
      match: "/admin/reports",
      badge: "admin",
    });
    // The parts that run without anybody asking — a mirrored
    // list, a live ranking. They have no natural place in the app because
    // nobody navigates to them, so this is where they become visible.
    admin.push({
      label: "System",
      href: "/admin/console",
      icon: Activity,
      match: "/admin/console",
      badge: "admin",
    });
    // Which models read quote documents, and what each read cost.
    admin.push({
      label: "AI usage",
      href: "/admin/ai-usage",
      icon: Coins,
      match: "/admin/ai-usage",
      badge: "admin",
    });
    admin.push({
      label: "Proposals sync",
      href: "/admin/mirror",
      icon: Inbox,
      match: "/admin/mirror",
      badge: "admin",
    });
    // The overdue follow-up's settings, apart from the list people answer on.
    admin.push({
      label: "Follow-up settings",
      href: "/admin/followups",
      icon: AlarmClock,
      match: "/admin/followups",
      badge: "admin",
    });
    // The status reminder's settings, and its switch for writing to the list.
    admin.push({
      label: "Reminder settings",
      href: "/admin/reminders",
      icon: CalendarClock,
      match: "/admin/reminders",
      badge: "admin",
    });
    // New tasks whose BCD is the assignment time: held, and asked about.
    admin.push({
      label: "BCD checks",
      href: "/admin/bcd",
      icon: CalendarClock,
      match: "/admin/bcd",
      badge: "admin",
    });
    // Each open task's BCD in its holder's Outlook calendar.
    admin.push({
      label: "Task calendar",
      href: "/admin/calendar",
      icon: CalendarClock,
      match: "/admin/calendar",
      badge: "admin",
    });
    // The Ariba reader's switch: stop it here if anything goes wrong.
    admin.push({
      label: "Ariba reader",
      href: "/admin/ariba",
      icon: Gavel,
      match: "/admin/ariba",
      badge: "admin",
    });
    // The CEO's mails, sorted for presales. Reads his mail, so super admins only.
    admin.push({
      label: "Mail watch",
      href: "/admin/mail-watch",
      icon: MailSearch,
      match: "/admin/mail-watch",
      badge: "admin",
    });
    // The AI that answers Teams chats as IT Support: who, what it may do.
    admin.push({
      label: "IT Support agent",
      href: "/admin/it-support",
      icon: Bot,
      match: "/admin/it-support",
      badge: "admin",
    });
    admin.push({
      label: "Who may do what",
      href: "/admin/permissions",
      icon: KeyRound,
      match: "/admin/permissions",
      badge: "admin",
    });
  }
  if (admin.length) more.push({ label: "Administration", items: admin });

  more.push({
    label: "You",
    items: [
      { label: "Settings", href: "/settings", icon: Settings, match: "/settings" },
      { label: "My profile", href: `/admin/users/${session.user.id}`, icon: Users },
    ],
  });

  return { primary, more };
}

export function isActive(pathname: string, item: NavItem): boolean {
  if (item.match) return pathname === item.match || pathname.startsWith(`${item.match}/`);
  return pathname === item.href;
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
  "/admin/it-support": "IT Support agent",
  "/admin/permissions": "Who may do what",
  "/notifications": "Notifications",
  "/payroll": "Payroll & invoicing",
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
  "/hr/organisation": "Organisation",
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
