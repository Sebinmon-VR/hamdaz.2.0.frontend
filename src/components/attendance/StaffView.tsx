"use client";

import { useState } from "react";
import clsx from "clsx";
import useSWR from "swr";
import { CalendarClock, Plus, Trash2 } from "lucide-react";
import { api, withQuery } from "@/lib/api";
import { date as fmtDate } from "@/lib/format";
import { useAction } from "@/lib/hooks";
import {
  DAY_PRESETS,
  WEEKDAYS,
  isOvernight,
  roleText,
  type Member,
  type PersonRef,
  type Phone,
  type Schedule,
  type ScheduleInput,
  type Site,
} from "@/lib/attendance";
import { Badge } from "@/components/ui/primitives";
import { PanelSkeleton } from "@/components/ui/feedback";
import { Drawer, DrawerSection } from "@/components/payroll/Drawer";
import {
  Btn,
  Labeled,
  Note,
  SearchBox,
  SelectBox,
  TD,
  TextBox,
  TH,
  Toolbar,
} from "@/components/payroll/ui";

/** One line of the people table: a member's schedule, or a member with none yet. */
interface Line {
  key: string;
  person: PersonRef;
  member: Member | null;
  schedule: Schedule | null;
}

type Show = "all" | "unset";

/**
 * Every member of one team, with where and when each works.
 *
 * Member-first rather than schedule-first: a manager setting a team up wants
 * to see who is still missing a workplace and hours, not only who has one.
 * Someone with two schedules (two workplaces on different days) has two lines.
 * A schedule for someone since taken off the team stays listed, so it can be
 * switched off or removed.
 */
