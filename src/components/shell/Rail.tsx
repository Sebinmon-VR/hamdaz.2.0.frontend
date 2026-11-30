"use client";

import clsx from "clsx";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  ChevronsUpDown,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
} from "lucide-react";
import { signOutAndReturnToLogin } from "@/lib/api";
import { activeItem, buildNav, type NavItem, type NavSection } from "@/lib/nav";
import { useSession } from "@/lib/session";
import { useUnread } from "@/lib/notifications";
import { Avatar } from "@/components/ui/primitives";

/**
 * Navigation, down the left edge, showing **everything** the viewer can reach.
 *
 * Two earlier mistakes are fixed here, and they had the same root. The first
 * version put six destinations on the rail and hid the other nine behind a
 * grid button — so most of the app cost two clicks to reach, and you had to
 * already know it was there. The second was a custom hover tooltip nested
 * inside a scroll container, which clipped it: the icons had no readable name
 * at all.
 *
 * Both go away by giving the labels room. The rail is 62px of icons at rest
 * and widens to 214px on hover or keyboard focus, overlaying the content
 * rather than pushing it — so reading a label costs no click and no layout
 * shift. Anyone who wants it open permanently can pin it, and that choice is
 * remembered. `title` stays on every link as the fallback the browser draws
 * itself, which nothing can clip.
 */
export function Rail() {
  const session = useSession();
  const pathname = usePathname();
  const nav = buildNav(session);
  const [pinned, setPinned] = useState(false);
  const [menu, setMenu] = useState(false);

  // Read after mount rather than during render: the server has no localStorage,
  // and a mismatch here would be a hydration error rather than a wrong width.
  useEffect(() => {
    setPinned(localStorage.getItem("hamdaz-rail") === "pinned");
  }, []);

  function togglePin() {
    setPinned((was) => {
      const next = !was;
      localStorage.setItem("hamdaz-rail", next ? "pinned" : "collapsed");
      return next;
    });
  }

  // Sections, not fifty rows: each heading opens to its pages. The one holding
  // the current page opens by itself; the rest stay as the person left them.
  const sections = nav.sections.filter((s) => !s.hidden);
  const current = activeItem(pathname, sections.flatMap((s) => s.items));
  const currentKey = sections.find((s) => current && s.items.includes(current))?.key;
  const [open, setOpen] = useState<string[]>([]);

  useEffect(() => {
    try {
      const kept = JSON.parse(localStorage.getItem("hamdaz-rail-open") ?? "[]");
      if (Array.isArray(kept)) setOpen(kept.filter((k) => typeof k === "string"));
    } catch {
      /* nothing kept, or unreadable: all closed */
    }
  }, []);

  useEffect(() => {
    if (currentKey) setOpen((was) => (was.includes(currentKey) ? was : [...was, currentKey]));
  }, [currentKey]);

  function toggle(key: string) {
    setOpen((was) => {
      const next = was.includes(key) ? was.filter((k) => k !== key) : [...was, key];
      try {
        localStorage.setItem("hamdaz-rail-open", JSON.stringify(next));
      } catch {
        /* private window: just not remembered */
      }
      return next;
    });
  }

  return (
    // The placeholder reserves the collapsed width so the expanded rail can
    // overlay the content instead of reflowing every screen behind it.
    <div className={clsx("relative shrink-0", pinned ? "w-[214px]" : "w-[62px]")}>
      <aside
        // `data-pinned` also drives the label opacity, so an open menu shows
        // the labels too rather than a wide rail full of bare icons.
        data-pinned={pinned || menu || undefined}
        className={clsx(
          "lift group/rail absolute inset-y-0 left-0 z-40 flex flex-col overflow-hidden rounded-[22px] bg-panel",
          "transition-[width] duration-150 ease-out",
          pinned || menu ? "w-[214px]" : "w-[62px] hover:w-[214px] focus-within:w-[214px]",
        )}
      >
        <div className="flex h-[54px] shrink-0 items-center gap-2.5 pl-[13px] pr-2.5">
          <Link
            href="/dashboard"
            aria-label="Hamdaz"
            // The company's own logo, on white in every theme — its cyan and
            // pink bars disappear against the accent and against dark panels.
            className="grid size-9 shrink-0 place-items-center overflow-hidden rounded-xl bg-white p-1 ring-1 ring-line transition hover:ring-line-strong"
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- a fixed 36px mark; nothing to optimise */}
            <img src="/hamdaz-logo.png" alt="" className="size-full object-contain" />
          </Link>
          <span className="min-w-0 flex-1 truncate text-[15px] font-bold tracking-tight opacity-0 transition-opacity group-hover/rail:opacity-100 group-focus-within/rail:opacity-100 group-data-[pinned]/rail:opacity-100">
            Hamdaz
          </span>
          <button
            onClick={togglePin}
            aria-pressed={pinned}
            title={pinned ? "Unpin the sidebar" : "Keep the sidebar open"}
            className="grid size-7 shrink-0 place-items-center rounded-lg text-ink-4 opacity-0 transition hover:bg-panel-2 hover:text-ink group-hover/rail:opacity-100 group-focus-within/rail:opacity-100 group-data-[pinned]/rail:opacity-100"
          >
            {pinned ? (
              <PanelLeftClose className="size-4" strokeWidth={1.8} />
            ) : (
              <PanelLeftOpen className="size-4" strokeWidth={1.8} />
            )}
          </button>
        </div>

        <nav
          aria-label="Sections"
          className="no-bar flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto px-[11px] pb-2"
        >
          {sections.map((section) =>
            section.items.length === 1 ? (
              <RailLink key={section.key} item={section.items[0]} on={current === section.items[0]} />
            ) : (
              <RailSection
                key={section.key}
                section={section}
                open={open.includes(section.key)}
                holdsCurrent={section.key === currentKey}
                current={current}
                onToggle={() => toggle(section.key)}
              />
            ),
          )}
        </nav>

        <div className="shrink-0 px-[11px] pb-3 pt-1">
          <span className="mx-2 mb-2 block h-px bg-line" />
          <AccountButton pinned={pinned || menu} onToggle={() => setMenu((v) => !v)} open={menu} />
        </div>
      </aside>

      {/* Outside the aside on purpose: the aside is `overflow-hidden` for its
          width transition, so anything wider than the current rail width would
          be clipped in it. This div is its parent and clips nothing. */}
      {menu && <AccountMenu onClose={() => setMenu(false)} />}
    </div>
  );
}

