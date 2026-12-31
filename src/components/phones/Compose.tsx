"use client";

import { useMemo, useState } from "react";
import useSWR from "swr";
import { api } from "@/lib/api";
import { useAction, useDebounced } from "@/lib/hooks";
import { OFFICES, type AudienceTeam, type Office } from "@/lib/hrCalendar";
import { OPENS, type PhoneMessage, type PhonePerson, type PhoneRule } from "@/lib/phoneNotifications";
import { AudiencePicker } from "@/components/hr/AudiencePicker";
import { Drawer } from "@/components/payroll/Drawer";
import { AreaBox, Btn, Labeled, Note, SelectBox, TextBox } from "@/components/payroll/ui";

export const PHONES_KEY = "/phone-messages";

const has = (p: PhonePerson) => p.phones.length > 0;

/** Teams and people as the picker takes them; somebody with only an employee ID says so. */
function usePicks(people: PhonePerson[]) {
  const teams = useSWR<AudienceTeam[]>(`${PHONES_KEY}/teams`, { revalidateOnFocus: false });
  const options = useMemo(
    () =>
      teams.data && {
        teams: teams.data,
        people: people.map((p) => ({ id: p.key, name: p.name, email: p.email ?? "Employee ID only" })),
      },
    [teams.data, people],
  );
  return { options, error: teams.error?.message as string | undefined };
}

