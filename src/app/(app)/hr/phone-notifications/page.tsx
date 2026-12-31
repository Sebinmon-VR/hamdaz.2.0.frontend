"use client";

import clsx from "clsx";
import { useState } from "react";
import useSWR from "swr";
import { BellRing, Smartphone } from "lucide-react";
import { ApiError, api } from "@/lib/api";
import { dateTime } from "@/lib/format";
import { useAction } from "@/lib/hooks";
import type {
  MessageState,
  PhoneMessage,
  PhonePage,
  PhonePerson,
  PhoneRule,
  SendState,
  WentTo,
} from "@/lib/phoneNotifications";
import { Drawer } from "@/components/payroll/Drawer";
import { Btn, Note, SearchBox, SelectBox, Stats, Surface, TD, TH, Toolbar, UnderlineTabs } from "@/components/payroll/ui";
import { Compose, PHONES_KEY, RuleFor } from "@/components/phones/Compose";
import { PanelSkeleton } from "@/components/ui/feedback";
import { Badge, PageHead } from "@/components/ui/primitives";

type Tab = "messages" | "automatic" | "phones";

const STATE: Record<MessageState, [string, "positive" | "info" | "warn" | "neutral"]> = {
  scheduled: ["Scheduled", "info"],
  sending: ["Sending", "info"],
  sent: ["Sent", "positive"],
  missed: ["Not sent, too late", "warn"],
  cancelled: ["Cancelled", "neutral"],
};
const WENT: Record<SendState, string> = {
  sending: "Not sure it went",
  sent: "Sent",
  delivered: "Arrived",
  failed: "Failed",
  no_phone: "No phone switched on",
};

/** Notifications on people's phones: written here, from the calendar, or the ERP's own alerts. */
export default function PhoneNotificationsPage() {
  const [tab, setTab] = useState<Tab>("messages");
  const [writing, setWriting] = useState(false);
  const [open, setOpen] = useState<PhoneMessage | null>(null);
  const page = useSWR<PhonePage>(PHONES_KEY, {
    // Fresh while something is on its way.
    refreshInterval: (d) => (d?.messages.some((m) => m.state === "sending" || m.state === "scheduled") ? 10_000 : 0),
  });
  const data = page.data;
  const on = data?.people.filter((p) => p.phones.length > 0).length ?? 0;
  const test = useAction(() => api.post<{ phones: number }>(`${PHONES_KEY}/test`));
  const [tested, setTested] = useState<number | null>(null);

  return (
    <div className="space-y-4">
      <PageHead
        eyebrow="HR · Phones"
        title="Phone notifications"
        actions={
          <div className="flex gap-2">
            <Btn
              icon={Smartphone}
              loading={test.pending}
              onClick={async () => {
                setTested(null);
                const got = await test.run();
                if (got) setTested(got.phones);
              }}
            >
              Test on my phone
            </Btn>
            <Btn variant="accent" icon={BellRing} disabled={!data} onClick={() => setWriting(true)}>
              New notification
            </Btn>
          </div>
        }
      />
      <Surface>
        <UnderlineTabs
          value={tab}
          onChange={setTab}
          options={[
            { value: "messages", label: "Messages", count: data?.messages.length },
            { value: "automatic", label: "Automatic", count: data?.rules.filter((r) => r.is_on).length },
            { value: "phones", label: "Phones", count: data ? on : undefined },
          ]}
        />
        {test.error && <Note tone="danger">{test.error}</Note>}
        {tested !== null && (
          <Note tone={tested ? "positive" : "warn"}>
            {tested
              ? `Sent to ${tested === 1 ? "your phone" : `your ${tested} phones`}.`
              : "No phone of yours has notifications switched on. In the Hamdaz app: Me, then Notifications."}
          </Note>
        )}
        {data && !data.sends_here && (
          <Note tone="warn">This copy of the ERP doesn&rsquo;t send. What is written here goes from the live one.</Note>
        )}
        {data && data.only_to.length > 0 && <Note>Trial: only {data.only_to.join(", ")} is sent anything for now.</Note>}
        {page.error ? (
          <Note tone="danger">{page.error.message}</Note>
        ) : !data ? (
          <PanelSkeleton lines={6} className="p-4" />
        ) : tab === "messages" ? (
          <Messages page={data} on={on} onOpen={setOpen} />
        ) : tab === "automatic" ? (
          <Automatic page={data} onChanged={() => void page.mutate()} />
        ) : (
          <Phones people={data.people} />
        )}
      </Surface>

      {writing && data && (
        <Compose
          people={data.people}
          onClose={() => setWriting(false)}
          onSent={() => {
            setWriting(false);
            setTab("messages");
            void page.mutate();
          }}
        />
      )}
      {open && (
        <One
          message={data?.messages.find((m) => m.id === open.id) ?? open}
          onClose={() => setOpen(null)}
          onChanged={() => {
            setOpen(null);
            void page.mutate();
          }}
        />
      )}
    </div>
  );
}

