"use client";

import clsx from "clsx";
import useSWR from "swr";
import { Download, Mail, RefreshCw, ShieldCheck } from "lucide-react";
import { api, withQuery } from "@/lib/api";
import { useAction } from "@/lib/hooks";
import { amount, decimal, decimalPercent, relative } from "@/lib/format";
import type { QuoteRequestOut } from "@/lib/types";
import {
  byWeight,
  modelName,
  SEVERITY_TEXT,
  SEVERITY_TONE,
  STATUS_TEXT,
  STATUS_TONE,
  VERDICT_TEXT,
  VERDICT_TONE,
  type Verification,
  type VerificationState,
} from "@/lib/verification";
import { Badge } from "@/components/ui/primitives";
import { Button } from "@/components/ui/controls";
import { InlineNotice, PanelSkeleton } from "@/components/ui/feedback";
import { Band, Grid, GridHead, GridRow, Num, Td, Th } from "@/components/quotes/sheet/Sheet";

/**
 * The second check of a quote, before it goes for approval.
 *
 * Our code recalculates the cost sheet against the supplier quotes, and a
 * second model reads the supplier's own documents beside it. The same check
 * runs on its own when somebody presses Send for approval, and its report is
 * mailed to the approvers with the costing report. This tab is where it is
 * read, run again, downloaded, or emailed after a re-check.
 */
export function useVerification(quote: QuoteRequestOut | undefined) {
  const id = quote?.id;
  // Keyed on the quote's stamp, so a save re-reads whether the check still
  // describes the quote.
  const swr = useSWR<VerificationState>(
    id ? withQuery(`/quote-requests/${id}/verification`, { v: quote?.updated_at }) : null,
    { revalidateOnFocus: false, shouldRetryOnError: false },
  );
  const run = useAction(async (fresh: boolean = false) => {
    const state = await api.post<VerificationState>(
      `/quote-requests/${id}/verification`,
      undefined,
      fresh ? { fresh: "true" } : undefined,
    );
    await swr.mutate(state, { revalidate: false });
    return state;
  });
  const email = useAction(async () => {
    const state = await api.post<VerificationState>(`/quote-requests/${id}/verification/email`);
    await swr.mutate(state, { revalidate: false });
    return state;
  });
  const download = useAction(async () =>
    api.download(
      `/quote-requests/${id}/verification.pdf`,
      `${quote?.reference ?? "quote"}-verification.pdf`,
    ),
  );
  return { ...swr, run, email, download };
}

export type VerificationHook = ReturnType<typeof useVerification>;

/** The verdict as a small badge for the quote's status line. */
export function VerificationBadge({
  check,
  onOpen,
}: {
  check: Verification | null | undefined;
  onOpen: () => void;
}) {
  if (!check) return null;
  const gaps = check.gaps ?? 0;
  const text =
    check.errors > 0
      ? `${check.errors} mistake${check.errors > 1 ? "s" : ""}`
      : gaps > 0
        ? `${gaps} margin gap${gaps > 1 ? "s" : ""}`
        : check.warnings > 0
        ? `${check.warnings} to check`
        : "Checked";
  return (
    <button
      type="button"
      onClick={onOpen}
      title={`${check.summary}${check.current ? "" : " The quote has changed since."} Opens the verification.`}
    >
      <Badge tone={check.current ? VERDICT_TONE[check.verdict] : "neutral"} icon={ShieldCheck}>
        {text}
        {check.current ? "" : " · out of date"}
      </Badge>
    </button>
  );
}

