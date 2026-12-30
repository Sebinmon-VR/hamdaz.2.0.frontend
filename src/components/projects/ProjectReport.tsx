"use client";

/**
 * The projects as one report, in the form of the management report of
 * December 2026: a tab for everything, then a tab for each project; a project
 * is its sections, each with the days work landed on it and what was built,
 * improved and fixed in a few words; what is still to do stands under Next.
 *
 * It is a drawing of the work the team already records, not a second record:
 * a section is a milestone, a line is a finished task and Next is the open
 * tasks. Finishing a task on the board writes a line here.
 */

import clsx from "clsx";
import Link from "next/link";
import {
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import useSWR from "swr";
import { FolderKanban } from "lucide-react";
import { withQuery } from "@/lib/api";
import { date, dateShort } from "@/lib/format";
import type {
  ProjectSheetOut,
  ProjectsReportOut,
  WorkKind,
  WorkLineOut,
  WorkNextOut,
  WorkSectionOut,
} from "@/lib/types";
import { Empty, ErrorState, PanelSkeleton } from "@/components/ui/feedback";
import { AddWork, ChangeWork, type Changing } from "./WorkForms";
import s from "./ProjectReport.module.css";

const KINDS: { key: WorkKind; label: string; look: string }[] = [
  { key: "built", label: "Built", look: s.built },
  { key: "improved", label: "Improved", look: s.improved },
  { key: "fixed", label: "Fixed", look: s.fixed },
];

/* ── the period ──────────────────────────────────────────────────────── */

export const PERIODS = [
  { value: "1", label: "This month" },
  { value: "3", label: "Last 3 months" },
  { value: "6", label: "Last 6 months" },
  { value: "12", label: "Last 12 months" },
];

/** The first day of the period: whole months, this one counted as one. */
function firstDay(months: string): string {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth() - (Number(months) - 1), 1);
  return `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, "0")}-01`;
}

// Three letters each: a browser writes "Sept", which does not fit the strip.
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const monthName = (key: string) => MONTHS[Number(key.slice(5, 7)) - 1];

/** "1, 4, 9 Dec", a line for each month. */
function byMonth(days: string[]): string[] {
  const months = new Map<string, number[]>();
  for (const day of days) {
    const key = day.slice(0, 7);
    months.set(key, [...(months.get(key) ?? []), Number(day.slice(8, 10))]);
  }
  return [...months].map(([key, on]) => `${on.join(", ")} ${monthName(key)}`);
}

/* ── the widths of a section's cells ─────────────────────────────────── */

const WAYS: Record<number, number[][]> = {
  1: [[4]],
  2: [[3, 1], [2, 2], [1, 3]],
  3: [[2, 1, 1], [1, 2, 1], [1, 1, 2]],
};

/** Four tracks, shared so that the tallest cell is as short as it can be. */
function widths(counts: number[]): number[] {
  const tallest = (way: number[]) =>
    Math.max(...counts.map((count, i) => Math.ceil(count / way[i])));
  return WAYS[counts.length].reduce((best, way) => (tallest(way) < tallest(best) ? way : best));
}

const span = (tracks: number) => ({ "--s": tracks }) as CSSProperties;

/* ── the pieces ──────────────────────────────────────────────────────── */

function dotLook(project: ProjectSheetOut): string | undefined {
  const said = project.state.toLowerCase();
  if (said.startsWith("first")) return s.half;
  if (said.startsWith("ready") || project.status === "on_hold") return s.waiting;
  if (said.startsWith("taken") || ["planned", "cancelled"].includes(project.status)) return s.hollow;
  return undefined;
}

function monthLook(count: number): string {
  return count === 0 ? s.l0 : count < 10 ? s.l1 : count < 30 ? s.l2 : s.l3;
}

function Line({ children, onClick, label }: { children: ReactNode; onClick?: () => void; label: string }) {
  if (!onClick) return <>{children}</>;
  return (
    <button type="button" className={s.line} title={label} onClick={onClick}>
      {children}
    </button>
  );
}