/* ── one destination ─────────────────────────────────────────────────── */

/**
 * The label is always in the DOM and simply has no room at 62px, so it fades
 * in with the rail rather than being mounted on hover — that keeps the row a
 * stable size and lets a screen reader read the name whatever the width.
 */
function RailLink({ item, on }: { item: NavItem; on: boolean }) {
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      title={item.label}
      aria-current={on ? "page" : undefined}
      className={clsx(
        "relative flex h-10 shrink-0 items-center gap-3 rounded-[13px] pl-[9px] pr-2.5 transition",
        on ? "bg-accent text-accent-ink" : "text-ink-3 hover:bg-panel-2 hover:text-ink",
      )}
    >
      <Icon className="size-[18px] shrink-0" strokeWidth={1.8} />
      <span
        className={clsx(
          "min-w-0 flex-1 truncate text-[13px] opacity-0 transition-opacity",
          "group-hover/rail:opacity-100 group-focus-within/rail:opacity-100 group-data-[pinned]/rail:opacity-100",
          on ? "font-semibold" : "font-medium",
        )}
      >
        {item.label}
      </span>
      {item.badge === "unread" && <UnreadCount on={on} />}
    </Link>
  );
}

/* ── a heading and its pages ─────────────────────────────────────────── */

/**
 * At 62px only the heading's icon shows (tinted when the current page is in
 * it); its pages appear when the rail is open (hover, focus or pinned) and the
 * heading is. Long sections (Admin) carry small sub-headings.
 */
