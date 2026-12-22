"use client";

import { useEffect, useState } from "react";
import useSWR from "swr";
import clsx from "clsx";
import { ExternalLink, History, Paperclip } from "lucide-react";
import { api } from "@/lib/api";
import { relative } from "@/lib/format";
import { useAction } from "@/lib/hooks";
import Link from "next/link";
import type {
  QuoteMailKind,
  QuoteWatchCosting,
  QuoteWatchCostingState,
  QuoteWatchLookBack,
  QuoteWatchMailOut,
  QuoteWatchOffer,
  QuoteWatchSettingsOut,
  QuoteWatchVerdict,
} from "@/lib/types";
import { Badge, Panel, type Tone } from "@/components/ui/primitives";
import { Button, Field, LinkButton, PillRail, Select, Toggle } from "@/components/ui/controls";
import { Empty, ErrorState, InlineNotice, Modal, PanelSkeleton, RowsSkeleton, Spinner } from "@/components/ui/feedback";
import { uaeDateTime } from "@/components/followups/FollowupBits";

/* ── labels ──────────────────────────────────────────────────────────── */

export const KIND: Record<QuoteMailKind, { label: string; tone: Tone; hint: string }> = {
  quote: { label: "Quote", tone: "positive", hint: "The supplier sent prices" },
  regret: { label: "Regret", tone: "danger", hint: "The supplier will not quote or does not supply it" },
  question: { label: "Question", tone: "warn", hint: "The supplier asks something before quoting" },
  reply: { label: "Other reply", tone: "neutral", hint: "An answer in an RFQ thread that is not a quote" },
  automatic: { label: "Automatic", tone: "neutral", hint: "An out-of-office, delivery report or the like" },
  not_rfq: { label: "Not about an RFQ", tone: "neutral", hint: "Newsletters and other outside mail" },
};

/** "haleema@hamdaz.com" → "Haleema": the name the inbox goes by. */
export function inboxName(email: string): string {
  const local = email.split("@")[0] ?? email;
  return local.charAt(0).toUpperCase() + local.slice(1);
}

const SETTINGS_KEY = "/quote-watch";

/** A person's name from the settings (their inbox's name when unknown). */
function nameOf(data: QuoteWatchSettingsOut | undefined, email: string | null | undefined): string {
  if (!email) return "";
  const low = email.toLowerCase();
  if (data && low === data.send_to.toLowerCase() && data.send_to_name) return data.send_to_name;
  return data?.members.find((p) => p.email === low)?.name ?? inboxName(low);
}

/** The settings; checked every few seconds while a look back runs. */
export function useQuoteWatch() {
  return useSWR<QuoteWatchSettingsOut>(SETTINGS_KEY, {
    revalidateOnFocus: false,
    refreshInterval: (data) => (data?.look_back?.running ? 4000 : 0),
  });
}

function Fact({ label, value, title }: { label: string; value: string; title?: string }) {
  return (
    <div className="flex gap-2">
      <dt className="w-36 shrink-0 text-ink-4">{label}</dt>
      <dd className="min-w-0 truncate" title={title ?? value}>
        {value}
      </dd>
    </div>
  );
}

/* ── the switch ──────────────────────────────────────────────────────── */

