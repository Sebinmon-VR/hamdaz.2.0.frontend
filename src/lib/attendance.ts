/* Attendance. Transcribed from app/attendance/router.py. */

import { API_ROOT } from "@/lib/api";
import type { Tone } from "@/components/ui/primitives";

export type Office = "AE" | "IN";
export type OutsideRule = "flag" | "refuse";
export type DayStatus =
  | "upcoming"
  | "due"
  | "on_time"
  | "late"
  | "not_in"
  | "absent"
  | "leave"
  | "holiday"
  | "excused";
export type OutStatus = "checked_out" | "left_early" | "no_check_out";

export interface TeamRef {
  id: string;
  name: string;
  slug: string;
}

export interface AttendanceTeams {
  every_team: boolean;
  teams: TeamRef[];
}

export interface PersonRef {
  /** The user's id, or the attendance-only person's. */
  id: string;
  name: string;
  /** Null for someone without a Microsoft account. */
  email: string | null;
  /** user: an ERP account. person: added on the team page, no account. */
  kind?: "user" | "person";
}

/**
 * GET /attendance/people: a team's people without an account, and its
 * members' WhatsApp numbers. Everyone here has a personal check-in link that
 * needs no sign-in; a WhatsApp number means the links go on WhatsApp.
 */
export interface AttPerson {
  id: string;
  kind: "person" | "user";
  user_id: string | null;
  team_id: string | null;
  name: string;
  whatsapp: string | null;
  is_active: boolean;
  link_url: string;
  /** When a phone first used the link; marks from other phones are flagged. */
  first_phone_at: string | null;
  schedules: number;
}

export interface Site {
  id: string;
  /** null: a company office, for every team (administrators change it). */
  team_id: string | null;
  team_name: string | null;
  is_global: boolean;
  name: string;
  address: string | null;
  /** null until the pin is set; a workplace without one stays off. */
  latitude: number | null;
  longitude: number | null;
  radius_m: number;
  office: Office;
  office_label: string;
  outside_rule: OutsideRule;
  office_ips: string | null;
  is_active: boolean;
  staff_count: number;
  map_url: string | null;
}

export interface SiteInput {
  name: string;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  radius_m: number;
  office: Office;
  outside_rule: OutsideRule;
  office_ips: string | null;
  is_active: boolean;
}

export interface Schedule {
  id: string;
  team_id: string;
  person: PersonRef;
  user_id?: string | null;
  person_id?: string | null;
  never_signed_in: boolean;
  site_id: string;
  site_name: string;
  office: Office;
  weekdays: number[];
  days_label: string;
  starts_at: string;
  ends_at: string;
  times_label: string;
  /** The end is the next morning (a night shift). */
  overnight: boolean;
  grace_minutes: number;
  link_minutes_before: number;
  valid_from: string | null;
  valid_to: string | null;
  note: string | null;
  is_active: boolean;
}

export interface ScheduleInput {
  site_id: string;
  weekdays: number[];
  starts_at: string;
  ends_at: string;
  grace_minutes: number;
  link_minutes_before: number;
  valid_from: string | null;
  valid_to: string | null;
  note: string | null;
  is_active: boolean;
}

/** A phone remembered for attendance: its link opens straight to Check in. */
export interface Phone {
  id: string;
  person: PersonRef;
  /** "iPhone · Safari", "Android · Chrome". */
  label: string;
  created_at: string;
  last_used_at: string;
  /** When it lapses unless used again. */
  expires_at: string;
}

export interface Member {
  person: PersonRef;
  role_keys: string[];
  never_signed_in: boolean;
  is_active: boolean;
  schedules: number;
}

export interface Flag {
  key: "outside" | "low_accuracy" | "office_network" | "new_device" | string;
  label: string;
}

export interface Mark {
  id: string;
  kind: "in" | "out";
  /** `phone`: tapped, with its location. `manager`: added by a manager, no location. */
  source: "phone" | "manager";
  at: string;
  at_label: string;
  minutes_from_due: number;
  distance_m: number | null;
  distance_label: string | null;
  inside: boolean | null;
  accuracy_m: number | null;
  flags: Flag[];
  map_url: string | null;
  ip: string | null;
  /** Their own note; on a manager's mark, the manager's reason. */
  note: string | null;
  added_by_name: string | null;
}

export interface Excuse {
  id: string;
  reason: string;
  added_by_name: string | null;
  created_at: string;
}