function RailSection({
  section,
  open,
  holdsCurrent,
  current,
  onToggle,
}: {
  section: NavSection;
  open: boolean;
  holdsCurrent: boolean;
  current: NavItem | undefined;
  onToggle: () => void;
}) {
  const Icon = section.icon;
  const wide =
    "group-hover/rail:opacity-100 group-focus-within/rail:opacity-100 group-data-[pinned]/rail:opacity-100";
  return (
    <div className="shrink-0">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        title={section.label}
        className={clsx(
          "relative flex h-10 w-full items-center gap-3 rounded-[13px] pl-[9px] pr-2.5 text-left transition",
          holdsCurrent
            ? // At rest the icon alone says "you are in here"; opened, the page row does.
              "bg-accent-soft text-accent-text group-hover/rail:bg-transparent group-focus-within/rail:bg-transparent group-data-[pinned]/rail:bg-transparent group-hover/rail:text-ink group-focus-within/rail:text-ink group-data-[pinned]/rail:text-ink"
            : "text-ink-3 hover:bg-panel-2 hover:text-ink",
        )}
      >
        <Icon className="size-[18px] shrink-0" strokeWidth={1.8} />
        <span
          className={clsx(
            "min-w-0 flex-1 truncate text-[13px] opacity-0 transition-opacity",
            wide,
            holdsCurrent ? "font-semibold" : "font-medium",
          )}
        >
          {section.label}
        </span>
        <ChevronDown
          className={clsx("size-3.5 shrink-0 opacity-0 transition", wide, open ? "rotate-0" : "-rotate-90")}
          strokeWidth={1.8}
          aria-hidden
        />
      </button>
      {open && (
        <div className="ml-[20px] hidden border-l border-line py-0.5 pl-1.5 group-hover/rail:block group-focus-within/rail:block group-data-[pinned]/rail:block">
          {section.items.map((item, index) => {
            const heading = item.sub && item.sub !== section.items[index - 1]?.sub ? item.sub : null;
            const on = current === item;
            const ItemIcon = item.icon;
            return (
              <div key={item.href}>
                {heading && (
                  <span className="micro block px-2 pb-0.5 pt-2 text-ink-4">{heading}</span>
                )}
                <Link
                  href={item.href}
                  title={item.label}
                  aria-current={on ? "page" : undefined}
                  className={clsx(
                    "flex h-8 items-center gap-2 rounded-[10px] px-2 transition",
                    on ? "bg-accent text-accent-ink" : "text-ink-3 hover:bg-panel-2 hover:text-ink",
                  )}
                >
                  <ItemIcon className="size-[15px] shrink-0" strokeWidth={1.8} />
                  <span className={clsx("min-w-0 flex-1 truncate text-[12.5px]", on ? "font-semibold" : "font-medium")}>
                    {item.label}
                  </span>
                </Link>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/**
 * The number on the bell.
 *
 * The one thing in this rail that changes without anybody navigating, so it is
 * the one thing here that fetches. It stays visible at the collapsed width —
 * unlike the static badges, which fade with the labels — because a count nobody
 * can see until they hover is not a notification, it is a surprise. At 62px it
 * shrinks to a dot on the icon; expanded it becomes a number.
 *
 * Zero renders nothing at all rather than a "0": an empty bell should look like
 * an empty bell.
 */
function UnreadCount({ on }: { on: boolean }) {
  const { unread } = useUnread();
  if (unread === 0) return null;

  return (
    <>
      {/* Collapsed: a dot over the icon's corner, absolutely placed so it does
          not widen the row. */}
      <span
        aria-hidden
        className={clsx(
          "absolute left-[26px] top-[9px] size-2 rounded-full ring-2 ring-panel transition-opacity",
          "group-hover/rail:opacity-0 group-focus-within/rail:opacity-0 group-data-[pinned]/rail:opacity-0",
          on ? "bg-accent-ink" : "bg-accent",
        )}
      />
      <span
        className={clsx(
          "tnum shrink-0 rounded-full px-1.5 text-[10.5px] font-bold leading-[18px] opacity-0 transition-opacity",
          "group-hover/rail:opacity-100 group-focus-within/rail:opacity-100 group-data-[pinned]/rail:opacity-100",
          on ? "bg-accent-ink/20 text-accent-ink" : "bg-accent text-accent-ink",
        )}
      >
        {unread > 99 ? "99+" : unread}
      </span>
    </>
  );
}

/* ── who you are ─────────────────────────────────────────────────────── */

/** The trigger, which lives in the rail. */
function AccountButton({
  pinned,
  open,
  onToggle,
}: {
  pinned: boolean;
  open: boolean;
  onToggle: () => void;
}) {
  const session = useSession();
  return (
    <button
      onClick={onToggle}
      aria-expanded={open}
      aria-haspopup="menu"
      title={`${session.user.display_name} — account and sign out`}
      className={clsx(
        "flex h-10 w-full items-center gap-3 rounded-[13px] pl-[9px] pr-2.5 text-left transition",
        open ? "bg-panel-2" : "hover:bg-panel-2",
      )}
    >
      <Avatar
        name={session.user.display_name}
        seed={session.user.id}
        className="size-[18px] shrink-0 rounded-md text-[7px]"
      />
      <span
        className={clsx(
          "min-w-0 flex-1 opacity-0 transition-opacity",
          "group-hover/rail:opacity-100 group-focus-within/rail:opacity-100",
          pinned && "opacity-100",
        )}
      >
        <span className="block truncate text-[12.5px] font-semibold">
          {session.user.display_name}
        </span>
        <span className="block truncate text-[10.5px] text-ink-4">
          {session.roles.is_super_admin
            ? "Super admin"
            : session.roles.is_admin
              ? "Administrator"
              : "Member"}
        </span>
      </span>
      <ChevronsUpDown
        className={clsx(
          "size-3.5 shrink-0 text-ink-4 opacity-0 transition-opacity",
          "group-hover/rail:opacity-100 group-focus-within/rail:opacity-100",
          pinned && "opacity-100",
        )}
        strokeWidth={1.8}
        aria-hidden
      />
    </button>
  );
}

/** The popover, which lives outside it. */
function AccountMenu({ onClose }: { onClose: () => void }) {
  const session = useSession();
  const box = useRef<HTMLDivElement>(null);
  const pathname = usePathname();

  // Closing on navigation is the point. The first run is not a navigation:
  // this component is mounted only while the menu is open, so an effect that
  // fires on mount closed it in the same tick it appeared — the menu could
  // never be seen, and sign-out was unreachable from the interface entirely.
  // Keeping `onClose` out of the deps was already deliberate; skipping the
  // mount run is the other half of the same guard.
  const navigated = useRef(false);
  useEffect(() => {
    if (!navigated.current) {
      navigated.current = true;
      return;
    }
    onClose();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  useEffect(() => {
    const away = (event: MouseEvent) => {
      if (!box.current?.contains(event.target as Node)) onClose();
    };
    const escape = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    // Deferred a frame so the click that opened it does not close it again.
    const id = requestAnimationFrame(() => {
      document.addEventListener("mousedown", away);
      document.addEventListener("keydown", escape);
    });
    return () => {
      cancelAnimationFrame(id);
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", escape);
    };
  }, [onClose]);

  return (
    <div
      ref={box}
      className="rise absolute bottom-3 left-[218px] z-50 w-[208px] rounded-[16px] bg-panel p-1.5 shadow-[var(--shadow-float)] ring-1 ring-line"
    >
      <Link
        href={`/admin/users/${session.user.id}`}
        className="flex items-center gap-2.5 rounded-[11px] px-2.5 py-2 text-[12.5px] font-medium text-ink-2 transition hover:bg-panel-2 hover:text-ink"
      >
        <Avatar
          name={session.user.display_name}
          seed={session.user.id}
          className="size-5 rounded-md text-[7px]"
        />
        My profile
      </Link>
      <Link
        href="/settings"
        className="flex items-center gap-2.5 rounded-[11px] px-2.5 py-2 text-[12.5px] font-medium text-ink-2 transition hover:bg-panel-2 hover:text-ink"
      >
        <Settings className="size-4 text-ink-4" strokeWidth={1.8} />
        Settings
      </Link>
      <button
        onClick={() => void signOutAndReturnToLogin()}
        className="flex w-full items-center gap-2.5 rounded-[11px] px-2.5 py-2 text-left text-[12.5px] font-medium text-ink-2 transition hover:bg-danger-soft hover:text-danger"
      >
        <LogOut className="size-4 text-ink-4" strokeWidth={1.8} />
        Sign out
      </button>
    </div>
  );
}