/** Write one, and send it now or at a time. */
export function Compose({
  people,
  onClose,
  onSent,
}: {
  people: PhonePerson[];
  onClose: () => void;
  onSent: () => void;
}) {
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [office, setOffice] = useState<Office>("all");
  const [teamIds, setTeamIds] = useState<string[]>([]);
  const [picked, setPicked] = useState<string[]>([]);
  const [link, setLink] = useState("");
  const [later, setLater] = useState(false);
  const [at, setAt] = useState("");
  const picks = usePicks(people);

  const selected = office === "selected";
  const nobody = selected && !teamIds.length && !picked.length;
  const idOnly = useMemo(() => new Set(people.filter((p) => !p.email).map((p) => p.key)), [people]);
  const to = {
    office,
    team_ids: selected ? teamIds : [],
    user_ids: selected ? picked.filter((id) => !idOnly.has(id)) : [],
    person_ids: selected ? picked.filter((id) => idOnly.has(id)) : [],
  };
  const reachKey = useDebounced(nobody ? null : JSON.stringify(to), 250);
  const reach = useSWR<PhonePerson[]>(
    reachKey ? [`${PHONES_KEY}/reach`, reachKey] : null,
    ([path, said]: [string, string]) => api.post<PhonePerson[]>(path, JSON.parse(said)),
    { revalidateOnFocus: false, keepPreviousData: true },
  );
  const past = later && !!at && new Date(at).getTime() <= Date.now();

  const send = useAction(() =>
    api.post<PhoneMessage>(PHONES_KEY, {
      ...to,
      title: title.trim(),
      body: body.trim(),
      link: link || null,
      send_at: later ? new Date(at).toISOString() : null,
    }),
  );

  const count = reach.data?.length ?? 0;
  const on = reach.data?.filter(has).length ?? 0;

  return (
    <Drawer
      open
      onClose={onClose}
      title="New notification"
      footer={
        <>
          <Btn
            type="button"
            variant="accent"
            loading={send.pending}
            disabled={!title.trim() || !body.trim() || nobody || !reach.data || (later && !at) || past}
            onClick={async () => {
              const reaches = `It is for ${count} ${count === 1 ? "person" : "people"}, and ${on} of them ${on === 1 ? "has" : "have"} notifications switched on.`;
              if (!later && !window.confirm(`Send "${title.trim()}" now?\n\n${reaches} It can't be taken back.`)) return;
              if (await send.run()) onSent();
            }}
          >
            {later ? "Schedule" : "Send now"}
          </Btn>
          <Btn type="button" onClick={onClose}>
            Cancel
          </Btn>
        </>
      }
    >
      <div className="space-y-3">
        <Labeled label="Title" required hint={`${title.length} of 80`}>
          <TextBox
            maxLength={80}
            value={title}
            autoFocus
            onChange={(ev) => setTitle(ev.target.value)}
            placeholder="Office closes at 1 pm today"
          />
        </Labeled>
        <Labeled label="Text" required hint={`${body.length} of 400. A locked phone shows the first two or three lines.`}>
          <AreaBox maxLength={400} value={body} onChange={(ev) => setBody(ev.target.value)} />
        </Labeled>
        <div className="grid gap-3 sm:grid-cols-2">
          <Labeled label="For" required>
            <SelectBox value={office} onChange={(ev) => setOffice(ev.target.value as Office)}>
              {OFFICES.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </SelectBox>
          </Labeled>
          <Labeled label="A tap opens" hint="Where somebody doesn't have that page, the message.">
            <SelectBox value={link} onChange={(ev) => setLink(ev.target.value)}>
              {OPENS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </SelectBox>
          </Labeled>
        </div>
        {selected && (
          <AudiencePicker
            options={picks.options}
            error={picks.error}
            teamIds={teamIds}
            userIds={picked}
            onTeams={setTeamIds}
            onPeople={setPicked}
          />
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <Labeled label="When">
            <SelectBox value={later ? "later" : "now"} onChange={(ev) => setLater(ev.target.value === "later")}>
              <option value="now">Now</option>
              <option value="later">At a time</option>
            </SelectBox>
          </Labeled>
          {later && (
            <Labeled label="Date and time" required hint="In this computer's time.">
              <TextBox type="datetime-local" value={at} onChange={(ev) => setAt(ev.target.value)} />
            </Labeled>
          )}
        </div>
        {past && <Note tone="warn">That time has passed. Pick a later one, or send it now.</Note>}
        {nobody ? (
          <Note tone="warn">Tick at least one team or add one person.</Note>
        ) : reach.error ? (
          <Note tone="danger">{reach.error.message}</Note>
        ) : reach.data ? (
          <Reach people={reach.data} on={on} />
        ) : (
          <p className="text-[12px] text-ink-4">Counting who it reaches…</p>
        )}
        {send.error && <Note tone="danger">{send.error}</Note>}
      </div>
    </Drawer>
  );
}

/** Who it is for. Those without notifications on a phone come first: they find it on the
 *  bell, or not at all with only an employee ID. */
function Reach({ people, on }: { people: PhonePerson[]; on: number }) {
  const [open, setOpen] = useState(false);
  const without = people.length - on;
  return (
    <div className="border-t border-line pt-3">
      <button type="button" onClick={() => setOpen((v) => !v)} className="flex w-full items-baseline justify-between text-left text-[12.5px]">
        <span className="text-ink-2">
          On the phones of <span className="tnum font-semibold text-ink">{on} of {people.length}</span>
          {without > 0 && <span className="text-ink-4"> · {without} {without === 1 ? "hasn" : "haven"}&rsquo;t switched notifications on</span>}
        </span>
        <span className="text-[11.5px] text-ink-4">{open ? "Hide names" : "Show names"}</span>
      </button>
      {open && (
        <ul className="mt-2 max-h-56 divide-y divide-line overflow-y-auto border-y border-line">
          {[...people].sort((a, b) => Number(has(a)) - Number(has(b))).map((p) => (
            <li key={p.key} className="flex items-baseline justify-between gap-3 py-1 text-[12.5px]">
              <span className="truncate text-ink-2">{p.name}</span>
              <span className="shrink-0 text-[11.5px] text-ink-4">{has(p) ? p.phones.join(", ") : "Not switched on"}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Whom one of the automatic alerts goes to. */
export function RuleFor({
  rule,
  people,
  onClose,
  onSave,
}: {
  rule: PhoneRule;
  people: PhonePerson[];
  onClose: () => void;
  onSave: (to: Pick<PhoneRule, "office" | "team_ids" | "user_ids">) => Promise<string | null>;
}) {
  const [office, setOffice] = useState<Office>(rule.office);
  const [teamIds, setTeamIds] = useState(rule.team_ids);
  const [userIds, setUserIds] = useState(rule.user_ids);
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState<string | null>(null);
  // An employee ID opens attendance alone, so those phones get no alerts.
  const accounts = useMemo(() => people.filter((p) => p.email), [people]);
  const picks = usePicks(accounts);
  const selected = office === "selected";
  const nobody = selected && !teamIds.length && !userIds.length;
  return (
    <Drawer
      open
      onClose={onClose}
      title={rule.label}
      subtitle={`Goes to: ${rule.who.toLowerCase()}`}
      footer={
        <>
          <Btn
            type="button"
            variant="accent"
            loading={busy}
            disabled={nobody}
            onClick={async () => {
              setBusy(true);
              const said = await onSave({ office, team_ids: selected ? teamIds : [], user_ids: selected ? userIds : [] });
              setBusy(false);
              if (said) setWrong(said);
              else onClose();
            }}
          >
            Save
          </Btn>
          <Btn type="button" onClick={onClose}>
            Cancel
          </Btn>
        </>
      }
    >
      <div className="space-y-3">
        <Labeled label="On the phones of" hint="It still goes only to the person it is about. This leaves the others out.">
          <SelectBox value={office} onChange={(ev) => setOffice(ev.target.value as Office)}>
            {OFFICES.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </SelectBox>
        </Labeled>
        {selected && (
          <AudiencePicker
            options={picks.options}
            error={picks.error}
            teamIds={teamIds}
            userIds={userIds}
            onTeams={setTeamIds}
            onPeople={setUserIds}
          />
        )}
        {nobody && <Note tone="warn">Tick at least one team or add one person.</Note>}
        {wrong && <Note tone="danger">{wrong}</Note>}
      </div>
    </Drawer>
  );
}
