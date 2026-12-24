"use client";

import { useEffect, useMemo, useState } from "react";
import useSWR from "swr";
import clsx from "clsx";
import { ShieldCheck } from "lucide-react";
import { api, apiUrl } from "@/lib/api";
import { useAction } from "@/lib/hooks";
import { useSession } from "@/lib/session";
import { PageHead } from "@/components/ui/primitives";
import { Button } from "@/components/ui/controls";
import { Empty, ErrorState, InlineNotice, RowsSkeleton } from "@/components/ui/feedback";
import { uaeDateTime } from "@/components/followups/FollowupBits";

type Look = "green" | "cream";
type Person = {
  email: string;
  name: string;
  call: string;
  teams: string[];
  manager: boolean;
  ticked: boolean;
  sent: boolean;
};
type Schedule = {
  id: string;
  state: "scheduled" | "sending" | "sent" | "cancelled" | "missed";
  look: Look;
  subject: string;
  send_at: string;
  by: string;
  made_at: string;
  people: { email: string; name: string; state: string; error?: string; at?: string }[];
};
type TeamPlan = {
  id: string;
  state: "scheduled" | "sending" | "sent" | "cancelled" | "missed" | "failed" | "unsure" | "already";
  kind: "chat" | "channel" | "person";
  target: string;
  send_at: string;
  by: string;
  error: string | null;
};
type Greetings = {
  mail_on: boolean;
  team_card: { look: Look; name: string; first_day: string; chat: { id: string; name: string } | null; plans: TeamPlan[] };
  title: string;
  subject: string;
  from_email: string;
  sends_here: boolean;
  people: Person[];
  schedules: Schedule[];
  decoration: { on: boolean; starts: string; until: string; active: boolean };
};

const KEY = "/greetings";
const INPUT =
  "h-8 rounded-md border border-line bg-panel px-2.5 text-[13px] text-ink outline-none focus:border-line-strong";
const STATE: Record<string, string> = {
  waiting: "Waiting",
  sent: "Sent",
  already: "Already had one",
  failed: "Not sent",
  unsure: "Not sure it arrived",
};
const EMAIL = /^[^@\s,;]+@[^@\s,;]+\.[a-z]{2,}$/i;

/** The Christmas card in Teams at a set time; the ones by email are paused (`mail_on`). */
export default function GreetingsPage() {
  const session = useSession();
  if (!session.roles.is_super_admin) {
    return <Empty icon={ShieldCheck} title="Super admins only" body="Greeting cards go to the whole company, so only super admins can send them." />;
  }
  return <Greetings />;
}

