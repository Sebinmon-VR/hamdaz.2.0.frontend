"use client";

import { useState } from "react";
import clsx from "clsx";
import useSWR from "swr";
import { CalendarClock, Copy, MessageCircle, Plus, RotateCcw, Trash2, UserPlus } from "lucide-react";
import { api, withQuery } from "@/lib/api";
import { date as fmtDate } from "@/lib/format";
import { useAction } from "@/lib/hooks";
import {
  DAY_PRESETS,
  WEEKDAYS,
  isOvernight,
  roleText,
  type AttPerson,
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

/** One line of the people table: a member's schedule, or a member with none
 *  yet; or the same for someone without an account (``outsider``). */
interface Line {
  key: string;
  person: PersonRef;
  member: Member | null;
  outsider: AttPerson | null;
  /** Their WhatsApp number and personal link, when they have a row for it. */
  contact: AttPerson | null;
  schedule: Schedule | null;
}

/** Who a schedule is for: a team member (user) or someone without an account. */
interface WhoRef {
  kind: "user" | "person";
  id: string;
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
  const people = useSWR<AttPerson[]>(withQuery("/attendance/people", { team_id: teamId }));
  const [open, setOpen] = useState<{ schedule: Schedule | null; who: WhoRef | null } | null>(null);
  const [adding, setAdding] = useState(false);
  const [search, setSearch] = useState("");
  const [show, setShow] = useState<Show>("all");
  const activeSites = (sites.data ?? []).filter((s) => s.is_active);

  const lines: Line[] = [];
  const mine = new Map<string, Schedule[]>();
  for (const s of schedules.data ?? []) mine.set(s.person.id, [...(mine.get(s.person.id) ?? []), s]);
  const sorted = [...(members.data ?? [])].sort((a, b) => a.person.name.localeCompare(b.person.name));
  // Members' WhatsApp rows by user id; people without an account by their own id.
  const contacts = new Map<string, AttPerson>();
  for (const p of people.data ?? []) contacts.set(p.user_id ?? p.id, p);
  const outsiders = (people.data ?? [])
    .filter((p) => p.kind === "person" && p.is_active)
    .sort((a, b) => a.name.localeCompare(b.name));
  for (const m of sorted) {
    const theirs = mine.get(m.person.id) ?? [];
    const contact = contacts.get(m.person.id) ?? null;
    if (!theirs.length)
      lines.push({ key: m.person.id, person: m.person, member: m, outsider: null, contact, schedule: null });
    for (const s of theirs)
      lines.push({ key: s.id, person: s.person, member: m, outsider: null, contact, schedule: s });
  }
  for (const p of outsiders) {
    const ref: PersonRef = { id: p.id, name: p.name, email: null, kind: "person" };
    const theirs = mine.get(p.id) ?? [];
    if (!theirs.length)
      lines.push({ key: p.id, person: ref, member: null, outsider: p, contact: p, schedule: null });
    for (const s of theirs)
      lines.push({ key: s.id, person: s.person, member: null, outsider: p, contact: p, schedule: s });
  }
  const known = new Set([...sorted.map((m) => m.person.id), ...outsiders.map((p) => p.id)]);
  for (const s of schedules.data ?? []) {
    if (!known.has(s.person.id))
      lines.push({ key: s.id, person: s.person, member: null, outsider: null, contact: null, schedule: s });
  }

  const unset =
    sorted.filter((m) => m.is_active && !mine.has(m.person.id)).length +
    outsiders.filter((p) => !mine.has(p.id)).length;
  const everyone = sorted.length + outsiders.length;
  const q = search.trim().toLowerCase();
  const rows = lines.filter(
    (l) =>
      (show === "all" || !l.schedule) &&
      (!q ||
        l.person.name.toLowerCase().includes(q) ||
        (l.person.email ?? "").toLowerCase().includes(q) ||
        (l.contact?.whatsapp ?? "").includes(q) ||
        (l.schedule?.site_name.toLowerCase().includes(q) ?? false)),
  );
  const loading = !schedules.data || !members.data || !people.data;
  const failed = schedules.error ?? members.error ?? people.error;
  const refresh = () => {
    void schedules.mutate();
    void sites.mutate();
    void members.mutate();
    void people.mutate();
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
          {loading ? "" : `${everyone - unset} of ${everyone} set up`}
        </span>
        <div className="ml-auto flex items-center gap-1.5">
          <Btn icon={UserPlus} onClick={() => setAdding(true)}>
            Add person without an account
          </Btn>
          <Btn
            variant="accent"
            icon={Plus}
            disabled={!activeSites.length || !everyone}
            onClick={() => setOpen({ schedule: null, who: null })}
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
      ) : everyone === 0 && lines.length === 0 ? (
        <p className="px-4 py-12 text-center text-[13px] text-ink-3">
          Nobody is in this team yet. Add members to the team, or add someone without a Microsoft
          account here.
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
                <th className={TH}>Link by</th>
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
                  onOpen={() =>
                    setOpen({
                      schedule: l.schedule,
                      who: { kind: l.outsider ? "person" : "user", id: l.outsider?.id ?? l.person.id },
                    })
                  }
                />
              ))}
            </tbody>
          </table>
        </div>
      )}
      {open && (
        <ScheduleDrawer
          key={open.schedule ? open.schedule.id : `new-${open.who?.id ?? ""}`}
          teamId={teamId}
          schedule={open.schedule}
          presetWho={open.who}
          sites={sites.data ?? []}
          members={sorted}
          outsiders={outsiders}
          contacts={contacts}
          onPeopleChanged={() => void people.mutate()}
          onClose={() => setOpen(null)}
          onSaved={() => {
            refresh();
            setOpen(null);
          }}
        />
      )}
      {adding && (
        <AddPersonDrawer
          teamId={teamId}
          onClose={() => setAdding(false)}
          onAdded={(p) => {
            setAdding(false);
            refresh();
            if (activeSites.length) setOpen({ schedule: null, who: { kind: "person", id: p.id } });
          }}
        />
      )}
    </>
  );
}

