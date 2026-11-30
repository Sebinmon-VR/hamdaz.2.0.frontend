/**
 * The second check of a quote: our recalculation of the cost sheet, and a
 * second model (Claude Haiku) reading the supplier's own documents beside it.
 *
 * Everything here is the server's. Money arrives as decimal strings in
 * `figures` and is only formatted, never worked out.
 */

/**
 * "gap" is a margin gap: nothing is miscalculated, but the margin shown is not
 * the margin on what the supplier charges, and the cost sheet doesn't say why
 * — a charge with no source, a line costed for items it doesn't name. The
 * sender explains it before the quote goes.
 */
export type Verdict = "ok" | "check" | "gap" | "problem";
export type CheckStatus = "pass" | "warn" | "gap" | "fail" | "skip";
export type Severity = "error" | "gap" | "warn" | "info";

export interface VerificationCheck {
  key: string;
  label: string;
  status: CheckStatus;
  detail: string;
}

export interface VerificationFinding {
  severity: Severity;
  title: string;
  detail: string;
  line: number | null;
  /** system: our recalculation; ai: the second model's reading. */
  source: "system" | "ai";
}

export interface SupplierItem {
  part: string | null;
  description: string;
  /** Their price for one, before tax, as printed, in their currency. */
  printed: string;
  /** The same, in the quote's currency, for one of the line's units. */
  each: string;
  basis: "document" | "less tax" | "as read";
  /** own: the row the line was priced from; bundle: another the line covers. */
  role: "own" | "bundle";
}

/**
 * One line, as the check read it. Checks stored before the cost build-up
 * (30 Nov 2026) carry only the older fields, so everything the build-up
 * added is optional.
 */
export interface VerificationLine {
  line: number;
  part: string | null;
  name: string;
  quantity: string;
  unit: string | null;
  supplier: string | null;
  supplier_currency: string | null;
  supplier_items?: SupplierItem[];
  /** The supplier's price for one of our units, every item it covers. */
  supplier_each?: string | null;
  /** Our cost less the supplier's price: the charge on top. */
  charge_each?: string | null;
  charge_note?: string;
  cost: string | null;
  /** Landed cost for one unit. */
  landed: string | null;
  rate: string;
  total: string;
  margin_each?: string | null;
  margin_total?: string | null;
  margin_percent: string | null;
  before_charges_percent?: string | null;
  before_charges_total?: string | null;
  status: Verdict;
  /** Older checks only. */
  supplier_price?: string | null;
}

export interface BuildUpTotals {
  sale: string;
  supplier_goods: string | null;
  charges_in_cost: string | null;
  /** "AED 62.50 a unit", when the lines share a charge. */
  charge: string | null;
  goods_costed: string;
  landed_other: string;
  before_charges: string | null;
  before_charges_percent: string | null;
}

export interface DocumentRow {
  row: number;
  part: string | null;
  description: string;
  quantity: string;
  unit: string | null;
  /** Their price for one as our reading stored it. */
  read: string;
  /** The price used: as printed, before tax. */
  printed: string;
  /** The second reader's figure, when it read one. */
  seen: string | null;
  status: "" | "agrees" | "read with tax" | "differs" | "not on the document";
}

export interface DocumentRead {
  supplier: string;
  currency: string;
  tax_in_reading: string | null;
  read_twice: boolean;
  rows: DocumentRow[];
  charges: { label: string; amount: string }[];
  terms: Record<string, string>;
  total: string | null;
}

/** Views 1–6 of the approver plan, from the quote and its check. */
export interface Insights {
  waterfall: { label: string; amount: string; kind: "total" | "cost" | "charge" | "landed" }[];
  cost_mix: { label: string; amount: string; share: string | null; kind: string }[];
  headroom: {
    sale: string;
    landed: string;
    walk_away_price: string;
    walk_away_percent: string;
    to_loss_percent: string | null;
    to_walk_away_percent: string | null;
    ladder: { discount: string; margin_percent: string | null; status: string }[];
  };
  offers: {
    suppliers: number;
    saving: string;
    lines: {
      line: number;
      name: string;
      chosen: string;
      chosen_supplier: string | null;
      cheapest: string;
      cheapest_supplier: string;
      dearest: string;
      dearest_supplier: string;
      offers: number;
    }[];
  } | null;
  risks: { label: string; level: "high" | "normal" }[];
}

interface Counts {
  quotes: number;
  won: number;
  lost: number;
  open: number;
  won_value: string;
}

