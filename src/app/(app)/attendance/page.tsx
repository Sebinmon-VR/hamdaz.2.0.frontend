"use client";

import { useEffect, useState } from "react";
import useSWR from "swr";
import { ExternalLink } from "lucide-react";
import type { AttendanceTeams } from "@/lib/attendance";
import { CHECK_IN_URL } from "@/lib/attendance";
import { PageHead } from "@/components/ui/primitives";
import { PanelSkeleton } from "@/components/ui/feedback";
import { BtnLink, Note, SelectBox, Surface, UnderlineTabs } from "@/components/payroll/ui";
import { TodayView } from "@/components/attendance/TodayView";
import { ReportView } from "@/components/attendance/ReportView";
import { StaffView } from "@/components/attendance/StaffView";
import { SitesView } from "@/components/attendance/SitesView";

type Tab = "today" | "report" | "staff" | "sites";
const ALL = "";

/**
 * Attendance for a team's manager or a super user.
 *
 * Workplaces are a pin and a radius; staff are put on the schedule at one,
 * on some weekdays, between two times. At the start time IT Support sends
 * each of them the check-in link in Teams, and the page they open reads the
 * phone's location at the tap. Today and Report are what came of it.
 *
 * Not a module grant: who manages a team is its team manager role, and super
 * users manage every team. The API decides; this page asks it.
 */
export default function AttendancePage() {
  const teams = useSWR<AttendanceTeams>("/attendance/teams");
  const [tab, setTab] = useState<Tab>("today");
  const [team, setTeam] = useState<string>(ALL);
  const list = teams.data?.teams ?? [];

  // One team managed: it is the team. Several: everyone's, until one is picked.
  useEffect(() => {
    if (list.length === 1 && team !== list[0].id) setTeam(list[0].id);
  }, [list, team]);

  // Staff and workplaces belong to one team, so those tabs need one picked.
  const needsTeam = tab === "staff" || tab === "sites";
  const teamId = team || (needsTeam ? list[0]?.id ?? "" : "");

  return (
    <div className="space-y-4">
      <PageHead
        eyebrow="People"
        title="Attendance"
        actions={
          <BtnLink href={CHECK_IN_URL} target="_blank" rel="noreferrer" icon={ExternalLink}>
            Check-in page
          </BtnLink>
        }
      />
      <Surface>
        {teams.error ? (
          <Note tone="danger">{teams.error.message}</Note>
        ) : !teams.data ? (
          <PanelSkeleton lines={5} className="p-4" />
        ) : list.length === 0 ? (
          <p className="px-4 py-12 text-center text-[13px] text-ink-3">
            Attendance is set up by a team&rsquo;s manager or a super user, and you don&rsquo;t
            manage a team. Your own check-in is on the{" "}
            <a href={CHECK_IN_URL} className="text-accent-text underline">
              check-in page
            </a>
            .
          </p>
        ) : (
          <>
            <UnderlineTabs
              value={tab}
              onChange={setTab}
              options={[
                { value: "today", label: "Today" },
                { value: "report", label: "Report" },
                { value: "staff", label: "People" },
                { value: "sites", label: "Workplaces" },
              ]}
              right={
                list.length > 1 ? (
                  <SelectBox
                    value={needsTeam ? teamId : team}
                    onChange={(e) => setTeam(e.target.value)}
                    className="w-52!"
                    aria-label="Team"
                  >
                    {!needsTeam && <option value={ALL}>All my teams</option>}
                    {list.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </SelectBox>
                ) : (
                  <span className="text-[12px] text-ink-3">{list[0].name}</span>
                )
              }
            />
            {tab === "today" && <TodayView teamId={team || null} />}
            {tab === "report" && <ReportView teamId={team || null} />}
            {tab === "staff" && teamId && (
              <StaffView teamId={teamId} onWorkplaces={() => setTab("sites")} />
            )}
            {tab === "sites" && teamId && (
              <SitesView teamId={teamId} teamName={list.find((t) => t.id === teamId)?.name} />
            )}
          </>
        )}
      </Surface>
    </div>
  );
}