export function StaffView({ teamId, onWorkplaces }: { teamId: string; onWorkplaces?: () => void }) {
  const schedules = useSWR<Schedule[]>(withQuery("/attendance/schedules", { team_id: teamId }));
  const sites = useSWR<Site[]>(withQuery("/attendance/sites", { team_id: teamId }));
  const members = useSWR<Member[]>(withQuery("/attendance/members", { team_id: teamId }));
  const [open, setOpen] = useState<{ schedule: Schedule | null; userId: string } | null>(null);
  const [search, setSearch] = useState("");
  const [show, setShow] = useState<Show>("all");
  const activeSites = (sites.data ?? []).filter((s) => s.is_active);

  const lines: Line[] = [];
  const mine = new Map<string, Schedule[]>();
  for (const s of schedules.data ?? []) mine.set(s.person.id, [...(mine.get(s.person.id) ?? []), s]);
  const sorted = [...(members.data ?? [])].sort((a, b) => a.person.name.localeCompare(b.person.name));
  for (const m of sorted) {
    const theirs = mine.get(m.person.id) ?? [];
    if (!theirs.length) lines.push({ key: m.person.id, person: m.person, member: m, schedule: null });
    for (const s of theirs) lines.push({ key: s.id, person: s.person, member: m, schedule: s });
  }
  const memberIds = new Set(sorted.map((m) => m.person.id));
  for (const s of schedules.data ?? []) {
    if (!memberIds.has(s.person.id)) lines.push({ key: s.id, person: s.person, member: null, schedule: s });
  }

  const unset = sorted.filter((m) => m.is_active && !mine.has(m.person.id)).length;
  const q = search.trim().toLowerCase();
  const rows = lines.filter(
    (l) =>
      (show === "all" || !l.schedule) &&
      (!q ||
        l.person.name.toLowerCase().includes(q) ||
        l.person.email.toLowerCase().includes(q) ||
        (l.schedule?.site_name.toLowerCase().includes(q) ?? false)),
  );
  const loading = !schedules.data || !members.data;
  const failed = schedules.error ?? members.error;
  const refresh = () => {
    void schedules.mutate();
    void sites.mutate();
    void members.mutate();
  };

  return (
    <>
      <Toolbar>
        <SearchBox value={search} onChange={setSearch} placeholder="Search person or workplace" />
        <SelectBox
          value={show}
          onChange={(e) => setShow(e.target.value as Show)}
          className="w-44!"
          aria-label="Show"
        >
          <option value="all">Everyone</option>
          <option value="unset">Not on the schedule{unset ? ` (${unset})` : ""}</option>
        </SelectBox>
        <span className="tnum text-[12px] text-ink-4">
          {loading ? "" : `${sorted.length - unset} of ${sorted.length} set up`}
        </span>
        <div className="ml-auto">
          <Btn
            variant="accent"
            icon={Plus}
            disabled={!activeSites.length || !sorted.length}
            onClick={() => setOpen({ schedule: null, userId: "" })}
          >
            Add a schedule
          </Btn>
        </div>
      </Toolbar>
      {sites.data && !activeSites.length && (
        <Note tone="warn">
          Add a workplace first: a schedule is at one.{" "}
          {onWorkplaces && (
            <button type="button" onClick={onWorkplaces} className="font-medium text-accent-text underline">
              Add a workplace
            </button>
          )}
        </Note>
      )}
      {failed ? (
        <Note tone="danger">{failed.message}</Note>
      ) : loading ? (
        <PanelSkeleton lines={6} className="p-4" />
      ) : sorted.length === 0 && lines.length === 0 ? (
        <p className="px-4 py-12 text-center text-[13px] text-ink-3">
          Nobody is in this team yet. Add members to the team first.
        </p>
      ) : rows.length === 0 ? (
        <p className="px-4 py-12 text-center text-[13px] text-ink-3">
          {q ? "Nobody matches." : "Everyone is on the schedule."}
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[980px] text-[13px]">
            <thead>
              <tr>
                <th className={TH}>Person</th>
                <th className={TH}>Role</th>
                <th className={TH}>Workplace</th>
                <th className={TH}>Days</th>
                <th className={TH}>Hours</th>
                <th className={TH}>On time within</th>
                <th className={TH}>Teams link</th>
                <th className={TH}>Dates</th>
                <th className={clsx(TH, "text-right")}>Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((l) => (
                <PersonLine
                  key={l.key}
                  line={l}
                  canSet={activeSites.length > 0}
                  onOpen={() => setOpen({ schedule: l.schedule, userId: l.person.id })}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}
      {open && (
        <ScheduleDrawer
          key={open.schedule ? open.schedule.id : `new-${open.userId}`}
          teamId={teamId}
          schedule={open.schedule}
          presetUserId={open.userId}
          sites={sites.data ?? []}
          members={sorted}
          onClose={() => setOpen(null)}
          onSaved={() => {
            refresh();
            setOpen(null);
          }}
        />
      )}
    </>
  );
}

function PersonLine({ line, canSet, onOpen }: { line: Line; canSet: boolean; onOpen: () => void }) {
  const { person, member, schedule: s } = line;
  const signInOff = member ? !member.is_active : false;
  const who = (
    <td className={TD}>
      <span className="block font-medium text-ink">{person.name}</span>
      <span className="block text-[11.5px] text-ink-4">
        {signInOff ? (
          <span className="text-warn">Sign-in off</span>
        ) : (s?.never_signed_in ?? member?.never_signed_in) ? (
          <span className="text-warn">Never signed in to the ERP</span>
        ) : (
          person.email
        )}
        {!member && <span className="ml-1.5 text-warn">· no longer in the team</span>}
      </span>
    </td>
  );
  const role = <td className={clsx(TD, "text-ink-2")}>{member ? roleText(member.role_keys) : "—"}</td>;

  if (!s) {
    return (
      <tr className={clsx(signInOff && "opacity-60")}>
        {who}
        {role}
        <td className={clsx(TD, "text-ink-4")} colSpan={6}>
          Not on the schedule
        </td>
        <td className={clsx(TD, "text-right")}>
          <Btn icon={CalendarClock} disabled={!canSet || signInOff} onClick={onOpen}>
            Set schedule
          </Btn>
        </td>
      </tr>
    );
  }
  return (
    <tr onClick={onOpen} className={clsx("cursor-pointer hover:bg-panel-2/50", !s.is_active && "opacity-60")}>
      {who}
      {role}
      <td className={clsx(TD, "text-ink-2")}>{s.site_name}</td>
      <td className={clsx(TD, "text-ink-2")}>{s.days_label}</td>
      <td className={clsx(TD, "tnum whitespace-nowrap text-ink-2")}>{s.times_label}</td>
      <td className={clsx(TD, "tnum text-ink-3")}>{s.grace_minutes} min</td>
      <td className={clsx(TD, "text-ink-3")}>
        {s.link_minutes_before ? `${s.link_minutes_before} min before` : "At the start"}
      </td>
      <td className={clsx(TD, "text-[12px] text-ink-3")}>
        {s.valid_from || s.valid_to
          ? `${s.valid_from ? fmtDate(s.valid_from) : "…"} – ${s.valid_to ? fmtDate(s.valid_to) : "…"}`
          : "Ongoing"}
      </td>
      <td className={clsx(TD, "text-right")}>
        <Badge tone={s.is_active ? "positive" : "neutral"}>{s.is_active ? "On" : "Off"}</Badge>
      </td>
    </tr>
  );
}

/**
 * The phones this person's check-in link opens on without signing in. Forget
 * one (lost, shared, handed back) and its next link asks for the Microsoft
 * sign-in again.
 */
function PhonesSection({ teamId, personId }: { teamId: string; personId: string }) {
  const phones = useSWR<Phone[]>(withQuery("/attendance/phones", { team_id: teamId }));
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const mine = (phones.data ?? []).filter((p) => p.person.id === personId);

  async function forget(phone: Phone) {
    if (!window.confirm(`Forget ${phone.label}? Its next check-in link asks them to sign in again.`)) return;
    setBusy(phone.id);
    setError(null);
    try {
      await api.del(withQuery(`/attendance/phones/${phone.id}`, { team_id: teamId }));
      await phones.mutate();
    } catch (e) {
      setError(e instanceof Error ? e.message : "That didn't go through.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <DrawerSection title="Remembered phones" hint="open the link without signing in">
      {error && (
        <div className="mb-2">
          <Note tone="danger">{error}</Note>
        </div>
      )}
      {phones.error ? (
        <p className="text-[12px] text-ink-3">Couldn&rsquo;t load the phones.</p>
      ) : !phones.data ? (
        <p className="text-[12px] text-ink-4">Loading…</p>
      ) : mine.length === 0 ? (
        <p className="text-[12px] text-ink-3">
          None yet. Their phone is remembered the first time they sign in on the check-in page.
        </p>
      ) : (
        <ul className="divide-y divide-line rounded-md border border-line">
          {mine.map((p) => (
            <li key={p.id} className="flex items-center gap-3 px-3 py-2 text-[13px]">
              <div className="min-w-0 flex-1">
                <span className="block font-medium text-ink">{p.label}</span>
                <span className="block text-[11.5px] text-ink-4">
                  Last used {fmtDate(p.last_used_at)} · until {fmtDate(p.expires_at)} unless used again
                </span>
              </div>
              <Btn variant="danger" loading={busy === p.id} onClick={() => void forget(p)}>
                Forget
              </Btn>
            </li>
          ))}
        </ul>
      )}
    </DrawerSection>
  );
}

function ScheduleDrawer({
  teamId,
  schedule,
  presetUserId,
  sites,
  members,
  onClose,
  onSaved,
}: {
  teamId: string;
  schedule: Schedule | null;
  presetUserId: string;
  sites: Site[];
  members: Member[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const firstSite = sites.find((s) => s.is_active);
  const [userId, setUserId] = useState(schedule?.person.id ?? presetUserId);
  const [form, setForm] = useState<ScheduleInput>({
    site_id: schedule?.site_id ?? firstSite?.id ?? "",
    weekdays: schedule?.weekdays ?? [0, 1, 2, 3, 4],
    starts_at: schedule?.starts_at ?? "09:00",
    ends_at: schedule?.ends_at ?? "18:00",
    grace_minutes: schedule?.grace_minutes ?? 10,
    link_minutes_before: schedule?.link_minutes_before ?? 0,
    valid_from: schedule?.valid_from ?? null,
    valid_to: schedule?.valid_to ?? null,
    note: schedule?.note ?? null,
    is_active: schedule?.is_active ?? true,
  });
  const set = <K extends keyof ScheduleInput>(key: K, value: ScheduleInput[K]) =>
    setForm((f) => ({ ...f, [key]: value }));
  const toggleDay = (d: number) =>
    set("weekdays", form.weekdays.includes(d) ? form.weekdays.filter((x) => x !== d) : [...form.weekdays, d]);

  const save = useAction(() =>
    schedule
      ? api.patch<Schedule>(`/attendance/schedules/${schedule.id}`, form)
      : api.post<Schedule>("/attendance/schedules", { ...form, team_id: teamId, user_id: userId }),
  );
  const remove = useAction(async () => {
    await api.del(`/attendance/schedules/${schedule?.id}`);
    return true;
  });
  const person = members.find((m) => m.person.id === userId);
  const sameTimes = form.starts_at === form.ends_at;
  const overnight = !sameTimes && isOvernight(form.starts_at, form.ends_at);
  const badDates = Boolean(form.valid_from && form.valid_to && form.valid_to < form.valid_from);
  const ready =
    (schedule || userId) && form.site_id && form.weekdays.length > 0 && form.starts_at &&
    form.ends_at && !sameTimes && !badDates;
  const site = sites.find((s) => s.id === form.site_id);

  return (
    <Drawer
      open
      onClose={onClose}
      title={schedule ? schedule.person.name : person ? person.person.name : "Add a schedule"}
      subtitle={
        schedule
          ? schedule.person.email
          : "Where and when they work. They get the check-in link in Teams at the start time."
      }
      footer={
        <>
          <Btn
            variant="accent"
            loading={save.pending}
            disabled={!ready}
            onClick={async () => {
              if (await save.run()) onSaved();
            }}
          >
            {schedule ? "Save" : "Add"}
          </Btn>
          <Btn onClick={onClose}>Cancel</Btn>
          {schedule && (
            <Btn
              variant="danger"
              icon={Trash2}
              className="ml-auto"
              loading={remove.pending}
              onClick={async () => {
                if (!window.confirm(`Take ${schedule.person.name} off this schedule? Their marks so far stay in the report.`)) return;
                if (await remove.run()) onSaved();
              }}
            >
              Remove
            </Btn>
          )}
        </>
      }
    >
      {(save.error || remove.error) && (
        <div className="mb-4">
          <Note tone="danger">{save.error ?? remove.error}</Note>
        </div>
      )}
      <DrawerSection title="Who and where">
        <div className="grid gap-3 sm:grid-cols-2">
          <Labeled label="Person" required>
            {schedule ? (
              <TextBox value={schedule.person.name} disabled />
            ) : (
              <SelectBox value={userId} onChange={(e) => setUserId(e.target.value)}>
                <option value="">Pick someone in the team…</option>
                {members.map((m) => (
                  <option key={m.person.id} value={m.person.id} disabled={!m.is_active}>
                    {m.person.name}
                    {m.schedules ? ` (${m.schedules} already)` : ""}
                  </option>
                ))}
              </SelectBox>
            )}
          </Labeled>
          <Labeled label="Workplace" required hint={site ? `${site.office_label} clock and holidays` : undefined}>
            <SelectBox value={form.site_id} onChange={(e) => set("site_id", e.target.value)}>
              {[
                { label: "Company offices", list: sites.filter((s) => s.is_global) },
                { label: "This team's", list: sites.filter((s) => !s.is_global) },
              ]
                .filter((g) => g.list.length)
                .map((g) => (
                  <optgroup key={g.label} label={g.label}>
                    {g.list.map((s) => (
                      <option key={s.id} value={s.id} disabled={!s.is_active && s.id !== form.site_id}>
                        {s.name}
                        {!s.is_active ? (s.latitude === null ? " (location not set)" : " (off)") : ""}
                      </option>
                    ))}
                  </optgroup>
                ))}
            </SelectBox>
          </Labeled>
        </div>
        {person?.never_signed_in && (
          <p className="mt-2 text-[12px] text-warn">
            {person.person.name} has never signed in to the ERP. The link asks them to sign in with
            their Microsoft account the first time.
          </p>
        )}
        {!schedule && (
          <p className="mt-2 text-[12px] text-ink-4">
            Only the team&rsquo;s members are listed. Someone missing has to be added to the team first.
          </p>
        )}
      </DrawerSection>

      <DrawerSection title="When">
        <div className="mb-3">
          <span className="mb-1 block text-[12px] font-medium text-ink-2">
            Days<span className="text-danger"> *</span>
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            {WEEKDAYS.map((label, d) => {
              const on = form.weekdays.includes(d);
              return (
                <button
                  key={label}
                  type="button"
                  onClick={() => toggleDay(d)}
                  aria-pressed={on}
                  className={clsx(
                    "h-8 w-11 rounded-md border text-[12.5px] font-medium transition",
                    on ? "border-accent! bg-accent-soft text-accent-text" : "text-ink-3 hover:text-ink",
                  )}
                >
                  {label}
                </button>
              );
            })}
            <span className="mx-1 h-5 w-px bg-line" />
            {DAY_PRESETS.map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => set("weekdays", p.days)}
                className="h-8 rounded-md px-2 text-[12px] text-ink-3 hover:bg-panel-2 hover:text-ink"
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Labeled label="Starts" required hint="The workplace's own clock (UAE or India).">
            <TextBox type="time" value={form.starts_at} onChange={(e) => set("starts_at", e.target.value)} />
          </Labeled>
          <Labeled label="Ends" required hint={overnight ? "Before the start: ends the next morning." : undefined}>
            <TextBox type="time" value={form.ends_at} onChange={(e) => set("ends_at", e.target.value)} />
          </Labeled>
          <Labeled label="On time within (minutes)" hint="A check-in this long after the start still counts as on time.">
            <TextBox
              type="number"
              min={0}
              max={240}
              value={form.grace_minutes}
              onChange={(e) => set("grace_minutes", Math.min(240, Math.max(0, Number(e.target.value) || 0)))}
            />
          </Labeled>
          <Labeled label="Send the Teams link (minutes before the start)" hint="0 sends it at the start time.">
            <TextBox
              type="number"
              min={0}
              max={120}
              value={form.link_minutes_before}
              onChange={(e) => set("link_minutes_before", Math.min(120, Math.max(0, Number(e.target.value) || 0)))}
            />
          </Labeled>
        </div>
        {sameTimes && <p className="mt-2 text-[12px] text-danger">The start and end can&rsquo;t be the same time.</p>}
        {overnight && (
          <p className="mt-2 text-[12px] text-ink-3">
            Night shift: the day counts as the day it starts, and the check-out is the next morning.
          </p>
        )}
      </DrawerSection>

      <DrawerSection title="For how long" hint="leave both empty for ongoing">
        <div className="grid gap-3 sm:grid-cols-2">
          <Labeled label="From">
            <TextBox type="date" value={form.valid_from ?? ""} onChange={(e) => set("valid_from", e.target.value || null)} />
          </Labeled>
          <Labeled label="Until">
            <TextBox type="date" value={form.valid_to ?? ""} onChange={(e) => set("valid_to", e.target.value || null)} />
          </Labeled>
        </div>
        {badDates && <p className="mt-2 text-[12px] text-danger">&lsquo;Until&rsquo; has to be on or after &lsquo;From&rsquo;.</p>}
      </DrawerSection>

      {(schedule?.person.id ?? userId) && (
        <PhonesSection teamId={teamId} personId={schedule?.person.id ?? userId} />
      )}

      <DrawerSection title="Other">
        <Labeled label="Note" hint="For managers; staff don't see it.">
          <TextBox value={form.note ?? ""} maxLength={300} onChange={(e) => set("note", e.target.value || null)} />
        </Labeled>
        <label className="mt-3 flex items-center gap-2 text-[13px] text-ink-2">
          <input type="checkbox" checked={form.is_active} onChange={(e) => set("is_active", e.target.checked)} />
          On (off: no Teams link, and the days don&rsquo;t count)
        </label>
      </DrawerSection>
    </Drawer>
  );
}