/* ── what was sent ───────────────────────────────────────────────────── */

function Messages({ page, on, onOpen }: { page: PhonePage; on: number; onOpen: (m: PhoneMessage) => void }) {
  const waiting = page.messages.filter((m) => m.state === "scheduled").length;
  return (
    <>
      <Stats
        items={[
          { label: "People with it switched on", value: `${on} of ${page.people.length}` },
          { label: "Waiting to go", value: String(waiting) },
        ]}
      />
      {page.messages.length === 0 ? (
        <p className="px-4 py-12 text-center text-[13px] text-ink-3">
          Nothing sent yet. Holidays come here from the calendar, once one is set to go to phones.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-[13px]">
            <thead>
              <tr>
                <th className={TH}>When</th>
                <th className={TH}>Notification</th>
                <th className={TH}>For</th>
                <th className={TH}>State</th>
                <th className={clsx(TH, "text-right!")}>Phones reached</th>
                <th className={clsx(TH, "text-right!")}>Opened</th>
              </tr>
            </thead>
            <tbody>
              {page.messages.map((m) => {
                // Gone, but nobody it was for has a phone that takes them.
                const nowhere = m.state === "sent" && m.reached === 0 && m.failed === 0;
                const [word, tone] = nowhere ? (["On no phone", "warn"] as const) : STATE[m.state];
                const went = m.state === "sent" || m.state === "sending";
                return (
                  <tr key={m.id} onClick={() => onOpen(m)} className="cursor-pointer hover:bg-panel-2/50">
                    <td className={clsx(TD, "whitespace-nowrap text-ink-2")}>
                      {dateTime(m.sent_at ?? m.send_at)}
                      <span className="block text-[11.5px] text-ink-4">{m.holiday ? "Holiday calendar" : m.by}</span>
                    </td>
                    <td className={TD}>
                      <span className="block font-medium text-ink">{m.title}</span>
                      <span className="block max-w-md truncate text-[11.5px] text-ink-4">{m.body}</span>
                    </td>
                    <td className={clsx(TD, "max-w-[14rem] truncate text-ink-3")} title={m.for_label}>
                      {m.for_label}
                    </td>
                    <td className={TD}>
                      <Badge tone={tone}>{word}</Badge>
                      {m.failed > 0 && <span className="ml-2 text-[11.5px] text-danger">{m.failed} failed</span>}
                      {m.trouble && <span className="block text-[11.5px] text-ink-4">{m.trouble}</span>}
                    </td>
                    <td className={clsx(TD, "tnum text-right text-ink-2")}>{went ? `${m.reached} of ${m.people}` : "—"}</td>
                    <td className={clsx(TD, "tnum text-right text-ink-3")}>{went ? m.opened : "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

/** One message in full, and who got it. */
function One({ message: m, onClose, onChanged }: { message: PhoneMessage; onClose: () => void; onChanged: () => void }) {
  const went = m.state === "sent" || m.state === "sending";
  const who = useSWR<WentTo[]>(went ? `${PHONES_KEY}/${m.id}/people` : null);
  const cancel = useAction(async () => {
    await api.post<void>(`${PHONES_KEY}/${m.id}/cancel`);
    return true;
  });
  return (
    <Drawer
      open
      onClose={onClose}
      title={m.title}
      subtitle={`${STATE[m.state][0]} · ${dateTime(m.sent_at ?? m.send_at)} · ${m.for_label}`}
      footer={
        m.state === "scheduled" ? (
          <Btn
            variant="danger"
            loading={cancel.pending}
            onClick={async () => {
              if (await cancel.run()) onChanged();
            }}
          >
            Don&rsquo;t send it
          </Btn>
        ) : undefined
      }
    >
      <p className="whitespace-pre-line text-[13px] leading-relaxed text-ink-2">{m.body}</p>
      {cancel.error && <Note tone="danger">{cancel.error}</Note>}
      {who.error && <Note tone="danger">{who.error.message}</Note>}
      {went && !who.data && !who.error && <PanelSkeleton lines={5} />}
      {who.data && (
        <table className="mt-4 w-full text-[13px]">
          <thead>
            <tr>
              <th className={TH}>Person</th>
              <th className={TH}>Phone</th>
              <th className={TH}>Opened</th>
            </tr>
          </thead>
          <tbody>
            {who.data.map((w, i) => (
              <tr key={`${w.name}-${i}`}>
                <td className={clsx(TD, "text-ink")}>{w.name}</td>
                <td className={clsx(TD, w.state === "failed" ? "text-danger" : "text-ink-3")}>
                  {WENT[w.state]}
                  {w.error && <span className="block text-[11.5px] text-ink-4">{w.error}</span>}
                </td>
                <td className={clsx(TD, "text-ink-3")}>{w.opened_at ? dateTime(w.opened_at) : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Drawer>
  );
}

/* ── the ERP's own alerts ────────────────────────────────────────────── */

function Automatic({ page, onChanged }: { page: PhonePage; onChanged: () => void }) {
  const [editing, setEditing] = useState<PhoneRule | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [wrong, setWrong] = useState<string | null>(null);
  /** Null when it was taken, else why not. */
  const put = async (rule: PhoneRule, change: Partial<PhoneRule>): Promise<string | null> => {
    const { is_on, office, team_ids, user_ids } = { ...rule, ...change };
    try {
      await api.put<PhoneRule>(`${PHONES_KEY}/rules/${rule.key}`, { is_on, office, team_ids, user_ids });
      onChanged();
      return null;
    } catch (e) {
      return e instanceof ApiError ? e.message : "That wasn't saved. Try again.";
    }
  };
  return (
    <>
      <Note>
        Each goes only to the person it is about, on a phone signed in with Microsoft. Nothing raised before it is
        switched on is sent.{!page.may_switch && " A super admin switches these."}
      </Note>
      {wrong && <Note tone="danger">{wrong}</Note>}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[680px] text-[13px]">
          <thead>
            <tr>
              <th className={TH}>Alert</th>
              <th className={TH}>Goes to</th>
              <th className={TH}>On the phones of</th>
              <th className={clsx(TH, "text-right!")}>To phones</th>
            </tr>
          </thead>
          <tbody>
            {page.rules.map((r, i) => (
              <tr key={r.key}>
                <td className={TD}>
                  <span className="font-medium text-ink">{r.label}</span>
                  {page.rules[i - 1]?.group !== r.group && <span className="ml-2 text-[11.5px] text-ink-4">{r.group}</span>}
                </td>
                <td className={clsx(TD, "text-ink-3")}>{r.who}</td>
                <td className={clsx(TD, "text-ink-3")}>
                  {page.may_switch ? (
                    <button type="button" onClick={() => setEditing(r)} className="text-left text-accent-text hover:underline">
                      {r.for_label}
                    </button>
                  ) : (
                    r.for_label
                  )}
                </td>
                <td className={clsx(TD, "text-right")}>
                  <Switch
                    label={`${r.label} to phones`}
                    on={r.is_on}
                    disabled={!page.may_switch || busy !== null}
                    onChange={async (is_on) => {
                      setBusy(r.key);
                      setWrong(await put(r, { is_on }));
                      setBusy(null);
                    }}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {editing && (
        <RuleFor
          rule={editing}
          people={page.people}
          onClose={() => setEditing(null)}
          onSave={(to) => put(editing, to)}
        />
      )}
    </>
  );
}

/** The shared Toggle's switch, small and without its words, for a table. */
function Switch({ on, label, disabled, onChange }: { on: boolean; label: string; disabled?: boolean; onChange: (on: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!on)}
      className={clsx("relative h-5 w-9 rounded-full align-middle transition disabled:opacity-50", on ? "bg-accent" : "bg-panel-3")}
    >
      <span className={clsx("absolute top-0.5 size-4 rounded-full transition-all", on ? "left-[18px] bg-accent-ink" : "left-0.5 bg-ink-4")} />
    </button>
  );
}

/* ── whose phones ────────────────────────────────────────────────────── */

function Phones({ people }: { people: PhonePerson[] }) {
  const [q, setQ] = useState("");
  const [show, setShow] = useState<"all" | "on" | "off">("all");
  const said = q.trim().toLowerCase();
  const rows = people.filter(
    (p) =>
      (show === "all" || (show === "on") === p.phones.length > 0) &&
      (!said || p.name.toLowerCase().includes(said) || (p.email ?? "").toLowerCase().includes(said)),
  );
  return (
    <>
      <Toolbar>
        <SearchBox value={q} onChange={setQ} placeholder="Name or email" />
        <SelectBox aria-label="Which people" className="w-44!" value={show} onChange={(ev) => setShow(ev.target.value as typeof show)}>
          <option value="all">Everyone</option>
          <option value="on">Switched on</option>
          <option value="off">Not switched on</option>
        </SelectBox>
      </Toolbar>
      <Note>Each person switches it on in the Hamdaz app: Me, then Notifications. With an employee ID it is on their attendance page.</Note>
      <table className="w-full text-[13px]">
        <thead>
          <tr>
            <th className={TH}>Person</th>
            <th className={TH}>Signs in with</th>
            <th className={TH}>Phones</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((p) => (
            <tr key={p.key}>
              <td className={clsx(TD, "text-ink")}>{p.name}</td>
              <td className={clsx(TD, "text-ink-3")}>{p.email ?? "Employee ID"}</td>
              <td className={clsx(TD, p.phones.length ? "text-ink-2" : "text-ink-4")}>
                {p.phones.length ? p.phones.join(", ") : "Not switched on"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length === 0 && <p className="px-4 py-10 text-center text-[13px] text-ink-3">Nobody matches.</p>}
    </>
  );
}
