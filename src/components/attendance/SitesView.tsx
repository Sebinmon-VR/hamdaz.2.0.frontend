"use client";

import { useState } from "react";
import clsx from "clsx";
import useSWR from "swr";
import { Building2, Crosshair, MapPin, Plus, Trash2 } from "lucide-react";
import { api, withQuery } from "@/lib/api";
import { useAction } from "@/lib/hooks";
import { useSession } from "@/lib/session";
import {
  OFFICES,
  isShortMapLink,
  mapEmbed,
  parsePoint,
  type Site,
  type SiteInput,
} from "@/lib/attendance";
import { Badge } from "@/components/ui/primitives";
import { PanelSkeleton } from "@/components/ui/feedback";
import { Drawer, DrawerSection } from "@/components/payroll/Drawer";
import {
  AreaBox,
  Btn,
  Labeled,
  Note,
  SelectBox,
  TD,
  TextBox,
  TH,
  Toolbar,
} from "@/components/payroll/ui";

/**
 * The workplaces a team can use: the **company offices** (every team's, kept
 * by administrators) and the team's own (a client's site, a warehouse), kept
 * by its manager. A workplace without a location stays off until one is set.
 */
export function SitesView({ teamId, teamName }: { teamId: string; teamName?: string }) {
  const session = useSession();
  const isAdmin = session.roles.is_admin;
  const sites = useSWR<Site[]>(withQuery("/attendance/sites", { team_id: teamId }));
  const [open, setOpen] = useState<Site | "new" | null>(null);
  const rows = sites.data ?? [];
  const company = rows.filter((s) => s.is_global).length;

  return (
    <>
      <Toolbar>
        <span className="tnum text-[12px] text-ink-4">
          {sites.data
            ? `${company} company ${company === 1 ? "office" : "offices"} · ${rows.length - company} of the team's own`
            : ""}
        </span>
        <div className="ml-auto">
          <Btn variant="accent" icon={Plus} onClick={() => setOpen("new")}>
            Add workplace
          </Btn>
        </div>
      </Toolbar>
      {sites.error ? (
        <Note tone="danger">{sites.error.message}</Note>
      ) : !sites.data ? (
        <PanelSkeleton lines={4} className="p-4" />
      ) : rows.length === 0 ? (
        <p className="px-4 py-12 text-center text-[13px] text-ink-3">
          No workplaces yet. Add the office, the warehouse or the client&rsquo;s site people work at.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] text-[13px]">
            <thead>
              <tr>
                <th className={TH}>Workplace</th>
                <th className={TH}>For</th>
                <th className={TH}>Office</th>
                <th className={TH}>Location</th>
                <th className={TH}>Radius</th>
                <th className={TH}>Outside the radius</th>
                <th className={TH}>Staff</th>
                <th className={TH}>Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((s) => {
                const canEdit = !s.is_global || isAdmin;
                return (
                  <tr
                    key={s.id}
                    onClick={canEdit ? () => setOpen(s) : undefined}
                    title={canEdit ? undefined : "A company office: an administrator changes it."}
                    className={clsx(canEdit && "cursor-pointer hover:bg-panel-2/50", !s.is_active && "opacity-70")}
                  >
                    <td className={TD}>
                      <span className="block font-medium text-ink">{s.name}</span>
                      {s.address && <span className="block max-w-xs truncate text-[11.5px] text-ink-4">{s.address}</span>}
                    </td>
                    <td className={TD}>
                      {s.is_global ? (
                        <Badge tone="info" icon={Building2}>
                          All teams
                        </Badge>
                      ) : (
                        <span className="text-ink-3">{s.team_name ?? "This team"}</span>
                      )}
                    </td>
                    <td className={clsx(TD, "text-ink-2")}>{s.office_label}</td>
                    <td className={TD}>
                      {s.latitude !== null && s.longitude !== null && s.map_url ? (
                        <a
                          href={s.map_url}
                          target="_blank"
                          rel="noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="tnum inline-flex items-center gap-1 text-[12px] text-accent-text hover:underline"
                        >
                          <MapPin className="size-3" />
                          {s.latitude.toFixed(5)}, {s.longitude.toFixed(5)}
                        </a>
                      ) : (
                        <span className="text-[12px] text-warn">Not set yet</span>
                      )}
                    </td>
                    <td className={clsx(TD, "tnum text-ink-2")}>{s.radius_m} m</td>
                    <td className={TD}>
                      <Badge tone={s.outside_rule === "refuse" ? "warn" : "neutral"}>
                        {s.outside_rule === "refuse" ? "Refused" : "Marked, flagged"}
                      </Badge>
                    </td>
                    <td className={clsx(TD, "tnum text-ink-2")}>{s.staff_count}</td>
                    <td className={TD}>
                      <Badge tone={s.is_active ? "positive" : "neutral"}>{s.is_active ? "On" : "Off"}</Badge>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {open && (
        <SiteDrawer
          key={open === "new" ? "new" : open.id}
          teamId={teamId}
          teamName={teamName}
          isAdmin={isAdmin}
          site={open === "new" ? null : open}
          onClose={() => setOpen(null)}
          onSaved={() => {
            void sites.mutate();
            setOpen(null);
          }}
        />
      )}
    </>
  );
}

function SiteDrawer({
  teamId,
  teamName,
  isAdmin,
  site,
  onClose,
  onSaved,
}: {
  teamId: string;
  teamName?: string;
  isAdmin: boolean;
  site: Site | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form, setForm] = useState<SiteInput>({
    name: site?.name ?? "",
    address: site?.address ?? null,
    latitude: site?.latitude ?? null,
    longitude: site?.longitude ?? null,
    radius_m: site?.radius_m ?? 200,
    office: site?.office ?? "AE",
    outside_rule: site?.outside_rule ?? "flag",
    office_ips: site?.office_ips ?? null,
    is_active: site?.is_active ?? true,
  });
  const [global, setGlobal] = useState(site?.is_global ?? false);
  const [lat, setLat] = useState(site?.latitude != null ? String(site.latitude) : "");
  const [lng, setLng] = useState(site?.longitude != null ? String(site.longitude) : "");
  const [paste, setPaste] = useState("");
  const [pasteNote, setPasteNote] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const set = <K extends keyof SiteInput>(key: K, value: SiteInput[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  const latN = Number(lat);
  const lngN = Number(lng);
  const hasPoint =
    lat.trim() !== "" && lng.trim() !== "" && Math.abs(latN) <= 90 && Math.abs(lngN) <= 180 &&
    Number.isFinite(latN) && Number.isFinite(lngN);
  const noPin = lat.trim() === "" && lng.trim() === "";

  const takePoint = (p: { lat: number; lng: number }) => {
    setLat(p.lat.toFixed(6));
    setLng(p.lng.toFixed(6));
  };

  const onPaste = (text: string) => {
    setPaste(text);
    if (!text.trim()) return setPasteNote(null);
    const p = parsePoint(text);
    if (p) {
      takePoint(p);
      setPasteNote("Pin read from what you pasted.");
    } else if (isShortMapLink(text)) {
      setPasteNote(
        "A short share link has no coordinates in it. Open it, then copy the full address from the browser, or long-press the pin in Google Maps and copy the numbers.",
      );
    } else {
      setPasteNote("No coordinates found. Paste a Google Maps link, or two numbers like 25.2048, 55.2708.");
    }
  };

  const here = () => {
    if (!navigator.geolocation) return setPasteNote("This browser can't give a location.");
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (p) => {
        takePoint({ lat: p.coords.latitude, lng: p.coords.longitude });
        setPasteNote(`Your location now, to within ${Math.round(p.coords.accuracy)} m.`);
        setLocating(false);
      },
      () => {
        setPasteNote("Couldn't read your location. Allow location for this site and try again.");
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 },
    );
  };

  const body = () => ({
    ...form,
    latitude: hasPoint ? latN : null,
    longitude: hasPoint ? lngN : null,
  });
  const save = useAction(() =>
    site
      ? api.patch<Site>(`/attendance/sites/${site.id}`, {
          ...body(),
          ...(isAdmin && global !== site.is_global ? { is_global: global, team_id: teamId } : {}),
        })
      : api.post<Site>("/attendance/sites", { ...body(), team_id: global ? null : teamId }),
  );
  const remove = useAction(async () => {
    await api.del(`/attendance/sites/${site?.id}`);
    return true;
  });
  const switchedOnWithoutPin = form.is_active && !hasPoint;
  const ready =
    form.name.trim() && (hasPoint || noPin) && !switchedOnWithoutPin && form.radius_m >= 20 &&
    form.radius_m <= 5000;

  return (
    <Drawer
      open
      onClose={onClose}
      title={site ? site.name : "Add workplace"}
      subtitle={
        site
          ? `${site.is_global ? "Company office, all teams" : site.team_name ?? "This team"} · ${site.staff_count} on the schedule here`
          : undefined
      }
      footer={
        <>
          <Btn
            variant="accent"
            loading={save.pending}
            disabled={!ready}
            onClick={async () => {
              if (await save.run()) onSaved();
            }}
          >
            {site ? "Save" : "Add"}
          </Btn>
          <Btn onClick={onClose}>Cancel</Btn>
          {site && (
            <Btn
              variant="danger"
              icon={Trash2}
              className="ml-auto"
              loading={remove.pending}
              onClick={async () => {
                const who = site.is_global
                  ? " It is a company office: every team's schedules there go with it."
                  : site.staff_count
                    ? ` Its ${site.staff_count} staff schedule(s) go with it.`
                    : "";
                if (!window.confirm(`Remove ${site.name}?${who} Marks already made stay in the report. To pause it instead, switch it off.`)) return;
                if (await remove.run()) onSaved();
              }}
            >
              Remove
            </Btn>
          )}
        </>
      }
    >
      {(save.error || remove.error) && (
        <div className="mb-4">
          <Note tone="danger">{save.error ?? remove.error}</Note>
        </div>
      )}
      <DrawerSection title="Workplace">
        <div className="grid gap-3 sm:grid-cols-2">
          <Labeled label="Name" required>
            <TextBox value={form.name} maxLength={120} onChange={(e) => set("name", e.target.value)} placeholder="Hamdaz CCJ · Calicut" />
          </Labeled>
          <Labeled label="Office" hint="Whose clock the times are in, and whose holidays apply.">
            <SelectBox value={form.office} onChange={(e) => set("office", e.target.value as SiteInput["office"])}>
              {OFFICES.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </SelectBox>
          </Labeled>
        </div>
        {isAdmin && (
          <Labeled
            label="Who uses it"
            className="mt-3"
            hint="A company office is in every team's list; only administrators change it."
          >
            <SelectBox value={global ? "all" : "team"} onChange={(e) => setGlobal(e.target.value === "all")}>
              <option value="all">All teams (company office)</option>
              <option value="team">{teamName ? `${teamName} only` : "This team only"}</option>
            </SelectBox>
          </Labeled>
        )}
        <Labeled label="Address" className="mt-3">
          <AreaBox value={form.address ?? ""} rows={2} onChange={(e) => set("address", e.target.value || null)} />
        </Labeled>
      </DrawerSection>

      <DrawerSection title="Location">
        <Labeled label="Paste a Google Maps link or coordinates">
          <div className="flex gap-2">
            <TextBox
              value={paste}
              onChange={(e) => onPaste(e.target.value)}
              placeholder="https://www.google.com/maps/place/…  or  25.2048, 55.2708"
            />
            <Btn icon={Crosshair} loading={locating} onClick={here} title="Use where you are now (stand at the workplace)">
              Use my location
            </Btn>
          </div>
        </Labeled>
        {pasteNote && <p className="mt-1.5 text-[12px] text-ink-3">{pasteNote}</p>}
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          <Labeled label="Latitude">
            <TextBox value={lat} inputMode="decimal" onChange={(e) => setLat(e.target.value)} />
          </Labeled>
          <Labeled label="Longitude">
            <TextBox value={lng} inputMode="decimal" onChange={(e) => setLng(e.target.value)} />
          </Labeled>
          <Labeled label="Radius (metres)" required hint="20 to 5000. Indoors a phone can be 100 m out.">
            <TextBox
              type="number"
              min={20}
              max={5000}
              value={form.radius_m}
              onChange={(e) => set("radius_m", Number(e.target.value) || 0)}
            />
          </Labeled>
        </div>
        {hasPoint ? (
          <iframe
            title="Workplace on the map"
            src={mapEmbed(latN, lngN, form.radius_m)}
            className="mt-3 h-56 w-full rounded-md border border-line"
            loading="lazy"
          />
        ) : noPin ? (
          <p className="mt-2 text-[12px] text-ink-3">
            No location yet. You can save it like this and set the location later; it stays off until then.
          </p>
        ) : (
          <p className="mt-2 text-[12px] text-danger">Give both latitude and longitude.</p>
        )}
      </DrawerSection>

      <DrawerSection title="Checks">
        <Labeled label="Someone marking from outside the radius">
          <SelectBox
            value={form.outside_rule}
            onChange={(e) => set("outside_rule", e.target.value as SiteInput["outside_rule"])}
          >
            <option value="flag">Mark it, and flag it for the manager</option>
            <option value="refuse">Refuse it, and say how far away they are</option>
          </SelectBox>
        </Labeled>
        <Labeled
          label="Office network addresses (optional)"
          className="mt-3"
          hint="The office's fixed public IP, comma-separated. A mark from it shows as “on the office network”, which a fake-location app can't fake."
        >
          <TextBox
            value={form.office_ips ?? ""}
            onChange={(e) => set("office_ips", e.target.value || null)}
            placeholder="94.200.1.2"
          />
        </Labeled>
        <label className="mt-3 flex items-center gap-2 text-[13px] text-ink-2">
          <input type="checkbox" checked={form.is_active} onChange={(e) => set("is_active", e.target.checked)} />
          On (off: nobody is expected here and no links go)
        </label>
        {switchedOnWithoutPin && noPin && (
          <p className="mt-1.5 text-[12px] text-warn">Set the location to switch it on, or untick On to save it for later.</p>
        )}
      </DrawerSection>
    </Drawer>
  );
}