/** Someone with no Microsoft account: a name and a WhatsApp number. */
function AddPersonDrawer({
  teamId,
  onClose,
  onAdded,
}: {
  teamId: string;
  onClose: () => void;
  onAdded: (p: AttPerson) => void;
}) {
  const [name, setName] = useState("");
  const [number, setNumber] = useState("");
  const add = useAction(() =>
    api.post<AttPerson>("/attendance/people", { team_id: teamId, name, whatsapp: number || null }),
  );
  return (
    <Drawer
      open
      onClose={onClose}
      title="Add person without an account"
      subtitle="Site staff with no Microsoft account. They check in from a personal link, sent on WhatsApp."
      footer={
        <>
          <Btn
            variant="accent"
            loading={add.pending}
            disabled={name.trim().length < 2}
            onClick={async () => {
              const made = await add.run();
              if (made) onAdded(made);
            }}
          >
            Add, then set their schedule
          </Btn>
          <Btn onClick={onClose}>Cancel</Btn>
        </>
      }
    >
      {add.error && (
        <div className="mb-4">
          <Note tone="danger">{add.error}</Note>
        </div>
      )}
      <DrawerSection title="Who">
        <div className="grid gap-3 sm:grid-cols-2">
          <Labeled label="Name" required>
            <TextBox value={name} maxLength={200} onChange={(e) => setName(e.target.value)} autoFocus />
          </Labeled>
          <Labeled label="WhatsApp number" hint="With the country code, e.g. +971 50 123 4567. A UAE mobile without it is taken as +971.">
            <TextBox value={number} inputMode="tel" onChange={(e) => setNumber(e.target.value)} placeholder="+971 50 123 4567" />
          </Labeled>
        </div>
        <p className="mt-2 text-[12px] text-ink-4">
          They don&rsquo;t appear anywhere else in the ERP: only on this team&rsquo;s attendance.
        </p>
      </DrawerSection>
    </Drawer>
  );
}

/**
 * Their WhatsApp number and personal check-in link. With a number, the
 * check-in link, nudge and check-out link go on WhatsApp instead of Teams;
 * the link needs no sign-in. Marks from another phone than the first to use
 * the link are flagged for the manager.
 */
