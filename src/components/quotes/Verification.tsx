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
