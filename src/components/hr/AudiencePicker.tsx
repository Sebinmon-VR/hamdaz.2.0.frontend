"use client";

import clsx from "clsx";
import { useState } from "react";
import { Check, X } from "lucide-react";
import type { AudienceOptions } from "@/lib/hrCalendar";
import { PanelSkeleton } from "@/components/ui/feedback";
import { Note, TextBox } from "@/components/payroll/ui";

/**
 * Active teams to tick and people to add by name. The lists come from the
 * server already filtered: archived teams and people who have left are not in
 * them, so they cannot be picked.
 */
export function AudiencePicker({
  options,
  error,
  teamIds,
  userIds,
  onTeams,
  onPeople,
}: {
  options: Pick<AudienceOptions, "teams" | "people"> | undefined;
  error?: string;
  teamIds: string[];
  userIds: string[];
  onTeams: (ids: string[]) => void;
  onPeople: (ids: string[]) => void;
}) {
  const [search, setSearch] = useState("");
  if (error) return <Note tone="danger">{error}</Note>;
  if (!options) return <PanelSkeleton lines={4} />;

  const byId = new Map(options.people.map((p) => [p.id, p]));
  const q = search.trim().toLowerCase();
  const matches = q
    ? options.people
        .filter((p) => !userIds.includes(p.id))
        .filter((p) => p.name.toLowerCase().includes(q) || p.email.toLowerCase().includes(q))
        .slice(0, 8)
    : [];
  const toggleTeam = (id: string) =>
    onTeams(teamIds.includes(id) ? teamIds.filter((t) => t !== id) : [...teamIds, id]);

  return (
    <div className="space-y-3">
      <div>
        <p className="mb-1 text-[12px] font-medium text-ink-2">
          Teams <span className="font-normal text-ink-4">· active teams only</span>
        </p>
        {options.teams.length === 0 ? (
          <p className="text-[12px] text-ink-4">No active teams.</p>
        ) : (
          <ul className="max-h-48 divide-y divide-line overflow-y-auto rounded-md border border-line">
            {options.teams.map((t) => {
              const on = teamIds.includes(t.id);
              return (
                <li key={t.id}>
                  <button
                    type="button"
                    aria-pressed={on}
                    onClick={() => toggleTeam(t.id)}
                    className="flex w-full items-center gap-2.5 px-2.5 py-1.5 text-left text-[13px] hover:bg-panel-2"
                  >
                    <span
                      className={clsx(
                        "grid size-4 shrink-0 place-items-center rounded-[4px] border",
                        on ? "border-accent bg-accent text-accent-ink" : "border-line-strong",
                      )}
                    >
                      {on && <Check className="size-3" strokeWidth={3} />}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-ink">{t.name}</span>
                    <span className="tnum shrink-0 text-[11.5px] text-ink-4">
                      {t.members} {t.members === 1 ? "person" : "people"}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div>
        <p className="mb-1 text-[12px] font-medium text-ink-2">
          People <span className="font-normal text-ink-4">· besides the teams</span>
        </p>
        {userIds.length > 0 && (
          <div className="mb-1.5 flex flex-wrap gap-1">
            {userIds.map((id) => (
              <span
                key={id}
                className="inline-flex items-center gap-1 rounded-md border border-line bg-panel-2 py-0.5 pl-2 pr-1 text-[12px] text-ink-2"
              >
                {byId.get(id)?.name ?? "Left / switched off"}
                <button
                  type="button"
                  aria-label="Remove"
                  onClick={() => onPeople(userIds.filter((u) => u !== id))}
                  className="grid size-4 place-items-center text-ink-4 hover:text-ink"
                >
                  <X className="size-3" />
                </button>
              </span>
            ))}
          </div>
        )}
        <TextBox
          value={search}
          onChange={(ev) => setSearch(ev.target.value)}
          placeholder="Add a person by name or email"
        />
        {q && (
          <ul className="mt-1 max-h-48 divide-y divide-line overflow-y-auto rounded-md border border-line">
            {matches.length === 0 ? (
              <li className="px-2.5 py-1.5 text-[12px] text-ink-4">Nobody matches.</li>
            ) : (
              matches.map((p) => (
                <li key={p.id}>
                  <button
                    type="button"
                    onClick={() => {
                      onPeople([...userIds, p.id]);
                      setSearch("");
                    }}
                    className="flex w-full items-baseline gap-2 px-2.5 py-1.5 text-left hover:bg-panel-2"
                  >
                    <span className="truncate text-[13px] text-ink">{p.name}</span>
                    <span className="truncate text-[11.5px] text-ink-4">{p.email}</span>
                  </button>
                </li>
              ))
            )}
          </ul>
        )}
      </div>
    </div>
  );
}