function WhatsAppSection({
  teamId,
  who,
  contact,
  onChanged,
}: {
  teamId: string;
  who: WhoRef;
  contact: AttPerson | null;
  onChanged: () => void;
}) {
  const [number, setNumber] = useState(contact?.whatsapp ?? "");
  const [copied, setCopied] = useState(false);
  const save = useAction(() =>
    who.kind === "user"
      ? api.put<AttPerson>(withQuery(`/attendance/people/members/${who.id}`, { team_id: teamId }), {
          whatsapp: number || null,
        })
      : api.patch<AttPerson>(`/attendance/people/${who.id}`, { whatsapp: number || null }),
  );
  const reset = useAction(() =>
    api.post<AttPerson>(withQuery(`/attendance/people/${contact?.id}/reset-link`, { team_id: teamId })),
  );
  const remove = useAction(() => api.patch<AttPerson>(`/attendance/people/${who.id}`, { is_active: false }));
  const changed = number.trim() !== (contact?.whatsapp ?? "");

  return (
    <DrawerSection title="WhatsApp and personal link" hint="no Microsoft sign-in needed">
      {(save.error || reset.error || remove.error) && (
        <div className="mb-2">
          <Note tone="danger">{save.error ?? reset.error ?? remove.error}</Note>
        </div>
      )}
      <div className="flex items-end gap-2">
        <div className="min-w-0 flex-1">
          <Labeled label="WhatsApp number" hint="With a number, their links go on WhatsApp instead of Teams.">
            <TextBox value={number} inputMode="tel" placeholder="+971 50 123 4567" onChange={(e) => setNumber(e.target.value)} />
          </Labeled>
        </div>
        <Btn
          icon={MessageCircle}
          loading={save.pending}
          disabled={!changed}
          onClick={async () => {
            const done = await save.run();
            if (done) {
              setNumber(done.whatsapp ?? "");
              onChanged();
            }
          }}
        >
          Save number
        </Btn>
      </div>
      {contact ? (
        <div className="mt-3 rounded-md border border-line px-3 py-2 text-[12.5px]">
          <div className="flex items-center gap-2">
            <span className="min-w-0 flex-1 truncate text-ink-3" title={contact.link_url}>
              {contact.link_url}
            </span>
            <Btn
              icon={Copy}
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(contact.link_url);
                  setCopied(true);
                  window.setTimeout(() => setCopied(false), 1500);
                } catch {
                  /* the link is on screen to copy by hand */
                }
              }}
            >
              {copied ? "Copied" : "Copy link"}
            </Btn>
            <Btn
              icon={RotateCcw}
              loading={reset.pending}
              onClick={async () => {
                if (!window.confirm("Replace the personal link? The old one stops working.")) return;
                if (await reset.run()) onChanged();
              }}
            >
              Reset
            </Btn>
          </div>
          <p className="mt-1 text-[11.5px] text-ink-4">
            {contact.first_phone_at
              ? `First used on a phone ${fmtDate(contact.first_phone_at)}. Marks from any other phone are flagged.`
              : "Not used yet. The first phone to open it is remembered; others are flagged."}
          </p>
        </div>
      ) : (
        <p className="mt-2 text-[12px] text-ink-4">Save a number to give them a personal link.</p>
      )}
      {who.kind === "person" && (
        <div className="mt-3">
          <Btn
            variant="danger"
            icon={Trash2}
            loading={remove.pending}
            onClick={async () => {
              if (!window.confirm("Take them off this team's list? Their schedules stop; their marks stay in the report."))
                return;
              if (await remove.run()) onChanged();
            }}
          >
            Remove from the list
          </Btn>
        </div>
      )}
    </DrawerSection>
  );
}

