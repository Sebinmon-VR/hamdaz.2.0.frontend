/**
 * The second check of a quote: our recalculation of the cost sheet, and a
 * second model (Claude Haiku) reading the supplier's own documents beside it.
 *
 * Everything here is the server's. Money arrives as decimal strings in
 * `figures` and is only formatted, never worked out.
 */

export type Verdict = "ok" | "check" | "problem";
export type CheckStatus = "pass" | "warn" | "fail" | "skip";
export type Severity = "error" | "warn" | "info";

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

export interface VerificationLine {
  line: number;
  part: string | null;
  name: string;
  quantity: string;
  unit: string | null;
  supplier: string | null;
  supplier_price: string | null;
  supplier_quantity: string | null;
  supplier_unit: string | null;
  supplier_currency: string | null;
  cost: string | null;
  landed: string | null;
  rate: string;
  total: string;
  margin_percent: string | null;
  status: Verdict;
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
  problem: "Mistakes found",
};

export const VERDICT_TONE: Record<Verdict, "positive" | "warn" | "danger"> = {
  ok: "positive",
  check: "warn",
  problem: "danger",
};

export const SEVERITY_TEXT: Record<Severity, string> = {
  error: "Mistake",
  warn: "To check",
  info: "Note",
};

export const SEVERITY_TONE: Record<Severity, "danger" | "warn" | "neutral"> = {
  error: "danger",
  warn: "warn",
  info: "neutral",
};

export const STATUS_TEXT: Record<CheckStatus, string> = {
  pass: "Passed",
  warn: "To check",
  fail: "Mistake",
  skip: "Not checked",
};

export const STATUS_TONE: Record<CheckStatus, "positive" | "warn" | "danger" | "neutral"> = {
  pass: "positive",
  warn: "warn",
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

const ORDER: Record<Severity, number> = { error: 0, warn: 1, info: 2 };

export function byWeight(findings: VerificationFinding[]): VerificationFinding[] {
  return [...findings].sort(
    (a, b) => ORDER[a.severity] - ORDER[b.severity] || (a.line ?? 0) - (b.line ?? 0),
  );
}
