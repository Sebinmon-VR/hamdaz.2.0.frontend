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
  const text =
    check.errors > 0
      ? `${check.errors} mistake${check.errors > 1 ? "s" : ""}`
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
  const cur = fig.currency;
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

      {/* ── line by line ── */}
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
              <GridRow
                key={line.line}
                tone={
                  line.status === "problem" ? "danger" : line.status === "check" ? "warn" : undefined
                }
              >
                <Td muted>
                  <Num muted>{line.line}</Num>
                </Td>
                <Td wrap>
                  {line.part && !line.name.includes(line.part) && (
                    <span className="mr-1.5 font-semibold">{line.part}</span>
                  )}
                  <span className="text-ink-2">{line.name}</span>
                  {line.supplier && (
                    <span className="block text-[11px] text-ink-4">from {line.supplier}</span>
                  )}
                </Td>
                <Td align="right">
                  <Num>
                    {decimal(line.quantity, { min: 0 })} {line.unit ?? ""}
                  </Num>
                </Td>
                <Td align="right">
                  <Num>
                    {line.supplier_price !== null
                      ? amount(line.supplier_price, line.supplier_currency)
                      : "—"}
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
                <Td>
                  <span
                    className={clsx(
                      "text-[11.5px] font-semibold",
                      line.status === "problem" && "text-danger",
                      line.status === "check" && "text-warn",
                      line.status === "ok" && "text-positive",
                    )}
                  >
                    {line.status === "problem" ? "Mistake" : line.status === "check" ? "Check" : "OK"}
                  </span>
                </Td>
              </GridRow>
            ))}
            <GridRow strong>
              <Td />
              <Td>
                Total incl. {fig.tax_label} · landed {amount(fig.landed, cur)} · margin{" "}
                {decimalPercent(fig.margin_percent)}
              </Td>
              <Td />
              <Td />
              <Td />
              <Td />
              <Td align="right">
                <Num strong>{decimal(fig.total)}</Num>
              </Td>
              <Td />
              <Td />
            </GridRow>
          </Grid>
        </div>
      </div>
    </>
  );
}