function Section({
  section,
  onChange,
}: {
  section: WorkSectionOut;
  onChange: (line: WorkLineOut) => void;
}) {
  const cells = KINDS.map((kind) => ({
    ...kind,
    items: section.items.filter((item) => item.kind === kind.key),
  })).filter((cell) => cell.items.length > 0);
  const share = widths(cells.map((cell) => cell.items.length));
  return (
    <div className={s.section}>
      <div className={s.name}>
        <h3>{section.name}</h3>
        <p>
          {byMonth(section.days).map((days) => (
            <span key={days}>{days}</span>
          ))}
        </p>
      </div>
      {cells.map((cell, i) => (
        <div key={cell.key} className={clsx(s.cell, cell.look)} style={span(share[i])}>
          <b>
            {cell.label} <i>{cell.items.length}</i>
          </b>
          <ul>
            {cell.items.map((item) => (
              <li key={item.id}>
                <Line
                  label={`${date(item.done_on)}. Click to change.`}
                  onClick={item.can_change ? () => onChange(item) : undefined}
                >
                  {item.title}
                </Line>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

/** What a line under Next is waiting for, else whose it is and by when. */
function nextNote(line: WorkNextOut): string {
  if (line.needs) return line.needs;
  return [line.who, line.due_on && `by ${dateShort(line.due_on)}`].filter(Boolean).join(", ");
}

function Project({
  project,
  months,
  linked,
  onAdd,
  onChange,
}: {
  project: ProjectSheetOut;
  months: string[];
  linked: boolean;
  onAdd: (project: ProjectSheetOut) => void;
  onChange: (changing: Changing) => void;
}) {
  return (
    <section className={s.project} aria-label={project.name}>
      <header className={s.head}>
        <h2>
          {linked ? (
            <Link href={`/projects/${project.id}`} title="Open the project: tasks, issues, people">
              {project.name}
            </Link>
          ) : (
            project.name
          )}
        </h2>
        {project.about && <p>{project.about}</p>}
        {project.can_log && (
          <button type="button" className={s.add} onClick={() => onAdd(project)}>
            + Add work
          </button>
        )}
        <span className={s.state}>
          <i className={clsx(s.dot, dotLook(project))} />
          {project.state}
        </span>
        <div className={s.months} aria-label="Work in each month">
          {months.map((month) => {
            const count = project.months[month] ?? 0;
            return (
              <i key={month} className={monthLook(count)} title={`${count} in ${monthName(month)}`}>
                {monthName(month)}
              </i>
            );
          })}
        </div>
      </header>

      {project.sections.map((section) => (
        <Section
          key={section.id ?? "loose"}
          section={section}
          onChange={(line) => onChange({ project, section: section.id ? section.name : "", line })}
        />
      ))}

      {project.next.length > 0 && (
        <div className={s.section}>
          <div className={s.name}>
            <h3>Next</h3>
          </div>
          <div className={clsx(s.cell, s.next)} style={span(4)}>
            <ul>
              {project.next.map((line) => (
                <li key={line.id}>
                  <Line
                    label="Click when it is finished, or to change it."
                    onClick={
                      line.can_change || line.can_finish
                        ? () => onChange({ project, section: line.section ?? "", next: line })
                        : undefined
                    }
                  >
                    {line.title}
                  </Line>{" "}
                  <em>{nextNote(line)}</em>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {project.sections.length === 0 && (
        <p className={s.empty}>Nothing finished in this period.</p>
      )}
    </section>
  );
}

/* ── on paper ────────────────────────────────────────────────────────── */

/**
 * Prints the sheet alone. The app's frame is one screen high and hides what
 * scrolls, so the page itself prints as a single cut-off sheet; this copies
 * the report, with its styles, into a frame of its own and prints that.
 */
function printSheet(sheet: HTMLElement): void {
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  Object.assign(frame.style, { position: "fixed", width: "0", height: "0", border: "0" });
  document.body.append(frame);
  const page = frame.contentDocument!;
  page.documentElement.className = document.documentElement.className;
  page.documentElement.dataset.theme = "light";
  page.documentElement.dataset.palette = document.documentElement.dataset.palette;
  page.title = "Projects and updates report";
  const waiting: Promise<unknown>[] = [];
  for (const node of document.querySelectorAll('link[rel="stylesheet"], style')) {
    const copy = page.importNode(node, true) as HTMLElement;
    if (copy.tagName === "LINK") {
      waiting.push(new Promise((done) => copy.addEventListener("load", done, { once: true })));
      waiting.push(new Promise((done) => copy.addEventListener("error", done, { once: true })));
    }
    page.head.append(copy);
  }
  const paper = page.createElement("style");
  paper.textContent =
    "@page{size:A4 landscape;margin:8mm 9mm}html,body{height:auto!important;overflow:visible!important;background:#fff!important}";
  page.head.append(paper);
  page.body.append(page.importNode(sheet, true));
  const ready = Promise.race([
    Promise.all([
      ...waiting.filter((_, i) => i % 2 === 0),
      ...[...page.images].map((image) => image.decode().catch(() => undefined)),
      page.fonts.ready,
    ]),
    new Promise((done) => setTimeout(done, 4000)),
  ]);
  void ready.then(() => {
    const view = frame.contentWindow!;
    view.addEventListener("afterprint", () => frame.remove(), { once: true });
    view.focus();
    view.print();
  });
}

/* ── the report ──────────────────────────────────────────────────────── */

const ALL = "all";

export function ProjectReport({
  period,
  team,
  projectId,
  adding,
  onAdding,
  onPeriod,
}: {
  /** How many months, this one included. */
  period: string;
  /** Shows the period beside the legend, where the page has no place for it. */
  onPeriod?: (period: string) => void;
  /** Only this team's projects, by its slug. */
  team?: string;
  /** Only this project, with no tabs. */
  projectId?: string;
  /** The page's own "Add work" button was pressed. */
  adding?: boolean;
  onAdding?: (open: boolean) => void;
}) {
  const { data, error, isLoading, mutate } = useSWR<ProjectsReportOut>(
    withQuery("/projects/report", {
      since: firstDay(period),
      team: team || undefined,
      project: projectId,
    }),
    { keepPreviousData: true },
  );
  const [tab, setTab] = useState(ALL);
  const [addTo, setAddTo] = useState<ProjectSheetOut | null>(null);
  const [changing, setChanging] = useState<Changing | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);

  // The tab is in the address, so a link opens the project it was copied from.
  useEffect(() => {
    if (projectId) return;
    const read = () => setTab(window.location.hash.slice(1) || ALL);
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, [projectId]);

  const projects = useMemo(() => data?.projects ?? [], [data]);
  const picked = projects.some((project) => project.id === tab) ? tab : ALL;
  const shown = picked === ALL ? projects : projects.filter((project) => project.id === picked);

  // The tabs stick under the page's heading and a project's name under the
  // tabs. Both heights change with the width of the window, so both are read.
  useLayoutEffect(() => {
    const sheet = root.current;
    if (!sheet) return;
    const heading = sheet.parentElement?.querySelector<HTMLElement>(":scope > header");
    const measure = () => {
      sheet.style.setProperty("--top", `${heading?.offsetHeight ?? 0}px`);
      sheet.style.setProperty("--bar", `${bar.current?.offsetHeight ?? 0}px`);
    };
    measure();
    const watch = new ResizeObserver(measure);
    if (heading) watch.observe(heading);
    if (bar.current) watch.observe(bar.current);
    return () => watch.disconnect();
  }, [data, projectId]);

  function open(next: string) {
    setTab(next);
    window.history.replaceState(window.history.state, "", next === ALL ? "#" : `#${next}`);
    const heading = root.current?.parentElement?.querySelector<HTMLElement>(":scope > header");
    const stuck = (bar.current?.getBoundingClientRect().top ?? 0) <= (heading?.getBoundingClientRect().bottom ?? 0) + 1;
    if (stuck) requestAnimationFrame(() => root.current?.scrollIntoView({ block: "start" }));
  }

  function move(event: KeyboardEvent, at: number) {
    const by = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (!by) return;
    event.preventDefault();
    const tabs = [ALL, ...projects.map((project) => project.id)];
    const to = (at + by + tabs.length) % tabs.length;
    open(tabs[to]);
    bar.current?.querySelectorAll<HTMLButtonElement>("[role=tab]")[to]?.focus();
  }

  if (error && !data) return <ErrorState error={error} onRetry={() => void mutate()} />;
  if (isLoading && !data) return <PanelSkeleton lines={14} />;
  if (projects.length === 0) {
    return (
      <Empty
        icon={FolderKanban}
        title="No projects yet"
        body="A project shows here once it is started. You see the ones you work on, or all of a team's if you run it."
      />
    );
  }

  const loggable = projects.filter((project) => project.can_log);
  const months = data!.months;

  return (
    <div ref={root} className={clsx(s.root, projectId && s.alone)}>
      <div className={s.letter}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/hamdaz-logo.png" alt="" />
        <div>
          <h1>Projects and updates report</h1>
          <p>
            {date(data!.since)} – {date(data!.until)}
          </p>
        </div>
      </div>

      {!projectId && (
        <div ref={bar} className={s.bar}>
          <div className={s.tabs} role="tablist" aria-label="Projects">
            {[{ id: ALL, name: "All projects" }, ...projects].map((entry, at) => (
              <button
                key={entry.id}
                type="button"
                role="tab"
                className={s.tab}
                aria-selected={entry.id === picked}
                tabIndex={entry.id === picked ? 0 : -1}
                onClick={() => open(entry.id)}
                onKeyDown={(event) => move(event, at)}
              >
                {entry.name}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className={s.key}>
        {onPeriod && (
          <select
            className={s.period}
            aria-label="Period"
            value={period}
            onChange={(event) => onPeriod(event.target.value)}
          >
            {PERIODS.map((entry) => (
              <option key={entry.value} value={entry.value}>
                {entry.label}
              </option>
            ))}
          </select>
        )}
        <span>Work in the month</span>
        <i className={s.l1}>1–9</i>
        <i className={s.l2}>10–29</i>
        <i className={s.l3}>30+</i>
        <button type="button" onClick={() => root.current && printSheet(root.current)}>
          Print or save as PDF
        </button>
      </div>

      {shown.map((project) => (
        <Project
          key={project.id}
          project={project}
          months={months}
          linked={!projectId}
          onAdd={setAddTo}
          onChange={setChanging}
        />
      ))}

      {(addTo || (adding && loggable.length > 0)) && (
        <AddWork
          projects={loggable}
          first={addTo?.id ?? (picked === ALL ? undefined : picked)}
          onClose={() => {
            setAddTo(null);
            onAdding?.(false);
          }}
        />
      )}
      {changing && <ChangeWork changing={changing} onClose={() => setChanging(null)} />}
    </div>
  );
}
