"use client";

/**
 * The quote agent. It takes no room on the page.
 *
 * Before the quote has lines: "Fill with the agent" opens a full page. The supplier's quote is sent through the same
 * upload as the page (the comparison's own reader reads it), the agent asks what this quote needs decided — each
 * question built from the quote's own data, with one-tap answers and a box for your own — then fills the page with
 * its pointers: it prices the lines through the comparison, types freight, duty, charges, delivery and validity into
 * the page's own fields, and saves with the page's own Save.
 *
 * Once the quote has lines: a round icon. Ask about the quote, or say what to change; the change is made on the page
 * the same way and saved, and can be undone. It never sends the quote for approval: it only points at the button.
 *
 * Understanding is rules only (no model). Everything it does goes through the page's own inputs, so the page's own
 * checks and its own Save apply exactly as when a person types.
 *
 * A super admin switches it off for everyone on the admin page "Agent". It shows only while that switch reads
 * on, so a switch that cannot be read (an older backend, an error) keeps it hidden. Open pages follow within a minute.
 */
import { type PointerEvent as ReactPointerEvent, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import useSWR from "swr";
import clsx from "clsx";
import { ArrowRight, Check, Loader2, Maximize2, Minimize2, Paperclip, Send, TriangleAlert, Undo2, Upload, X } from "lucide-react";
import { DEFAULT_AVATAR } from "@/lib/agents";
import { AgentAvatar } from "@/components/agents/AgentAvatar";
import { AgentHello, mayHello } from "@/components/agent/AgentHello";
import { startKey } from "@/components/agent/CreateWithAgent";
import { Button } from "@/components/ui/controls";
import { api, ApiError } from "@/lib/api";
import type { AnalysisOffer, QuoteAgentSettingsOut, QuoteRequestOut, SupplierQuoteRow } from "@/lib/types";

/* ── the four agents ──────────────────────────────────────────────────────────────────────────────────────────── */
const AG = { reader: ["Reader", "#8b8af0"], costing: ["Costing", "#e2a63f"], pricing: ["Pricing", "#34c98a"], checker: ["Checker", "#f2694f"] } as const;
type Agent = keyof typeof AG;
const KEYS = Object.keys(AG) as Agent[];
const SPEEDS: [number, string][] = [[0.5, "0.5×"], [1, "1×"], [2, "2×"], [4, "4×"], [0, "Instant"]];
const ACCEPT = ".pdf,.xlsx,.xls,.csv,.docx,.png,.jpg,.jpeg,.webp";

/* ── small helpers ────────────────────────────────────────────────────────────────────────────────────────────── */
const fmt = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const n2 = (v: unknown) => { const x = Number(v); return Number.isFinite(x) ? x : 0; };
const day = (n: number) => new Date(Date.now() + n * 864e5);
const iso = (d: Date) => d.toISOString().slice(0, 10);
const nice = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const daysUntil = (d: string) => Math.round((Date.parse(d) - Date.now()) / 864e5);
const sleepReal = (ms: number) => new Promise((r) => setTimeout(r, ms));
function dateIn(t: string): Date | null {
  const m = t.match(/\d{4}-\d{2}-\d{2}|\d{1,2}\s+[a-z]{3,9},?\s+\d{4}|[a-z]{3,9}\s+\d{1,2},?\s+\d{4}/i);
  if (!m) return null;
  const d = new Date(m[0].replace(",", ""));
  return Number.isNaN(+d) ? null : d;
}
/** "10 to 12 weeks", "30 days", "1 month", "valid until 31 Dec 2026", "ex-stock" → days (the longest one said). */
function textDays(s: string | null | undefined): number | null {
  if (!s) return null;
  const t = s.toLowerCase();
  if (/ex-?stock|from stock|immediate/.test(t)) return 1;
  const d = dateIn(t);
  if (d) return Math.max(0, Math.round((+d - Date.now()) / 864e5));
  const ns = [...t.matchAll(/\d+(?:\.\d+)?/g)].map((m) => Number(m[0]));
  if (!ns.length) return null;
  return Math.round(Math.max(...ns) * (/month/.test(t) ? 30 : /week|wk/.test(t) ? 7 : 1));
}
function nums(t: string) {
  return [...t.matchAll(/(usd|\$|eur|€|gbp|£|aed|dhs?)?\s*(\d[\d,]*(?:\.\d+)?)\s*(%|percent|usd|eur|gbp|aed|dhs?|days?|weeks?|wks?|months?)?/gi)]
    .map((m) => ({ v: parseFloat(m[2].replace(/,/g, "")), unit: (m[3] || "").toLowerCase(), foreign: /usd|\$|eur|€|gbp|£/i.test((m[1] || "") + (m[3] || "")) }));
}
function daysIn(t: string): number | null {
  const d = dateIn(t);
  if (d) return Math.round((+d - Date.now()) / 864e5);
  const x = nums(t)[0];
  if (!x) return null;
  return Math.round(x.v * (/month/.test(x.unit) || /month/.test(t) ? 30 : /w/.test(x.unit) || /week/.test(t) ? 7 : 1));
}

/* ── reading the quote ────────────────────────────────────────────────────────────────────────────────────────── */
/** The offer the quote is (or will mostly be) priced from. */
function mainOffer(q: QuoteRequestOut): SupplierQuoteRow | null {
  const offers = q.supplier_quotes ?? [];
  if (!offers.length) return null;
  const id = q.selected_supplier_quote_id ?? q.comparison?.cheapest_supplier?.quote_id;
  return offers.find((o) => o.id === id) ?? [...offers].sort((a, b) => b.items.length - a.items.length)[0];
}
function figures(q: QuoteRequestOut) {
  const sale = n2(q.total_excl_tax), landed = n2(q.bid?.landed?.total), vat = n2(q.tax_total), total = n2(q.total);
  return { sale, landed, vat, total, gp: sale - landed, pct: sale ? ((sale - landed) / sale) * 100 : 0 };
}
const DELIVERED = /\b(dap|ddp|dpu|cip|cpt|delivered|to site|door ?to ?door|free delivery)\b/i;
const isImport = (q: QuoteRequestOut) => (q.trade_direction_effective ?? q.trade_direction_detected ?? "") === "import";
const dutyFree = (q: QuoteRequestOut) => ["local", "export"].includes(q.trade_direction_effective ?? "");
function cheapestOf(offers: AnalysisOffer[]) {
  return offers.find((o) => o.is_best) ?? [...offers].sort((a, b) => n2(a.unit_price) - n2(b.unit_price))[0];
}
/** The things worth a second look, from the quote as saved, plus what was said along the way. */
function headsUp(q: QuoteRequestOut, notes: string[]): string[] {
  const o = mainOffer(q), S = o?.supplier_name ?? "The supplier", out: string[] = [];
  const exp = q.expiry_date ? daysUntil(q.expiry_date) : null, held = textDays(o?.validity);
  if (exp !== null && held !== null && exp > held) out.push(`It's valid ${exp} days, until ${nice(new Date(q.expiry_date!))}, but ${S} holds their price ${o?.validity}. Ask them to hold it that long.`);
  const lead = textDays(o?.delivery_time);
  if (q.requested_delivery_date && lead !== null) {
    const spare = daysUntil(q.requested_delivery_date) - lead;
    if (spare < 0) out.push(`${S} needs ${o?.delivery_time}: about ${-spare} days later than the customer's ${nice(new Date(q.requested_delivery_date))}.`);
    else if (spare < 14) out.push(`Only about ${spare} days to spare on delivery: ${S} needs ${o?.delivery_time}, the customer wants it by ${nice(new Date(q.requested_delivery_date))}.`);
  }
  const seen: Record<string, number[]> = {};
  (q.items ?? []).forEach((it, i) => { const c = (it.item_code ?? "").trim(); if (c) (seen[c] ??= []).push(i + 1); });
  Object.entries(seen).filter(([, l]) => l.length > 1).forEach(([c, l]) => out.push(`Lines ${l.join(" and ")} are the same part (${c}).`));
  (q.comments ?? []).filter((c) => c.is_open).forEach((c) => out.push(`${c.author_name ?? "Someone"} asked: "${c.body}"`));
  const f = figures(q), walk = n2(q.walk_away_margin_percent), comfy = n2(q.comfortable_margin_percent);
  if (f.sale && walk && f.pct < walk) out.push(`The margin, ${f.pct.toFixed(1)}%, is under the ${walk}% walk-away.`);
  else if (f.sale && comfy && f.pct < comfy) out.push(`The margin, ${f.pct.toFixed(1)}%, is under the comfortable ${comfy}%.`);
  return [...out, ...notes];
}

/* ── what the agent can do on the page ────────────────────────────────────────────────────────────────────────── */
type Where = "origin" | "destination";
type FieldLabel = "Freight charges" | "Documentation charges" | "Duty charges" | "Duty rate";
type Act =
  | { k: "margin"; v: number }
  | { k: "field"; label: FieldLabel; v: string }
  | { k: "details"; label: "Delivery terms" | "Valid until"; v: string }
  | { k: "addCost"; stage: Where; label: string; amount: number; basis: string }
  | { k: "removeCost"; label: string; stage: Where; amount: number }
  | { k: "editCost"; label: string; amount: number }
  | { k: "runCheck" }
  | { k: "pointSend" };
const actAgent = (a: Act): Agent => (a.k === "margin" ? "pricing" : a.k === "details" || a.k === "pointSend" || a.k === "runCheck" ? "checker" : "costing");
/** Saved with the page's Save; the others only point, or start something of their own. */
const saves = (acts: Act[]) => acts.some((a) => a.k !== "pointSend" && a.k !== "runCheck");
function actSay(a: Act, cur: string): string {
  switch (a.k) {
    case "margin": return `sets the margin to ${a.v}%`;
    case "field": return a.label === "Duty rate" ? `sets the duty rate to ${a.v || 0}%` : a.v.trim() ? `puts ${cur} ${fmt(n2(a.v))} in ${a.label}` : `clears ${a.label}`;
    case "details": return a.label === "Valid until" ? (a.v ? `makes it valid until ${nice(new Date(a.v))}` : "clears Valid until") : `puts "${a.v}" in the delivery terms`;
    case "addCost": return `adds ${a.label}, ${cur} ${fmt(a.amount)}, as a cost ${a.stage === "origin" ? "before" : "after"} arrival`;
    case "removeCost": return `removes ${a.label}`;
    case "editCost": return `sets ${a.label} to ${cur} ${fmt(a.amount)}`;
    case "runCheck": return "runs the verification check";
    case "pointSend": return "points at Send for approval";
  }
}

/* ── understanding what is typed: rules only ──────────────────────────────────────────────────────────────────── */
const RX = {
  undo: /^\s*(undo|revert|put (it|that|them) back|go back)\b/,
  send: /send (it |this )?(for|to) (approval|the approvers?)|\bsubmit\b/,
  whatIf: /what if|what about|how about|\bif (we|i)\b|what would/,
  question: /\?|^\s*(what|why|how|show|tell|explain|is|are|do|does|can|which|where|when|who|should|any)\b/,
  supplier: /\b(supplier|vendor|they)\b.*\b(deliver|handle|pay|includ|free|cover|bear|absorb|take care|clear|arrange)|free delivery|delivery (is )?free|included in (their|the) price|\bddp\b/,
  customer: /\b(customer|client|buyer)\b.*\b(collect|pick|pay|handle|arrange|clear)|\bcollects?\b/,
  margin: /\bmargin|mark-?up/,
  price: /selling price|\bprice\b|sell (it )?(at|for)|quote (it )?(at|for)/,
  freight: /freight|shipping|transport|courier|delivery (charge|cost|fee)s?/,
  duty: /\bduty|duties|customs|\bddp\b/,
  docs: /document|paperwork|certificate|legali[sz]/,
  other: /packing|packaging|install|commission|insurance|handling|bank charge|labou?r|crane|loading|testing|training|survey|travel|accommodation|\b(charge|cost|fee)\b/,
  remove: /\b(remove|delete|drop|take (out|off)|get rid of)\b/,
  valid: /valid|validity|expir/,
  delivery: /deliver|lead ?time/,
  setVerb: /\b(set|make|change|put|use|go|give|lower|reduce|raise|increase|decrease|cut|bump|to|at)\b/,
  up: /\b(increase|raise|up|bump|add)\b.*\bby\b/,
  down: /\b(reduce|lower|decrease|cut|down|drop)\b.*\bby\b/,
  breakdown: /break ?down|build[- ]?up|how (is|was) (the |this )?(price|cost)|explain (the )?(price|cost)|where does|built/,
  check: /check|risk|wrong|look at|issue|problem|anything|concern|missing|red flag/,
  supplierQ: /supplier|payment|warranty|incoterm|\bexw\b|contact/,
  figures: /price|cost|total|profit|margin|how much|vat|landed|selling/,
  help: /^\s*(help|what can you do|hi|hello|hey)\b/,
};
const OTHER: [RegExp, string, Where][] = [
  [/packing|packaging/, "Packing", "origin"], [/insurance/, "Insurance", "origin"], [/handling/, "Handling", "origin"],
  [/install/, "Installation", "destination"], [/commission/, "Commissioning", "destination"], [/bank charge/, "Bank charge", "destination"],
  [/labou?r/, "Labour", "destination"], [/crane/, "Crane hire", "destination"], [/loading/, "Loading and unloading", "destination"],
  [/testing/, "Testing", "destination"], [/training/, "Training", "destination"], [/survey/, "Site survey", "destination"],
  [/travel/, "Travel", "destination"], [/accommodation/, "Accommodation", "destination"],
];
function otherCharge(t: string): { label: string; stage: Where } {
  for (const [rx, label, stage] of OTHER) if (rx.test(t)) return { label, stage };
  const m = t.match(/(?:add|include|put)\s+(?:an?\s+|the\s+)?([a-z][a-z ]{1,30}?)\s+(?:charge|cost|fee)/);
  return { label: m ? `${cap(m[1].trim())} charge` : "Other charge", stage: "destination" };
}
function deliveryText(raw: string): string {
  const t = raw.replace(/^.*?\b(deliver(y)?( terms?)?|lead ?time)\b\s*(to|as|is|in|within|:|should be)?\s*/i, "").replace(/[.\s]+$/, "").trim();
  if (!t) return "";
  if (/^\d/.test(t) && /weeks?|days?/.test(t) && !/from|after/.test(t)) return `${t} from PO`;
  return cap(t);
}

/** POST /quote-requests/{id}/agent-chat: the model's reply and the changes it asks for, already checked server-side. */
interface AgentActionOut { kind: string; value?: number | string | null; label?: string | null; amount?: number | null; stage?: string | null }
interface AgentChatOut { reply: string; actions: AgentActionOut[]; who?: string | null }
function toActs(list: AgentActionOut[], q: QuoteRequestOut): Act[] {
  const out: Act[] = [], f = figures(q);
  for (const a of list) {
    const v = n2(a.value), label = (a.label ?? "").trim();
    switch (a.kind) {
      case "margin": out.push({ k: "margin", v }); break;
      case "selling_price": if (v > f.landed && f.landed > 0) out.push({ k: "margin", v: Math.round((1 - f.landed / v) * 10000) / 100 }); break;
      case "freight": out.push({ k: "field", label: "Freight charges", v: String(v) }); break;
      case "documentation": out.push({ k: "field", label: "Documentation charges", v: String(v) }); break;
      case "duty_rate": out.push({ k: "field", label: "Duty charges", v: "" }, { k: "field", label: "Duty rate", v: String(v) }); break;
      case "duty_amount": out.push({ k: "field", label: "Duty charges", v: a.value == null ? "" : String(v) }); break;
      case "add_cost": if (label) out.push({ k: "addCost", stage: a.stage === "origin" ? "origin" : "destination", label, amount: n2(a.amount), basis: "Added by the agent" }); break;
      case "edit_cost": if (label) out.push({ k: "editCost", label, amount: n2(a.amount) }); break;
      case "remove_cost": {
        const row = (q.cost_lines ?? []).find((c) => (c.label ?? "").toLowerCase() === label.toLowerCase());
        if (label) out.push({ k: "removeCost", label: row?.label ?? label, stage: (row?.stage as Where) ?? "destination", amount: n2(row?.amount_base) });
        break;
      }
      case "delivery_terms": if (typeof a.value === "string" && a.value.trim()) out.push({ k: "details", label: "Delivery terms", v: a.value.trim() }); break;
      case "valid_until": if (typeof a.value === "string") out.push({ k: "details", label: "Valid until", v: a.value }); break;
      case "run_check": out.push({ k: "runCheck" }); break;
      case "point_send": out.push({ k: "pointSend" }); break;
    }
  }
  return out;
}

type Pending = { kind: "freight" } | { kind: "duty" } | { kind: "cost"; label: string; stage: Where } | null;
interface CMsg { me?: boolean; agent?: Agent; text: string; rows?: [string, string][]; list?: string[]; chips?: string[]; undo?: Act[]; added?: string[] }
const SUGGEST = ["How is the price built?", "What should I check?", "What if the margin is 25%?", "Add packing 75", "Make it valid 60 days"];
const CAN = "I can answer about this quote (the price and how it's built, the margin, the charges, delivery, validity, the supplier, what to check) and change it: the margin or selling price, freight, duty, documentation, other charges like packing or installation, the delivery terms and the validity. Sending it for approval stays with you.";

function understand(text: string, q: QuoteRequestOut, pending: Pending): { msgs: CMsg[]; acts: Act[]; pending: Pending; notes: string[] } {
  const msgs: CMsg[] = [], acts: Act[] = [], notes: string[] = [];
  let next: Pending = null;
  const f = figures(q), o = mainOffer(q), S = o?.supplier_name ?? "The supplier", cur = q.currency || "AED";
  const fx = o && o.currency !== cur ? n2(o.fx_rate) : 0;
  const amt = (x: { v: number; foreign: boolean }) => (x.foreign && fx ? Math.round(x.v * fx * 100) / 100 : x.v);
  const fxSay = (x: { v: number; foreign: boolean }) => (x.foreign && fx ? `${o!.currency} ${fmt(x.v)} is ${cur} ${fmt(amt(x))} at ${fx}.` : "");
  const parts = text.replace(/loading and unloading/gi, "loading-unloading").split(/\s*(?:;|\n|,(?=\s*[a-z])|\band then\b|\band also\b|\bthen\b|\band\b|\balso\b)\s*/i).filter((p) => p.trim());
  for (const raw of parts) {
    const t = raw.toLowerCase().trim(), n = nums(t), ask = RX.question.test(t), sup = RX.supplier.test(t) || (!!o && t.includes(o.supplier_name.toLowerCase().split(" ")[0]) && /deliver|includ|free|clear|handle|cover/.test(t));
    if (RX.help.test(t)) { msgs.push({ agent: "reader", text: CAN, chips: SUGGEST }); continue; }
    if (RX.send.test(t)) { acts.push({ k: "pointSend" }); continue; }
    if (RX.whatIf.test(t) && n.length && (RX.margin.test(t) || n[0].unit === "%")) {
      const m = n[0].v, sale = f.landed / (1 - m / 100);
      msgs.push({ agent: "pricing", text: `At ${m}%, the selling price would be ${cur} ${fmt(sale)} before VAT, profit ${cur} ${fmt(sale - f.landed)} (now ${f.pct.toFixed(1)}%, ${cur} ${fmt(f.sale)}).`, chips: [`Set the margin to ${m}%`] });
      continue;
    }
    if (RX.remove.test(t) && !RX.margin.test(t)) {
      const row = (q.cost_lines ?? []).find((c) => c.label && t.includes(c.label.toLowerCase().split(" ")[0]));
      if (row) { acts.push({ k: "removeCost", label: row.label, stage: (row.stage as Where) ?? "destination", amount: n2(row.amount_base) }); continue; }
      if (RX.freight.test(t)) { acts.push({ k: "field", label: "Freight charges", v: "0" }); continue; }
      if (RX.duty.test(t)) { acts.push({ k: "field", label: "Duty charges", v: "" }, { k: "field", label: "Duty rate", v: "0" }); continue; }
    }
    if (RX.margin.test(t) && n.length && !ask) {
      const now = Math.round(f.pct * 100) / 100;
      let m = n[0].v;
      if (RX.up.test(t)) m = now + n[0].v; else if (RX.down.test(t)) m = now - n[0].v;
      if (/mark-?up/.test(t)) { const mk = m; m = Math.round((mk / (100 + mk)) * 10000) / 100; msgs.push({ agent: "pricing", text: `A ${mk}% markup is a ${m}% margin on the selling price.` }); }
      acts.push({ k: "margin", v: Math.round(m * 100) / 100 });
      continue;
    }
    if (RX.price.test(t) && n.length && RX.setVerb.test(t) && !ask && !RX.freight.test(t)) {
      const target = amt(n[n.length - 1]), m = Math.round((1 - f.landed / target) * 10000) / 100;
      if (target <= f.landed) msgs.push({ agent: "pricing", text: `${cur} ${fmt(target)} is under the landed cost, ${cur} ${fmt(f.landed)}: we'd lose ${cur} ${fmt(f.landed - target)}. I won't set that unless you say so.`, chips: [`Set the margin to ${m}%`] });
      else { msgs.push({ agent: "pricing", text: `${cur} ${fmt(target)} before VAT is a ${m}% margin.` }); acts.push({ k: "margin", v: m }); }
      continue;
    }
    if (RX.margin.test(t)) {
      msgs.push({ agent: "pricing", text: `The margin is ${f.pct.toFixed(1)}%: selling ${cur} ${fmt(f.sale)} on a landed cost of ${cur} ${fmt(f.landed)}, profit ${cur} ${fmt(f.gp)}.${q.walk_away_margin_percent ? ` Walk-away is ${n2(q.walk_away_margin_percent)}%` : ""}${q.comfortable_margin_percent ? `, comfortable ${n2(q.comfortable_margin_percent)}%.` : ""}`, chips: ["What if the margin is 20%?", "What if the margin is 25%?"] });
      continue;
    }
    const isFreight = RX.freight.test(t) || ((sup || RX.customer.test(t)) && /deliver|collect|pick/.test(t) && !RX.other.test(t) && !RX.duty.test(t)) || (pending?.kind === "freight" && !RX.other.test(t) && !RX.duty.test(t));
    if (isFreight && ask && !sup && !RX.customer.test(t)) { msgs.push({ agent: "costing", text: `Freight is ${q.freight_charges ? `${cur} ${fmt(n2(q.freight_charges))}` : "not set by us"}. ${S}'s price is ${o?.incoterms ?? "without delivery terms"}.` }); continue; }
    if (isFreight) {
      if (sup) { acts.push({ k: "field", label: "Freight charges", v: "0" }); notes.push(`${S} delivers in their price: get that in writing${o?.incoterms ? `, their quote says ${o.incoterms}` : ""}.`); msgs.push({ agent: "costing", text: `${S} delivers, so no freight in our cost. I'll keep a note to get that in writing.` }); continue; }
      if (RX.customer.test(t)) { acts.push({ k: "field", label: "Freight charges", v: "0" }); notes.push("The customer collects: say so in the terms."); msgs.push({ agent: "costing", text: "The customer collects, so no freight in our cost. I'll note to say so in the terms." }); continue; }
      if (n.length) { if (fxSay(n[0])) msgs.push({ agent: "costing", text: fxSay(n[0]) }); acts.push({ k: "field", label: "Freight charges", v: String(amt(n[0])) }); continue; }
      msgs.push({ agent: "costing", text: "How much is the freight, or who handles it?", chips: [`Freight ${cur} 150`, `${S} delivers, in their price`, "The customer collects"] });
      next = { kind: "freight" };
      continue;
    }
    if (RX.duty.test(t) || (pending?.kind === "duty" && !RX.other.test(t))) {
      if (ask) { msgs.push({ agent: "costing", text: `${dutyFree(q) ? `This quote is ${q.trade_direction_effective}, so no duty is counted.` : `Duty is ${n2(q.customs_duty_percent)}% of the value on arrival, freight included.`}${q.trade_direction_reason ? ` ${q.trade_direction_reason}.` : ""} If the supplier delivers duty paid (DDP) or there's no duty, tell me and I'll set it to 0.` }); continue; }
      if (sup) { acts.push({ k: "field", label: "Duty charges", v: "" }, { k: "field", label: "Duty rate", v: "0" }); notes.push(`${S} clears customs (DDP): get that in writing.`); msgs.push({ agent: "costing", text: `${S} clears customs, so no duty in our cost. I'll note to get that in writing.` }); continue; }
      if (RX.customer.test(t)) { acts.push({ k: "field", label: "Duty charges", v: "" }, { k: "field", label: "Duty rate", v: "0" }); notes.push("The customer pays the duty: say so in the terms."); continue; }
      if (/\b(no|free ?zone|exempt|none|zero|remove)\b/.test(t)) { acts.push({ k: "field", label: "Duty charges", v: "" }, { k: "field", label: "Duty rate", v: "0" }); continue; }
      if (n.length) {
        if (n[0].unit === "%" || n[0].unit === "percent" || (!n[0].foreign && !/aed|dhs?/.test(n[0].unit) && n[0].v <= 30)) { acts.push({ k: "field", label: "Duty charges", v: "" }, { k: "field", label: "Duty rate", v: String(n[0].v) }); continue; }
        acts.push({ k: "field", label: "Duty charges", v: String(amt(n[0])) });
        continue;
      }
      msgs.push({ agent: "costing", text: "What duty should I put in?", chips: ["5% duty", `No duty: ${S} clears customs`, "No duty"] });
      next = { kind: "duty" };
      continue;
    }
    if (RX.docs.test(t) && n.length && !ask) { acts.push({ k: "field", label: "Documentation charges", v: String(amt(n[0])) }); continue; }
    const isCost = (RX.other.test(t) && !RX.delivery.test(t) && !RX.breakdown.test(t)) || pending?.kind === "cost";
    if (isCost && !ask && (n.length || sup || RX.customer.test(t) || /\badd\b/.test(t))) {
      const c = pending?.kind === "cost" && !RX.other.test(t.replace(/\b(charge|cost|fee)\b/g, "")) ? { label: pending.label, stage: pending.stage } : otherCharge(t);
      if (sup) { notes.push(`${c.label}: ${S} includes it in their price. Get that in writing.`); msgs.push({ agent: "costing", text: `${S} covers ${c.label.toLowerCase()}, so nothing to add. I'll keep a note to get that in writing.` }); continue; }
      if (RX.customer.test(t)) { notes.push(`${c.label}: the customer handles it. Say so in the terms.`); msgs.push({ agent: "costing", text: `The customer handles ${c.label.toLowerCase()}, so nothing to add. I'll note to say so in the terms.` }); continue; }
      if (!n.length) { msgs.push({ agent: "costing", text: `How much for ${c.label.toLowerCase()}? Or tell me if the supplier or the customer covers it.` }); next = { kind: "cost", ...c }; continue; }
      const pctRow = n[0].unit === "%" || n[0].unit === "percent", base = f.landed || n2(q.bid?.landed?.principal_value);
      const amount = pctRow ? Math.round(base * n[0].v) / 100 : amt(n[0]);
      acts.push({ k: "addCost", stage: c.stage, label: c.label, amount, basis: pctRow ? `${n[0].v}% of ${cur} ${fmt(base)}` : n[0].foreign && fx ? `${o!.currency} ${fmt(n[0].v)} at ${fx}` : "Added by the agent" });
      continue;
    }
    if (RX.valid.test(t)) {
      const d = ask ? null : daysIn(t);
      if (d === null) { const e = q.expiry_date ? new Date(q.expiry_date) : null; msgs.push({ agent: "checker", text: e ? `It's valid until ${nice(e)}, ${daysUntil(q.expiry_date!)} days.${o?.validity ? ` ${S} holds their price ${o.validity}.` : ""}${q.bid_validity_days ? ` The RFP asks for ${q.bid_validity_days} days.` : ""}` : "No validity set yet.", chips: ["Make it valid 30 days", "Make it valid 90 days"] }); continue; }
      acts.push({ k: "details", label: "Valid until", v: iso(day(d)) });
      const held = textDays(o?.validity);
      if (held !== null && d > held) notes.push(`Ask ${S} to hold their price ${d} days; they hold it ${o?.validity}.`);
      continue;
    }
    if (RX.delivery.test(t)) {
      if (ask) { msgs.push({ agent: "checker", text: `The delivery terms say "${q.delivery_terms || "nothing yet"}".${o?.delivery_time ? ` ${S} needs ${o.delivery_time}.` : ""}${q.requested_delivery_date ? ` The customer wants it by ${nice(new Date(q.requested_delivery_date))}.` : ""}` }); continue; }
      const v = deliveryText(raw);
      if (v) { acts.push({ k: "details", label: "Delivery terms", v }); continue; }
    }
    if (n.length && !ask) { msgs.push({ agent: "reader", text: `What is ${raw.trim()} for?`, chips: [`Set the margin to ${n[0].v}%`, `Freight ${cur} ${n[0].v}`, `Add packing ${n[0].v}`] }); continue; }
    if (RX.breakdown.test(t)) {
      const els = q.bid?.landed?.elements ?? [];
      msgs.push({ agent: "costing", text: `How the price is built, in ${cur}:`, rows: [...els.map((e) => [e.label, fmt(n2(e.amount_base))] as [string, string]), ["Landed cost", fmt(f.landed)], [`Margin ${f.pct.toFixed(1)}%`, fmt(f.gp)], ["Selling, before VAT", fmt(f.sale)], ["VAT", fmt(f.vat)], ["Total", fmt(f.total)]] });
      continue;
    }
    if (RX.check.test(t)) { const h = headsUp(q, []); msgs.push({ agent: "checker", text: h.length ? `${h.length} things to look at:` : "Nothing stands out.", list: h }); continue; }
    if (RX.supplierQ.test(t) || /lead ?time/.test(t) || (o && t.includes(o.supplier_name.toLowerCase().split(" ")[0]))) {
      msgs.push({ agent: "reader", text: o ? `${o.supplier_name}${o.quote_number ? `, quote ${o.quote_number}` : ""}:` : "No supplier quote yet.", rows: o ? ([["Price basis", o.incoterms], ["Delivery", o.delivery_time], ["Holds the price", o.validity], ["Payment", o.payment_terms], ["Warranty", o.warranty], ["Contact", o.contact]].filter(([, v]) => v) as [string, string][]) : undefined });
      continue;
    }
    if (RX.figures.test(t)) {
      msgs.push({ agent: "pricing", text: "Where the quote stands:", rows: [["Landed cost", `${cur} ${fmt(f.landed)}`], ["Selling, before VAT", `${cur} ${fmt(f.sale)}`], ["VAT", `${cur} ${fmt(f.vat)}`], ["Total", `${cur} ${fmt(f.total)}`], ["Profit", `${cur} ${fmt(f.gp)} · ${f.pct.toFixed(1)}%`]] });
      continue;
    }
    msgs.push({ agent: "reader", text: `I didn't follow "${raw.trim()}". ${CAN}`, chips: SUGGEST.slice(0, 3) });
  }
  return { msgs, acts, pending: next, notes };
}

/* ── the questions before filling, from this quote's own data ─────────────────────────────────────────────────── */
type QKey = "pick" | "freight" | "duty" | "others" | "delivery" | "validity" | "margin" | "dupes";
interface Opt { label: string; value: string; best?: boolean; ask?: string; note?: string }
interface Q { key: QKey; agent: Agent; text: string; why?: string; options: Opt[]; placeholder: string }
function buildQuestions(q: QuoteRequestOut): Q[] {
  const o = mainOffer(q), S = o?.supplier_name ?? "the supplier", cur = q.currency || "AED", out: Q[] = [];
  const groups = q.comparison?.groups ?? [], suppliers = q.comparison?.suppliers ?? [];
  const contested = groups.filter((g) => g.offers.filter((x) => x.item_id).length > 1).length;
  if (contested) out.push({ key: "pick", agent: "pricing", text: `${suppliers.length} suppliers quoted, and ${contested} line${contested === 1 ? " has" : "s have"} more than one price. How should I choose?`, why: "Lines only one supplier quoted are taken from them.", placeholder: "Your own, e.g. all from one supplier",
    options: [{ label: "The cheapest for each line", value: "cheapest", best: true }, ...suppliers.map((s) => ({ label: `All from ${s.supplier_name}`, value: `all:${s.quote_id}` })), { label: "I'll choose myself", value: "self" }] });
  const place = q.incoterm_place ? ` to ${q.incoterm_place}` : "";
  const theirFreight = n2(o?.freight) + (o?.charges ?? []).filter((c) => /freight|delivery|shipping/i.test(`${c.kind} ${c.label ?? ""}`) && !c.included).reduce((s, c) => s + n2(c.amount), 0);
  if (theirFreight > 0) out.push({ key: "freight", agent: "costing", text: `${S} charges ${o?.currency} ${fmt(theirFreight)} for freight. What should I do?`, placeholder: "Your own: an amount, or who handles it",
    options: [{ label: `Keep ${S}'s freight`, value: "keep", best: true }, { label: "We arrange it instead", value: "ours", ask: `How much freight should I put in, in ${cur}?` }, { label: "The customer collects", value: "0", note: "The customer collects: say so in the terms." }] });
  else if (o?.incoterms && DELIVERED.test(o.incoterms)) out.push({ key: "freight", agent: "costing", text: `${S}'s price is ${o.incoterms}, so they deliver. Any freight on top?`, placeholder: "Your own: an amount, or who handles it",
    options: [{ label: `No: ${S} delivers`, value: "keep", best: true }, { label: "Yes, we add freight", value: "ours", ask: `How much freight should I put in, in ${cur}?` }] });
  else out.push({ key: "freight", agent: "costing", text: `${S}'s price is ${o?.incoterms ?? "not delivered"}. Who brings it${place}, and what freight should I put in?`, why: o?.incoterms ? "Their price stops at their door." : "Their quote doesn't say how it gets to the customer.", placeholder: "Your own: an amount, or who handles it",
    options: [{ label: "We arrange it", value: "ours", best: true, ask: `How much freight should I put in, in ${cur}?` }, { label: `${S} delivers, in their price`, value: "0", note: `${S} delivers in their price: get that in writing${o?.incoterms ? `, their quote says ${o.incoterms}` : ""}.` }, { label: "The customer collects", value: "0", note: "The customer collects: say so in the terms." }] });
  if (!dutyFree(q)) {
    const d = n2(q.customs_duty_percent) || 5;
    out.push({ key: "duty", agent: "costing", text: isImport(q) ? `${q.trade_direction_reason ? `${q.trade_direction_reason}, so ` : "It's an import, so "}I'll add ${d}% customs duty on the value on arrival. Right?` : "Is there customs duty on this?", placeholder: "Your own duty rate, or who pays it",
      options: [{ label: `Yes, ${d}% duty`, value: String(d), best: isImport(q) }, { label: `${S} clears customs (DDP)`, value: "0", note: `${S} clears customs (DDP): get that in writing.` }, { label: "The customer pays the duty", value: "0", note: "The customer pays the duty: say so in the terms." }, { label: "No duty", value: "0", best: !isImport(q) }] });
  }
  out.push({ key: "others", agent: "costing", text: "Any other charges on this quote, like packing, installation or a bank charge?", why: "They go on the landed cost, so the margin covers them.", placeholder: "Your own, e.g. packing 75, installation 300",
    options: [{ label: "No other charges", value: "none", best: true }, { label: "Packing", value: "packing", ask: `How much for packing, in ${cur}?` }, { label: "Installation", value: "installation", ask: `How much for installation, in ${cur}?` }] });
  const lead = o?.delivery_time ?? null, leadD = textDays(lead), req = q.requested_delivery_date;
  const spare = req && leadD !== null ? daysUntil(req) - leadD : null;
  out.push({ key: "delivery", agent: "checker", placeholder: "Your own delivery terms",
    text: `${lead ? `${cap(S)} needs ${lead}.` : `${cap(S)}'s quote doesn't give a delivery time.`}${req ? ` The customer wants it by ${nice(new Date(req))}${spare !== null && spare < 0 ? `, about ${-spare} days before ${S} can deliver` : spare !== null && spare < 14 ? `: only about ${spare} days to spare` : ""}.` : ""} What delivery do we promise?`,
    options: [...(req && (spare === null || spare >= 0) ? [{ label: `By ${nice(new Date(req))}, as they asked`, value: `By ${nice(new Date(req))}`, best: true }] : []),
      ...(lead ? [{ label: `${cap(lead)} from PO`, value: `${cap(lead)} from PO`, best: !(req && (spare === null || spare >= 0)) }] : [])] });
  const held = textDays(o?.validity), rfp = q.bid_validity_days ?? null;
  out.push({ key: "validity", agent: "checker", placeholder: "Your own: days, weeks or a date",
    text: held && rfp && held < rfp ? `${cap(S)} holds their price ${o?.validity}; the RFP asks for ${rfp} days. How long is our quote valid?` : "How long is our quote valid?",
    options: [...(rfp ? [{ label: `${rfp} days, as the RFP asks`, value: String(rfp), best: true }] : []), ...(held && held !== rfp ? [{ label: `${held} days, like ${S}`, value: String(held), best: !rfp }] : []),
      ...(!rfp && !held ? [30, 60, 90].map((d) => ({ label: `${d} days`, value: String(d), best: d === 30 })) : [])] });
  const walk = n2(q.walk_away_margin_percent), comfy = n2(q.comfortable_margin_percent);
  out.push({ key: "margin", agent: "pricing", text: "What margin should I put on the lines?", placeholder: "Your own margin, in %",
    options: comfy || walk ? [...(comfy ? [{ label: `${comfy}% · comfortable`, value: String(comfy), best: true }, { label: `${comfy + 5}%`, value: String(comfy + 5) }] : []), ...(walk ? [{ label: `${walk}% · walk-away, the lowest`, value: String(walk), best: !comfy }] : [])]
      : [15, 20, 25].map((m) => ({ label: `${m}%`, value: String(m), best: m === 20 })) });
  const codes: Record<string, number[]> = {};
  groups.forEach((g, i) => { const c = (g.offers[0]?.part_number ?? "").trim(); if (c) (codes[c] ??= []).push(i + 1); });
  const dup = Object.entries(codes).find(([, l]) => l.length > 1);
  if (dup) out.push({ key: "dupes", agent: "checker", text: `Lines ${dup[1].join(" and ")} are the same part (${dup[0]}). Keep them as quoted, or join them?`, why: "The request may list them as one item.", placeholder: "Your own note",
    options: [{ label: "Keep them as quoted", value: "keep", best: true }, { label: "Remind me to join them", value: "join", note: `Join lines ${dup[1].join(" and ")} (${dup[0]}) into one line.` }] });
  return out;
}

/* ── finding things on the page ───────────────────────────────────────────────────────────────────────────────── */
function setNative(el: HTMLInputElement, v: string) {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, v);
  el.dispatchEvent(new Event("input", { bubbles: true }));
}
function setSelect(el: HTMLSelectElement, v: string) {
  Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(el, v);
  el.dispatchEvent(new Event("change", { bubbles: true }));
}
/** A field by what it is called: a <label> around the box (the freight card), or a heading above it (the quote details form). */
function field(label: string): HTMLInputElement | null {
  const inLabel = [...document.querySelectorAll("label")].find((l) => l.textContent?.trim().startsWith(label))?.querySelector("input");
  if (inLabel) return inLabel;
  // The same words can head a read-only fact elsewhere on the page (the status strip says "Valid until" too):
  // the field is the heading with a box under it.
  for (const s of document.querySelectorAll<HTMLElement>("span")) {
    if (s.childNodes[0]?.textContent?.trim() !== label) continue;
    const box = s.parentElement?.querySelector<HTMLInputElement>("input");
    if (box) return box;
  }
  return null;
}
const marginInput = () => document.querySelector<HTMLInputElement>('input[aria-label^="Margin on every costed line"]');
const tabButton = (label: string) => [...document.querySelectorAll<HTMLElement>('nav[aria-label="Sections"] button')].find((b) => b.textContent?.trim().startsWith(label)) ?? null;
const buttonWith = (text: string) => [...document.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent?.includes(text)) ?? null;
const buttonLabelled = (label: string) => [...document.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.getAttribute("aria-label") === label) ?? null;
const saveButton = () => document.querySelector<HTMLElement>('button[aria-label="Save changes"]');
const costLabels = () => [...document.querySelectorAll<HTMLInputElement>('input[placeholder="What the cost is"]')];
const rowOf = (el: HTMLElement | null) => { let n = el?.parentElement ?? null; for (let d = 0; n && d < 6 && !n.querySelector('input[placeholder="0.00"]'); d++) n = n.parentElement; return n?.querySelector('input[placeholder="0.00"]') ? n : null; };
const costLabelInput = (label: string) => [...document.querySelectorAll<HTMLInputElement>("input")].find((i) => i.value.trim().toLowerCase() === label.trim().toLowerCase()) ?? null;
const SIZE_KEY = "quote-agent:size";

