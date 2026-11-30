"use client";

import { Suspense, use, useState } from "react";
import clsx from "clsx";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import useSWR from "swr";
import {
  Archive,
  ArchiveRestore,
  ExternalLink,
  FolderKanban,
  GaugeCircle,
  KeyRound,
  ListChecks,
  NotebookPen,
  Pencil,
  Trash2,
  UserPlus,
} from "lucide-react";
import { api } from "@/lib/api";
import { CHECK_IN_URL, roleText } from "@/lib/attendance";
import { date } from "@/lib/format";
import { useAction } from "@/lib/hooks";
import { useSession } from "@/lib/session";
import type { MemberOut, TeamAccessOut, TeamDetailOut } from "@/lib/types";
import { Avatar, Badge, PageHead } from "@/components/ui/primitives";
import { Button, Field, Input, Textarea } from "@/components/ui/controls";
import { ErrorState, InlineNotice, Modal, PanelSkeleton } from "@/components/ui/feedback";
import { Btn, BtnLink, Note, Surface, TD, TH, Toolbar, UnderlineTabs } from "@/components/payroll/ui";
import { StaffView } from "@/components/attendance/StaffView";
import { SitesView } from "@/components/attendance/SitesView";
import { TodayView } from "@/components/attendance/TodayView";
import { ReportView } from "@/components/attendance/ReportView";

type Tab = "people" | "sites" | "today" | "report" | "about";

/**
 * A team: one flat surface with tabs, the way the payroll page is laid out.
 *
 * **People** is the team as a table. For the team's manager (the team_manager
 * role) or an administrator it is also where each person's attendance is set:
 * their workplace, days and hours, with Set schedule for anyone missing one.
 * Workplaces, Today and Report are attendance's other three views, for the
 * same people. Everybody else sees the members and About.
 *
 * The tab lives in the query string (`?tab=`), so a link can open one.
 */
export default function TeamPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params);
  return (
    // useSearchParams needs a Suspense boundary above it.
    <Suspense fallback={<PanelSkeleton lines={8} />}>
      <Team slug={slug} />
    </Suspense>
  );
}

function Team({ slug }: { slug: string }) {
  const session = useSession();
  const router = useRouter();
  const params = useSearchParams();
  const team = useSWR<TeamDetailOut>(`/teams/${slug}`);
  // Everyone who can see the team can see what it was granted; changing it is
  // super-admin only and lives on the access screen.
  const access = useSWR<TeamAccessOut>(`/teams/${slug}/access`);

  if (team.error) return <ErrorState error={team.error} onRetry={() => team.mutate()} />;
  if (!team.data) return <PanelSkeleton lines={8} />;

  const data = team.data;
  const isAdmin = session.roles.is_admin;
  const heldHere = session.teams.find((t) => t.team.slug === slug)?.role_keys ?? [];
  // Attendance is not a module grant: the API lets the team's manager (not a
  // lead) or an administrator set it up, for any team.
  const manages = isAdmin || heldHere.includes("team_manager");
  // Proposals and Reports: an administrator or this team's own lead or
  // manager, and only when the team holds the module at all.
  const oversees = isAdmin || heldHere.includes("team_lead") || heldHere.includes("team_manager");
  const holds = (key: string) => Boolean(access.data?.modules.some((m) => m.module_key === key));
  const showDashboard = session.can("dashboard", "team") && holds("dashboard");

  const tabs: { value: Tab; label: string; count?: number }[] = [
    { value: "people", label: "People", count: data.members.length },
    ...(manages
      ? ([
          { value: "sites", label: "Workplaces" },
          { value: "today", label: "Today" },
          { value: "report", label: "Report" },
        ] as const)
      : []),
    { value: "about", label: "About" },
  ];
  const asked = params.get("tab") as Tab | null;
  const tab: Tab = tabs.some((t) => t.value === asked) ? (asked as Tab) : "people";
  const go = (next: Tab) =>
    router.replace(next === "people" ? `/teams/${slug}` : `/teams/${slug}?tab=${next}`, { scroll: false });

  return (
    <div className="space-y-3">
      <PageHead
        eyebrow={<Link href="/teams">Teams</Link>}
        title={data.name}
        lead={data.description ?? undefined}
        actions={
          <>
            {showDashboard && (
              <BtnLink href={`/teams/${slug}/dashboard`} icon={GaugeCircle}>
                Dashboard
              </BtnLink>
            )}
            {oversees && holds("proposals") && (
              <BtnLink href={`/teams/${slug}/proposals`} icon={ListChecks}>
                Proposals
              </BtnLink>
            )}
            {holds("projects") && (
              <BtnLink href={`/teams/${slug}/projects`} icon={FolderKanban}>
                Projects
              </BtnLink>
            )}
            {oversees && holds("reports") && (
              <BtnLink href={`/teams/${slug}/reports`} icon={NotebookPen}>
                Reports
              </BtnLink>
            )}
            {isAdmin && (
              <BtnLink href={`/teams/${slug}/members`} variant="accent" icon={UserPlus}>
                Add or remove people
              </BtnLink>
            )}
          </>
        }
      />

      {data.archived_at && (
        <Note tone="warn">
          This team was archived on {date(data.archived_at)}. Its module grants no longer reach its members.
        </Note>
      )}

      <Surface>
        <UnderlineTabs
          value={tab}
          onChange={go}
          options={tabs}
          right={
            manages && tab !== "about" ? (
              <a
                href={CHECK_IN_URL}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-[12px] text-ink-3 hover:text-ink"
              >
                <ExternalLink className="size-3.5" />
                Check-in page
              </a>
            ) : undefined
          }
        />
        <div key={tab}>
          {tab === "people" &&
            (manages ? (
              <StaffView teamId={data.id} onWorkplaces={() => go("sites")} />
            ) : (
              <MembersTable members={data.members} me={session.user.id} />
            ))}
          {tab === "sites" && <SitesView teamId={data.id} teamName={data.name} />}
          {tab === "today" && <TodayView teamId={data.id} />}
          {tab === "report" && <ReportView teamId={data.id} />}
          {tab === "about" && (
            <About
              team={data}
              access={access.data}
              accessError={Boolean(access.error)}
              isAdmin={isAdmin}
              isSuperAdmin={session.roles.is_super_admin}
              onChanged={(next) => {
                if (next && next !== slug) router.replace(`/teams/${next}?tab=about`);
                else void team.mutate();
              }}
              onDeleted={() => router.push("/teams")}
            />
          )}
        </div>
      </Surface>
    </div>
  );
}