export interface DayRow {
  day: string;
  person: PersonRef;
  schedule_id: string | null;
  site_name: string;
  office: string;
  start_at: string;
  end_at: string;
  times_label: string;
  status: DayStatus;
  status_label: string;
  late_minutes: number | null;
  check_in: Mark | null;
  check_out: Mark | null;
  out_status: OutStatus | null;
  out_label: string | null;
  leave: string | null;
  holiday: string | null;
  excuse: Excuse | null;
  hours: number | null;
}

export interface DayOut {
  day: string;
  rows: DayRow[];
  counts: Record<string, number>;
}

export const STATUS_TONE: Record<DayStatus, Tone> = {
  upcoming: "neutral",
  due: "info",
  on_time: "positive",
  late: "warn",
  not_in: "danger",
  absent: "danger",
  leave: "neutral",
  holiday: "neutral",
  excused: "neutral",
};

/** What a team role reads as in a table. */
export const ROLE_LABEL: Record<string, string> = {
  team_manager: "Manager",
  team_lead: "Lead",
  approver: "Approver",
  member: "Member",
};

/** "Manager, Lead" — and "Member" only when it is all they are. */
export function roleText(keys: string[]): string {
  const named = keys.filter((k) => k !== "member");
  const shown = named.length ? named : keys;
  return shown.map((k) => ROLE_LABEL[k] ?? k.replace(/_/g, " ")).join(", ") || "—";
}

/** An end at or before the start is the next morning's, as the API reads it. */
export function isOvernight(startsAt: string, endsAt: string): boolean {
  return endsAt < startsAt;
}

export const OUT_TONE: Record<OutStatus, Tone> = {
  checked_out: "positive",
  left_early: "warn",
  no_check_out: "warn",
};

/** Flags worth a colour: the rest are information. */
export const FLAG_TONE: Record<string, Tone> = {
  outside: "danger",
  low_accuracy: "warn",
  new_device: "warn",
  office_network: "positive",
};

export const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export const DAY_PRESETS: { label: string; days: number[] }[] = [
  { label: "Mon–Fri", days: [0, 1, 2, 3, 4] },
  { label: "Mon–Sat", days: [0, 1, 2, 3, 4, 5] },
  { label: "Sun–Thu", days: [6, 0, 1, 2, 3] },
];

export const OFFICES: { value: Office; label: string }[] = [
  { value: "AE", label: "UAE (Dubai time, UAE holidays)" },
  { value: "IN", label: "India (IST, India holidays)" },
];

/**
 * A point out of whatever a manager pastes: "25.2048, 55.2708", or a Google
 * Maps address — the pin (`!3d…!4d…`) when the link has one, else `q=` or
 * the map's centre (`@lat,lng`). Short share links (maps.app.goo.gl) carry
 * no coordinates, so they come back null.
 */
export function parsePoint(text: string): { lat: number; lng: number } | null {
  const s = decodeURIComponent(text.trim());
  const tries = [
    /!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/,
    /[?&](?:q|query|ll|destination)=(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/,
    /@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/,
    /^\(?\s*(-?\d+(?:\.\d+)?)\s*[, ]\s*(-?\d+(?:\.\d+)?)\s*\)?$/,
  ];
  for (const re of tries) {
    const m = s.match(re);
    if (!m) continue;
    const lat = Number(m[1]);
    const lng = Number(m[2]);
    if (Math.abs(lat) <= 90 && Math.abs(lng) <= 180) return { lat, lng };
  }
  return null;
}

export function isShortMapLink(text: string): boolean {
  return /goo\.gl\/|maps\.app\.goo\.gl/i.test(text);
}

/** An OpenStreetMap embed around a point, wide enough to show the radius. */
export function mapEmbed(lat: number, lng: number, radius: number): string {
  const dLat = Math.max(radius * 3, 300) / 111_320;
  const dLng = dLat / Math.max(Math.cos((lat * Math.PI) / 180), 0.2);
  const bbox = [lng - dLng, lat - dLat, lng + dLng, lat + dLat].map((n) => n.toFixed(5)).join(",");
  return `https://www.openstreetmap.org/export/embed.html?bbox=${bbox}&layer=mapnik&marker=${lat.toFixed(6)},${lng.toFixed(6)}`;
}

/**
 * The staff check-in page. Served by the API, not by this app: on iPhones the
 * sign-in cookie only works when the page and the API share an address (see
 * app/attendance/page.py).
 */
export const CHECK_IN_URL = `${API_ROOT}/attendance/check-in`;

export function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function monthStartIso(): string {
  return `${todayIso().slice(0, 8)}01`;
}