/** Views 7–10, from our quote history and Zoho's outcomes. */
export interface History {
  zoho: string;
  error?: string;
  chance: {
    probability: string;
    customer_decided: number | null;
    customer_won: number | null;
    organisation_decided: number | null;
    organisation_baseline: number | null;
    note: string | null;
  } | null;
  customer?: {
    name: string;
    all: Counts;
    last_12_months: Counts;
    last_quoted: string | null;
    ours: { quotes: number; came_back_for_discount: number };
  };
  margins?: {
    decided: number;
    enough: boolean;
    this_band: string | null;
    bands: { band: string; won: number; decided: number }[];
  };
  items?: {
    line: number;
    part: string | null;
    name: string;
    past: {
      date: string | null;
      reference: string | null;
      customer: string | null;
      currency: string | null;
      quantity: string;
      cost: string | null;
      sell: string;
      margin_percent: string | null;
      outcome: "won" | "lost" | "open" | null;
    }[];
  }[];
  suppliers?: {
    name: string;
    quoted: number;
    chosen: number;
    won: number;
    lost: number;
    earlier_prices: { part: string; price: string; currency: string; date: string | null }[];
  }[];
}

export interface VerificationFigures {
  reference: string;
  title: string;
  customer: string;
  currency: string;
  target_margin: string | null;
  walk_away: string;
  sub_total: string;
  tax_label: string;
  tax: string;
  total: string;
  landed: string;
  margin: string;
  margin_percent: string | null;
  suppliers: string[];
  build_up?: BuildUpTotals;
  insights?: Insights;
  history?: History;
  /** The sender's answer to the margin gaps, given on sending. */
  explanation?: { text: string; by: string | null; at: string | null };
  documents?: DocumentRead[];
  lines: VerificationLine[];
}

export interface Verification {
  id: string;
  created_at: string;
  revision: number;
  verdict: Verdict;
  summary: string;
  checks: VerificationCheck[];
  findings: VerificationFinding[];
  figures: VerificationFigures;
  ai_summary: string | null;
  ai_model: string | null;
  ai_note: string | null;
  cost_usd: string;
  checked_by: string | null;
  /** The quote's figures are still the ones this check read. */
  current: boolean;
  errors: number;
  /** Margin gaps; older checks have none. */
  gaps?: number;
  warnings: number;
  sent_anyway_by: string | null;
  sent_anyway_at: string | null;
  emailed_at: string | null;
  emailed_to: string | null;
}

export interface VerificationState {
  latest: Verification | null;
  may_run: boolean;
  ai_enabled: boolean;
  ai_model: string;
}

export const VERDICT_TEXT: Record<Verdict, string> = {
  ok: "No problems found",
  check: "Check before approving",
  gap: "Margin gap — explain before approving",
  problem: "Mistakes found",
};

type Tone = "positive" | "warn" | "danger" | "neutral" | "second";

export const VERDICT_TONE: Record<Verdict, Tone> = {
  ok: "positive",
  check: "warn",
  gap: "second",
  problem: "danger",
};

export const SEVERITY_TEXT: Record<Severity, string> = {
  error: "Mistake",
  gap: "Margin gap",
  warn: "To check",
  info: "Note",
};

export const SEVERITY_TONE: Record<Severity, Tone> = {
  error: "danger",
  gap: "second",
  warn: "warn",
  info: "neutral",
};

export const STATUS_TEXT: Record<CheckStatus, string> = {
  pass: "Passed",
  warn: "To check",
  gap: "Margin gap",
  fail: "Mistake",
  skip: "Not checked",
};

export const STATUS_TONE: Record<CheckStatus, Tone> = {
  pass: "positive",
  warn: "warn",
  gap: "second",
  fail: "danger",
  skip: "neutral",
};

/** "anthropic:claude-haiku-5-5" → "Claude Haiku 5.5". */
export function modelName(who: string | null | undefined): string | null {
  if (!who) return null;
  const id = who.split(":").pop() ?? who;
  const m = /^claude-(haiku|sonnet|opus)-(\d+)-(\d+)$/.exec(id);
  if (!m) return id;
  return `Claude ${m[1][0].toUpperCase()}${m[1].slice(1)} ${m[2]}.${m[3]}`;
}

const ORDER: Record<Severity, number> = { error: 0, gap: 1, warn: 2, info: 3 };

export function byWeight(findings: VerificationFinding[]): VerificationFinding[] {
  return [...findings].sort(
    (a, b) => ORDER[a.severity] - ORDER[b.severity] || (a.line ?? 0) - (b.line ?? 0),
  );
}