/** The team for someone who doesn't run it: who is in it, and as what. */
function MembersTable({ members, me }: { members: MemberOut[]; me: string }) {
  if (!members.length) {
    return <p className="px-4 py-12 text-center text-[13px] text-ink-3">Nobody is in this team.</p>;
  }
  const sorted = [...members].sort((a, b) => a.display_name.localeCompare(b.display_name));
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] text-[13px]">
        <thead>
          <tr>
            <th className={TH}>Person</th>
            <th className={TH}>Role</th>
            <th className={TH}>Joined</th>
            <th className={clsx(TH, "text-right")}>Status</th>
          </tr>
        </thead>
        <tbody>
          {sorted.map((m) => (
            <tr key={m.user_id}>
              <td className={TD}>
                <div className="flex items-center gap-2.5">
                  <Avatar name={m.display_name} seed={m.user_id} size="xs" />
                  <div className="min-w-0">
                    <span className="block font-medium text-ink">
                      {m.display_name}
                      {m.user_id === me && <span className="ml-1.5 text-[11.5px] font-normal text-ink-4">you</span>}
                    </span>
                    <span className="block text-[11.5px] text-ink-4">{m.email}</span>
                  </div>
                </div>
              </td>
              <td className={clsx(TD, "text-ink-2")}>{roleText(m.role_keys)}</td>
              <td className={clsx(TD, "text-ink-3")}>{date(m.joined_at)}</td>
              <td className={clsx(TD, "text-right")}>
                {m.is_active ? <Badge tone="positive">Active</Badge> : <Badge tone="warn">Sign-in off</Badge>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** The team's details, what it was granted, and (for administrators) its upkeep. */
function About({
  team,
  access,
  accessError,
  isAdmin,
  isSuperAdmin,
  onChanged,
  onDeleted,
}: {
  team: TeamDetailOut;
  access: TeamAccessOut | undefined;
  accessError: boolean;
  isAdmin: boolean;
  isSuperAdmin: boolean;
  onChanged: (slug?: string) => void;
  onDeleted: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const archive = useAction(async (restore: boolean) =>
    api.post(`/teams/${team.slug}/${restore ? "restore" : "archive"}`),
  );
  const remove = useAction(async () => api.del(`/teams/${team.slug}`));
  const archived = Boolean(team.archived_at);
  const named = (key: string) =>
    team.members.filter((m) => m.role_keys.includes(key)).map((m) => m.display_name).join(", ") || "None";

  const rows: [string, string][] = [
    ["Name", team.name],
    ["Address", `/teams/${team.slug}`],
    ["Description", team.description || "—"],
    ["Managers", named("team_manager")],
    ["Leads", named("team_lead")],
    ["Members", String(team.members.length)],
    ["Created", date(team.created_at)],
  ];

  return (
    <>
      <Toolbar>
        <span className="text-[12px] font-semibold uppercase tracking-wide text-ink-4">Details</span>
        {isAdmin && (
          <div className="ml-auto">
            <Btn icon={Pencil} onClick={() => setEditing(true)}>
              Edit
            </Btn>
          </div>
        )}
      </Toolbar>
      <dl className="divide-y divide-line text-[13px]">
        {rows.map(([label, value]) => (
          <div key={label} className="grid grid-cols-[160px_1fr] gap-3 px-4 py-2">
            <dt className="text-ink-4">{label}</dt>
            <dd className="min-w-0 text-ink-2">{value}</dd>
          </div>
        ))}
      </dl>

      <Toolbar className="border-t">
        <span className="text-[12px] font-semibold uppercase tracking-wide text-ink-4">
          Module access{access ? ` · ${access.modules.length}` : ""}
        </span>
        {isSuperAdmin && (
          <div className="ml-auto">
            <BtnLink href="/admin/access" icon={KeyRound}>
              Change
            </BtnLink>
          </div>
        )}
      </Toolbar>
      {accessError ? (
        <p className="px-4 py-3 text-[13px] text-ink-3">You can&rsquo;t see this team&rsquo;s grants.</p>
      ) : !access ? (
        <PanelSkeleton lines={3} className="p-4" />
      ) : access.modules.length === 0 ? (
        <p className="px-4 py-3 text-[13px] text-ink-3">
          Nothing granted yet, so its members reach nothing through this team.
        </p>
      ) : (
        <table className="w-full text-[13px]">
          <tbody>
            {access.modules.map((grant) => (
              <tr key={grant.module_key}>
                <td className={clsx(TD, "w-[200px] font-medium text-ink")}>{grant.name}</td>
                <td className={clsx(TD, "text-ink-3")}>
                  {grant.all_pages ? "All pages" : grant.pages.map((p) => p.name).join(" · ") || "No pages"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {isAdmin && (
        <>
          <Toolbar className="border-t">
            <span className="text-[12px] font-semibold uppercase tracking-wide text-ink-4">Archive or delete</span>
          </Toolbar>
          <div className="px-4 py-3">
            <p className="text-[13px] text-ink-3">
              Archiving keeps the team and its history but stops its grants reaching anyone. Deleting is
              permanent and only possible once it has no members.
            </p>
            {(archive.error || remove.error) && (
              <InlineNotice tone="danger" className="mt-3">
                {archive.error ?? remove.error}
              </InlineNotice>
            )}
            <div className="mt-3 flex flex-wrap gap-2">
              <Btn
                icon={archived ? ArchiveRestore : Archive}
                loading={archive.pending}
                onClick={async () => {
                  if (await archive.run(archived)) onChanged();
                }}
              >
                {archived ? "Restore team" : "Archive team"}
              </Btn>
              <Btn
                variant="danger"
                icon={Trash2}
                loading={remove.pending}
                disabled={team.members.length > 0}
                title={team.members.length > 0 ? "Remove every member before deleting." : undefined}
                onClick={async () => {
                  if ((await remove.run()) !== undefined) onDeleted();
                }}
              >
                Delete
              </Btn>
            </div>
          </div>
        </>
      )}

      <EditTeam
        team={team}
        open={editing}
        onClose={() => setEditing(false)}
        onSaved={(next) => {
          setEditing(false);
          onChanged(next);
        }}
      />
    </>
  );
}

function EditTeam({
  team,
  open,
  onClose,
  onSaved,
}: {
  team: TeamDetailOut;
  open: boolean;
  onClose: () => void;
  onSaved: (slug: string) => void;
}) {
  const [name, setName] = useState(team.name);
  const [slug, setSlug] = useState(team.slug);
  const [description, setDescription] = useState(team.description ?? "");

  const save = useAction(async () =>
    api.patch<TeamDetailOut>(`/teams/${team.slug}`, {
      name: name.trim(),
      slug: slug.trim(),
      description: description.trim() || null,
    }),
  );

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Edit team"
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button
            variant="accent"
            loading={save.pending}
            disabled={!name.trim() || !slug.trim()}
            onClick={async () => {
              const result = await save.run();
              if (result) onSaved(result.slug);
            }}
          >
            Save changes
          </Button>
        </>
      }
    >
      <div className="space-y-4 pb-4">
        {save.error && <InlineNotice tone="danger">{save.error}</InlineNotice>}
        <Field label="Name" required>
          <Input value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Slug" required hint="Changing this changes the team's URL.">
          <Input value={slug} onChange={(e) => setSlug(e.target.value)} />
        </Field>
        <Field label="Description">
          <Textarea value={description} onChange={(e) => setDescription(e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}