export function SettingsPanel() {
  const { data, error, isLoading, mutate } = useQuoteWatch();
  const [more, setMore] = useState(false);
  const save = useAction(async (changes: { enabled?: boolean; use_model?: boolean }) => {
    const out = await api.patch<QuoteWatchSettingsOut>(SETTINGS_KEY, changes);
    await mutate(out, { revalidate: false });
  });

  if (error) {
    return (
      <Panel className="p-4">
        <ErrorState error={error} onRetry={() => mutate()} />
      </Panel>
    );
  }
  if (isLoading && !data) {
    return (
      <Panel className="p-4">
        <PanelSkeleton lines={2} />
      </Panel>
    );
  }
  if (!data) return null;

  const inboxes = data.mailboxes.length;
  const to = nameOf(data, data.send_to);
  const names = data.members.map((p) => p.name);
  return (
    <Panel className="divide-y divide-line p-0">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-3">
        <Toggle
          checked={data.enabled}
          disabled={save.pending}
          onChange={(enabled) => {
            if (
              enabled &&
              !window.confirm(`Start checking the ${inboxes} Presale inboxes now? Each quote found goes to ${to} in Teams.`)
            )
              return;
            save.run({ enabled });
          }}
          label={data.enabled ? "Watching the Presale inboxes" : "Not watching"}
          hint={
            data.enabled
              ? `Checks ${inboxes} inboxes every 3 minutes and sends each quote found to Teams.`
              : `Switch on to check ${inboxes} inboxes every 3 minutes. Until then nothing is read.`
          }
        />
        <p className="text-[12px] text-ink-3">
          {data.enabled ? `Last checked ${data.last_read_at ? relative(data.last_read_at) : "not yet"} · ` : ""}
          {data.counts.quote ?? 0} quotes found so far
        </p>
      </div>
      <dl className="space-y-1.5 px-4 py-3 text-[12.5px]">
        <div className="flex gap-3">
          <dt className="w-40 shrink-0 text-ink-4">Results go to</dt>
          <dd className="min-w-0">
            <span className="font-medium">{to}</span>
            <span className="text-ink-3"> ({data.send_to}), in Teams from IT Support</span>
            {data.test_only && <Badge className="ml-2" tone="warn">Test: only {to.split(" ")[0]}</Badge>}
          </dd>
        </div>
        <div className="flex gap-3">
          <dt className="w-40 shrink-0 text-ink-4">{data.test_only ? "After testing" : "Who is told"}</dt>
          <dd className="min-w-0 text-ink-3">
            The person whose task the quote is for; a quote with no task goes to the person it was mailed to.
            {data.test_only ? " Nobody else is told while testing." : ""}
          </dd>
        </div>
        <div className="flex gap-3">
          <dt className="w-40 shrink-0 text-ink-4">Inboxes checked</dt>
          <dd className="min-w-0 text-ink-2">{names.join(", ") || "Nobody"}</dd>
        </div>
        <div className="flex gap-3">
          <dt className="w-40 shrink-0 text-ink-4">Costing</dt>
          <dd className="min-w-0 text-ink-3">
            Made only when {data.test_only ? to.split(" ")[0] : "the person asked"} says yes in Teams, as a draft;
            never sent for approval.
          </dd>
        </div>
      </dl>
      {data.last_error && (
        <div className="px-4 py-2">
          <InlineNotice tone="warn">Couldn&apos;t read some mail: {data.last_error}</InlineNotice>
        </div>
      )}
      {more && (
        <div className="px-4 py-3">
          <Toggle
            checked={data.use_model}
            disabled={save.pending}
            onChange={(use_model) => save.run({ use_model })}
            label="Use AI for unclear mails"
            hint="Rules sort most mail. On: AI looks only at the replies the rules can't place, and helps pick the task."
          />
        </div>
      )}
      <div className="flex items-center justify-between gap-4 px-4 py-2 text-[11.5px] text-ink-4">
        <span>Only reads mail: nothing in anybody&apos;s inbox is marked, moved or answered.</span>
        <button type="button" onClick={() => setMore((m) => !m)} className="shrink-0 text-ink-3 hover:text-ink">
          {more ? "Less" : "More"}
        </button>
      </div>
      {save.error && (
        <div className="px-4 py-2">
          <InlineNotice tone="danger">{save.error}</InlineNotice>
        </div>
      )}
    </Panel>
  );
}

/* ── try it on mail that already came ────────────────────────────────── */

function LookBackResult({ state }: { state: QuoteWatchLookBack }) {
  const who = state.mailboxes.length === 1 ? `${inboxName(state.mailboxes[0])}'s inbox` : "everyone's inboxes";
  const span = `the last ${state.days} day${state.days === 1 ? "" : "s"}`;
  if (state.running) {
    return (
      <p className="flex items-center gap-2 text-[12.5px] text-ink-3">
        <Spinner className="size-3.5" /> Checking {span} of {who}. This takes a minute or two.
      </p>
    );
  }
  if (state.failed) return <InlineNotice tone="danger">It stopped: {state.failed}</InlineNotice>;
  return (
    <p className="text-[12.5px] text-ink-2" title={`AI cost $${state.model_cost_usd.toFixed(3)}`}>
      <span className="text-ink-4">{state.finished_at ? `${relative(state.finished_at)}: ` : ""}</span>
      Found {state.quotes} quote{state.quotes === 1 ? "" : "s"} in {span} of {who}.
      {state.priced ? ` Prices read for ${state.priced}.` : ""}{" "}
      {state.notify ? "Sent to your Teams, a few a minute." : "Nothing was sent to Teams."}
      {state.errors.length > 0 && <span className="text-warn"> Couldn&apos;t read: {state.errors.join("; ")}</span>}
    </p>
  );
}

