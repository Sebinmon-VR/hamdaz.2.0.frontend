"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import useSWR from "swr";
import { ExternalLink, Users } from "lucide-react";
import { CHECK_IN_URL } from "@/lib/attendance";
import { useSession } from "@/lib/session";
import type { TeamOut } from "@/lib/types";
import { PageHead } from "@/components/ui/primitives";
import { ErrorState, PanelSkeleton } from "@/components/ui/feedback";
import { BtnLink, Surface, UnderlineTabs } from "@/components/payroll/ui";
import { StaffView } from "@/components/attendance/StaffView";
import { SitesView } from "@/components/attendance/SitesView";
import { TodayView } from "@/components/attendance/TodayView";
import { ReportView } from "@/components/attendance/ReportView";

type Tab = "people" | "sites" | "today" | "report";

/**
 * One team's attendance, from the team's own page.
 *
 * Where a manager sets the team up: each member's workplace, days and hours
 * (People), the workplaces themselves with their pin and radius (Workplaces),
 * then who came in (Today) and the stretch (Report). The same views as
 * /attendance, pinned to this team.
 *
 * For the team's manager (the team_manager role) or an administrator, which
 * is what the API allows; a team lead alone is not a manager here.
 */
export default function TeamAttendancePage() {
  const params = useParams<{ slug: string }>();
  const slug = params.slug;
  const session = useSession();
  const team = useSWR<TeamOut>(slug ? `/teams/${slug}` : null, { revalidateOnFocus: false });
  const [tab, setTab] = useState<Tab>("people");

  const heldHere = session.teams.find((t) => t.team.slug === slug)?.role_keys ?? [];
  const manages = session.roles.is_admin || heldHere.includes("team_manager");

  return (
    <div className="space-y-4">
      <PageHead
        eyebrow={<Link href={`/teams/${slug}`}>{team.data?.name ?? slug}</Link>}
        title="Attendance"
        actions={
          <>
            <BtnLink href={`/teams/${slug}`} icon={Users}>
              Team
            </BtnLink>
            <BtnLink href={CHECK_IN_URL} target="_blank" rel="noreferrer" icon={ExternalLink}>
              Check-in page
            </BtnLink>
          </>
        }
      />
      {team.error ? (
        <ErrorState error={team.error} onRetry={() => team.mutate()} />
      ) : !team.data ? (
        <Surface>
          <PanelSkeleton lines={6} className="p-4" />
        </Surface>
      ) : !manages ? (
        <Surface>
          <p className="px-4 py-12 text-center text-[13px] text-ink-3">
            This team&rsquo;s attendance is set up by its manager or an administrator. Your own
            check-in is on the{" "}
            <a href={CHECK_IN_URL} className="text-accent-text underline">
              check-in page
            </a>
            .
          </p>
        </Surface>
      ) : (
        <Surface>
          <UnderlineTabs
            value={tab}
            onChange={setTab}
            options={[
              { value: "people", label: "People" },
              { value: "sites", label: "Workplaces" },
              { value: "today", label: "Today" },
              { value: "report", label: "Report" },
            ]}
          />
          {tab === "people" && <StaffView teamId={team.data.id} onWorkplaces={() => setTab("sites")} />}
          {tab === "sites" && <SitesView teamId={team.data.id} />}
          {tab === "today" && <TodayView teamId={team.data.id} />}
          {tab === "report" && <ReportView teamId={team.data.id} />}
        </Surface>
      )}
    </div>
  );
}