interface Msg { me?: boolean; agent?: Agent; text: string; why?: string; warn?: boolean }
interface Cur { x: number; y: number; on: boolean; clk: number; dur: number }
type Stage = "closed" | "send" | "reading" | "asking" | "ready" | "filling";
type Answers = Partial<Record<QKey, { value: string; label: string }>>;

export function QuoteAgent({ quote, editable, onChanged }: { quote: QuoteRequestOut; editable: boolean; onChanged: (next: QuoteRequestOut) => void }) {
  const [stage, setStage] = useState<Stage>("closed");
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [steps, setSteps] = useState<{ agent: Agent; text: string; done: boolean; warn?: boolean }[]>([]);
  const [hl, setHl] = useState<string | null>(null);
  const [qs, setQs] = useState<Q[]>([]);
  const [qi, setQi] = useState(0);
  const [follow, setFollow] = useState<Opt | null>(null);
  const [own, setOwn] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [dragging, setDragging] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [paused, setPaused] = useState(false);
  const [now, setNow] = useState<{ agent: Agent; text: string } | null>(null);
  const [done, setDone] = useState(0);
  const [bubble, setBubble] = useState<{ x: number; y: number; agent: Agent; text: string } | null>(null);
  const [curs, setCurs] = useState<Record<Agent, Cur>>(() => Object.fromEntries(KEYS.map((k) => [k, { x: -200, y: -200, on: false, clk: 0, dur: 0 }])) as Record<Agent, Cur>);
  const [mounted, setMounted] = useState(false);
  const [panel, setPanel] = useState(false);
  const [chat, setChat] = useState<CMsg[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [thinking, setThinking] = useState(false);
  const [hello, setHello] = useState<string | null>(null);
  // The chat's size: dragged from its top-left corner, up to half the screen. Remembered in this browser.
  const [size, setSize] = useState<{ w: number; h: number }>({ w: 400, h: 560 });
  const loaded = useRef<string | null>(null);
  const restored = useRef(false);
  // The admin switch. Read again every minute and on focus, so switching it off reaches open pages.
  const { data: switchState } = useSWR<QuoteAgentSettingsOut>("/quote-requests/agent-settings", { refreshInterval: 60_000, revalidateOnFocus: true, shouldRetryOnError: false });
  const live = useRef(quote);
  const ctl = useRef({ speed: 1, skip: false, paused: false });
  const pos = useRef<Record<Agent, { x: number; y: number }>>(Object.fromEntries(KEYS.map((k) => [k, { x: -200, y: -200 }])) as Record<Agent, { x: number; y: number }>);
  const ans = useRef<Answers>({});
  const notes = useRef<string[]>([]);
  const missed = useRef<string[]>([]);
  const pending = useRef<Pending>(null);
  const restLater = useRef(false);
  const chatRef = useRef<CMsg[]>([]);
  const chatEnd = useRef<HTMLDivElement>(null);
  const talkEnd = useRef<HTMLDivElement>(null);
  const ownBox = useRef<HTMLInputElement>(null);
  const talkBox = useRef<HTMLInputElement>(null);
  const fileBox = useRef<HTMLInputElement>(null);
  useEffect(() => setMounted(true), []);
  useEffect(() => { live.current = quote; }, [quote]);
  // Sent here by "Create with the agent": go straight on — read the quotes it attached, or ask for them.
  useEffect(() => {
    if (!mounted) return;
    let how: string | null = null;
    try { how = sessionStorage.getItem(startKey(quote.id)); if (how) sessionStorage.removeItem(startKey(quote.id)); } catch { /* nothing left for us */ }
    if (!how || !editable) return;
    open();
    if (how === "read" && (quote.supplier_quotes ?? []).length) void read([]);
  }, [mounted, quote.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { chatRef.current = chat; }, [chat]);
  // The conversation and what was noted in it, kept per quote in this browser, so a reload picks up where it was.
  const historyKey = `quote-agent:chat:${quote.id}`;
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(historyKey) ?? "null") as { chat?: CMsg[]; notes?: string[] } | null;
      if (saved?.chat?.length) { setChat(saved.chat); restored.current = true; }
      if (saved?.notes?.length) notes.current = saved.notes;
    } catch { /* nothing kept, or not readable: start fresh */ }
    loaded.current = historyKey;
  }, [historyKey]);
  useEffect(() => {
    if (loaded.current !== historyKey) return;
    try { localStorage.setItem(historyKey, JSON.stringify({ chat: chat.slice(-80).map((m) => ({ ...m, undo: undefined })), notes: notes.current, at: Date.now() })); } catch { /* full or blocked */ }
  }, [chat, historyKey]);
  useEffect(() => {
    try { const s = JSON.parse(localStorage.getItem(SIZE_KEY) ?? "null"); if (s?.w && s?.h) setSize({ w: s.w, h: s.h }); } catch { /* default size */ }
  }, []);
  const fit = (w: number, h: number) => ({ w: Math.round(Math.max(340, Math.min(w, innerWidth / 2, innerWidth - 40))), h: Math.round(Math.max(380, Math.min(h, innerHeight - 110))) });
  function resize(e: ReactPointerEvent, axis: "both" | "x" | "y") {
    e.preventDefault();
    const x0 = e.clientX, y0 = e.clientY, s0 = size;
    let last = s0;
    const onMove = (ev: PointerEvent) => { last = fit(axis === "y" ? s0.w : s0.w + (x0 - ev.clientX), axis === "x" ? s0.h : s0.h + (y0 - ev.clientY)); setSize(last); };
    const onUp = () => { removeEventListener("pointermove", onMove); removeEventListener("pointerup", onUp); try { localStorage.setItem(SIZE_KEY, JSON.stringify(last)); } catch { /* not kept */ } };
    addEventListener("pointermove", onMove); addEventListener("pointerup", onUp);
  }
  const half = typeof window !== "undefined" && size.w >= Math.floor(window.innerWidth / 2) - 2;
  function toggleHalf() { const next = half ? fit(400, 560) : fit(innerWidth / 2, innerHeight - 110); setSize(next); try { localStorage.setItem(SIZE_KEY, JSON.stringify(next)); } catch { /* not kept */ } }
  useEffect(() => { ctl.current.speed = speed || 1; ctl.current.skip = speed === 0; }, [speed]);
  useEffect(() => { ctl.current.paused = paused; }, [paused]);
  useEffect(() => { chatEnd.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [msgs, qi, stage, follow]);
  useEffect(() => { talkEnd.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [chat, panel, thinking]);

  const cur = quote.currency || "AED";
  const hasLines = (quote.items ?? []).length > 0;
  useEffect(() => {
    if (!mounted || !hasLines || switchState?.enabled !== true) return;
    const t = setTimeout(() => {
      if (!mayHello(`quote:${quote.id}`)) return;
      const n = headsUp(live.current, notes.current).length;
      setHello(n ? `${n} thing${n === 1 ? "" : "s"} to look at on this quote. Want me to go through them?` : "Ask me anything about this quote, or tell me what to change.");
    }, 1600);
    return () => clearTimeout(t);
  }, [mounted, hasLines, quote.id, switchState?.enabled]); // eslint-disable-line react-hooks/exhaustive-deps
  const sleep = async (ms: number) => {
    if (ctl.current.skip) { await sleepReal(40); return; }
    while (ctl.current.paused && !ctl.current.skip) await sleepReal(100);
    await sleepReal(ms / ctl.current.speed);
  };
  const waitFor = async (ok: () => boolean, ms: number) => { const end = Date.now() + ms; while (!ok() && Date.now() < end) await sleepReal(100); return ok(); };
  const say = (agent: Agent, text: string, why?: string, warn?: boolean) => setMsgs((m) => [...m, { agent, text, why, warn }]);
  const num = (k: QKey, d: number) => { const v = Number(ans.current[k]?.value); return ans.current[k] && Number.isFinite(v) ? v : d; };

  /* the pointers */
  async function move(a: Agent, el: HTMLElement | null, ox = 22) {
    if (!el) return;
    const r0 = el.getBoundingClientRect();
    if (r0.top < 80 || r0.bottom > innerHeight - 110) { el.scrollIntoView({ block: "center", behavior: ctl.current.skip ? "auto" : "smooth" }); await sleep(380); }
    const r = el.getBoundingClientRect(), x = r.left + Math.min(ox, Math.max(r.width - 6, 4)), y = r.top + Math.min(r.height * 0.55, 15);
    const p = pos.current[a], dist = Math.hypot(x - p.x, y - p.y), base = Math.min(850, 220 + dist * 0.5);
    pos.current[a] = { x, y };
    setCurs((c) => ({ ...c, [a]: { ...c[a], x, y, on: true, dur: ctl.current.skip ? 0 : base / ctl.current.speed } }));
    await sleep(base);
  }
  async function click(a: Agent) { setCurs((c) => ({ ...c, [a]: { ...c[a], clk: Date.now() } })); await sleep(130); }
  async function typeInto(a: Agent, el: HTMLInputElement | null, text: string) {
    if (!el) return;
    await move(a, el); await click(a);
    el.focus(); el.style.boxShadow = `0 0 0 3px ${AG[a][1]}66`;
    if (ctl.current.skip || el.type === "date" || !text) setNative(el, text);
    else { setNative(el, ""); for (const ch of text) { setNative(el, el.value + ch); await sleep(30 + Math.random() * 25); } }
    el.style.boxShadow = ""; el.blur(); await sleep(150);
  }
  async function point(a: Agent, el: HTMLElement | null, text: string) {
    if (!el) return;
    await move(a, el, el.getBoundingClientRect().width - 10); await click(a);
    const r = el.getBoundingClientRect(); setBubble({ x: Math.min(r.left, innerWidth - 300), y: r.bottom + 6, agent: a, text });
    await sleep(1800); setBubble(null);
  }
  const hideCursors = () => setCurs((c) => Object.fromEntries(KEYS.map((k) => [k, { ...c[k], on: false }])) as Record<Agent, Cur>);
  /** Saves with the page's own Save, and waits for the saved copy to come back. */
  async function save(a: Agent) {
    await waitFor(() => !!saveButton(), 2500);
    const b = saveButton(); if (!b) return;
    const before = live.current.updated_at;
    await move(a, b, 16); await click(a); b.click();
    await sleepReal(250);
    await waitFor(() => !document.querySelector('button[aria-label="Saving…"]'), 8000);
    await waitFor(() => live.current.updated_at !== before, 4000);
    await sleep(250);
  }
  async function toTab(a: Agent, label: string, ready: () => boolean) {
    if (ready()) return true;
    const t = tabButton(label); if (!t) return false;
    await move(a, t, 30); await click(a); t.click();
    const ok = await waitFor(ready, 5000); await sleep(250); return ok;
  }
  const toLines = (a: Agent) => toTab(a, "Quote & lines", () => !!field("Freight charges") || !!marginInput());
  const toLanded = (a: Agent) => toTab(a, "Landed cost", () => !!buttonWith("Cost after arrival"));
  async function openDetails(a: Agent) {
    if (field("Delivery terms")) return;
    const d = buttonWith("Quote details & report particulars"); if (!d) return;
    await move(a, d, 40); await click(a); d.click(); await waitFor(() => !!field("Delivery terms"), 3000); await sleep(250);
  }
  /** Each change, on the page, as a person would make it. Returns what puts it back; says what it could not find. */
  async function doActs(acts: Act[]): Promise<Act[]> {
    const undo: Act[] = [];
    const miss = (what: string) => missed.current.push(`I couldn't find ${what} on the page, so I left it.`);
    for (const a of acts) {
      const ag = actAgent(a); setNow({ agent: ag, text: actSay(a, cur) });
      if (a.k === "margin") {
        await toLines(ag); await waitFor(() => !!marginInput(), 4000);
        const el = marginInput(); if (!el) { miss("the margin box"); continue; }
        undo.unshift({ k: "margin", v: n2(el.value) }); await typeInto(ag, el, String(a.v));
      } else if (a.k === "field") {
        await toLines(ag);
        const el = field(a.label); if (!el) { miss(a.label); continue; }
        if (a.label === "Duty rate" && el.disabled) { const dc = field("Duty charges"); if (dc?.value.trim()) { undo.unshift({ k: "field", label: "Duty charges", v: dc.value }); await typeInto(ag, dc, ""); } }
        if (el.value === a.v) continue;
        undo.unshift({ ...a, v: el.value }); await typeInto(ag, el, a.v);
      } else if (a.k === "details") {
        await toLines(ag); await openDetails(ag);
        const el = field(a.label); if (!el) { miss(a.label); continue; }
        undo.unshift({ ...a, v: el.value }); await typeInto(ag, el, a.v);
      } else if (a.k === "addCost") {
        if (!(await toLanded(ag))) { miss("the Landed cost tab"); continue; }
        const before = costLabels().length, btn = buttonWith(a.stage === "origin" ? "Cost before arrival" : "Cost after arrival");
        if (!btn) { miss("the button to add a cost"); continue; }
        await move(ag, btn, 20); await click(ag); btn.click();
        await waitFor(() => costLabels().length > before, 3000); await sleep(200);
        const lab = costLabels()[costLabels().length - 1] ?? null; if (!lab) { miss("the new cost row"); continue; }
        await typeInto(ag, lab, a.label);
        const row = rowOf(lab);
        await typeInto(ag, row?.querySelector<HTMLInputElement>('input[placeholder="Where it came from"]') ?? null, a.basis);
        const amts = row ? [...row.querySelectorAll<HTMLInputElement>('input[placeholder="0.00"]')] : [];
        await typeInto(ag, amts[amts.length - 1] ?? null, String(a.amount));
        undo.unshift({ k: "removeCost", label: a.label, stage: a.stage, amount: a.amount });
      } else if (a.k === "removeCost") {
        await toLanded(ag);
        const b = buttonLabelled(`Remove ${a.label}`); if (!b) { miss(a.label); continue; }
        await move(ag, b, 10); await click(ag); b.click(); await sleep(250);
        undo.unshift({ k: "addCost", stage: a.stage, label: a.label, amount: a.amount, basis: "Put back by the agent" });
      } else if (a.k === "editCost") {
        await toLanded(ag);
        const lab = costLabelInput(a.label), row = rowOf(lab);
        const amts = row ? [...row.querySelectorAll<HTMLInputElement>('input[placeholder="0.00"]')] : [];
        const el = amts[amts.length - 1] ?? null; if (!el) { miss(a.label); continue; }
        undo.unshift({ k: "editCost", label: a.label, amount: n2(el.value) }); await typeInto(ag, el, String(a.amount));
      } else if (a.k === "runCheck") {
        if (!(await toTab(ag, "Verification", () => !!buttonWith("Run check") || !!buttonWith("Run again")))) { miss("the Verification tab"); continue; }
        const b = buttonWith("Run check") ?? buttonWith("Run again");
        if (!b || b.disabled) { miss("a way to run the check (you may not be allowed to run it)"); continue; }
        await move(ag, b, 20); await click(ag); b.click(); await sleep(400);
      } else if (a.k === "pointSend") {
        await point("checker", buttonWith("Send for approval"), "This sends it to the approvers. That click stays with you.");
      }
    }
    return undo;
  }

  /* ── once the quote has lines: the icon, ask or tell ── */
  function summary(lead: string): CMsg[] {
    const q = live.current, f = figures(q), h = headsUp(q, notes.current), m = missed.current.splice(0);
    return [{ agent: "checker", text: lead, rows: [["Landed cost", `${cur} ${fmt(f.landed)}`], ["Selling, before VAT", `${cur} ${fmt(f.sale)}`], ["Margin", `${f.pct.toFixed(1)}%`]] },
      ...(m.length ? [{ agent: "checker" as Agent, text: "Not done:", list: m }] : []),
      ...(h.length ? [{ agent: "checker" as Agent, text: `${h.length} thing${h.length === 1 ? "" : "s"} to look at:`, list: h }] : [])];
  }
  function openPanel() {
    setPanel(true);
    if (restored.current) {
      restored.current = false;
      const f = figures(live.current);
      setChat((c) => [...c, { agent: "reader", text: "Above is our earlier conversation on this quote. Where it stands now:", rows: [["Landed cost", `${cur} ${fmt(f.landed)}`], ["Selling, before VAT", `${cur} ${fmt(f.sale)}`], ["Margin", `${f.pct.toFixed(1)}%`]] }]);
    } else if (!chatRef.current.length) {
      setChat([...summary("Ask me about this quote, or tell me what to change. I'll do it on the page and save."),
        ...(restLater.current ? [{ agent: "costing" as Agent, text: "The lines are priced. Shall I fill the rest with your answers?", chips: ["Yes, fill the rest"] }] : [])]);
    }
    setTimeout(() => talkBox.current?.focus(), 60);
  }
  async function talk(text: string) {
    text = text.trim(); if (!text || busy) return;
    setChat((c) => [...c, { me: true, text }]); setDraft("");
    if (/^yes,? fill the rest$/i.test(text) && restLater.current) { restLater.current = false; setPanel(false); await fillRest(); return; }
    if (RX.undo.test(text.toLowerCase())) {
      const last = [...chatRef.current].reverse().find((m) => m.undo?.length);
      if (!last) { setChat((c) => [...c, { agent: "reader", text: "There's nothing of mine to undo." }]); return; }
      return undoMsg(last);
    }
    const chip = SUGGEST.includes(text) || chatRef.current.some((m) => m.chips?.includes(text));
    if (switchState?.ai_enabled && !chip) {
      if (await askModel(text)) return;
      setChat((c) => [...c, { agent: "reader", text: "The AI didn't answer this time, so here's what my own rules make of it:" }]);
    }
    const r = understand(text, live.current, pending.current);
    const added = r.notes.filter((n) => !notes.current.includes(n));
    pending.current = r.pending;
    if (r.msgs.length) setChat((c) => [...c, ...r.msgs]);
    const edits = r.acts.filter((a) => a.k !== "pointSend");
    if (edits.length && !editable) { setChat((c) => [...c, { agent: "reader", text: `This quote can't be changed now (it's ${quote.status.replace(/_/g, " ")}), so I can only answer.` }]); return; }
    notes.current.push(...added);
    if (r.acts.length) await run(r.acts, false, added);
  }
  /** The model's reply, from the conversation so far and the quote; then its changes, made on the page. False: no answer. */
  async function askModel(text: string): Promise<boolean> {
    setThinking(true);
    let res: AgentChatOut;
    try {
      const turns = [...chatRef.current.filter((m) => m.text), { me: true, text } as CMsg].slice(-16).map((m) => ({
        role: m.me ? "user" : "assistant",
        text: [m.text, ...(m.rows ?? []).map(([k, v]) => `${k}: ${v}`), ...(m.list ?? []).map((x) => `- ${x}`)].join("\n").slice(0, 3900),
      }));
      res = await api.post<AgentChatOut>(`/quote-requests/${quote.id}/agent-chat`, { messages: turns, notes: notes.current.slice(-20) });
    } catch {
      setThinking(false); return false;
    }
    setThinking(false);
    const acts = toActs(res.actions, live.current), undoAsked = res.actions.some((a) => a.kind === "undo");
    setChat((c) => [...c, { agent: acts.length ? actAgent(acts[0]) : "reader", text: res.reply }]);
    if (undoAsked) {
      const last = [...chatRef.current].reverse().find((m) => m.undo?.length);
      if (last) await undoMsg(last);
    }
    if (!acts.length) return true;
    if (saves(acts) && !editable) { setChat((c) => [...c, { agent: "reader", text: `This quote can't be changed now (it's ${quote.status.replace(/_/g, " ")}), so I can only answer.` }]); return true; }
    await run(acts, false, [], true);
    return true;
  }
  function undoMsg(m: CMsg) { notes.current = notes.current.filter((n) => !m.added?.includes(n)); return run(m.undo!, true); }
  async function run(acts: Act[], putBack = false, added: string[] = [], said = false) {
    setChat((c) => [...c.map((m) => ({ ...m, undo: undefined })), ...(said ? [] : [{ agent: actAgent(acts[0]), text: `${putBack ? "Putting it back" : "On it"}: ${acts.map((a) => `${AG[actAgent(a)][0]} ${actSay(a, cur)}`).join("; ")}. Watch the page.` }])]);
    await sleepReal(said ? 300 : 700);
    setPanel(false); setBusy(true);
    const undo = await doActs(acts);
    const saved = saves(acts);
    if (saved) { const last = actAgent(acts[acts.length - 1]); setNow({ agent: last, text: "saves" }); await save(last); }
    hideCursors(); setNow(null); setBusy(false);
    const m = missed.current.splice(0), f = figures(live.current);
    const checked = acts.some((a) => a.k === "runCheck");
    setChat((c) => [...c, saved
      ? { agent: actAgent(acts[0]), text: putBack ? "Put back and saved." : m.length ? "Saved, but not everything:" : "Done and saved.", list: m.length ? m : undefined, rows: [["Landed cost", `${cur} ${fmt(f.landed)}`], ["Selling, before VAT", `${cur} ${fmt(f.sale)}`], ["Margin", `${f.pct.toFixed(1)}%`]], undo: putBack || !undo.length ? undefined : undo, added }
      : checked
        ? { agent: "checker", text: m.length ? `I couldn't start the check: ${m.join(" ")}` : "The check is running on the Verification tab. It takes about a minute; the report shows there when it's done." }
        : { agent: "checker", text: "It's the Send for approval button at the top. I don't send quotes; that click is yours." }]);
    setPanel(true);
  }

  /* ── before the quote has lines: send it, answer, fill ── */
  function open() { setStage("send"); setMsgs([]); setSteps([]); setQs([]); setQi(0); setFollow(null); ans.current = {}; notes.current = []; setDone(0); setOwn(""); setErr(null); setFiles([]); }
  const step = (agent: Agent, text: string, warn = false) => setSteps((s) => [...s, { agent, text, done: warn, warn }]);
  const stepDone = () => setSteps((s) => s.map((x, i) => (i === s.length - 1 ? { ...x, done: true } : x)));
  async function read(sent: File[]) {
    setStage("reading"); setSteps([]); setErr(null); setMsgs([]);
    let q = live.current;
    if (sent.length) {
      step("reader", `Reading ${sent.map((f) => f.name).join(", ")}`);
      try {
        const form = new FormData();
        for (const f of sent) form.append("files", f);
        const res = await api.upload<QuoteRequestOut & { failed?: { file_name: string; error: string }[] }>(`/quote-requests/${q.id}/supplier-quotes`, form);
        onChanged(res); q = res; live.current = res;
        stepDone();
        for (const f of res.failed ?? []) step("reader", `${f.file_name}: ${f.error}`, true);
      } catch (e) {
        setErr(e instanceof ApiError ? e.message : String(e)); setStage("send"); return;
      }
    }
    const offers = q.supplier_quotes ?? [];
    if (!offers.length) { setErr("No supplier quote could be read from that. Try another file, or type it in on the page."); setStage("send"); return; }
    const o = mainOffer(q)!;
    for (const [oi, offer] of offers.slice(0, 3).entries()) {
      for (const id of [`rd${oi}h`, ...offer.items.slice(0, 12).map((_, i) => `rd${oi}l${i}`), `rd${oi}t`]) { setHl(id); await sleep(170); }
    }
    setHl(null);
    const lines = q.comparison?.item_count ?? o.items.length;
    step("reader", `${offers.length === 1 ? o.supplier_name : `${offers.length} suppliers`}: ${lines} line${lines === 1 ? "" : "s"}${offers.length === 1 && o.quoted_total ? `, ${o.currency} ${fmt(n2(o.quoted_total))}` : ""}`); stepDone();
    step("costing", `${o.incoterms ?? "No delivery terms given"} · ${q.trade_direction_effective ?? "direction not known"}`); stepDone();
    step("checker", "Checked the dates, the validity and the lines against the request"); stepDone();
    const built = buildQuestions(q);
    setQs(built);
    say("reader", `I read ${offers.length === 1 ? `${o.supplier_name}'s quote` : `${offers.length} supplier quotes`}: ${lines} line${lines === 1 ? "" : "s"}. I have ${built.length} questions; tap an answer or type your own.`);
    ask(built, 0);
  }
  function ask(list: Q[], i: number) {
    const q = list[i];
    setQi(i); setFollow(null); setStage("asking"); say(q.agent, q.text, q.why);
    setTimeout(() => ownBox.current?.focus(), 50);
  }
  function ack(q: Q, value: string, label: string): string {
    const v = Number(value);
    switch (q.key) {
      case "pick": return value === "cheapest" ? "I'll take the cheapest price for each line." : value === "self" ? "You'll choose. I'll stop at the comparison for you, then fill the rest." : `I'll take every line from ${label.replace(/^All from /, "")}.`;
      case "freight": return value === "keep" ? "I'll leave the freight as the supplier quoted it." : v ? `${cur} ${fmt(v)} for freight.` : "No freight in our cost.";
      case "duty": return v ? `${v}% duty on the value on arrival.` : "No duty in our cost.";
      case "others": { if (value === "none") return "No other charges."; const a = othersActs(); return a.length ? `I'll add ${a.map((x) => (x.k === "addCost" ? `${x.label} ${cur} ${fmt(x.amount)}` : "")).join(" and ")}.` : `Noted: "${label}".`; }
      case "delivery": return `I'll put "${value}" in the delivery terms.`;
      case "validity": return `Valid ${v} days, until ${nice(day(v))}.`;
      case "margin": return `${v}% on the lines.`;
      default: return value === "keep" ? "I'll keep them as quoted." : value === "join" ? "I'll remind you to join them." : `Noted: "${label}".`;
    }
  }
  const othersActs = (): Act[] => { const v = ans.current.others?.value; return !v || v === "none" ? [] : understand(v, live.current, { kind: "cost", label: "Other charge", stage: "destination" }).acts.filter((a) => a.k === "addCost"); };
  /** A typed answer, or the amount after a one-tap answer that needs one. */
  function typed(q: Q, text: string): { value: string; label: string } | { err: string } {
    const t = text.toLowerCase(), n = nums(t), o = mainOffer(live.current), S = o?.supplier_name ?? "the supplier";
    const fx = o && o.currency !== cur ? n2(o.fx_rate) : 0, amt = (x: { v: number; foreign: boolean }) => (x.foreign && fx ? Math.round(x.v * fx * 100) / 100 : x.v);
    if (follow) {
      if (q.key === "others") return n.length ? { value: `${follow.value} ${amt(n[0])}`, label: `${follow.label} ${cur} ${fmt(amt(n[0]))}` } : { err: follow.ask ?? "How much?" };
      return n.length ? { value: String(amt(n[0])), label: `${cur} ${fmt(amt(n[0]))}` } : { err: follow.ask ?? "How much?" };
    }
    const supWords = /supplier|vendor|they|ddp/.test(t) || (!!o && t.includes(o.supplier_name.toLowerCase().split(" ")[0]));
    switch (q.key) {
      case "pick": {
        if (/cheap/.test(t)) return { value: "cheapest", label: text };
        if (/my ?self|i'?ll|i will|manual/.test(t)) return { value: "self", label: text };
        const s = (live.current.comparison?.suppliers ?? []).find((x) => t.includes(x.supplier_name.toLowerCase().split(" ")[0]));
        return s ? { value: `all:${s.quote_id}`, label: `All from ${s.supplier_name}` } : { err: "Say \"cheapest\", a supplier's name, or \"I'll choose\"." };
      }
      case "freight":
        if (supWords) { notes.current.push(`${S} delivers in their price: get that in writing.`); return { value: "0", label: text }; }
        if (/customer|client|collect/.test(t)) { notes.current.push("The customer collects: say so in the terms."); return { value: "0", label: text }; }
        if (/keep|theirs|as quoted/.test(t)) return { value: "keep", label: text };
        return n.length ? { value: String(amt(n[0])), label: `${cur} ${fmt(amt(n[0]))}` } : { err: "How much is the freight, or who handles it?" };
      case "duty":
        if (supWords) { notes.current.push(`${S} clears customs (DDP): get that in writing.`); return { value: "0", label: text }; }
        if (/customer|client/.test(t)) { notes.current.push("The customer pays the duty: say so in the terms."); return { value: "0", label: text }; }
        if (/\b(no|free ?zone|exempt|none|zero)\b/.test(t)) return { value: "0", label: text };
        if (n.length) return { value: String(n[0].v), label: `${n[0].v}%` };
        if (/\b(yes|right|correct|ok|sure|yep)\b/.test(t)) return { value: String(n2(live.current.customs_duty_percent) || 5), label: "Yes" };
        return { err: "What duty rate, in %? Or tell me who pays it." };
      case "others": return { value: /^(no|none|nothing|nil)\b/.test(t) ? "none" : text, label: text };
      case "validity": { const d = daysIn(t); return d && d > 0 ? { value: String(d), label: `${d} days` } : { err: "How many days, weeks or months? Or a date." }; }
      case "margin": { if (!n.length) return { err: "I need a percentage, e.g. 21." }; let m = n[0].v; if (/mark-?up/.test(t)) m = Math.round((m / (100 + m)) * 10000) / 100; return m < 100 ? { value: String(m), label: `${m}%` } : { err: "A margin has to be under 100%." }; }
      default: return { value: text, label: text };
    }
  }
  function answer(opt: Opt | null, text?: string) {
    const q = qs[qi];
    let value: string, label: string;
    if (opt) {
      setMsgs((m) => [...m, { me: true, text: opt.label }]); setOwn("");
      if (opt.ask) { setFollow(opt); say(q.agent, opt.ask); setTimeout(() => ownBox.current?.focus(), 50); return; }
      value = opt.value; label = opt.label;
      if (opt.note) notes.current.push(opt.note);
    } else {
      setMsgs((m) => [...m, { me: true, text: text! }]); setOwn("");
      const r = typed(q, text!);
      if ("err" in r) { say(q.agent, r.err); return; }
      value = r.value; label = r.label;
    }
    setFollow(null);
    ans.current = { ...ans.current, [q.key]: { value, label } };
    if (q.key === "dupes" && !["keep", "join"].includes(value)) notes.current.push(`Your note on the repeated lines: ${label}`);
    say(q.agent, ack(q, value, label));
    if (qi + 1 < qs.length) setTimeout(() => ask(qs, qi + 1), 250); else setStage("ready");
  }
  function plan(): [Agent, string][] {
    const A = ans.current, p = A.pick?.value, fr = A.freight?.value, ex = othersActs();
    return [
      ["pricing", `${p === "self" ? "leaves the choice of supplier per line to you" : `prices the lines${p === "cheapest" ? " from the cheapest supplier for each" : p?.startsWith("all:") ? ` from ${A.pick?.label.replace(/^All from /, "")}` : ""} at ${num("margin", 20)}%`}`],
      ["costing", [fr === "keep" || fr === undefined ? "leaves freight as quoted" : n2(fr) ? `puts ${cur} ${fmt(n2(fr))} in Freight charges` : "puts 0 in Freight charges", A.duty ? `sets duty to ${num("duty", 0)}%` : "", ex.length ? `adds ${ex.map((a) => (a.k === "addCost" ? `${a.label} ${cur} ${fmt(a.amount)}` : "")).join(" and ")}` : ""].filter(Boolean).join(", ")],
      ["checker", `${A.delivery ? `puts "${A.delivery.value}" in the delivery terms and ` : ""}makes it valid until ${nice(day(num("validity", 30)))}, then saves`],
    ];
  }
  /** Prices the lines through the comparison, as a person would. False when it could not. */
  async function priceLines(): Promise<boolean> {
    const p = ans.current.pick?.value ?? "cheapest";
    if (!(await toTab("pricing", "Supplier quotes", () => !!buttonWith("Create the quote & report")))) { missed.current.push("I couldn't find the supplier comparison, so the lines are not priced."); return false; }
    const groups = live.current.comparison?.groups ?? [], sels = [...document.querySelectorAll<HTMLSelectElement>('select[aria-label^="Supplier for "]')];
    for (const [i, g] of groups.entries()) {
      const offers = g.offers.filter((x) => x.item_id); if (offers.length < 2 || !sels[i]) continue;
      const want = (p.startsWith("all:") ? offers.find((x) => x.quote_id === p.slice(4)) : null) ?? cheapestOf(offers);
      if (sels[i].value === want.item_id) continue;
      setNow({ agent: "pricing", text: `picks ${want.supplier_name} for ${g.label}` });
      await move("pricing", sels[i], 60); await click("pricing"); setSelect(sels[i], want.item_id!); await sleep(200);
    }
    const go = buttonWith("Create the quote & report");
    if (!go || go.disabled) { missed.current.push("Some lines still need a supplier, so I didn't price them."); return false; }
    setNow({ agent: "pricing", text: `prices the lines at ${num("margin", 20)}%` });
    await move("pricing", go, 30); await click("pricing"); go.click();
    if (!(await waitFor(() => !!document.querySelector('input[aria-label="Margin percent"]'), 4000))) { missed.current.push("The pricing dialog didn't open."); return false; }
    await typeInto("pricing", document.querySelector<HTMLInputElement>('input[aria-label="Margin percent"]'), String(num("margin", 20)));
    const confirm = [...document.querySelectorAll<HTMLButtonElement>("button")].find((b) => /^Price \d+ lines?$/.test(b.textContent?.trim() ?? ""));
    if (!confirm) { missed.current.push("The Price button wasn't there."); return false; }
    await move("pricing", confirm, 30); await click("pricing"); confirm.click();
    return waitFor(() => (live.current.items ?? []).length > 0, 20000);
  }
  async function fillRest() {
    const A = ans.current, acts: Act[] = [];
    if (A.freight && A.freight.value !== "keep") acts.push({ k: "field", label: "Freight charges", v: String(n2(A.freight.value)) });
    if (A.duty && !dutyFree(live.current)) acts.push({ k: "field", label: "Duty rate", v: String(num("duty", 0)) });
    acts.push(...othersActs());
    if (A.delivery) acts.push({ k: "details", label: "Delivery terms", v: A.delivery.value });
    if (A.validity) acts.push({ k: "details", label: "Valid until", v: iso(day(num("validity", 30))) });
    setBusy(true); setDone(2);
    await doActs(acts); setDone(3);
    setNow({ agent: "checker", text: "saves" }); await save("checker"); setDone(4);
    hideCursors(); setNow(null); setBusy(false); setStage("closed"); if (speed === 0) setSpeed(1);
    setChat([...summary("I filled the quote with your answers and saved it."), { agent: "reader", text: "From here, ask me anything about the quote or tell me what to change." }]);
    setPanel(true);
  }
  async function fill() {
    setStage("filling"); setDone(0); missed.current = [];
    await sleepReal(120);
    const o = mainOffer(live.current);
    setNow({ agent: "reader", text: "shows what it read" });
    await toTab("reader", "Supplier quotes", () => !!buttonWith("Create the quote & report") || !!document.querySelector('select[aria-label^="Supplier for "]'));
    const heading = [...document.querySelectorAll<HTMLElement>("span")].find((e) => e.textContent?.trim() === "Choose a supplier for each line") ?? null;
    await point("reader", heading ?? buttonWith("Create the quote & report"), `Read: ${(live.current.supplier_quotes ?? []).length > 1 ? `${(live.current.supplier_quotes ?? []).length} suppliers` : (o?.supplier_name ?? "the supplier")}, ${live.current.comparison?.item_count ?? 0} lines.`);
    setDone(1);
    if (ans.current.pick?.value === "self") {
      restLater.current = true; hideCursors(); setNow(null); setStage("closed");
      setChat([{ agent: "pricing", text: "Choose a supplier for each line here and press Create the quote & report. Then open me again and I'll fill the rest with your answers." }]); setPanel(true);
      return;
    }
    if (!(await priceLines())) {
      hideCursors(); setNow(null); setStage("closed"); restLater.current = (live.current.items ?? []).length > 0;
      setChat(summary("I stopped before pricing the lines.")); setPanel((live.current.items ?? []).length > 0);
      return;
    }
    await fillRest();
  }

  // Switched off (or the switch can't be read): nothing shows. A run already going finishes first, so it never
  // stops halfway through a save.
  if (!mounted || (switchState?.enabled !== true && stage === "closed" && !busy)) return null;
  const q = qs[qi];
  const offers = quote.supplier_quotes ?? [];
  const speedSeg = (
    <div className="flex gap-0.5 rounded-xl bg-panel-2 p-1">
      {SPEEDS.map(([v, t]) => <button key={t} type="button" onClick={() => setSpeed(v)} className={clsx("rounded-lg px-2 py-0.5 text-[11.5px] transition", speed === v ? "bg-panel font-semibold text-ink shadow-sm" : "text-ink-3 hover:text-ink")}>{t}</button>)}
    </div>
  );
  const box = (id: string) => (hl === id ? { outline: `1.5px solid ${AG.reader[1]}`, background: `${AG.reader[1]}26` } : undefined);
  const avatar = (a: Agent, size = "size-6") => <span className={clsx("mt-0.5 grid shrink-0 place-items-center rounded-md text-[10px] font-bold text-[#0a0a0e]", size)} style={{ background: AG[a][1] }}>{AG[a][0][0]}</span>;
  const take = (list: FileList | null) => { const f = [...(list ?? [])]; if (f.length) { setFiles(f); void read(f); } };
  const showIcon = hasLines || restLater.current;

  return createPortal(
    <>
      {stage === "closed" && !showIcon && editable && (
        <button id="agent-launch" type="button" onClick={open} className="fixed bottom-5 right-5 z-40 inline-flex items-center gap-2 rounded-full bg-accent px-4 py-2.5 text-[13px] font-bold text-accent-ink shadow-[var(--shadow-float)] transition hover:bg-accent-hover">
          <AgentAvatar spec={DEFAULT_AVATAR} size={24} mood="idle" /> Fill with the agent
        </button>
      )}

      {stage === "closed" && showIcon && (
        <>
          {busy && now && (
            <div className="fixed bottom-[26px] right-[84px] z-[65] flex max-w-[min(440px,calc(100vw-110px))] items-center gap-2 rounded-full bg-panel py-2 pl-3 pr-3.5 text-[12.5px] shadow-[var(--shadow-float)] ring-1 ring-line">
              <b style={{ color: AG[now.agent][1] }}>{AG[now.agent][0]}</b><span className="truncate text-ink-2">{now.text}</span>
              <button type="button" onClick={() => setPaused((p) => !p)} className="ml-1 shrink-0 text-[11.5px] text-ink-3 underline underline-offset-2">{paused ? "Resume" : "Pause"}</button>
            </div>
          )}
          <button type="button" aria-label={panel ? "Close the agent" : "Ask the agent"} title="Ask the agent" onClick={() => (busy ? null : panel ? setPanel(false) : openPanel())}
            className="fixed bottom-3 right-4 z-[65] grid size-[64px] place-items-center transition hover:scale-105" style={{ filter: "drop-shadow(0 6px 14px rgba(0,0,0,.35))" }}>
            <AgentAvatar spec={DEFAULT_AVATAR} size={60} mood={busy || hello ? "active" : "idle"} title="The agent" />
            {busy && <span className="absolute -left-0.5 top-0 grid size-5 place-items-center rounded-full bg-panel ring-1 ring-line"><Loader2 className="size-3 animate-spin text-ink-3" /></span>}
            {panel && !busy && <span className="absolute -left-0.5 top-0 grid size-5 place-items-center rounded-full bg-panel ring-1 ring-line"><X className="size-3 text-ink-3" /></span>}
            {!panel && !busy && hasLines && (() => { const n = headsUp(quote, notes.current).length; return n > 0 ? <span className="absolute -right-0.5 -top-0.5 grid size-5 place-items-center rounded-full bg-[#f2694f] text-[10.5px] font-bold text-[#0a0a0e] ring-2 ring-app">{n}</span> : null; })()}
          </button>
          {hello && !panel && !busy && (
            <AgentHello text={hello} onOpen={() => { setHello(null); openPanel(); }} onClose={() => setHello(null)} />
          )}
          {panel && (
            <div style={{ width: `min(${size.w}px, calc(100vw - 40px))`, height: `min(${size.h}px, calc(100vh - 110px))` }}
              className="fixed bottom-[84px] right-5 z-[64] flex flex-col overflow-hidden rounded-[16px] bg-panel shadow-[var(--shadow-float)] ring-1 ring-line">
              {/* drag to resize: the left edge, the top edge, or the top-left corner */}
              <div onPointerDown={(e) => resize(e, "x")} className="absolute inset-y-3 left-0 z-10 w-1.5 cursor-ew-resize hover:bg-accent/30" aria-hidden />
              <div onPointerDown={(e) => resize(e, "y")} className="absolute inset-x-3 top-0 z-10 h-1.5 cursor-ns-resize hover:bg-accent/30" aria-hidden />
              <div onPointerDown={(e) => resize(e, "both")} title="Drag to resize" className="absolute left-0 top-0 z-20 size-3.5 cursor-nwse-resize rounded-br-md hover:bg-accent/40" aria-hidden />
              <div className="flex items-center gap-2 border-b border-line px-3.5 py-2.5">
                <AgentAvatar spec={DEFAULT_AVATAR} size={26} mood="still" />
                <div className="min-w-0 flex-1"><div className="text-[13px] font-semibold">The agent</div><div className="truncate text-[11.5px] text-ink-4">{editable ? "Ask about this quote, or tell me what to change" : "Ask about this quote"}</div></div>
                {switchState?.ai_enabled && <span className="rounded-full bg-panel-2 px-2 py-0.5 text-[10.5px] text-ink-3" title="Typed messages are understood by a text model">AI</span>}
                <button type="button" onClick={() => { setChat([]); chatRef.current = []; try { localStorage.removeItem(historyKey); } catch { /* nothing kept */ } openPanel(); }} className="text-[11px] text-ink-4 underline underline-offset-2 hover:text-ink">Clear</button>
                <button type="button" aria-label={half ? "Make the chat smaller" : "Make the chat half the screen"} title={half ? "Smaller" : "Half the screen"} onClick={toggleHalf} className="grid size-7 place-items-center rounded-lg text-ink-3 hover:bg-panel-2 hover:text-ink">{half ? <Minimize2 className="size-3.5" /> : <Maximize2 className="size-3.5" />}</button>
                <button type="button" aria-label="Close" onClick={() => setPanel(false)} className="grid size-7 place-items-center rounded-lg text-ink-3 hover:bg-panel-2 hover:text-ink"><X className="size-4" /></button>
              </div>
              <div className="min-h-0 flex-1 space-y-3 overflow-auto px-3.5 py-3">
                {chat.map((m, i) => m.me ? (
                  <div key={i} className="flex justify-end"><span className="max-w-[85%] rounded-2xl rounded-br-md bg-panel-3 px-3 py-1.5 text-[13px]">{m.text}</span></div>
                ) : (
                  <div key={i} className="flex gap-2">
                    {avatar(m.agent!)}
                    <div className="min-w-0 flex-1 text-[13px] leading-relaxed">
                      <b className="text-[11.5px]" style={{ color: AG[m.agent!][1] }}>{AG[m.agent!][0]}</b>
                      <div className="whitespace-pre-line">{m.text}</div>
                      {m.rows && <dl className="mt-1.5 grid grid-cols-[1fr_auto] gap-x-3 border-t border-line pt-1.5 text-[12.5px]">{m.rows.map(([k, v], j) => <div key={j} className="contents"><dt className="text-ink-3">{k}</dt><dd className="tnum text-right">{v}</dd></div>)}</dl>}
                      {m.list && <ul className="mt-1 list-disc space-y-1 pl-4 text-[12.5px] text-ink-2">{m.list.map((x, j) => <li key={j}>{x}</li>)}</ul>}
                      {(m.chips?.length || m.undo?.length) ? (
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {m.undo?.length ? <button type="button" onClick={() => void undoMsg(m)} disabled={busy} className="inline-flex items-center gap-1 rounded-full bg-panel-2 px-2.5 py-1 text-[11.5px] font-medium text-ink-2 hover:text-ink"><Undo2 className="size-3" /> Undo</button> : null}
                          {m.chips?.map((c) => <button key={c} type="button" onClick={() => void talk(c)} disabled={busy} className="rounded-full bg-panel-2 px-2.5 py-1 text-[11.5px] font-medium text-ink-2 hover:text-ink">{c}</button>)}
                        </div>
                      ) : null}
                    </div>
                  </div>
                ))}
                {thinking && <div className="flex items-center gap-2 pl-8 text-[12px] text-ink-4"><Loader2 className="size-3.5 animate-spin" /> thinking</div>}
                <div ref={talkEnd} />
              </div>
              <div className="flex gap-1.5 overflow-x-auto border-t border-line px-3 pt-2 [scrollbar-width:none]">
                {SUGGEST.map((s) => <button key={s} type="button" onClick={() => void talk(s)} disabled={busy} className="shrink-0 rounded-full bg-panel-2 px-2.5 py-1 text-[11.5px] text-ink-3 hover:text-ink">{s}</button>)}
              </div>
              <form className="flex items-center gap-2 p-3" onSubmit={(e) => { e.preventDefault(); void talk(draft); }}>
                <input ref={talkBox} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="e.g. make the margin 25%, add installation 300" aria-label="Ask the agent or tell it what to change"
                  className="h-10 min-w-0 flex-1 rounded-xl border border-transparent bg-panel-2 px-3 text-[13px] outline-none placeholder:text-ink-4 focus:border-accent" />
                <button type="submit" aria-label="Send" disabled={!draft.trim() || busy} className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent text-accent-ink disabled:opacity-40"><Send className="size-4" /></button>
              </form>
            </div>
          )}
        </>
      )}

      {(stage === "send" || stage === "reading" || stage === "asking" || stage === "ready") && (
        <div className="fixed inset-0 z-50 flex flex-col gap-3 bg-app p-3 text-ink sm:p-4">
          <header className="flex items-center gap-3 rounded-[20px] bg-panel px-5 py-3">
            <AgentAvatar spec={DEFAULT_AVATAR} size={26} mood="still" />
            <div className="min-w-0">
              <div className="truncate text-[15px] font-bold">The agent · {quote.title}</div>
              <div className="truncate text-[12px] text-ink-3">{[quote.customer_name, quote.rfp_number && `RFP ${quote.rfp_number}`, quote.incoterm_required && `${quote.incoterm_required}${quote.incoterm_place ? ` ${quote.incoterm_place}` : ""}`, quote.cf_bcd && `closes ${nice(new Date(quote.cf_bcd))}`].filter(Boolean).join(" · ")}</div>
            </div>
            <div className="flex-1" />
            {stage === "asking" && <span className="text-[12px] text-ink-3">Question {qi + 1} of {qs.length}</span>}
            <button type="button" aria-label="Close" onClick={() => setStage("closed")} className="grid size-9 place-items-center rounded-xl text-ink-3 hover:bg-panel-2 hover:text-ink"><X className="size-4" /></button>
          </header>

          {stage === "send" ? (
            <div className="grid flex-1 place-items-center rounded-[20px] bg-panel p-6">
              <div className="w-full max-w-[640px] space-y-4">
                <div className="micro text-ink-4">Step 1 of 3</div>
                <h2 className="display text-[clamp(24px,3.6vw,38px)]">Send me the supplier&apos;s quote</h2>
                <p className="text-[13.5px] text-ink-3">I&apos;ll read it with the page&apos;s own reader, ask you what this quote needs decided, then fill the quote page for you. Several suppliers&apos; quotes at once is fine.</p>
                <input ref={fileBox} type="file" multiple accept={ACCEPT} className="hidden" onChange={(e) => take(e.target.files)} />
                <button type="button" onClick={() => fileBox.current?.click()}
                  onDragOver={(e) => { e.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={(e) => { e.preventDefault(); setDragging(false); take(e.dataTransfer.files); }}
                  className={clsx("flex w-full flex-col items-center gap-2 rounded-[20px] border-[1.5px] border-dashed px-6 py-10 text-center transition hover:border-accent hover:bg-panel-2", dragging ? "border-accent bg-panel-2" : "border-line-strong")}>
                  <span className="grid size-12 place-items-center rounded-2xl bg-panel-2 text-ink-3"><Upload className="size-5" /></span>
                  <span className="text-[16px] font-semibold">Drop it here, or choose files</span>
                  <span className="text-[12.5px] text-ink-4">PDF, Excel, Word or a photo</span>
                </button>
                {offers.length > 0 && (
                  <button type="button" onClick={() => void read([])} className="rounded-full bg-panel-2 px-3 py-1.5 text-[12.5px] font-medium text-ink-2 hover:text-ink">
                    Use the {offers.length === 1 ? `quote already attached (${offers[0].supplier_name})` : `${offers.length} quotes already attached`}
                  </button>
                )}
                {err && <p className="flex items-start gap-2 rounded-xl bg-danger-soft px-3 py-2 text-[12.5px] text-danger"><TriangleAlert className="mt-0.5 size-3.5 shrink-0" /> {err}</p>}
              </div>
            </div>
          ) : (
            <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-[minmax(0,440px)_minmax(0,1fr)]">
              <div className="min-h-0 space-y-3 overflow-auto rounded-[20px] bg-panel p-4">
                <div className="flex items-baseline justify-between"><span className="text-[13px] font-semibold">What I read</span>
                  {files.map((f) => <button key={f.name} type="button" onClick={() => window.open(URL.createObjectURL(f), "_blank")} className="inline-flex items-center gap-1 text-[11.5px] text-ink-3 underline underline-offset-2"><Paperclip className="size-3" />{f.name}</button>)}
                </div>
                {offers.slice(0, 3).map((o, oi) => (
                  <div key={o.id} className="overflow-hidden rounded-xl border border-line text-[12px]">
                    <div id={`rd${oi}h`} style={box(`rd${oi}h`)} className="flex items-baseline justify-between gap-2 bg-panel-2 px-3 py-2">
                      <b className="truncate text-[13px]">{o.supplier_name}</b>
                      <span className="shrink-0 text-ink-3">{[o.quote_number, o.quote_date, o.quoted_total && `${o.currency} ${fmt(n2(o.quoted_total))}`].filter(Boolean).join(" · ")}</span>
                    </div>
                    <table className="w-full border-collapse">
                      <tbody>
                        {o.items.slice(0, 12).map((it, i) => (
                          <tr key={it.id} id={`rd${oi}l${i}`} style={box(`rd${oi}l${i}`)} className="border-t border-line">
                            <td className="max-w-[200px] truncate px-3 py-1.5">{it.description}</td><td className="px-1 text-ink-3">{it.part_number}</td>
                            <td className="tnum px-1 text-right">{n2(it.quantity)}</td><td className="tnum px-3 text-right">{fmt(n2(it.unit_price))}</td>
                          </tr>
                        ))}
                        {o.items.length > 12 && <tr className="border-t border-line"><td colSpan={4} className="px-3 py-1.5 text-ink-4">and {o.items.length - 12} more lines</td></tr>}
                      </tbody>
                    </table>
                    <div id={`rd${oi}t`} style={box(`rd${oi}t`)} className="border-t border-line px-3 py-2 text-ink-3">{[o.incoterms, o.delivery_time && `delivery ${o.delivery_time}`, o.validity && `holds ${o.validity}`, o.payment_terms].filter(Boolean).join(" · ") || "No terms read"}</div>
                  </div>
                ))}
                {offers.length > 3 && <p className="text-[12px] text-ink-4">and {offers.length - 3} more suppliers</p>}
              </div>

              <div className="flex min-h-0 flex-col rounded-[20px] bg-panel">
                <div className="min-h-0 flex-1 space-y-3 overflow-auto p-5">
                  <ul className="space-y-1.5">
                    {steps.map((s, i) => (
                      <li key={i} className="flex items-start gap-2 text-[12.5px]">
                        {s.warn ? <TriangleAlert className="mt-0.5 size-3.5 shrink-0 text-warn" /> : s.done ? <Check className="mt-0.5 size-3.5 shrink-0 text-positive" strokeWidth={2.6} /> : <Loader2 className="mt-0.5 size-3.5 shrink-0 animate-spin text-ink-3" />}
                        <b style={{ color: AG[s.agent][1] }}>{AG[s.agent][0]}</b><span className={s.warn ? "text-warn" : "text-ink-2"}>{s.text}</span>
                      </li>
                    ))}
                  </ul>
                  {msgs.map((m, i) => m.me ? (
                    <div key={i} className="flex justify-end"><span className="max-w-[80%] rounded-2xl rounded-br-md bg-panel-3 px-3.5 py-2 text-[13.5px]">{m.text}</span></div>
                  ) : (
                    <div key={i} className="flex gap-2.5">
                      {avatar(m.agent!, "size-7")}
                      <div className="min-w-0 text-[13.5px] leading-relaxed"><b className="text-[12px]" style={{ color: AG[m.agent!][1] }}>{AG[m.agent!][0]}</b><div>{m.text}</div>{m.why && <div className="text-[12px] text-ink-4">{m.why}</div>}</div>
                    </div>
                  ))}
                  {stage === "asking" && q && !follow && (
                    <div data-agent-q={String(qi)} className="ml-9 flex flex-wrap gap-2">
                      {q.options.map((o, i) => (
                        <button key={i} type="button" data-agent-best={o.best ? "" : undefined} onClick={() => answer(o)}
                          className={clsx("rounded-full px-3.5 py-1.5 text-[12.5px]", o.best ? "bg-accent font-bold text-accent-ink" : "bg-panel-2 font-medium text-ink-2 hover:text-ink")}>{o.label}</button>
                      ))}
                    </div>
                  )}
                  {stage === "ready" && (
                    <div className="ml-9 space-y-3 rounded-2xl bg-panel-2 p-4">
                      <div className="text-[13.5px] font-semibold">Here&apos;s what I&apos;ll do on the quote page</div>
                      <ul className="space-y-1.5 text-[13px]">{plan().map(([a, t], i) => <li key={i}><b style={{ color: AG[a][1] }}>{AG[a][0]}</b> {t}</li>)}</ul>
                      {notes.current.length > 0 && (
                        <div className="border-t border-line pt-3 text-[12.5px] text-ink-3">
                          <span className="micro text-ink-4">I&apos;ll keep these with the things to look at</span>
                          <ul className="mt-1.5 list-disc space-y-1 pl-4">{notes.current.map((n, i) => <li key={i}>{n}</li>)}</ul>
                        </div>
                      )}
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <Button id="agent-go" variant="accent" icon={ArrowRight} onClick={() => void fill()}>Go fill the quote page</Button>
                        <Button onClick={() => { setMsgs((m) => m.slice(0, 1)); ans.current = {}; notes.current = []; ask(qs, 0); }}>Change my answers</Button>
                        <span className="ml-auto flex items-center gap-2 text-[11.5px] text-ink-4">Speed {speedSeg}</span>
                      </div>
                    </div>
                  )}
                  <div ref={chatEnd} />
                </div>
                {stage === "asking" && q && (
                  <form id="agent-own-form" className="flex items-center gap-2 border-t border-line p-3" onSubmit={(e) => { e.preventDefault(); const v = (ownBox.current?.value ?? own).trim(); if (v) answer(null, v); }}>
                    <input id="agent-own" ref={ownBox} value={own} onChange={(e) => setOwn(e.target.value)} data-agent-follow={follow ? "" : undefined}
                      placeholder={follow ? follow.ask : `${q.placeholder}, or tap an answer above`} aria-label="Your own answer"
                      className="h-11 min-w-0 flex-1 rounded-2xl border border-transparent bg-panel-2 px-4 text-[13.5px] outline-none placeholder:text-ink-4 focus:border-accent" />
                    <Button variant="accent" icon={Send} type="submit" disabled={!own.trim()}>Send</Button>
                  </form>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {(stage === "filling" || (busy && stage !== "closed")) && (
        <div className="fixed bottom-5 right-5 z-[65] w-[min(420px,calc(100vw-40px))] rounded-[18px] bg-panel p-3.5 shadow-[var(--shadow-float)] ring-1 ring-line">
          <div className="flex items-center gap-2">
            <Loader2 className="size-4 animate-spin text-info" />
            <span className="text-[13px] font-semibold">The agent is filling the quote · {done}/4</span>
            <div className="flex-1" />
            <button type="button" onClick={() => setPaused((p) => !p)} className="text-[12px] text-ink-3 underline underline-offset-2">{paused ? "Resume" : "Pause"}</button>
          </div>
          <div className="mt-2 h-1 overflow-hidden rounded-full bg-panel-3"><i className="block h-full bg-info transition-[width] duration-500" style={{ width: `${(done / 4) * 100}%` }} /></div>
          {now && <div className="mt-2 text-[12.5px] text-ink-2"><b style={{ color: AG[now.agent][1] }}>{AG[now.agent][0]}</b> {now.text}</div>}
          <div className="mt-2 flex justify-end">{speedSeg}</div>
        </div>
      )}

      {bubble && (
        <div className="fixed z-[66] w-[280px] rounded-xl bg-panel px-3 py-2 text-[12px] leading-snug shadow-[var(--shadow-float)] ring-1 ring-line-strong" style={{ left: bubble.x, top: bubble.y }}>
          <b style={{ color: AG[bubble.agent][1] }}>{AG[bubble.agent][0]}</b> {bubble.text}
        </div>
      )}
      <div className="pointer-events-none fixed inset-0 z-[70]" aria-hidden>
        {KEYS.map((k) => {
          const p = curs[k];
          return (
            <div key={k} className="absolute left-0 top-0" style={{ transform: `translate(${p.x}px, ${p.y}px)`, transition: `transform ${p.dur}ms cubic-bezier(.3,.7,.2,1), opacity .4s`, opacity: p.on ? 1 : 0 }}>
              <svg width="20" height="20" viewBox="0 0 20 20" style={{ filter: "drop-shadow(0 2px 3px rgba(0,0,0,.45))" }}><path d="M2 2l6.5 15.5 2.2-6.3 6.3-2.2z" fill={AG[k][1]} stroke="#fff" strokeWidth="1.3" strokeLinejoin="round" /></svg>
              <span className="absolute left-[15px] top-[18px] whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-bold text-[#0a0a0e]" style={{ background: AG[k][1] }}>{AG[k][0]}</span>
              {p.clk > 0 && <span key={p.clk} className="absolute -left-2 -top-2 size-[18px] rounded-full border-2" style={{ borderColor: AG[k][1], animation: "agentclk .45s ease-out forwards" }} />}
            </div>
          );
        })}
      </div>
      <style>{`@keyframes agentclk{from{transform:scale(.3);opacity:1}to{transform:scale(2.1);opacity:0}}`}</style>
    </>,
    document.body,
  );
}
