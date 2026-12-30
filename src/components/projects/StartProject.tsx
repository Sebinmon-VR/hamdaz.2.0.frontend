"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import useSWR from "swr";
import { api } from "@/lib/api";
import { useAction } from "@/lib/hooks";
import { type Session, useSession } from "@/lib/session";
import type { ProjectIn, ProjectOut, TeamOut } from "@/lib/types";
import { Button, Field, Input, Select, Textarea } from "@/components/ui/controls";
import { InlineNotice, Modal } from "@/components/ui/feedback";
import { PROJECT_STATUS_LABELS } from "@/components/projects/ProjectBits";

/**
 * Whoever runs a team may start a project. A member may not: a project commits
 * other people's time. Asked of the session rather than of the API because
 * there is nothing to ask until a team is chosen.
 */
export function mayStartProject(session: Session): boolean {
  return (
    session.roles.is_admin ||
    session.roles.is_super_admin ||
    session.teams.some(
      (entry) =>
        entry.role_keys.includes("team_lead") || entry.role_keys.includes("team_manager"),
    )
  );
}

/**
 * Only somebody running a team may start a project, and the team list here is
 * narrowed to the ones they run for exactly that reason — offering the rest
 * would be offering a 403. A super admin gets every team, which is what makes
 * the module testable against a real team without first joining it.
 */
export function StartProject({ open, onClose }: { open: boolean; onClose: () => void }) {
  const session = useSession();
  const router = useRouter();
  const everyTeam = useSWR<TeamOut[]>(
    open && session.roles.is_super_admin ? "/teams" : null,
    { revalidateOnFocus: false },
  );

  const teams = session.roles.is_super_admin
    ? (everyTeam.data ?? []).filter((team) => !team.archived_at)
    : session.teams
        .filter(
          (entry) =>
            session.roles.is_admin ||
            entry.role_keys.includes("team_lead") ||
            entry.role_keys.includes("team_manager"),
        )
        .map((entry) => entry.team);

  const [teamId, setTeamId] = useState("");
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [objective, setObjective] = useState("");
  const [status, setStatus] = useState("planned");
  const [startOn, setStartOn] = useState("");
  const [targetEnd, setTargetEnd] = useState("");

  const chosen = teamId || teams[0]?.id || "";

  const create = useAction(async () => {
    const body: ProjectIn = {
      team_id: chosen,
      name: name.trim(),
      code: code.trim() || null,
      objective: objective.trim() || null,
      status: status as ProjectIn["status"],
      start_on: startOn || null,
      target_end_on: targetEnd || null,
    };
    return api.post<ProjectOut>("/projects", body);
  });

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Start a project"
      description="A project is a named piece of work a team owns. You are put on it as its lead unless somebody else is named later."
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button
            variant="accent"
            loading={create.pending}
            disabled={!chosen || !name.trim()}
            onClick={async () => {
              const made = await create.run();
              if (made) {
                onClose();
                router.push(`/projects/${made.id}`);
              }
            }}
          >
            Start it
          </Button>
        </>
      }
    >
      <div className="space-y-4 pb-4">
        {create.error && <InlineNotice tone="danger">{create.error}</InlineNotice>}
        {teams.length === 0 ? (
          <InlineNotice tone="info">
            You do not run a team, so there is nowhere to start one. Creating a project
            commits other people&rsquo;s time, which is why it sits with whoever runs the
            team rather than with anybody on it.
          </InlineNotice>
        ) : (
          <>
            <Field label="Team" required>
              <Select value={chosen} onChange={(event) => setTeamId(event.target.value)}>
                {teams.map((team) => (
                  <option key={team.id} value={team.id}>
                    {team.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Name" required>
              <Input
                value={name}
                placeholder="Warehouse automation phase 2"
                onChange={(event) => setName(event.target.value)}
              />
            </Field>
            <Field
              label="Code"
              hint="How people refer to it in a meeting. Unique within the team, not across the company."
            >
              <Input
                value={code}
                placeholder="WH-2"
                maxLength={32}
                onChange={(event) => setCode(event.target.value)}
              />
            </Field>
            <Field label="About" hint="One short line. It stands beside the name in the report.">
              <Textarea
                value={objective}
                onChange={(event) => setObjective(event.target.value)}
                maxLength={4000}
              />
            </Field>
            <div className="grid grid-cols-3 gap-3">
              <Field label="Status">
                <Select value={status} onChange={(event) => setStatus(event.target.value)}>
                  {Object.entries(PROJECT_STATUS_LABELS)
                    .filter(([key]) => key !== "cancelled")
                    .map(([key, label]) => (
                      <option key={key} value={key}>
                        {label}
                      </option>
                    ))}
                </Select>
              </Field>
              <Field label="Starts">
                <Input
                  type="date"
                  value={startOn}
                  onChange={(event) => setStartOn(event.target.value)}
                />
              </Field>
              <Field label="Target end">
                <Input
                  type="date"
                  value={targetEnd}
                  onChange={(event) => setTargetEnd(event.target.value)}
                />
              </Field>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