const DAY_CHOICES = [1, 2, 3, 7, 14];

export function LookBackPanel({ onDone }: { onDone?: () => void }) {
  const { data, mutate } = useQuoteWatch();
  const [days, setDays] = useState("1");
  const [inbox, setInbox] = useState("");
  const [notify, setNotify] = useState(true);
  const run = useAction(async () => {
    await api.post(`${SETTINGS_KEY}/look-back`, { days: Number(days), mailboxes: inbox ? [inbox] : [], notify });
    await mutate();
  });

  // When a check finishes, the list is read again.
  const finished = data?.look_back?.finished_at ?? null;
  useEffect(() => {
    if (finished) onDone?.();
  }, [finished, onDone]);

  const max = data?.max_look_back_days ?? 14;
  const running = !!data?.look_back?.running;
  const who = inbox ? `${inboxName(inbox)}'s inbox` : "everyone's inboxes";

  return (
    <Panel className="space-y-3 p-4">
      <div>
        <h2 className="text-[14px] font-medium">Try it on recent mail</h2>
        <p className="text-[12px] text-ink-3">Checks mail that already came in, to test without switching the watch on.</p>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Mail from the last" className="w-36">
          <Select value={days} onChange={(e) => setDays(e.target.value)} aria-label="Days">
            {DAY_CHOICES.filter((d) => d <= max).map((d) => (
              <option key={d} value={d}>
                {d} day{d === 1 ? "" : "s"}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Inbox" className="w-44">
          <Select value={inbox} onChange={(e) => setInbox(e.target.value)} aria-label="Inbox">
            <option value="">Everyone&apos;s</option>
            {(data?.members ?? []).map((p) => (
              <option key={p.email} value={p.email}>
                {p.name}
              </option>
            ))}
          </Select>
        </Field>
        <div className="pb-1.5">
          <Toggle checked={notify} onChange={setNotify} label="Send what it finds to my Teams" />
        </div>
        <Button
          variant="accent"
          icon={History}
          disabled={running || !data}
          loading={run.pending}
          onClick={() => {
            const n = Number(days);
            const send = notify ? " and send what it finds to your Teams" : "";
            if (window.confirm(`Check the last ${n} day${n === 1 ? "" : "s"} of ${who}${send}?`)) run.run();
          }}
        >
          Check now
        </Button>
      </div>
      {data?.look_back && <LookBackResult state={data.look_back} />}
      {run.error && <InlineNotice tone="danger">{run.error}</InlineNotice>}
    </Panel>
  );
}

/* ── the task a mail is for ──────────────────────────────────────────── */

type Found = "found" | "unsure" | "none";

function found(m: QuoteWatchMailOut): Found {
  if (m.matched_item_id) return "found";
  return m.candidates.length ? "unsure" : "none";
}

function TaskCell({ m }: { m: QuoteWatchMailOut }) {
  const state = found(m);
  if (state === "found") {
    return (
      <div className="min-w-0">
        {m.task_url ? (
          <a
            href={m.task_url}
            target="_blank"
            rel="noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="line-clamp-2 font-medium text-accent-text hover:underline"
            title={m.task_title ?? undefined}
          >
            {m.task_title}
          </a>
        ) : (
          <span className="line-clamp-2 font-medium">{m.task_title}</span>
        )}
        <p className="text-[11.5px] text-ink-3">
          {m.task_assignee ?? "Not assigned"}
          {m.task_status ? ` · ${m.task_status}` : ""}
        </p>
      </div>
    );
  }
  if (state === "unsure") {
    const c = m.candidates[0];
    return (
      <div className="min-w-0">
        <Badge tone="warn" title="Several tasks are alike, or the match was weak">
          Not sure
        </Badge>
        <p className="mt-0.5 line-clamp-2 text-[11.5px] text-ink-3" title={c.title ?? undefined}>
          Closest: {c.title}
          {c.assignee ? ` (${c.assignee})` : ""}
        </p>
      </div>
    );
  }
  return <span className="text-[12px] text-ink-4">{m.kind === "quote" ? "Not found" : "—"}</span>;
}

function TeamsCell({ m, to }: { m: QuoteWatchMailOut; to: string }) {
  if (m.teams_sent_at) {
    return (
      <span className="text-[12px] text-positive" title={`${m.teams_to ?? ""}, ${uaeDateTime(m.teams_sent_at)}`}>
        Sent to {to.split(" ")[0] || "Teams"}
      </span>
    );
  }
  if (m.kind !== "quote") return <span className="text-[12px] text-ink-4">—</span>;
  if (!m.notify) {
    return (
      <span className="text-[12px] text-ink-4" title="Found by a check that wasn't sent to Teams">
        Not sent
      </span>
    );
  }
  return <span className="text-[12px] text-warn">Waiting</span>;
}

/* ── its prices, the check, the costing ─────────────────────────────── */

function amount(value: string | number | null | undefined): string {
  if (value == null || value === "") return "—";
  return Number(value).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

const VERDICT: Record<QuoteWatchVerdict, { label: string; tone: Tone; hint: string }> = {
  ok: { label: "Checked", tone: "positive", hint: "A second, separate reading of the document agrees, row by row" },
  check: { label: "Check", tone: "warn", hint: "The sums don't add up, or the second reading differs" },
  unchecked: { label: "Sums add up", tone: "neutral", hint: "Their sums add up; no second reading this time" },
};

const COSTING: Record<QuoteWatchCostingState, { label: string; tone: Tone }> = {
  asked: { label: "Asked in Teams", tone: "info" },
  need_margin: { label: "Waiting for margin", tone: "warn" },
  building: { label: "Making costing", tone: "info" },
  built: { label: "Draft costing", tone: "positive" },
  failed: { label: "Costing failed", tone: "danger" },
  declined: { label: "Said no", tone: "neutral" },
  waiting: { label: "Waiting for more", tone: "neutral" },
  replaced: { label: "Asked again", tone: "neutral" },
};

function costingTitle(c: QuoteWatchCosting): string {
  const parts = [`Asked ${c.asked_to}, ${uaeDateTime(c.asked_at)}`, `${c.options} quote${c.options === 1 ? "" : "s"}`];
  if (c.supplier) parts.push(`from ${c.supplier}`);
  if (c.margin_percent != null) parts.push(`at ${c.margin_percent}%`);
  if (c.error) parts.push(c.error);
  return parts.join(" · ");
}

function CostingLine({ c }: { c: QuoteWatchCosting }) {
  const meta = COSTING[c.state] ?? { label: c.state, tone: "neutral" as Tone };
  return (
    <span className="inline-flex items-center gap-1.5" title={costingTitle(c)}>
      <Badge tone={meta.tone}>{meta.label}</Badge>
      {c.state === "built" && c.quote_request_id && (
        <Link
          href={`/quote-requests/${c.quote_request_id}`}
          onClick={(e) => e.stopPropagation()}
          className="text-[11.5px] text-accent-text hover:underline"
        >
          {c.reference ?? "open"}
        </Link>
      )}
    </span>
  );
}

function PriceCell({ m }: { m: QuoteWatchMailOut }) {
  if (!m.offer_state) return <span className="text-[12px] text-ink-4">—</span>;
  if (m.offer_state === "pending") return <span className="text-[12px] text-warn">Reading prices…</span>;
  if (m.offer_state === "unreadable") {
    return (
      <span className="text-[12px] text-ink-3" title={m.offer_error ?? undefined}>
        Couldn't read prices
      </span>
    );
  }
  const first = m.offers[0];
  return (
    <div className="min-w-0 space-y-1">
      {first && (
        <p className="flex items-center gap-1.5 text-[12.5px]">
          <span className="tnum font-medium">
            {first.currency} {amount(first.before_tax)}
          </span>
          <Badge tone={VERDICT[first.verdict].tone} title={first.problems.join("; ") || VERDICT[first.verdict].hint}>
            {VERDICT[first.verdict].label}
          </Badge>
          {m.offers.length > 1 && <span className="text-[11.5px] text-ink-4">+{m.offers.length - 1}</span>}
        </p>
      )}
      {m.costing && <CostingLine c={m.costing} />}
    </div>
  );
}

function OfferBlock({ o }: { o: QuoteWatchOffer }) {
  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="font-medium">{o.supplier_name || "Supplier"}</span>
        <span className="tnum">
          {o.currency} {amount(o.before_tax)} <span className="text-ink-4">before VAT</span>
        </span>
        {o.tax ? <span className="tnum text-ink-3">VAT {amount(o.tax)}</span> : null}
        {o.quoted_total ? <span className="tnum text-ink-3">their total {amount(o.quoted_total)}</span> : null}
        <Badge tone={VERDICT[o.verdict].tone} title={VERDICT[o.verdict].hint}>
          {VERDICT[o.verdict].label}
        </Badge>
        <span className="text-[11.5px] text-ink-4">
          {o.file_name}
          {o.quote_number ? ` · their no. ${o.quote_number}` : ""}
        </span>
      </div>
      {o.problems.length > 0 && (
        <ul className="list-disc space-y-0.5 pl-5 text-[12px] text-warn">
          {o.problems.map((p, i) => (
            <li key={i}>{p}</li>
          ))}
        </ul>
      )}
      {o.items.length > 0 && (
        <table className="w-full border-collapse text-[12px]">
          <thead>
            <tr className="border-y border-line bg-panel-2 text-ink-4">
              <th className="px-2 py-1 text-left font-medium">#</th>
              <th className="px-2 py-1 text-left font-medium">Item</th>
              <th className="px-2 py-1 text-left font-medium">Part no.</th>
              <th className="px-2 py-1 text-right font-medium">Qty</th>
              <th className="px-2 py-1 text-right font-medium">Unit price</th>
              <th className="px-2 py-1 text-right font-medium">Row total</th>
            </tr>
          </thead>
          <tbody>
            {o.items.map((r, i) => (
              <tr key={i} className="border-b border-line/60">
                <td className="px-2 py-1 text-ink-4">{i + 1}</td>
                <td className="max-w-[280px] truncate px-2 py-1" title={r.description ?? undefined}>
                  {r.description}
                </td>
                <td className="px-2 py-1 text-ink-3">{r.part_number ?? ""}</td>
                <td className="tnum px-2 py-1 text-right">{r.quantity ?? ""}</td>
                <td className="tnum px-2 py-1 text-right">{amount(r.unit_price)}</td>
                <td className="tnum px-2 py-1 text-right">{amount(r.line_total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

/* ── the mails kept ──────────────────────────────────────────────────── */

type View = "quote" | "other";

const PAGE = 100;

function Th({ children }: { children: string }) {
  return <th className="micro px-4 py-2 text-left font-medium text-ink-4">{children}</th>;
}

export function MailsPanel({ refreshKey }: { refreshKey: number }) {
  const settings = useQuoteWatch();
  const [view, setView] = useState<View>("quote");
  const [inbox, setInbox] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const [open, setOpen] = useState<QuoteWatchMailOut | null>(null);

  const key =
    `/quote-watch/mails?limit=${limit}&kind=${view}` + `${inbox ? `&mailbox=${encodeURIComponent(inbox)}` : ""}`;
  const { data, error, isLoading, mutate } = useSWR<QuoteWatchMailOut[]>(key, { revalidateOnFocus: false });

  useEffect(() => {
    if (refreshKey) {
      mutate();
      settings.mutate();
    }
    // settings.mutate is stable; only a new refresh matters here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshKey, mutate]);

  const counts = settings.data?.counts ?? {};
  const quotes = counts.quote ?? 0;
  const others = Object.entries(counts).reduce((a, [k, v]) => a + (k === "quote" ? 0 : (v ?? 0)), 0);
  const rows = data ?? [];
  const isQuotes = view === "quote";

  return (
    <Panel className="space-y-3 p-0">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-4">
        <PillRail
          options={[
            { value: "quote" as View, label: "Quotes", count: quotes },
            { value: "other" as View, label: "Other mail", count: others },
          ]}
          value={view}
          onChange={(v) => {
            setView(v);
            setLimit(PAGE);
          }}
          className="w-fit"
        />
        <div className="w-44">
          <Select
            value={inbox}
            onChange={(e) => {
              setInbox(e.target.value);
              setLimit(PAGE);
            }}
            aria-label="Inbox"
          >
            <option value="">Everyone&apos;s inbox</option>
            {(settings.data?.members ?? []).map((p) => (
              <option key={p.email} value={p.email}>
                {p.name}
              </option>
            ))}
          </Select>
        </div>
      </div>

      {error ? (
        <div className="px-4 pb-4">
          <ErrorState error={error} onRetry={() => mutate()} />
        </div>
      ) : isLoading && !data ? (
        <div className="px-4 pb-4">
          <RowsSkeleton rows={6} />
        </div>
      ) : rows.length === 0 ? (
        <div className="px-4 pb-6">
          <Empty
            title={isQuotes ? "No quotes yet" : "No other mail yet"}
            body="Mail shows here once the watch is on, or after “Check now” above."
          />
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className={clsx("w-full border-collapse", isQuotes ? "min-w-[1040px]" : "min-w-[760px]")}>
            <thead>
              <tr className="border-y border-line bg-panel-2">
                <Th>When</Th>
                <Th>{isQuotes ? "Supplier" : "From"}</Th>
                <Th>Subject</Th>
                {isQuotes ? (
                  <>
                    <Th>Task</Th>
                    <Th>Price</Th>
                    <Th>Teams</Th>
                  </>
                ) : (
                  <Th>What it is</Th>
                )}
              </tr>
            </thead>
            <tbody>
              {rows.map((m) => (
                <tr
                  key={m.id}
                  onClick={(ev) => {
                    if ((ev.target as HTMLElement).closest("a")) return;
                    setOpen(m);
                  }}
                  className="cursor-pointer border-b border-line/60 align-top hover:bg-panel-2/60"
                >
                  <td className="whitespace-nowrap px-4 py-2 text-[12px]" title={uaeDateTime(m.received_at)}>
                    <p className="text-ink-2">{m.received_at ? relative(m.received_at) : "—"}</p>
                    <p className="text-[11.5px] text-ink-4" title={m.mailboxes.join(", ")}>
                      to {m.mailboxes.map(inboxName).join(", ")}
                    </p>
                  </td>
                  <td className="max-w-[220px] px-4 py-2 text-[12.5px]">
                    <p className="truncate font-medium" title={m.supplier ?? undefined}>
                      {m.supplier || m.sender_email}
                    </p>
                    <p className="truncate text-[11.5px] text-ink-3" title={m.sender_email ?? undefined}>
                      {m.sender_email}
                    </p>
                  </td>
                  <td className="max-w-[300px] px-4 py-2 text-[12.5px]">
                    <p className="line-clamp-2" title={m.subject ?? undefined}>
                      {m.subject ?? <span className="text-ink-4">Not kept</span>}
                    </p>
                    {m.attachment_names.length > 0 && (
                      <p
                        className="mt-0.5 flex items-center gap-1 truncate text-[11.5px] text-ink-3"
                        title={m.attachment_names.join(", ")}
                      >
                        <Paperclip className="size-3 shrink-0" />
                        <span className="truncate">{m.attachment_names.join(", ")}</span>
                      </p>
                    )}
                  </td>
                  {isQuotes ? (
                    <>
                      <td className="max-w-[280px] px-4 py-2 text-[12.5px]">
                        <TaskCell m={m} />
                      </td>
                      <td className="max-w-[200px] px-4 py-2">
                        <PriceCell m={m} />
                      </td>
                      <td className="px-4 py-2">
                        <TeamsCell m={m} to={nameOf(settings.data, m.teams_to)} />
                      </td>
                    </>
                  ) : (
                    <td className="px-4 py-2">
                      <Badge tone={KIND[m.kind].tone} title={KIND[m.kind].hint}>
                        {KIND[m.kind].label}
                      </Badge>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {data && data.length === limit && (
        <div className="px-4 pb-4">
          <Button size="sm" onClick={() => setLimit((l) => l + PAGE)}>
            Show more
          </Button>
        </div>
      )}
      <MailModal mail={open} onClose={() => setOpen(null)} />
    </Panel>
  );
}

/* ── one mail, in full ───────────────────────────────────────────────── */

const METHOD: Record<string, string> = {
  thread: "Same mail thread as an earlier mail",
  number: "The tender or PR number in the mail",
  short_ref: "The last digits of the tender number in the subject",
  words: "The subject's words match the task title",
  model: "Haiku picked it from tasks with similar words",
};

function MailModal({ mail, onClose }: { mail: QuoteWatchMailOut | null; onClose: () => void }) {
  if (!mail) return null;
  const m = mail;
  const state = found(m);
  return (
    <Modal
      open
      onClose={onClose}
      width="lg"
      title={m.supplier || m.sender_email || "Supplier mail"}
      description={`${m.sender_name && m.sender_name !== m.sender_email ? `${m.sender_name} · ` : ""}${m.sender_email ?? ""} · ${uaeDateTime(m.received_at)}`}
      footer={
        <>
          {m.web_link && (
            <LinkButton
              href={m.web_link}
              target="_blank"
              rel="noreferrer"
              icon={ExternalLink}
              title="Opens only for the person whose inbox it is in"
            >
              Open in Outlook
            </LinkButton>
          )}
          {m.task_url && (
            <LinkButton href={m.task_url} target="_blank" rel="noreferrer" icon={ExternalLink} variant="accent">
              Open task
            </LinkButton>
          )}
        </>
      }
    >
      <div className="space-y-3 text-[12.5px]">
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge tone={KIND[m.kind].tone} title={KIND[m.kind].hint}>
            {KIND[m.kind].label}
          </Badge>
          {m.backfill && <Badge title="Found by “Check now”, not as it arrived">Check now</Badge>}
          <span className="text-ink-4">
            {m.decided_by === "model" ? `sorted by AI · ${m.model_cost_usd.toFixed(4)}` : "sorted by the rules"}
            {m.confidence != null ? ` · confidence ${Math.round(m.confidence * 100)}%` : ""}
          </span>
        </div>
        {m.reason && <p className="text-ink-3">{m.reason}</p>}

        <dl className="grid grid-cols-1 gap-x-6 gap-y-1.5 sm:grid-cols-2">
          <Fact label="Subject" value={m.subject ?? "Not kept"} />
          <Fact label="Came to" value={m.mailboxes.map(inboxName).join(", ")} title={m.mailboxes.join(", ")} />
          <Fact label="Files" value={m.attachment_names.join(", ") || "None"} />
          <Fact label="Their quote no." value={m.quote_ref ?? "—"} />
          <Fact label="Numbers in subject" value={m.refs.join(", ") || "—"} />
          <Fact
            label="Teams"
            value={
              m.teams_sent_at
                ? `Sent to ${m.teams_to ?? ""}, ${uaeDateTime(m.teams_sent_at)}`
                : m.kind !== "quote"
                ? "Not a quote: nothing sent"
                : m.notify
                ? "Waiting to be sent"
                : "Not sent (checked without Teams)"
            }
          />
        </dl>

        <div className="border-t border-line pt-3">
          <p className="micro mb-1.5 text-ink-4">Task it is for</p>
          {state === "found" ? (
            <div className="space-y-1">
              <p className="font-medium">{m.task_title}</p>
              <p className="text-ink-3">
                {m.task_assignee ?? "Not assigned"}
                {m.task_status ? ` · ${m.task_status}` : ""}
              </p>
              <p className="text-[12px] text-ink-4">
                {(m.match_method && METHOD[m.match_method]) || m.match_reason}
                {m.match_method && METHOD[m.match_method] && m.match_reason ? ` · ${m.match_reason}` : ""}
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              <p className="text-ink-3">
                {state === "unsure" ? "Not sure. The closest tasks:" : "No task found."}
                {m.match_reason ? ` ${m.match_reason}` : ""}
              </p>
              {m.candidates.length > 0 && (
                <ul className="divide-y divide-line/60 border-y border-line/60">
                  {m.candidates.map((c, i) => (
                    <li key={i} className="flex items-baseline gap-3 py-1.5">
                      <span className="min-w-0 flex-1 truncate" title={c.title ?? undefined}>
                        {c.title}
                      </span>
                      <span className="shrink-0 text-ink-3">{c.assignee ?? "—"}</span>
                      <span className="shrink-0 text-ink-4">{c.status ?? ""}</span>
                      <span className="shrink-0 tnum text-ink-4" title={c.why ?? undefined}>
                        {c.score != null ? `${Math.round(c.score * 100)}%` : ""}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>

        {m.offer_state && (
          <div className="border-t border-line pt-3">
            <p className="micro mb-1.5 text-ink-4">Prices read, and the check</p>
            {m.offer_state === "pending" ? (
              <p className="text-ink-3">Being read; the costing question waits for it.</p>
            ) : m.offer_state === "unreadable" ? (
              <p className="text-ink-3">Couldn't read prices: {m.offer_error ?? "no quote file"}.</p>
            ) : (
              <div className="space-y-4">
                {m.offers.map((o, i) => (
                  <OfferBlock key={i} o={o} />
                ))}
              </div>
            )}
            {m.costing && (
              <div className="mt-3 flex flex-wrap items-center gap-2 text-[12px] text-ink-3">
                <span className="micro text-ink-4">Costing</span>
                <CostingLine c={m.costing} />
                <span>{costingTitle(m.costing)}</span>
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}
