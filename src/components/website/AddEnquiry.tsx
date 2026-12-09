"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api";
import { useAction } from "@/lib/hooks";
import { Button, Field, Input, PillRail, Textarea } from "@/components/ui/controls";
import { InlineNotice, Modal } from "@/components/ui/feedback";

const CHANNELS = ["Phone call", "WhatsApp", "Email", "Walk-in", "Other"] as const;
type Channel = (typeof CHANNELS)[number];

/**
 * An enquiry that did not come through the website form — a call, a WhatsApp
 * message, a walk-in — added by hand so it is kept with the others. Its "came
 * from" says how it came and who added it, and the people in "Who's told" are
 * told exactly as for a website enquiry.
 */
export function AddEnquiry({ open, onClose, onAdded }: { open: boolean; onClose: () => void; onAdded: () => void }) {
  const router = useRouter();
  const [channel, setChannel] = useState<Channel>("Phone call");
  const [name, setName] = useState("");
  const [company, setCompany] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [topics, setTopics] = useState("");
  const [message, setMessage] = useState("");
  const reset = () => { setChannel("Phone call"); setName(""); setCompany(""); setEmail(""); setPhone(""); setTopics(""); setMessage(""); };
  const add = useAction(async () => {
    const out = await api.post<{ id: string }>("/website-enquiries/manual", {
      name, company, email, phone, message, channel,
      topics: topics.split(",").map((t) => t.trim()).filter(Boolean),
    });
    reset(); onAdded(); onClose();
    router.push(`/website-enquiries/${out.id}`);
  });
  const ready = name.trim() && message.trim();

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add an enquiry"
      description="One that came by phone, WhatsApp, email or in person, so it is kept with the website ones."
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="accent" loading={add.pending} disabled={!ready} onClick={() => add.run()}>Add enquiry</Button>
        </>
      }
    >
      <div className="space-y-3.5 pb-4">
        {add.error && <InlineNotice tone="danger">{add.error}</InlineNotice>}
        <Field label="How it came in">
          <PillRail value={channel} onChange={(v) => setChannel(v as Channel)} options={CHANNELS.map((c) => ({ value: c, label: c }))} className="w-fit" />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Name" required><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Who it is from" autoFocus /></Field>
          <Field label="Company"><Input value={company} onChange={(e) => setCompany(e.target.value)} /></Field>
          <Field label="Email"><Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
          <Field label="Phone or WhatsApp number"><Input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+971 …" /></Field>
        </div>
        <Field label="Interested in" hint="Separate with commas, e.g. CCTV, Networking"><Input value={topics} onChange={(e) => setTopics(e.target.value)} /></Field>
        <Field label="What they asked" required><Textarea value={message} onChange={(e) => setMessage(e.target.value)} rows={5} placeholder="Paste the message, or write what was asked" /></Field>
        <p className="text-[12px] text-ink-3">The people in &ldquo;Who&apos;s told&rdquo; are told about it, as for a website enquiry.</p>
      </div>
    </Modal>
  );
}
