"use client";

import { use, useState } from "react";
import useSWR from "swr";
import { GaugeCircle, Users } from "lucide-react";
import type { TeamOut } from "@/lib/types";
import { PageHead } from "@/components/ui/primitives";
import { BtnLink, SelectBox } from "@/components/payroll/ui";
import { PERIODS, ProjectReport } from "@/components/projects/ProjectReport";

/** One team's projects: the same report as `/projects`, for this team only. */
export default function TeamProjectsPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params);
  const [period, setPeriod] = useState("6");
  const team = useSWR<TeamOut>(`/teams/${slug}`, { revalidateOnFocus: false });

  return (
    <>
      <PageHead
        eyebrow={team.data?.name ?? slug}
        title={team.data ? `${team.data.name} projects` : "Projects"}
        actions={
          <>
            <SelectBox
              className="w-36"
              aria-label="Period"
              value={period}
              onChange={(event) => setPeriod(event.target.value)}
            >
              {PERIODS.map((entry) => (
                <option key={entry.value} value={entry.value}>
                  {entry.label}
                </option>
              ))}
            </SelectBox>
            <BtnLink href={`/teams/${slug}`} icon={Users} className="max-sm:hidden!">
              Team
            </BtnLink>
            <BtnLink
              href={`/teams/${slug}/dashboard`}
              icon={GaugeCircle}
              className="max-sm:hidden!"
            >
              Dashboard
            </BtnLink>
          </>
        }
      />
      <ProjectReport period={period} team={slug} />
    </>
  );
}