function Greetings() {
  const { data, error, mutate } = useSWR<Greetings>(KEY, {
    dedupingInterval: 0,
    refreshInterval: (d) => ([...(d?.team_card?.plans ?? []), ...(d?.schedules ?? [])].some((s) => s?.state === "sending" || s?.state === "scheduled") ? 10_000 : 0),
  });
  const [chosen, setChosen] = useState<Set<string> | null>(null);
  const [names, setNames] = useState<Record<string, string>>({});
  const [extra, setExtra] = useState<{ email: string; name: string }[]>([]);
  const [add, setAdd] = useState({ email: "", name: "" });
  const [look, setLook] = useState<Look>("green");
  const [day, setDay] = useState("2026-12-25");
  const [time, setTime] = useState("09:00");
  const [subject, setSubject] = useState("");
  const [shown, setShown] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    if (!data) return;
    setChosen((c) => c ?? new Set(data.people.filter((p) => p.ticked && !p.sent).map((p) => p.email)));
    setSubject((s) => s || data.subject);
  }, [data]);

  const open = data?.schedules.find((s) => s.state === "scheduled" || s.state === "sending");
  const rows = useMemo(
    () => [
      ...(data?.people ?? []),
      ...extra.map((e) => ({ email: e.email, name: e.name || e.email, call: e.name, teams: ["Added here"], manager: false, ticked: true, sent: false })),
    ],
    [data, extra],
  );
  const callOf = (p: Person) => names[p.email] ?? p.call;
  const to = rows.filter((p) => chosen?.has(p.email) && !p.sent).map((p) => ({ email: p.email, name: callOf(p).trim() }));
  const first = rows.find((p) => p.email === shown) ?? rows.find((p) => chosen?.has(p.email)) ?? rows[0];

  const save = useAction(async () => {
    await api.post(`${KEY}/schedule`, { look, subject, send_at: `${day}T${time}:00+04:00`, people: to });
    setConfirm(false);
    setNote(null);
    await mutate();
  });
  const cancel = useAction(async (id: string) => {
    await api.post(`${KEY}/${id}/cancel`);
    await mutate();
  });
  const test = useAction(async () => {
    const done = await api.post<{ sent_to: string }>(`${KEY}/test`, { look, subject });
    setNote(`Test card sent to ${done.sent_to} only.`);
  });

  if (error) return <ErrorState error={error} onRetry={() => mutate()} />;
  if (!data || !chosen) return <RowsSkeleton rows={10} />;
  if (data.team_card && !data.mail_on) {
    return (
      <div className="space-y-4">
        <PageHead eyebrow="Administration" title="Greetings" lead="The Christmas card in Teams, and the decoration on the Teams alert cards." />
        {!data.sends_here && <InlineNotice tone="warn">This server only plans the card. The live server posts it.</InlineNotice>}
        <Decoration value={data.decoration} onChanged={() => mutate()} />
        <TeamCard value={data.team_card} onChanged={() => mutate()} />
      </div>
    );
  }

  const toggle = (email: string) =>
    setChosen((c) => {
      const next = new Set(c);
      if (!next.delete(email)) next.add(email);
      return next;
    });
  const addPerson = () => {
    const email = add.email.trim().toLowerCase();
    if (!EMAIL.test(email)) return;
    if (!rows.some((p) => p.email === email)) setExtra((x) => [...x, { email, name: add.name.trim() || email.split("@")[0].replace(/^./, (c) => c.toUpperCase()) }]);
    setChosen((c) => new Set(c).add(email));
    setAdd({ email: "", name: "" });
  };
  const problem = save.error ?? cancel.error ?? test.error;
  const last = data.schedules.find((s) => s.state !== "cancelled") ?? data.schedules[0];

  return (
    <div className="space-y-4">
      <PageHead
        eyebrow="Administration"
        title="Greetings"
        lead="Christmas cards by email, one to each person with their own name on it, and the decoration on the Teams alert cards."
      />
      {problem && <InlineNotice tone="danger">{problem}</InlineNotice>}
      {note && <InlineNotice tone="positive">{note}</InlineNotice>}
      {!data.sends_here && <InlineNotice tone="warn">This server only plans the cards. The live server sends them.</InlineNotice>}

      <Decoration value={data.decoration} onChanged={() => mutate()} />
      {last && <Planned plan={last} onCancel={() => cancel.run(last.id)} busy={cancel.pending} />}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0">
          {!open && (
            <div className="flex flex-wrap items-end gap-x-4 gap-y-3 border-b border-line pb-3">
              <Labelled label="Card">
                <div className="flex gap-1">
                  {(["green", "cream"] as Look[]).map((l) => (
                    <button
                      key={l}
                      type="button"
                      onClick={() => setLook(l)}
                      aria-pressed={look === l}
                      className={clsx("h-8 rounded-md border px-2.5 text-[12.5px]", look === l ? "border-ink font-medium text-ink" : "border-line text-ink-3")}
                    >
                      {l === "green" ? "Green and gold" : "Cream"}
                    </button>
                  ))}
                </div>
              </Labelled>
              <Labelled label="Day">
                <input type="date" min="2026-12-25" value={day} onChange={(e) => setDay(e.target.value)} className={INPUT} />
              </Labelled>
              <Labelled label="Time (UAE)">
                <input type="time" value={time} onChange={(e) => setTime(e.target.value)} className={INPUT} />
              </Labelled>
              <Labelled label="Subject" className="min-w-52 flex-1">
                <input value={subject} maxLength={150} onChange={(e) => setSubject(e.target.value)} className={clsx(INPUT, "w-full")} />
              </Labelled>
            </div>
          )}

          <div className="flex items-center gap-3 py-2 text-[12px] text-ink-3">
            <span className="font-medium text-ink">{to.length} chosen</span>
            <button type="button" className="hover:text-ink" onClick={() => setChosen(new Set(rows.filter((p) => p.ticked && !p.sent).map((p) => p.email)))}>
              Teams and managers
            </button>
            <button type="button" className="hover:text-ink" onClick={() => setChosen(new Set())}>
              None
            </button>
          </div>
          <table className="w-full text-[13px]">
            <thead>
              <tr className="border-y border-line text-left text-[11.5px] text-ink-3">
                <th className="w-8 py-1.5" />
                <th className="py-1.5 font-medium">Person</th>
                <th className="py-1.5 font-medium">Name on the card</th>
                <th className="hidden py-1.5 font-medium sm:table-cell">Team</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => (
                <tr key={p.email} onClick={() => setShown(p.email)} className={clsx("cursor-pointer border-b border-line", first?.email === p.email && "bg-panel-2")}>
                  <td className="py-1.5 pl-1">
                    <input
                      type="checkbox"
                      aria-label={`Send to ${p.name}`}
                      disabled={p.sent || !!open}
                      checked={chosen.has(p.email) && !p.sent}
                      onClick={(e) => e.stopPropagation()}
                      onChange={() => toggle(p.email)}
                      className="size-3.5 accent-current"
                    />
                  </td>
                  <td className="py-1.5 pr-3">
                    <span className="text-ink">{p.name}</span> <span className="text-[12px] text-ink-3">{p.email}</span>
                  </td>
                  <td className="py-1 pr-3">
                    <input
                      value={callOf(p)}
                      maxLength={60}
                      disabled={!!open || p.sent}
                      aria-label={`Name on the card for ${p.name}`}
                      onChange={(e) => setNames((n) => ({ ...n, [p.email]: e.target.value }))}
                      className="h-7 w-32 border-b border-transparent bg-transparent text-[13px] outline-none hover:border-line focus:border-line-strong"
                    />
                  </td>
                  <td className="hidden py-1.5 text-[12px] text-ink-3 sm:table-cell">
                    {p.sent ? "Card sent" : [...p.teams, p.manager ? "Manager" : ""].filter(Boolean).join(", ") || "No team"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {!open && (
            <>
              <form
                className="flex flex-wrap items-center gap-2 border-b border-line py-2.5"
                onSubmit={(e) => {
                  e.preventDefault();
                  addPerson();
                }}
              >
                <input type="email" placeholder="Another email" value={add.email} onChange={(e) => setAdd({ ...add, email: e.target.value })} className={clsx(INPUT, "w-56")} />
                <input placeholder="Name on the card" value={add.name} maxLength={60} onChange={(e) => setAdd({ ...add, name: e.target.value })} className={clsx(INPUT, "w-40")} />
                <Button type="submit" size="sm" disabled={!EMAIL.test(add.email.trim())}>
                  Add
                </Button>
              </form>
              <div className="flex flex-wrap items-center gap-2 pt-3">
                {confirm ? (
                  <>
                    <span className="text-[13px] text-ink">
                      Send {to.length} {to.length === 1 ? "card" : "cards"} on {day.split("-").reverse().join("/")} at {time} UAE time?
                    </span>
                    <Button variant="solid" size="sm" loading={save.pending} onClick={() => save.run()}>
                      Yes, schedule
                    </Button>
                    <Button size="sm" onClick={() => setConfirm(false)}>
                      Back
                    </Button>
                  </>
                ) : (
                  <>
                    <Button variant="solid" size="sm" disabled={!to.length || to.some((p) => !p.name) || !day || !time || !subject.trim()} onClick={() => setConfirm(true)}>
                      Schedule {to.length} {to.length === 1 ? "card" : "cards"}
                    </Button>
                    <Button size="sm" loading={test.pending} onClick={() => test.run()}>
                      Send me a test
                    </Button>
                    <span className="text-[12px] text-ink-3">From {data.from_email}. Nobody gets more than one.</span>
                  </>
                )}
              </div>
            </>
          )}
        </div>
        {first && (
          <div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={apiUrl(`${KEY}/card`, { look: open?.look ?? look, name: callOf(first) || "Name" })}
              alt={`${data.title} card for ${callOf(first)}`}
              className="w-full rounded-md"
            />
          </div>
        )}
      </div>
    </div>
  );
}

const PLACES = { chat: "Group chat", channel: "Channel", person: "Person" } as const;
type Place = keyof typeof PLACES;
type Named = { id: string; name: string };
const ONCE = { revalidateOnFocus: false, shouldRetryOnError: false };

function planWords(p: TeamPlan) {
  const at = uaeDateTime(p.send_at);
  return {
    scheduled: `Goes out on ${at}`,
    sending: "Posting now",
    sent: `Posted, set for ${at}`,
    cancelled: "Cancelled",
    missed: `Not posted: the server was down at ${at}`,
    failed: "Not posted",
    unsure: "Not sure it arrived. Look in Teams",
    already: "Already had the card",
  }[p.state];
}

/** One card, "Dear Team", to the group chat, channel or person chosen here. Nothing goes until it is scheduled. */
function TeamCard({ value, onChanged }: { value: Greetings["team_card"]; onChanged: () => Promise<unknown> }) {
  const [place, setPlace] = useState<Place>("chat");
  const [picked, setPicked] = useState<string | null>(null);
  const [team, setTeam] = useState("");
  const [day, setDay] = useState(value.first_day);
  const [time, setTime] = useState("09:00");
  const [confirm, setConfirm] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  const chats = useSWR<Named[]>(place === "chat" ? "/mailwatch/teams/chats" : null, ONCE);
  const teams = useSWR<Named[]>(place === "channel" ? "/mailwatch/teams/teams" : null, ONCE);
  const channels = useSWR<Named[]>(place === "channel" && team ? `/mailwatch/teams/channels?team_id=${encodeURIComponent(team)}` : null, ONCE);
  const people = useSWR<{ users: { object_id: string; display_name: string; email: string | null }[] }>(place === "person" ? "/directory/users?limit=500" : null, ONCE);

  const options: Named[] =
    place === "chat"
      ? chats.data?.length ? chats.data : value.chat ? [value.chat] : []
      : place === "channel"
        ? (channels.data ?? [])
        : (people.data?.users ?? []).filter((u) => u.email).map((u) => ({ id: u.object_id, name: `${u.display_name} (${u.email})` }));
  const to = options.find((o) => o.id === (picked ?? (place === "chat" ? value.chat?.id : undefined)));
  const teamName = teams.data?.find((t) => t.id === team)?.name;
  const name = to && (place === "channel" ? `${teamName} → ${to.name}` : to.name);
  const loading = place === "chat" ? chats.isLoading : place === "channel" ? teams.isLoading || channels.isLoading : people.isLoading;
  // The chat list only opens on the server Teams is connected on; the usual chat is offered without it.
  const listError = place === "channel" ? (teams.error ?? channels.error) : place === "person" ? people.error : value.chat ? null : chats.error;

  const save = useAction(async () => {
    await api.post(`${KEY}/team-card`, { kind: place, id: to?.id, team_id: place === "channel" ? team : null, send_at: `${day}T${time}:00+04:00` });
    setConfirm(false);
    setNote(null);
    await onChanged();
  });
  const cancel = useAction(async (id: string) => {
    await api.post(`${KEY}/team-card/${id}/cancel`);
    await onChanged();
  });
  const test = useAction(async () => {
    const done = await api.post<{ sent_to: string }>(`${KEY}/team-card/test`);
    setNote(`Test card sent to ${done.sent_to} only, in the IT Support chat.`);
  });
  const problem = save.error ?? cancel.error ?? test.error ?? (listError ? "The list could not be loaded. Try again." : null);

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="min-w-0 space-y-3 text-[13px]">
        <div className="font-medium text-ink">Christmas card in Teams</div>
        {problem && <InlineNotice tone="danger">{problem}</InlineNotice>}
        {note && <InlineNotice tone="positive">{note}</InlineNotice>}
        <div className="flex flex-wrap items-end gap-x-4 gap-y-3">
          <Labelled label="Send to">
            <select
              value={place}
              disabled={confirm}
              onChange={(e) => {
                setPlace(e.target.value as Place);
                setPicked(null);
                setTeam("");
              }}
              className={INPUT}
            >
              {Object.entries(PLACES).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
          </Labelled>
          {place === "channel" && (
            <Labelled label="Team" className="min-w-44">
              <select
                value={team}
                disabled={confirm}
                onChange={(e) => {
                  setTeam(e.target.value);
                  setPicked(null);
                }}
                className={clsx(INPUT, "w-full")}
              >
                <option value="">{teams.isLoading ? "Loading…" : "Choose a team"}</option>
                {teams.data?.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </Labelled>
          )}
          <Labelled label={PLACES[place]} className="min-w-52">
            <select value={to?.id ?? ""} disabled={confirm || (place === "channel" && !team)} onChange={(e) => setPicked(e.target.value)} className={clsx(INPUT, "w-full")}>
              <option value="">{loading && !options.length ? "Loading…" : "Choose"}</option>
              {options.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
          </Labelled>
          <Labelled label="Day">
            <input type="date" min={value.first_day} value={day} disabled={confirm} onChange={(e) => setDay(e.target.value)} className={INPUT} />
          </Labelled>
          <Labelled label="Time (UAE)">
            <input type="time" value={time} disabled={confirm} onChange={(e) => setTime(e.target.value)} className={INPUT} />
          </Labelled>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {confirm ? (
            <>
              <span className="text-ink">
                Send to {name} on {day.split("-").reverse().join("/")} at {time} UAE time?
              </span>
              <Button variant="solid" size="sm" loading={save.pending} onClick={() => save.run()}>
                Yes, schedule
              </Button>
              <Button size="sm" onClick={() => setConfirm(false)}>
                Back
              </Button>
            </>
          ) : (
            <>
              <Button variant="solid" size="sm" disabled={!to || !day || !time} onClick={() => setConfirm(true)}>
                Schedule
              </Button>
              <Button size="sm" loading={test.pending} onClick={() => test.run()}>
                Send me a test
              </Button>
            </>
          )}
        </div>
        {value.plans.length > 0 && (
          <table className="w-full">
            <tbody>
              {value.plans.map((p) => (
                <tr key={p.id} className="border-t border-line align-top">
                  <td className="py-2 pr-3">
                    <span className="text-ink">{p.target}</span> <span className="text-[12px] text-ink-3">{PLACES[p.kind]}</span>
                  </td>
                  <td className="py-2 pr-3">
                    {planWords(p)}
                    <span className="text-[12px] text-ink-3"> by {p.by}</span>
                    {p.error && <div className="text-[12px] text-danger">{p.error}</div>}
                  </td>
                  <td className="py-1.5 text-right">
                    {p.state === "scheduled" && (
                      <Button size="sm" loading={cancel.pending} onClick={() => cancel.run(p.id)}>
                        Cancel
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={apiUrl(`${KEY}/card`, { look: value.look, name: value.name })} alt={`Merry Christmas card, Dear ${value.name}`} className="w-full rounded-md" />
    </div>
  );
}

/** The garland and snow on the Teams alert cards: only from its first to its last day, or off with the button. */
function Decoration({ value, onChanged }: { value: Greetings["decoration"]; onChanged: () => Promise<unknown> }) {
  const save = useAction(async (next: { on: boolean; starts: string; until: string }) => {
    await api.put(`${KEY}/decoration`, next);
    await onChanged();
  });
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Dubai" });
  const word = value.active ? "On" : !value.on ? "Off" : today < value.starts ? "Not started yet" : "Off, the last day has passed";
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line pb-3 text-[13px]">
      <span className="font-medium text-ink">Decoration on Teams alert cards</span>
      <span className={value.active ? "text-positive" : "text-ink-3"}>{word}</span>
      <label className="flex items-center gap-2 text-[12px] text-ink-3">
        First day
        <input
          type="date"
          value={value.starts}
          max={value.until}
          disabled={save.pending}
          onChange={(e) => e.target.value && save.run({ on: value.on, starts: e.target.value, until: value.until })}
          className={INPUT}
        />
      </label>
      <label className="flex items-center gap-2 text-[12px] text-ink-3">
        Last day
        <input
          type="date"
          value={value.until}
          min={value.starts}
          disabled={save.pending}
          onChange={(e) => e.target.value && save.run({ on: value.on, starts: value.starts, until: e.target.value })}
          className={INPUT}
        />
      </label>
      <Button size="sm" loading={save.pending} onClick={() => save.run({ on: !value.on, starts: value.starts, until: value.until })}>
        {value.on ? "Turn off" : "Turn on"}
      </Button>
      {save.error && <span className="text-[12px] text-danger">{save.error}</span>}
    </div>
  );
}

function Labelled({ label, className, children }: { label: string; className?: string; children: React.ReactNode }) {
  return (
    <div className={className}>
      <div className="mb-1 text-[11.5px] text-ink-3">{label}</div>
      {children}
    </div>
  );
}

function Planned({ plan, onCancel, busy }: { plan: Schedule; onCancel: () => void; busy: boolean }) {
  const waiting = plan.state === "scheduled" || plan.state === "sending";
  const count = (s: string) => plan.people.filter((p) => p.state === s).length;
  const words = {
    scheduled: `${plan.people.length} cards go out on ${uaeDateTime(plan.send_at)}`,
    sending: `Sending: ${count("sent")} of ${plan.people.length} sent`,
    sent: `${count("sent")} of ${plan.people.length} cards sent on ${uaeDateTime(plan.send_at)}`,
    cancelled: `Cancelled: ${plan.people.length} cards for ${uaeDateTime(plan.send_at)}`,
    missed: `Not sent: the server was down at ${uaeDateTime(plan.send_at)}`,
  }[plan.state];
  const trouble = plan.people.filter((p) => p.state === "failed" || p.state === "unsure");
  return (
    <div className="border-y border-line py-2.5 text-[13px]">
      <div className="flex flex-wrap items-center gap-3">
        <span className="font-medium text-ink">{words}</span>
        <span className="text-[12px] text-ink-3">by {plan.by}</span>
        {waiting && (
          <Button size="sm" loading={busy} onClick={onCancel}>
            Cancel
          </Button>
        )}
      </div>
      <p className="mt-1 text-[12px] text-ink-3">{plan.people.map((p) => p.name).join(", ")}</p>
      {trouble.map((p) => (
        <p key={p.email} className="mt-1 text-[12px] text-danger">
          {p.name} ({p.email}): {STATE[p.state]}. {p.error}
        </p>
      ))}
    </div>
  );
}
