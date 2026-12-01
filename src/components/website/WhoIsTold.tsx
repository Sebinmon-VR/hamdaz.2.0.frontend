"use client";

import { useMemo, useState } from "react";
import useSWR from "swr";
import { api } from "@/lib/api";
import { relative } from "@/lib/format";
import { useAction } from "@/lib/hooks";
import type { WebsiteEnquirySettingsIn, WebsiteEnquirySettingsOut } from "@/lib/types";
import { Drawer, DrawerSection } from "@/components/payroll/Drawer";
import { Btn, Note, SearchBox } from "@/components/payroll/ui";

export const SETTINGS_KEY = "/website-enquiries/settings";

/**
 * Who is told when an enquiry comes in: only the people picked here, in the
 * app's notices, by email and in Teams (the last two from IT Support), so one
 * is not missed. Nobody else is told.
 */
export function WhoIsTold({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { data, mutate } = useSWR<WebsiteEnquirySettingsOut>(open ? SETTINGS_KEY : null);
  return (
    <Drawer
      open={open}
      onClose={onClose}
      title="Who's told about a new enquiry"
      subtitle={data ? `By email and in Teams, from IT Support (${data.sender})` : undefined}
    >
      {data ? (
        // Keyed on the saved time, so a save (or someone else's) resets the form to what's stored.
        <Form key={data.updated_at ?? "new"} data={data} onSaved={(next) => mutate(next, false)} onClose={onClose} />
      ) : (
        <p className="text-[12.5px] text-ink-3">Loading…</p>
      )}
    </Drawer>
  );
}

function Form({
  data,
  onSaved,
  onClose,
}: {
  data: WebsiteEnquirySettingsOut;
  onSaved: (next: WebsiteEnquirySettingsOut) => void;
  onClose: () => void;
}) {
  const [picked, setPicked] = useState<Set<string>>(() => new Set(data.recipient_ids));
  const [byEmail, setByEmail] = useState(data.by_email);
  const [byTeams, setByTeams] = useState(data.by_teams);
  const [search, setSearch] = useState("");
  const save = useAction((body: WebsiteEnquirySettingsIn) =>
    api.put<WebsiteEnquirySettingsOut>(SETTINGS_KEY, body),
  );
  const locked = !data.can_edit;

  // The picked first, then everyone else, each by name; the search narrows both.
  const people = useMemo(() => {
    const q = search.trim().toLowerCase();
    const shown = data.people.filter(
      (p) => !q || p.name.toLowerCase().includes(q) || p.email.toLowerCase().includes(q),
    );
    const first = new Set(data.recipient_ids);
    return [...shown.filter((p) => first.has(p.id)), ...shown.filter((p) => !first.has(p.id))];
  }, [data.people, data.recipient_ids, search]);

  const changed =
    byEmail !== data.by_email ||
    byTeams !== data.by_teams ||
    picked.size !== data.recipient_ids.length ||
    data.recipient_ids.some((id) => !picked.has(id));

  const toggle = (id: string) =>
    setPicked((now) => {
      const next = new Set(now);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  async function onSave() {
    const next = await save.run({ recipient_ids: [...picked], by_email: byEmail, by_teams: byTeams });
    if (next) onSaved(next);
  }

  return (
    <div className="-mx-5 -my-4 flex min-h-full flex-col">
      {locked && <Note tone="info">Only a super admin, the CEO or a manager can change who is told.</Note>}
      {picked.size === 0 ? (
        <Note tone="warn">
          Nobody is picked, so nobody is told about a new enquiry. It only shows in the list on this page.
        </Note>
      ) : (
        <Note tone="info">Only the people picked here are told: in the app&apos;s notices, by email and in Teams.</Note>
      )}
      <div className="flex-1 px-5 py-4">
        <DrawerSection title="How">
          <div className="flex flex-wrap gap-x-6 gap-y-2 text-[13px] text-ink">
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" checked={byEmail} disabled={locked} onChange={(e) => setByEmail(e.target.checked)} />
              Email
            </label>
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" checked={byTeams} disabled={locked} onChange={(e) => setByTeams(e.target.checked)} />
              Teams
            </label>
          </div>
          <p className="mt-2 text-[12px] leading-relaxed text-ink-3">
            The email comes from {data.sender} with the visitor as the reply-to, so a reply goes straight to them.
            The Teams message comes from IT Support within a minute.
          </p>
        </DrawerSection>

        <DrawerSection title="People" hint={`${picked.size} picked`}>
          <div className="mb-2">
            <SearchBox value={search} onChange={setSearch} placeholder="Name or email" />
          </div>
          <table className="w-full border-collapse text-[12.5px]">
            <tbody>
              {people.map((p) => (
                <tr key={p.id} className="border-b border-line/60">
                  <td className="w-8 py-1.5 pl-1 align-top">
                    <input
                      type="checkbox"
                      aria-label={`Tell ${p.name}`}
                      checked={picked.has(p.id)}
                      disabled={locked}
                      onChange={() => toggle(p.id)}
                    />
                  </td>
                  <td className="py-1.5 pr-3 align-top">
                    <span className="font-medium text-ink">{p.name}</span>
                    <span className="ml-2 text-ink-4">{p.email}</span>
                  </td>
                  <td className="py-1.5 text-right align-top text-[11.5px] text-ink-4">
                    {!p.can_open && "can't open this page"}
                  </td>
                </tr>
              ))}
              {people.length === 0 && (
                <tr>
                  <td colSpan={3} className="py-3 text-ink-3">
                    Nobody matches.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          <p className="mt-2 text-[12px] leading-relaxed text-ink-4">
            &ldquo;Can&apos;t open this page&rdquo;: they get the message, but the link won&apos;t open for them
            until their team is given the page.
          </p>
        </DrawerSection>
      </div>
      <footer className="sticky bottom-0 flex flex-wrap items-center gap-2 border-t border-line bg-panel-2 px-5 py-3">
        {!locked && (
          <Btn variant="accent" onClick={onSave} loading={save.pending} disabled={!changed}>
            Save
          </Btn>
        )}
        <Btn onClick={onClose}>{locked ? "Close" : "Cancel"}</Btn>
        {save.error && <span className="text-[12px] text-danger">{save.error}</span>}
        {data.updated_at && data.updated_by && (
          <span className="ml-auto text-[11.5px] text-ink-4">
            Saved by {data.updated_by}, {relative(data.updated_at)}
          </span>
        )}
      </footer>
    </div>
  );
}