export function VerificationPanel({
  quote,
  check,
  unsaved,
}: {
  quote: QuoteRequestOut;
  check: VerificationHook;
  unsaved: boolean;
}) {
  const state = check.data;
  const latest = state?.latest ?? null;
  const busy = check.run.pending;

  return (
    <div className="space-y-3">
      {unsaved && (
        <InlineNotice tone="info">
          The check reads the saved quote. Save your changes first.
        </InlineNotice>
      )}
      {check.error && (
        <InlineNotice tone="danger">
          {check.error instanceof Error ? check.error.message : "The check could not be read."}
        </InlineNotice>
      )}
      {check.run.error && <InlineNotice tone="danger">{check.run.error}</InlineNotice>}
      {check.email.error && <InlineNotice tone="danger">{check.email.error}</InlineNotice>}
      {check.download.error && <InlineNotice tone="danger">{check.download.error}</InlineNotice>}
      {check.isLoading && !state && <PanelSkeleton lines={8} />}

      {state && (
        <div className="overflow-hidden border-y border-line bg-panel">
          {/* ── the verdict, and what can be done with it ── */}
          <div className="flex flex-wrap items-start gap-x-4 gap-y-2 px-4 py-3">
            <div className="min-w-0 flex-1">
              {latest ? (
                <>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={VERDICT_TONE[latest.verdict]} icon={ShieldCheck}>
                      {VERDICT_TEXT[latest.verdict]}
                    </Badge>
                    <span className="text-[13px] font-semibold text-ink">{latest.summary}</span>
                  </div>
                  <p className="mt-1 text-[11.5px] text-ink-4">
                    Checked {relative(latest.created_at)}
                    {latest.checked_by ? ` by ${latest.checked_by}` : ""} · pass{" "}
                    {latest.revision} · our recalculation
                    {latest.ai_model ? ` + ${modelName(latest.ai_model)}` : ""}
                    {latest.ai_model && Number(latest.cost_usd) > 0
                      ? ` (US$ ${decimal(latest.cost_usd, { min: 4 })})`
                      : ""}
                    {latest.emailed_at ? ` · emailed ${relative(latest.emailed_at)}` : ""}
                  </p>
                </>
              ) : (
                <>
                  <span className="text-[13px] font-semibold text-ink">Not checked yet</span>
                  <p className="mt-1 text-[11.5px] text-ink-4">
                    Our code recalculates the cost sheet against the supplier quotes
                    {state.ai_enabled
                      ? `, and ${modelName(state.ai_model)} reads the supplier's own documents beside it`
                      : ""}
                    . It also runs by itself when the quote is sent for approval.
                  </p>
                </>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {state.may_run && (
                <Button
                  size="sm"
                  variant={latest && latest.current ? "outline" : "accent"}
                  icon={RefreshCw}
                  loading={busy}
                  disabled={unsaved}
                  onClick={() => check.run.run(Boolean(latest && latest.current))}
                >
                  {busy ? "Checking…" : latest ? "Run again" : "Run check"}
                </Button>
              )}
              {latest && (
                <Button
                  size="sm"
                  icon={Download}
                  loading={check.download.pending}
                  onClick={() => check.download.run()}
                >
                  PDF
                </Button>
              )}
              {latest && state.may_run && (
                <Button
                  size="sm"
                  icon={Mail}
                  loading={check.email.pending}
                  disabled={!latest.current}
                  onClick={() => check.email.run()}
                >
                  Email report
                </Button>
              )}
            </div>
          </div>

          {latest && !latest.current && (
            <div className="border-t border-line bg-warn-soft/30 px-4 py-2 text-[12px] text-ink-2">
              The quote has changed since this check, so it may no longer be right. Run it again
              {latest.ai_model ? " — it costs a fraction of a cent" : ""}.
            </div>
          )}
          {latest?.sent_anyway_at && (
            <div className="border-t border-line bg-danger-soft/40 px-4 py-2 text-[12px] text-danger">
              Sent for approval by {latest.sent_anyway_by ?? "someone"} with {latest.errors}{" "}
              mistake{latest.errors === 1 ? "" : "s"} still open ({relative(latest.sent_anyway_at)}).
            </div>
          )}
          {latest?.figures.explanation?.text && (
            <div className="border-t border-line bg-second-soft/40 px-4 py-2 text-[12px] text-second-text">
              <span className="font-semibold">
                Margin gap explained by {latest.figures.explanation.by ?? "the sender"}:
              </span>{" "}
              {latest.figures.explanation.text}
            </div>
          )}
          {latest?.emailed_to && (
            <div className="border-t border-line px-4 py-1.5 text-[11.5px] text-ink-4">
              Report emailed to {latest.emailed_to}
            </div>
          )}

          {latest && <Body check={latest} />}
        </div>
      )}
      {state && !latest && quote.items.length === 0 && (
        <p className="text-[12px] text-ink-4">Price the quote from a supplier first.</p>
      )}
    </div>
  );
}

function Body({ check }: { check: Verification }) {
  const fig = check.figures;
  const findings = byWeight(check.findings);
  const who = modelName(check.ai_model);

  return (
    <>
      {fig.insights && <Glance check={check} />}

      {/* ── what was found ── */}
      <Band>What was found</Band>
      {(check.ai_summary || check.ai_note) && (
        <div className="border-b border-line px-4 py-2 text-[12.5px] leading-relaxed">
          {check.ai_summary && (
            <p className="text-ink-2">
              <span className="font-semibold text-ink">{who}:</span> {check.ai_summary}
            </p>
          )}
          {check.ai_note && <p className="text-[11.5px] text-ink-4">{check.ai_note}</p>}
        </div>
      )}
      {findings.length === 0 ? (
        <p className="px-4 py-3 text-[12.5px] text-ink-3">Nothing to fix or check.</p>
      ) : (
        <Grid columns="92px 48px minmax(0,1fr) 56px">
          <GridHead>
            <Th>Kind</Th>
            <Th align="right">Line</Th>
            <Th>Finding</Th>
            <Th>By</Th>
          </GridHead>
          {findings.map((f, i) => (
            <GridRow
              key={`${f.severity}-${f.line}-${i}`}
              tone={f.severity === "error" ? "danger" : undefined}
            >
              <Td>
                <Badge tone={SEVERITY_TONE[f.severity]}>{SEVERITY_TEXT[f.severity]}</Badge>
              </Td>
              <Td align="right" muted>
                <Num muted>{f.line ?? "—"}</Num>
              </Td>
              <Td wrap>
                <span className="font-semibold text-ink">{f.title}</span>
                {f.detail && <span className="text-ink-2"> — {f.detail}</span>}
              </Td>
              <Td muted>
                <span className="text-[11px]">{f.source === "ai" ? "AI" : "System"}</span>
              </Td>
            </GridRow>
          ))}
        </Grid>
      )}

      {/* ── what was checked ── */}
      <Band>What was checked</Band>
      <Grid columns="minmax(0,260px) 96px minmax(0,1fr)">
        {check.checks.map((c) => (
          <GridRow key={c.key}>
            <Td wrap>
              <span className="font-medium text-ink">{c.label}</span>
            </Td>
            <Td>
              <Badge tone={STATUS_TONE[c.status]}>{STATUS_TEXT[c.status]}</Badge>
            </Td>
            <Td wrap muted>
              <span className="text-[12px]">{c.detail}</span>
            </Td>
          </GridRow>
        ))}
      </Grid>

      {fig.build_up ? (
        <>
          <BuildUp check={check} />
          <Margins check={check} />
          {(fig.documents ?? []).length > 0 && <ReadTwice check={check} />}
        </>
      ) : (
        <LegacyLines check={check} />
      )}
      {fig.history && <HistoryView check={check} />}
    </>
  );
}

function lineStatus(status: string) {
  return (
    <span
      className={clsx(
        "text-[11.5px] font-semibold",
        status === "problem" && "text-danger",
        status === "gap" && "text-second-text",
        status === "check" && "text-warn",
        status === "ok" && "text-positive",
      )}
    >
      {status === "problem"
        ? "Mistake"
        : status === "gap"
          ? "Margin gap"
          : status === "check"
            ? "Check"
            : "OK"}
    </span>
  );
}

function itemName(line: Verification["figures"]["lines"][number]) {
  return (
    <>
      {line.part && !line.name.includes(line.part) && (
        <span className="mr-1.5 font-semibold">{line.part}</span>
      )}
      <span className="text-ink-2">{line.name}</span>
    </>
  );
}

/** Each line's cost, explained: the supplier's printed price, the charge on
 *  top, and what was costed. A unit at a time. */
function BuildUp({ check }: { check: Verification }) {
  const fig = check.figures;
  const cur = fig.currency;
  const t = fig.build_up!;
  return (
    <>
      <Band>Cost build-up by line (a unit)</Band>
      <div className="no-bar overflow-x-auto">
        <div className="min-w-[860px]">
          <Grid columns="32px minmax(0,1fr) 72px minmax(0,1.1fr) 92px 84px 96px 92px 64px">
            <GridHead>
              <Th>#</Th>
              <Th>Item</Th>
              <Th align="right">Qty</Th>
              <Th>Supplier&rsquo;s items (printed, before tax)</Th>
              <Th align="right">Supplier</Th>
              <Th align="right">+ Charge</Th>
              <Th align="right">= Cost {cur}</Th>
              <Th align="right">Landed</Th>
              <Th>Status</Th>
            </GridHead>
            {fig.lines.map((line) => (
              <GridRow
                key={line.line}
                tone={
                  line.status === "problem"
                    ? "danger"
                    : line.status === "check"
                      ? "warn"
                      : line.status === "gap"
                        ? "accent"
                        : undefined
                }
              >
                <Td muted>
                  <Num muted>{line.line}</Num>
                </Td>
                <Td wrap>{itemName(line)}</Td>
                <Td align="right">
                  <Num>
                    {decimal(line.quantity, { min: 0 })} {line.unit ?? ""}
                  </Num>
                </Td>
                <Td wrap>
                  {(line.supplier_items ?? []).length === 0 ? (
                    <span className="text-ink-4">no supplier row</span>
                  ) : (
                    (line.supplier_items ?? []).map((s, i) => (
                      <span key={i} className="block text-[12px]">
                        <span className="text-ink-2">{s.part ?? s.description.slice(0, 28)}</span>{" "}
                        <span className="tnum">{amount(s.printed, line.supplier_currency)}</span>
                        {s.role === "bundle" && <span className="text-ink-4"> (bundled)</span>}
                      </span>
                    ))
                  )}
                </Td>
                <Td align="right">
                  <Num>{decimal(line.supplier_each ?? null)}</Num>
                </Td>
                <Td align="right" wrap>
                  <Num>{decimal(line.charge_each ?? null)}</Num>
                  {line.charge_note && !line.charge_note.startsWith("+") && (
                    <span className="block text-[10.5px] text-danger">{line.charge_note}</span>
                  )}
                </Td>
                <Td align="right">
                  <Num strong>{decimal(line.cost)}</Num>
                </Td>
                <Td align="right">
                  <Num>{decimal(line.landed)}</Num>
                </Td>
                <Td>{lineStatus(line.status)}</Td>
              </GridRow>
            ))}
            <GridRow strong>
              <Td />
              <Td>Totals, for the quantities{t.charge ? ` · charge ${t.charge}` : ""}</Td>
              <Td />
              <Td />
              <Td align="right">
                <Num strong>{decimal(t.supplier_goods)}</Num>
              </Td>
              <Td align="right">
                <Num strong>{decimal(t.charges_in_cost)}</Num>
              </Td>
              <Td align="right">
                <Num strong>{decimal(t.goods_costed)}</Num>
              </Td>
              <Td align="right">
                <Num strong>{decimal(fig.landed)}</Num>
              </Td>
              <Td />
            </GridRow>
          </Grid>
        </div>
      </div>
    </>
  );
}

/** What each line makes: on its landed cost as the quote is costed, and on
 *  the supplier's price alone, before any charge we added. */
function Margins({ check }: { check: Verification }) {
  const fig = check.figures;
  const cur = fig.currency;
  const t = fig.build_up!;
  return (
    <>
      <Band>Margin by line</Band>
      <div className="no-bar overflow-x-auto">
        <div className="min-w-[820px]">
          <Grid columns="32px minmax(0,1fr) 92px 100px 92px 100px 76px 104px 84px">
            <GridHead>
              <Th>#</Th>
              <Th>Item</Th>
              <Th align="right">Sell {cur}</Th>
              <Th align="right">Line total</Th>
              <Th align="right">Margin / unit</Th>
              <Th align="right">Line margin</Th>
              <Th align="right">Margin %</Th>
              <Th align="right">Before charges</Th>
              <Th align="right">Before %</Th>
            </GridHead>
            {fig.lines.map((line) => (
              <GridRow key={line.line}>
                <Td muted>
                  <Num muted>{line.line}</Num>
                </Td>
                <Td wrap>{itemName(line)}</Td>
                <Td align="right">
                  <Num>{decimal(line.rate)}</Num>
                </Td>
                <Td align="right">
                  <Num>{decimal(line.total)}</Num>
                </Td>
                <Td align="right">
                  <Num>{decimal(line.margin_each ?? null)}</Num>
                </Td>
                <Td align="right">
                  <Num strong>{decimal(line.margin_total ?? null)}</Num>
                </Td>
                <Td align="right">
                  <Num strong>{decimalPercent(line.margin_percent)}</Num>
                </Td>
                <Td align="right">
                  <Num>{decimal(line.before_charges_total ?? null)}</Num>
                </Td>
                <Td align="right">
                  <Num>{decimalPercent(line.before_charges_percent ?? null)}</Num>
                </Td>
              </GridRow>
            ))}
            <GridRow strong>
              <Td />
              <Td>Quote</Td>
              <Td />
              <Td align="right">
                <Num strong>{decimal(t.sale)}</Num>
              </Td>
              <Td />
              <Td align="right">
                <Num strong>{decimal(fig.margin)}</Num>
              </Td>
              <Td align="right">
                <Num strong>{decimalPercent(fig.margin_percent)}</Num>
              </Td>
              <Td align="right">
                <Num strong>{decimal(t.before_charges)}</Num>
              </Td>
              <Td align="right">
                <Num strong>{decimalPercent(t.before_charges_percent)}</Num>
              </Td>
            </GridRow>
          </Grid>
        </div>
      </div>
    </>
  );
}

const READ_STATUS: Record<string, { text: string; tone: "positive" | "warn" | "danger" | "neutral" }> = {
  agrees: { text: "Agrees", tone: "positive" },
  "read with tax": { text: "Tax taken out", tone: "warn" },
  differs: { text: "Differs", tone: "danger" },
  "not on the document": { text: "Not seen", tone: "neutral" },
};

/** Each supplier's document as read: our reading, the second reader's, and
 *  the price the build-up used. */
function ReadTwice({ check }: { check: Verification }) {
  return (
    <>
      <Band>The supplier&rsquo;s quote, read twice</Band>
      {(check.figures.documents ?? []).map((doc) => (
        <div key={doc.supplier} className="border-b border-line last:border-0">
          <p className="px-4 py-2 text-[12px] text-ink-2">
            <span className="font-semibold text-ink">{doc.supplier}</span> ({doc.currency})
            {doc.total ? ` · their total before tax ${amount(doc.total, doc.currency)}` : ""}
            {doc.tax_in_reading ? ` · our reading had ${decimalPercent(doc.tax_in_reading)} tax in its prices` : ""}
          </p>
          <div className="no-bar overflow-x-auto">
            <div className="min-w-[700px]">
              <Grid columns="40px minmax(0,1fr) 60px 100px 110px 96px 104px">
                <GridHead>
                  <Th>Row</Th>
                  <Th>Part / description</Th>
                  <Th align="right">Qty</Th>
                  <Th align="right">Our reading</Th>
                  <Th align="right">Their document</Th>
                  <Th align="right">Used</Th>
                  <Th />
                </GridHead>
                {doc.rows.map((r) => (
                  <GridRow key={r.row}>
                    <Td muted>
                      <Num muted>{r.row}</Num>
                    </Td>
                    <Td wrap>
                      {r.part && <span className="mr-1.5 font-semibold">{r.part}</span>}
                      <span className="text-ink-2">{r.description}</span>
                    </Td>
                    <Td align="right">
                      <Num>{decimal(r.quantity, { min: 0 })}</Num>
                    </Td>
                    <Td align="right">
                      <Num>{decimal(r.read)}</Num>
                    </Td>
                    <Td align="right">
                      <Num>{decimal(r.seen)}</Num>
                    </Td>
                    <Td align="right">
                      <Num strong>{decimal(r.printed)}</Num>
                    </Td>
                    <Td>
                      {READ_STATUS[r.status] && (
                        <Badge tone={READ_STATUS[r.status].tone}>{READ_STATUS[r.status].text}</Badge>
                      )}
                    </Td>
                  </GridRow>
                ))}
              </Grid>
            </div>
          </div>
          <p className="px-4 py-2 text-[11.5px] text-ink-4">
            Charges on their document:{" "}
            {doc.charges.length
              ? doc.charges.map((c) => `${c.label} ${decimal(c.amount)}`).join(", ")
              : doc.read_twice
                ? "none"
                : "not read"}
            {Object.entries(doc.terms)
              .filter(([, v]) => v)
              .map(([k, v]) => ` · ${k[0].toUpperCase()}${k.slice(1)}: ${v}`)
              .join("")}
          </p>
        </div>
      ))}
    </>
  );
}

/** The line table of a check stored before the cost build-up. */
function LegacyLines({ check }: { check: Verification }) {
  const fig = check.figures;
  const cur = fig.currency;
  return (
    <>
      <Band>Line by line</Band>
      <div className="no-bar overflow-x-auto">
        <div className="min-w-[760px]">
          <Grid columns="32px minmax(0,1fr) 72px 108px 84px 84px 96px 64px 72px">
            <GridHead>
              <Th>#</Th>
              <Th>Item</Th>
              <Th align="right">Qty</Th>
              <Th align="right">Supplier price</Th>
              <Th align="right">Cost {cur}</Th>
              <Th align="right">Sell {cur}</Th>
              <Th align="right">Total {cur}</Th>
              <Th align="right">Margin</Th>
              <Th>Status</Th>
            </GridHead>
            {fig.lines.map((line) => (
              <GridRow key={line.line}>
                <Td muted>
                  <Num muted>{line.line}</Num>
                </Td>
                <Td wrap>{itemName(line)}</Td>
                <Td align="right">
                  <Num>
                    {decimal(line.quantity, { min: 0 })} {line.unit ?? ""}
                  </Num>
                </Td>
                <Td align="right">
                  <Num>
                    {line.supplier_price ? amount(line.supplier_price, line.supplier_currency) : "—"}
                  </Num>
                </Td>
                <Td align="right">
                  <Num>{decimal(line.cost)}</Num>
                </Td>
                <Td align="right">
                  <Num>{decimal(line.rate)}</Num>
                </Td>
                <Td align="right">
                  <Num>{decimal(line.total)}</Num>
                </Td>
                <Td align="right">
                  <Num>{decimalPercent(line.margin_percent)}</Num>
                </Td>
                <Td>{lineStatus(line.status)}</Td>
              </GridRow>
            ))}
          </Grid>
        </div>
      </div>
    </>
  );
}

const KIND_COLOUR: Record<string, string> = {
  total: "var(--color-ink, #22303f)",
  cost: "#0e5e80",
  charge: "#b8226a",
  landed: "#9fc3d4",
};

/** Views 1–6: where the money goes, margins two ways, the cost mix, the
 *  discount headroom, the risks and the other offers — drawn from the check. */
function Glance({ check }: { check: Verification }) {
  const fig = check.figures;
  const v = fig.insights!;
  const cur = fig.currency;
  // The waterfall as rows: each bar starts where the last one left off.
  const sale = Number(v.waterfall[0]?.amount ?? 0) || 1;
  let run = 0;
  const steps = v.waterfall.map((s, i) => {
    const a = Number(s.amount);
    let from: number;
    let to: number;
    if (s.kind === "total") {
      from = 0;
      to = a;
      run = a;
    } else {
      from = run + a;
      to = run;
      run = from;
    }
    return { ...s, i, from: (Math.min(from, to) / sale) * 100, width: (Math.abs(to - from) / sale) * 100 };
  });
  const lines = fig.lines.filter((l) => l.margin_percent !== null);
  const values = lines.flatMap((l) => [Number(l.margin_percent), Number(l.before_charges_percent ?? l.margin_percent)]);
  const high = Math.max(40, ...values.map((x) => x + 5));
  const low = Math.min(0, ...values);
  const at = (x: number) => ((x - low) / (high - low)) * 100;
  const walk = Number(fig.walk_away);
  const h = v.headroom;
  const lo = Number(h.landed);
  const top = Math.max(Number(h.sale), Number(h.walk_away_price));
  const span = top - lo || 1;
  const pos = (x: number) => 4 + ((x - lo) / span) * 92;
  const toWalk = Number(h.to_walk_away_percent ?? 0);

  return (
    <>
      <Band>At a glance</Band>
      <div className="grid gap-x-6 gap-y-4 px-4 py-3 lg:grid-cols-2">
        <section className="lg:col-span-2">
          <h4 className="mb-1.5 text-[12.5px] font-semibold text-ink">Where the money goes ({cur})</h4>
          <div className="space-y-1">
            {steps.map((s) => (
              <div key={s.i} className="grid grid-cols-[minmax(0,180px)_minmax(0,1fr)_104px] items-center gap-2 text-[12px]">
                <span className="truncate text-ink-2">{s.label}</span>
                <div className="relative h-4 bg-panel-2">
                  <div
                    className="absolute inset-y-0"
                    style={{ left: `${s.from}%`, width: `${Math.max(s.width, 0.4)}%`, background: s.i === steps.length - 1 ? "#d62d2d" : KIND_COLOUR[s.kind] }}
                  />
                </div>
                <span className="tnum text-right font-semibold">
                  {Number(s.amount) < 0 ? "−" : ""}
                  {decimal(String(Math.abs(Number(s.amount))))}
                </span>
              </div>
            ))}
          </div>
        </section>

        <section>
          <h4 className="mb-1.5 text-[12.5px] font-semibold text-ink">Margin by line, two ways</h4>
          {lines.map((l) => {
            const a = Number(l.margin_percent);
            const b = l.before_charges_percent ? Number(l.before_charges_percent) : null;
            return (
              <div key={l.line} className="mb-1.5 text-[12px]">
                <div className="flex justify-between gap-2">
                  <span className="truncate text-ink-2">
                    {l.line} {l.name}
                  </span>
                  <span className="tnum shrink-0 font-semibold">
                    {a.toFixed(1)}%{b !== null && <span className="text-second-text"> → {b.toFixed(1)}%</span>}
                  </span>
                </div>
                <div className="relative mt-1 h-3">
                  <div className="absolute inset-x-0 top-1.5 h-px bg-line" />
                  <div className="absolute top-0 bottom-0 border-l-2 border-dashed border-danger" style={{ left: `${at(walk)}%` }} />
                  {b !== null && (
                    <div className="absolute top-[5px] h-[3px] bg-[#9fc3d4]" style={{ left: `${at(Math.min(a, b))}%`, width: `${Math.abs(at(b) - at(a))}%` }} />
                  )}
                  <span className="absolute top-0 size-3 -translate-x-1/2 rounded-full bg-[#0e5e80]" style={{ left: `${at(a)}%` }} />
                  {b !== null && <span className="absolute top-0 size-3 -translate-x-1/2 rounded-full bg-[#b8226a]" style={{ left: `${at(b)}%` }} />}
                </div>
              </div>
            );
          })}
          <p className="text-[11px] text-ink-4">
            <span className="text-[#0e5e80]">●</span> as costed · <span className="text-[#b8226a]">●</span> on the supplier&rsquo;s price, before charges ·{" "}
            <span className="text-danger">┆</span> walk-away {walk}%
          </p>
        </section>

        <section className="space-y-3">
          <div>
            <h4 className="mb-1.5 text-[12.5px] font-semibold text-ink">What the landed cost is made of</h4>
            <div className="flex h-3.5">
              {v.cost_mix.map((p, i) => (
                <div key={i} style={{ width: `${Number(p.share ?? 0)}%`, background: KIND_COLOUR[p.kind] ?? "#0e5e80" }} />
              ))}
            </div>
            <ul className="mt-1.5 space-y-0.5 text-[12px]">
              {v.cost_mix.map((p, i) => (
                <li key={i} className="flex justify-between gap-2">
                  <span className="text-ink-2">
                    <span style={{ color: KIND_COLOUR[p.kind] ?? "#0e5e80" }}>■</span> {p.label}
                  </span>
                  <span className="tnum">
                    {decimal(p.amount)} <span className="text-ink-4">({decimalPercent(p.share)})</span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h4 className="mb-1.5 text-[12.5px] font-semibold text-ink">How far a discount can go</h4>
            <div className="relative h-6">
              <div className="absolute inset-x-0 top-3 h-px bg-line" />
              <div className="absolute top-[10px] h-[5px] bg-[#0e5e80]" style={{ left: `${pos(lo)}%`, width: `${pos(Number(h.sale)) - pos(lo)}%` }} />
              <div className="absolute top-0 bottom-0 border-l-2 border-ink" style={{ left: `${pos(lo)}%` }} />
              <div className="absolute top-0 bottom-0 border-l-2 border-dashed border-danger" style={{ left: `${pos(Number(h.walk_away_price))}%` }} />
              <span className="absolute top-1.5 size-3.5 -translate-x-1/2 rounded-full border-2 border-panel bg-danger" style={{ left: `${pos(Number(h.sale))}%` }} />
            </div>
            <p className="text-[12px] text-ink-2">
              Loss below {amount(h.landed, cur)} · walk-away {amount(h.walk_away_price, cur)}. Up to{" "}
              <b>{decimalPercent(h.to_loss_percent)}</b> off before a loss;{" "}
              {toWalk < 0 ? (
                <span className="text-danger">already {Math.abs(toWalk).toFixed(1)}% under the walk-away price.</span>
              ) : (
                <>{toWalk.toFixed(1)}% off reaches the walk-away.</>
              )}
            </p>
          </div>
        </section>

        {v.risks.length > 0 && (
          <section className="lg:col-span-2">
            <h4 className="mb-1.5 text-[12.5px] font-semibold text-ink">Risks and dates</h4>
            <div className="flex flex-wrap gap-1.5">
              {v.risks.map((r, i) => (
                <Badge key={i} tone={r.level === "high" ? "danger" : "neutral"}>
                  {r.label}
                </Badge>
              ))}
            </div>
          </section>
        )}

        {v.offers && v.offers.lines.length > 0 && (
          <section className="lg:col-span-2">
            <h4 className="mb-1.5 text-[12.5px] font-semibold text-ink">
              Chosen supplier against the other offers · cheapest everywhere would save {amount(v.offers.saving, cur)}
            </h4>
            <Grid columns="minmax(0,1fr) 150px 150px 150px">
              <GridHead>
                <Th>Line</Th>
                <Th align="right">Chosen</Th>
                <Th align="right">Cheapest</Th>
                <Th align="right">Dearest</Th>
              </GridHead>
              {v.offers.lines.map((o) => (
                <GridRow key={o.line}>
                  <Td wrap>
                    {o.line} {o.name}
                  </Td>
                  {(
                    [
                      [o.chosen, o.chosen_supplier],
                      [o.cheapest, o.cheapest_supplier],
                      [o.dearest, o.dearest_supplier],
                    ] as const
                  ).map(([price, who], i) => (
                    <Td key={i} align="right" wrap>
                      <Num>{decimal(price)}</Num>
                      <span className="block text-[10.5px] text-ink-4">{who}</span>
                    </Td>
                  ))}
                </GridRow>
              ))}
            </Grid>
          </section>
        )}
      </div>
    </>
  );
}

const OUTCOME: Record<string, string> = { won: "Won", lost: "Lost", open: "Open" };

/** Views 7–10: the win chance, the customer, the same items before, the
 *  supplier's record — each with the number of quotes behind it. */
function HistoryView({ check }: { check: Verification }) {
  const hx = check.figures.history!;
  const cur = check.figures.currency;
  const c = hx.chance;
  return (
    <>
      <Band>History</Band>
      <div className="space-y-3 px-4 py-3 text-[12.5px]">
        {c && (
          <p className="text-ink-2">
            <b className="text-ink">Chance of winning: {(Number(c.probability) * 100).toFixed(0)}%.</b> This customer: {c.customer_won ?? 0} won of{" "}
            {c.customer_decided ?? 0} decided; all customers: {((c.organisation_baseline ?? 0) * 100).toFixed(0)}% of {c.organisation_decided ?? 0}.{" "}
            <span className="text-ink-4">{c.note}</span>
          </p>
        )}
        {hx.margins &&
          (hx.margins.enough ? (
            <div>
              <h4 className="mb-1 font-semibold text-ink">How our past quotes did at each margin</h4>
              {hx.margins.bands
                .filter((b) => b.decided > 0)
                .map((b) => (
                  <div key={b.band} className="grid grid-cols-[110px_minmax(0,1fr)_90px] items-center gap-2 text-[12px]">
                    <span className={b.band === hx.margins!.this_band ? "font-semibold text-ink" : "text-ink-2"}>{b.band}</span>
                    <div className="h-3 bg-panel-2">
                      <div className="h-full bg-[#0e5e80]" style={{ width: `${(b.won / b.decided) * 100}%` }} />
                    </div>
                    <span className="tnum text-right">
                      {Math.round((b.won / b.decided) * 100)}% <span className="text-ink-4">of {b.decided}</span>
                    </span>
                  </div>
                ))}
            </div>
          ) : (
            <p className="text-ink-4">
              Win rate by margin isn&rsquo;t drawn yet: only {hx.margins.decided} of our quotes have a decided outcome in Zoho (it needs 10).
            </p>
          ))}
      </div>
      {hx.customer && (
        <Grid columns="minmax(0,1fr) 70px 60px 60px 60px 130px">
          <GridHead>
            <Th>{hx.customer.name}</Th>
            <Th align="right">Quotes</Th>
            <Th align="right">Won</Th>
            <Th align="right">Lost</Th>
            <Th align="right">Open</Th>
            <Th align="right">Won value</Th>
          </GridHead>
          {(
            [
              ["All time, in Zoho", hx.customer.all],
              ["Last 12 months", hx.customer.last_12_months],
            ] as const
          ).map(([label, n]) => (
            <GridRow key={label}>
              <Td>{label}</Td>
              <Td align="right">
                <Num>{n.quotes}</Num>
              </Td>
              <Td align="right">
                <Num>{n.won}</Num>
              </Td>
              <Td align="right">
                <Num>{n.lost}</Num>
              </Td>
              <Td align="right">
                <Num>{n.open}</Num>
              </Td>
              <Td align="right">
                <Num>{amount(n.won_value, cur)}</Num>
              </Td>
            </GridRow>
          ))}
        </Grid>
      )}
      {hx.customer && (
        <p className="px-4 py-1.5 text-[11.5px] text-ink-4">
          In our system: {hx.customer.ours.quotes} other quote(s) for this customer; {hx.customer.ours.came_back_for_discount} came back for a discount.
        </p>
      )}
      {(hx.items ?? []).length > 0 ? (
        <Grid columns="minmax(0,1fr) 92px minmax(0,1fr) 84px 84px 64px 60px">
          <GridHead>
            <Th>Quoted before</Th>
            <Th>Date</Th>
            <Th>Customer</Th>
            <Th align="right">Cost</Th>
            <Th align="right">Sold at</Th>
            <Th align="right">Margin</Th>
            <Th>Outcome</Th>
          </GridHead>
          {(hx.items ?? []).flatMap((item) =>
            item.past.map((p, i) => (
              <GridRow key={`${item.line}-${i}`}>
                <Td wrap>
                  {i === 0 && <span className="mr-1 font-semibold">{item.part}</span>}
                  <span className="text-ink-3">{p.reference ?? "—"}</span>
                </Td>
                <Td muted>{p.date}</Td>
                <Td wrap muted>
                  {p.customer}
                </Td>
                <Td align="right">
                  <Num>{decimal(p.cost)}</Num>
                </Td>
                <Td align="right">
                  <Num>{decimal(p.sell)}</Num>
                </Td>
                <Td align="right">
                  <Num>{decimalPercent(p.margin_percent)}</Num>
                </Td>
                <Td>{OUTCOME[p.outcome ?? ""] ?? "—"}</Td>
              </GridRow>
            )),
          )}
        </Grid>
      ) : (
        <p className="px-4 py-1.5 text-[11.5px] text-ink-4">None of these part numbers was quoted before.</p>
      )}
      {(hx.suppliers ?? []).length > 0 && (
        <Grid columns="minmax(0,1fr) 110px 70px 56px 56px minmax(0,1.4fr)">
          <GridHead>
            <Th>Supplier</Th>
            <Th align="right">Earlier quotes</Th>
            <Th align="right">Chosen</Th>
            <Th align="right">Won</Th>
            <Th align="right">Lost</Th>
            <Th>Earlier prices for these parts</Th>
          </GridHead>
          {(hx.suppliers ?? []).map((s) => (
            <GridRow key={s.name}>
              <Td wrap>{s.name}</Td>
              <Td align="right">
                <Num>{s.quoted}</Num>
              </Td>
              <Td align="right">
                <Num>{s.chosen}</Num>
              </Td>
              <Td align="right">
                <Num>{s.won}</Num>
              </Td>
              <Td align="right">
                <Num>{s.lost}</Num>
              </Td>
              <Td wrap muted>
                <span className="text-[12px]">
                  {s.earlier_prices.length
                    ? s.earlier_prices
                        .slice(-4)
                        .map((p) => `${p.part} ${decimal(p.price)} (${p.date ?? ""})`)
                        .join(", ")
                    : "none"}
                </span>
              </Td>
            </GridRow>
          ))}
        </Grid>
      )}
      {hx.zoho !== "ok" && <p className="px-4 py-1.5 text-[11.5px] text-ink-4">{hx.zoho}</p>}
    </>
  );
}
