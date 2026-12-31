/* Notifications on people's phones. Transcribed from app/push/router.py. */

import type { Office } from "@/lib/hrCalendar";

export type MessageState = "scheduled" | "sending" | "sent" | "missed" | "cancelled";
export type SendState = "sending" | "sent" | "delivered" | "failed" | "no_phone";

export interface PhoneMessage {
  id: string;
  title: string;
  body: string;
  link: string | null;
  for_label: string;
  state: MessageState;
  send_at: string;
  sent_at: string | null;
  trouble: string | null;
  /** Made from the holiday calendar. */
  holiday: boolean;
  by: string | null;
  /** People it was for, it reached, who opened it, without a phone for it, and it failed for. */
  people: number;
  reached: number;
  opened: number;
  no_phone: number;
  failed: number;
}

/** One of the ERP's own alerts, and whether it also goes to phones. */
export interface PhoneRule {
  key: string;
  group: string;
  label: string;
  /** Who gets it by itself; `office` and the ids only narrow that. */
  who: string;
  is_on: boolean;
  office: Office;
  team_ids: string[];
  user_ids: string[];
  for_label: string;
}

export interface PhonePerson {
  key: string;
  name: string;
  /** Null for somebody with an employee ID and no account. */
  email: string | null;
  /** Phones that take notifications now. */
  phones: string[];
}

/** GET /phone-messages: all the page shows. */
export interface PhonePage {
  messages: PhoneMessage[];
  rules: PhoneRule[];
  people: PhonePerson[];
  /** Only a super admin turns the automatic ones on and off. */
  may_switch: boolean;
  /** False: this server only keeps them, the live one sends. */
  sends_here: boolean;
  /** A trial: only these people are sent anything. */
  only_to: string[];
}

/** GET /phone-messages/{id}/people. */
export interface WentTo {
  name: string;
  state: SendState;
  error: string | null;
  opened_at: string | null;
}

/** What a tap opens: pages the phone app has. */
export const OPENS: { value: string; label: string }[] = [
  { value: "", label: "The message itself" },
  { value: "/hr/calendar", label: "Holidays" },
  { value: "/leave", label: "Leave" },
  { value: "/proposals/my-tasks", label: "Tasks" },
  { value: "/quote-requests", label: "Quotes" },
  { value: "/projects", label: "Projects" },
];
