"use client";

import { useState } from "react";
import { LayoutList, Plus, ShieldAlert } from "lucide-react";
import { useSession } from "@/lib/session";
import { PageHead } from "@/components/ui/primitives";
import { Btn, BtnLink, SelectBox } from "@/components/payroll/ui";
import { Empty } from "@/components/ui/feedback";
import { PERIODS, ProjectReport } from "@/components/projects/ProjectReport";
import { mayStartProject, StartProject } from "@/components/projects/StartProject";

/**
 * The projects, as the report: everything on the first tab, then a tab for
 * each project. What somebody sees is narrowed by the backend (the projects
 * they are on, all of their team's if they run it), so there is no permission
 * logic here. The list with health and dates is at `/projects/list`.
 */
export default function ProjectsPage() {
  const session = useSession();
  const [period, setPeriod] = useState("6");
  const [team, setTeam] = useState("");
  const [starting, setStarting] = useState(false);
  const [adding, setAdding] = useState(false);

  if (!session.can("projects")) {
    return (
      <>
        <PageHead eyebrow="Projects" title="Projects" />
        <Empty
          icon={ShieldAlert}
          title="Not your module yet"
          body="Projects has not been granted to a team you are on. An administrator grants it under Team access."
        />
      </>
    );
  }

  return (
    <>
      <PageHead
        eyebrow="Projects"
        title="Projects"
        actions={
          <>
            {session.teams.length > 1 && (
              <SelectBox
                className="w-36 max-md:hidden"
                aria-label="Team"
                value={team}
                onChange={(event) => setTeam(event.target.value)}
              >
                <option value="">Every team</option>
                {session.teams.map((entry) => (
                  <option key={entry.team.id} value={entry.team.slug}>
                    {entry.team.name}
                  </option>
                ))}
              </SelectBox>
            )}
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
            <BtnLink href="/projects/list" icon={LayoutList} className="max-sm:hidden!">
              List
            </BtnLink>
            {mayStartProject(session) && (
              <Btn className="max-md:hidden!" onClick={() => setStarting(true)}>
                Start a project
              </Btn>
            )}
            {/* On a phone each project has its own "+ Add work". */}
            <Btn
              variant="accent"
              icon={Plus}
              className="max-sm:hidden!"
              onClick={() => setAdding(true)}
            >
              Add work
            </Btn>
          </>
        }
      />
      <ProjectReport period={period} team={team} adding={adding} onAdding={setAdding} />
      <StartProject open={starting} onClose={() => setStarting(false)} />
    </>
  );
}