function PersonLine({ line, canSet, onOpen }: { line: Line; canSet: boolean; onOpen: () => void }) {
  const { person, member, outsider, contact, schedule: s } = line;
  const signInOff = member ? !member.is_active : false;
  const who = (
    <td className={TD}>
      <span className="block font-medium text-ink">{person.name}</span>
      <span className="block text-[11.5px] text-ink-4">
        {outsider ? (
          <span>No Microsoft account{contact?.whatsapp ? ` · ${contact.whatsapp}` : " · no WhatsApp yet"}</span>
        ) : signInOff ? (
          <span className="text-warn">Sign-in off</span>
        ) : (s?.never_signed_in ?? member?.never_signed_in) ? (
          <span className="text-warn">Never signed in to the ERP</span>
        ) : (
          person.email
        )}
        {!member && !outsider && <span className="ml-1.5 text-warn">· no longer in the team</span>}
      </span>
    </td>
  );
  const role = (
    <td className={clsx(TD, "text-ink-2")}>
      {member ? roleText(member.role_keys) : outsider ? "Without an account" : "—"}
    </td>
  );
  const channel = contact?.whatsapp ? "WhatsApp" : member ? "Teams" : "—";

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
        {channel}
        {channel !== "—" && (
          <span className="text-ink-4">
            {s.link_minutes_before ? `, ${s.link_minutes_before} min before` : ", at the start"}
          </span>
        )}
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
  presetWho,
  sites,
  members,
  outsiders,
  contacts,
  onPeopleChanged,
  onClose,
  onSaved,
}: {
  teamId: string;
  schedule: Schedule | null;
  presetWho: WhoRef | null;
  sites: Site[];
  members: Member[];
  outsiders: AttPerson[];
  contacts: Map<string, AttPerson>;
  onPeopleChanged: () => void;
  onClose: () => void;
  onSaved: () => void;
}) {
  const firstSite = sites.find((s) => s.is_active);
  // "user:<id>" or "person:<id>", so one picker lists both kinds.
  const [pick, setPick] = useState(
    schedule
      ? `${schedule.person_id ? "person" : "user"}:${schedule.person.id}`
      : presetWho
        ? `${presetWho.kind}:${presetWho.id}`
        : "",
  );
  const [pickKind, userId] = (pick.split(":") as ["user" | "person", string]) ?? ["user", ""];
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
      : api.post<Schedule>("/attendance/schedules", {
          ...form,
          team_id: teamId,
          ...(pickKind === "person" ? { person_id: userId } : { user_id: userId }),
        }),
  );
  const remove = useAction(async () => {
    await api.del(`/attendance/schedules/${schedule?.id}`);
    return true;
  });
  const person = pickKind === "user" ? members.find((m) => m.person.id === userId) : undefined;
  const outsider = pickKind === "person" ? outsiders.find((p) => p.id === userId) : undefined;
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
      title={schedule ? schedule.person.name : person ? person.person.name : outsider ? outsider.name : "Add a schedule"}
      subtitle={
        schedule
          ? (schedule.person.email ?? "No Microsoft account")
          : "Where and when they work. They get the check-in link at the start time: on WhatsApp if they have a number, otherwise in Teams."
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
              <SelectBox value={pick} onChange={(e) => setPick(e.target.value)}>
                <option value="">Pick someone in the team…</option>
                <optgroup label="Team members">
                  {members.map((m) => (
                    <option key={m.person.id} value={`user:${m.person.id}`} disabled={!m.is_active}>
                      {m.person.name}
                      {m.schedules ? ` (${m.schedules} already)` : ""}
                    </option>
                  ))}
                </optgroup>
                {outsiders.length > 0 && (
                  <optgroup label="Without an account">
                    {outsiders.map((p) => (
                      <option key={p.id} value={`person:${p.id}`}>
                        {p.name}
                        {p.schedules ? ` (${p.schedules} already)` : ""}
                      </option>
                    ))}
                  </optgroup>
                )}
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
            Team members and people without an account are listed. Someone missing: add them to the
            team, or with &ldquo;Add person without an account&rdquo;.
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
          <Labeled label="Send the link (minutes before the start)" hint="0 sends it at the start time.">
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

      {userId && (
        <WhatsAppSection
          key={pick}
          teamId={teamId}
          who={{ kind: pickKind, id: userId }}
          contact={contacts.get(userId) ?? null}
          onChanged={onPeopleChanged}
        />
      )}
      {userId && pickKind === "user" && <PhonesSection teamId={teamId} personId={userId} />}

      <DrawerSection title="Other">
        <Labeled label="Note" hint="For managers; staff don't see it.">
          <TextBox value={form.note ?? ""} maxLength={300} onChange={(e) => set("note", e.target.value || null)} />
        </Labeled>
        <label className="mt-3 flex items-center gap-2 text-[13px] text-ink-2">
          <input type="checkbox" checked={form.is_active} onChange={(e) => set("is_active", e.target.checked)} />
          On (off: no link is sent, and the days don&rsquo;t count)
        </label>
      </DrawerSection>
    </Drawer>
  );
}
