"use client";

/**
 * "Create with the agent", on Quote requests: the agent picks the task the quote
 * is for (the next of yours without a quote, soonest deadline first — or another,
 * or one typed), asks which team when there is a choice, takes the supplier's
 * quote, then raises the quote from the task exactly as the New quote page does,
 * attaches the files, and opens it with its own agent already reading them.
 *
 * Nothing new on the server: the same task list, the same "raise from task", the
 * same upload. Shown only while the agent is switched on at Admin > Agent.
 */
import { type ReactNode, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import useSWR from "swr";
import clsx from "clsx";
import { ArrowRight, Loader2, Search, Upload, X } from "lucide-react";
import { api, ApiError, withQuery } from "@/lib/api";
import { date } from "@/lib/format";
import { useSession } from "@/lib/session";
import type { QuotableTaskOut, QuotableTasksOut, QuoteRequestOut } from "@/lib/types";
import { DEFAULT_AVATAR } from "@/lib/agents";
import { AgentAvatar } from "@/components/agents/AgentAvatar";
import { Button } from "@/components/ui/controls";

/** Opens this from the agent: its "Create a quote with me" pill, or asked in its chat. */
export const CREATE_EVENT = "agent:create-quote";
/** Left for the quote's own agent: "read" the attached quotes now, or "open" its upload. */
export const startKey = (id: string) => `quote-agent:start:${id}`;
const ACCEPT = ".pdf,.xlsx,.xls,.csv,.docx,.png,.jpg,.jpeg,.webp";

type Step = "task" | "team" | "files" | "making";

export function CreateWithAgent() {
  const session = useSession();
  const router = useRouter();
  const { data: sw } = useSWR<{ enabled: boolean }>("/page-agent/settings", { shouldRetryOnError: false });
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<Step>("task");
  const [task, setTask] = useState<QuotableTaskOut | null>(null);
  const [anyway, setAnyway] = useState(false);
  const [team, setTeam] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [dragging, setDragging] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [doing, setDoing] = useState("");
  const fileBox = useRef<HTMLInputElement>(null);
  /** The task a Teams card's "Create quote with agent" asked for (?create=<task id>). */
  const [wanted, setWanted] = useState<string | null>(null);
  const [missing, setMissing] = useState<string | null>(null);
  const live = useSWR<QuotableTasksOut>(open ? withQuery("/quote-requests/tasks", { scope: "live" }) : null, { revalidateOnFocus: false });
  const all = useSWR<QuotableTasksOut>(open && (search.trim() || wanted) ? withQuery("/quote-requests/tasks", { scope: "open" }) : null, { revalidateOnFocus: false });
  const teams = session.teams.map((t) => t.team).filter((t) => !t.archived_at);
  useEffect(() => {
    const go = () => start();
    addEventListener(CREATE_EVENT, go);
    return () => removeEventListener(CREATE_EVENT, go);
  }); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const id = new URLSearchParams(location.search).get("create");
    if (!id) return;
    history.replaceState(null, "", location.pathname);
    start();
    setWanted(id);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!wanted || !all.data) return;
    const t = [...all.data.tasks, ...(live.data?.tasks ?? [])].find((x) => x.id === wanted);
    setWanted(null);
    if (!t) { setMissing(wanted); return; }
    setTask(t); setAnyway(false); setErr(null);
    if (!t.quote_request_id) setStep(teams.length > 1 ? "team" : "files");
  }, [wanted, all.data, live.data]); // eslint-disable-line react-hooks/exhaustive-deps

  if (sw?.enabled !== true) return null;

  const free = (live.data?.tasks ?? []).filter((t) => !t.quote_request_id);
  const suggested = free[0] ?? null;
  const words = search.trim().toLowerCase();
  const found = words
    ? (all.data?.tasks ?? live.data?.tasks ?? []).filter((t) => [t.id, t.title, t.end_user ?? ""].some((v) => v.toLowerCase().includes(words))).slice(0, 8)
    : [];

  function start() { setOpen(true); setStep("task"); setTask(null); setAnyway(false); setTeam(teams.length === 1 ? teams[0].slug : null); setSearch(""); setFiles([]); setErr(null); setMissing(null); }
  function pick(t: QuotableTaskOut) { setTask(t); setAnyway(false); setErr(null); if (!t.quote_request_id) setStep(teams.length > 1 ? "team" : "files"); }
  async function make(list: File[]) {
    if (!task || !team) return;
    setStep("making"); setErr(null);
    try {
      setDoing(`Raising the quote for task ${task.id}`);
      const made = await api.post<QuoteRequestOut>(withQuery("/quote-requests/from-task", { team }), { task_id: task.id });
      let attached = false;
      if (list.length) {
        setDoing(`Attaching ${list.length === 1 ? list[0].name : `${list.length} files`}`);
        const form = new FormData();
        for (const f of list) form.append("files", f);
        try { await api.upload(`/quote-requests/${made.id}/supplier-quotes`, form); attached = true; }
        catch (e) { setErr(`The quote is made, but the files could not be read: ${e instanceof ApiError ? e.message : String(e)}. Add them on the quote.`); }
      }
      try { sessionStorage.setItem(startKey(made.id), attached ? "read" : "open"); } catch { /* the quote opens without the agent */ }
      setDoing("Opening the quote");
      router.push(`/quote-requests/${made.id}`);
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : String(e)); setStep("files");
    }
  }
  function openExisting(t: QuotableTaskOut) {
    try { sessionStorage.setItem(startKey(t.quote_request_id!), "open"); } catch { /* fine */ }
    router.push(`/quote-requests/${t.quote_request_id}`);
  }

  const say = (text: ReactNode) => (
    <div className="flex gap-2.5">
      <span className="mt-0.5 shrink-0"><AgentAvatar spec={DEFAULT_AVATAR} size={28} mood="still" /></span>
      <div className="min-w-0 text-[13.5px] leading-relaxed">{text}</div>
    </div>
  );
  const card = (t: QuotableTaskOut, big = false) => (
    <div className={clsx("rounded-xl border border-line bg-panel-2", big ? "p-4" : "p-3")}>
      <div className="flex items-baseline gap-2"><span className="tnum text-[12px] text-ink-4">#{t.id}</span><b className={big ? "text-[15px]" : "text-[13px]"}>{t.title}</b></div>
      <div className="mt-1 text-[12px] text-ink-3">{[t.end_user, t.bid_closing_date && `closes ${date(t.bid_closing_date)}`, t.assigned_to_name].filter(Boolean).join(" · ") || "No details on the task"}</div>
      {t.quote_request_id && <div className="mt-1 text-[12px] text-warn">Already has a quote: {t.quote_reference ?? t.quote_title ?? "one"}</div>}
    </div>
  );

  return (
    <>
      {open && createPortal(
        <div data-companion="" className="fixed inset-0 z-[66] flex flex-col gap-3 bg-app p-3 text-ink sm:p-4">
          <header className="flex items-center gap-3 rounded-[20px] bg-panel px-5 py-3">
            <AgentAvatar spec={DEFAULT_AVATAR} size={30} mood="active" />
            <div className="min-w-0"><div className="text-[15px] font-bold">Create a quote with the agent</div><div className="text-[12px] text-ink-3">The task, then the supplier&apos;s quote; I make it and fill it.</div></div>
            <div className="flex-1" />
            <span className="text-[12px] text-ink-3">Step {step === "task" ? 1 : step === "team" ? 2 : 3} of 3</span>
            <button type="button" aria-label="Close" onClick={() => setOpen(false)} className="grid size-9 place-items-center rounded-xl text-ink-3 hover:bg-panel-2 hover:text-ink"><X className="size-4" /></button>
          </header>

          <div className="mx-auto flex min-h-0 w-full max-w-[760px] flex-1 flex-col gap-4 overflow-auto rounded-[20px] bg-panel p-6">
            {step === "task" && (
              <>
                {missing && say(<>Task <b>#{missing}</b> is not among your open tasks, so I can&apos;t raise its quote here. Pick one of yours below.</>)}
                {(live.isLoading && !live.data) || wanted ? say(<span className="flex items-center gap-2 text-ink-3"><Loader2 className="size-3.5 animate-spin" /> {wanted ? `Finding task #${wanted}…` : "Looking at your tasks…"}</span>)
                  : live.data && !live.data.in_sharepoint ? say("You are not on the Proposals list, so I have no tasks to raise a quote from. Use New quote for a blank one.")
                  : task?.quote_request_id && !anyway ? (
                    <>
                      {say(<>This task already has a quote, <b>{task.quote_reference ?? task.quote_title}</b>. Open it and I&apos;ll fill it, or make a second one?</>)}
                      <div className="ml-10 space-y-3">{card(task, true)}
                        <div className="flex flex-wrap gap-2">
                          <Button variant="accent" icon={ArrowRight} onClick={() => openExisting(task)}>Open that quote</Button>
                          <Button onClick={() => { setAnyway(true); setStep(teams.length > 1 ? "team" : "files"); }}>Make a second one anyway</Button>
                          <Button onClick={() => setTask(null)}>Pick another task</Button>
                        </div>
                      </div>
                    </>
                  ) : (
                    <>
                      {suggested
                        ? say(<>Your next task without a quote, closing soonest. Shall I use this one?</>)
                        : say(<>All your live tasks have quotes already. Type a task number or name below to pick one.</>)}
                      {suggested && (
                        <div className="ml-10 space-y-3">
                          {card(suggested, true)}
                          <div className="flex flex-wrap gap-2"><Button variant="accent" icon={ArrowRight} onClick={() => pick(suggested)}>Yes, this one</Button></div>
                        </div>
                      )}
                      {free.length > 1 && (
                        <div className="ml-10 space-y-2">
                          <div className="micro text-ink-4">Or one of these</div>
                          {free.slice(1, 5).map((t) => <button key={t.id} type="button" onClick={() => pick(t)} className="block w-full text-left hover:opacity-90">{card(t)}</button>)}
                        </div>
                      )}
                      <div className="ml-10">
                        <label className="flex h-11 items-center gap-2 rounded-2xl bg-panel-2 px-4">
                          <Search className="size-4 text-ink-4" />
                          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Or type a task number, title or customer" className="min-w-0 flex-1 bg-transparent text-[13.5px] outline-none placeholder:text-ink-4" />
                        </label>
                        {words && (
                          <div className="mt-2 space-y-2">
                            {all.isLoading && !all.data && <p className="flex items-center gap-2 text-[12.5px] text-ink-3"><Loader2 className="size-3.5 animate-spin" /> Searching all your open tasks…</p>}
                            {found.map((t) => <button key={t.id} type="button" onClick={() => pick(t)} className="block w-full text-left hover:opacity-90">{card(t)}</button>)}
                            {!all.isLoading && !found.length && <p className="text-[12.5px] text-ink-4">No task matches that.</p>}
                          </div>
                        )}
                      </div>
                    </>
                  )}
              </>
            )}

            {step === "team" && task && (
              <>
                {say(<>Task <b>#{task.id}</b>. Which team is this quote for? It decides who approves it, and can&apos;t be changed later.</>)}
                <div className="ml-10 flex flex-wrap gap-2">
                  {teams.map((t) => <Button key={t.slug} variant={team === t.slug ? "accent" : undefined} onClick={() => { setTeam(t.slug); setStep("files"); }}>{t.name}</Button>)}
                </div>
              </>
            )}

            {(step === "files" || step === "making") && task && (
              <>
                {say(<>Task <b>#{task.id}</b> · {task.title}{team && teams.length > 1 ? <> · {teams.find((t) => t.slug === team)?.name}</> : null}. Now send me the supplier&apos;s quote; several suppliers at once is fine.</>)}
                <div className="ml-10 space-y-3">
                  <input ref={fileBox} type="file" multiple accept={ACCEPT} className="hidden" onChange={(e) => setFiles([...(e.target.files ?? [])])} />
                  <button type="button" disabled={step === "making"} onClick={() => fileBox.current?.click()}
                    onDragOver={(e) => { e.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)}
                    onDrop={(e) => { e.preventDefault(); setDragging(false); setFiles([...e.dataTransfer.files]); }}
                    className={clsx("flex w-full flex-col items-center gap-2 rounded-[20px] border-[1.5px] border-dashed px-6 py-8 text-center transition hover:border-accent hover:bg-panel-2", dragging ? "border-accent bg-panel-2" : "border-line-strong")}>
                    <span className="grid size-11 place-items-center rounded-2xl bg-panel-2 text-ink-3"><Upload className="size-5" /></span>
                    <span className="text-[15px] font-semibold">{files.length ? files.map((f) => f.name).join(", ") : "Drop the supplier's quote here, or choose files"}</span>
                    <span className="text-[12px] text-ink-4">PDF, Excel, Word or a photo</span>
                  </button>
                  {err && <p className="rounded-xl bg-danger-soft px-3 py-2 text-[12.5px] text-danger">{err}</p>}
                  <div className="flex flex-wrap items-center gap-2">
                    {step === "making"
                      ? <span className="flex items-center gap-2 text-[13px] text-ink-2"><Loader2 className="size-4 animate-spin" /> {doing}…</span>
                      : <>
                          <Button variant="accent" icon={ArrowRight} disabled={!files.length || !team} onClick={() => void make(files)}>Make the quote and fill it</Button>
                          <Button disabled={!team} onClick={() => { setFiles([]); void make([]); }}>Make it now, add the quote later</Button>
                          <Button onClick={() => { setTask(null); setStep("task"); }}>Change the task</Button>
                        </>}
                  </div>
                  <p className="text-[12px] text-ink-4">I raise it from the task as the New quote page does (title, customer and closing date come across), attach your files, then open it and read them with you.</p>
                </div>
              </>
            )}
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
