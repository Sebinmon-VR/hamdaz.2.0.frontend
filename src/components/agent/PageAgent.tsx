"use client";

/**
 * The agent on every page: the same round icon as on a quote, bottom right.
 *
 * It reads what the person can see (the page's text and what can be pressed or
 * filled on it, through `lib/screen`) and the conversation, asks the backend's
 * text model, and then does what it said on the page with its pointer: points,
 * presses, types, opens a page, saves. It only opens pages the person's own menu
 * offers or links on their screen, never presses anything that sends, approves,
 * deletes or pays, and on pages with pay or personal HR records reads nothing.
 *
 * On a quote the quote's own agent is there instead (`QuoteAgent`). Shown only
 * while both switches at Admin > Agent are on: the agent, and its AI.
 */
import { type PointerEvent as ReactPointerEvent, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { usePathname, useRouter } from "next/navigation";
import clsx from "clsx";
import useSWR from "swr";
import { Loader2, Lock, Maximize2, Minimize2, Send, Sparkles, Undo2, X } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { buildNav, navItems } from "@/lib/nav";
import { pageName, pageText, pressable, pressables } from "@/lib/screen";
import { useSession } from "@/lib/session";

const COLOR = "#8b8af0";
const PRIVATE = ["/payroll", "/hr/people", "/hr/me", "/hr/reviews", "/hr/my-reviews"];
const isPrivate = (p: string) => PRIVATE.some((x) => p === x || p.startsWith(`${x}/`));
const NEVER_PRESS = /\b(send|submit|approve|reject|decline|delete|remove|discard|pay|payout|publish|sign ?out|log ?out|archive|deactivate|disable|revoke|terminate|wipe|reset|invoice|transfer|mark as leaving|cancel (the|this|quote|request|order))/i;
/** A quote has its own agent. */
const QUOTE_PAGE = /^\/quote-requests\/(?!new$|queue$)[^/]+$/;
const SUGGEST = ["What's on this page?", "What needs my attention here?", "What can I do on this page?"];
const SIZE_KEY = "quote-agent:size";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function waitFor(ok: () => boolean, ms: number) { const end = Date.now() + ms; while (!ok() && Date.now() < end) await sleep(100); return ok(); }

interface PageAction { kind: string; id?: string | null; value?: string | null; path?: string | null; say?: string | null }
interface PageChatOut { reply: string; actions: PageAction[]; who?: string | null }
interface Msg { me?: boolean; text: string; page?: string; list?: string[]; chips?: string[]; undo?: boolean }
type Field = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;

function setValue(el: Field, v: string) {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, v);
  el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
}
const labelOf = (el: HTMLElement) => (el.getAttribute("aria-label") || el.innerText || el.textContent || el.getAttribute("title") || "").replace(/\s+/g, " ").trim();
const isField = (el: HTMLElement): el is Field => el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement;

export function PageAgent() {
  const session = useSession();
  const pathname = usePathname();
  const router = useRouter();
  const { data: sw } = useSWR<{ enabled: boolean; ai_enabled: boolean }>("/page-agent/settings", { refreshInterval: 60_000, revalidateOnFocus: true, shouldRetryOnError: false });
  const [mounted, setMounted] = useState(false);
  const [panel, setPanel] = useState(false);
  const [chat, setChat] = useState<Msg[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [thinking, setThinking] = useState(false);
  const [now, setNow] = useState<string | null>(null);
  const [cursor, setCursor] = useState({ x: -200, y: -200, on: false, clk: 0, dur: 0 });
  const [bubble, setBubble] = useState<{ x: number; y: number; text: string } | null>(null);
  const [size, setSize] = useState<{ w: number; h: number }>({ w: 400, h: 560 });
  const chatRef = useRef<Msg[]>([]);
  const undoRef = useRef<{ el: Field; value: string }[]>([]);
  const pos = useRef({ x: -200, y: -200 });
  const box = useRef<HTMLInputElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const loaded = useRef<string | null>(null);
  const historyKey = `page-agent:chat:${session.user.id}`;
  const pages = navItems(buildNav(session)).map((i) => ({ path: i.href, label: i.label }));
  const title = mounted ? pageName() : "";

  useEffect(() => setMounted(true), []);
  useEffect(() => { chatRef.current = chat; }, [chat]);
  useEffect(() => { end.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [chat, panel, thinking]);
  // One conversation per person across pages, kept in this browser, so "it" and "that" still mean something after a reload.
  useEffect(() => {
    try { const s = JSON.parse(localStorage.getItem(historyKey) ?? "null") as Msg[] | null; if (s?.length) setChat(s); } catch { /* start fresh */ }
    try { const s = JSON.parse(localStorage.getItem(SIZE_KEY) ?? "null"); if (s?.w && s?.h) setSize({ w: s.w, h: s.h }); } catch { /* default size */ }
    loaded.current = historyKey;
  }, [historyKey]);
  useEffect(() => {
    if (loaded.current !== historyKey) return;
    try { localStorage.setItem(historyKey, JSON.stringify(chat.slice(-80).map((m) => ({ ...m, undo: undefined })))); } catch { /* full or blocked */ }
  }, [chat, historyKey]);

  /* the pointer */
  async function move(el: HTMLElement | null, ox = 20) {
    if (!el) return;
    const r0 = el.getBoundingClientRect();
    if (r0.top < 80 || r0.bottom > innerHeight - 110) { el.scrollIntoView({ block: "center", behavior: "smooth" }); await sleep(380); }
    const r = el.getBoundingClientRect(), x = r.left + Math.min(ox, Math.max(r.width - 6, 4)), y = r.top + Math.min(r.height * 0.55, 15);
    const d = Math.hypot(x - pos.current.x, y - pos.current.y), ms = Math.min(800, 220 + d * 0.45);
    pos.current = { x, y }; setCursor((c) => ({ ...c, x, y, on: true, dur: ms })); await sleep(ms);
  }
  async function press() { setCursor((c) => ({ ...c, clk: Date.now() })); await sleep(140); }
  async function point(el: HTMLElement, text: string) {
    await move(el, el.getBoundingClientRect().width - 10); await press();
    const r = el.getBoundingClientRect(); setBubble({ x: Math.min(r.left, innerWidth - 300), y: r.bottom + 6, text }); await sleep(2200); setBubble(null);
  }
  async function typeInto(el: Field, text: string) {
    await move(el); await press(); el.focus(); el.style.boxShadow = `0 0 0 3px ${COLOR}66`;
    if (el instanceof HTMLSelectElement) {
      const want = text.trim().toLowerCase(), opt = [...el.options].find((o) => o.value.toLowerCase() === want) ?? [...el.options].find((o) => o.text.trim().toLowerCase().includes(want));
      if (opt) setValue(el, opt.value);
    } else if (el instanceof HTMLInputElement && ["date", "number", "checkbox", "radio"].includes(el.type)) setValue(el, text);
    else { setValue(el, ""); for (const ch of text) { setValue(el, el.value + ch); await sleep(22 + Math.random() * 20); } }
    el.style.boxShadow = ""; el.blur(); await sleep(150);
  }

  /** Each action on the page, as a person would do it. Returns what could not be done. */
  async function act(actions: PageAction[]): Promise<{ notDone: string[]; filled: boolean }> {
    const notDone: string[] = [], undo: { el: Field; value: string }[] = [];
    for (const a of actions) {
      if (a.kind === "open_page" && a.path) {
        const link = document.querySelector<HTMLElement>(`a[href="${CSS.escape(a.path)}"]`);
        if (link) { setNow(`opens ${labelOf(link) || a.path}`); await move(link); await press(); }
        router.push(a.path);
        await waitFor(() => location.pathname === a.path, 8000);
        // The new page: let it draw its heading and data before it is read again.
        await waitFor(() => !!document.querySelector("header h1"), 6000); await sleep(1200);
        // What was read on the old page is stale now; the next step reads this page afresh.
        break;
      }
      if (a.kind === "save") {
        const b = document.querySelector<HTMLElement>('button[aria-label="Save changes"]') ?? [...document.querySelectorAll<HTMLElement>("button")].find((x) => /^save( changes)?$/i.test(labelOf(x)));
        if (!b) { notDone.push("There was no Save to press on this page."); continue; }
        setNow("saves"); await move(b, 16); await press(); b.click(); await sleep(300);
        await waitFor(() => !document.querySelector('button[aria-label="Saving…"]'), 8000); await sleep(300);
        continue;
      }
      if (a.kind === "undo") {
        const back = undoRef.current; if (!back.length) { notDone.push("There's nothing of mine to undo here."); continue; }
        for (const u of [...back].reverse()) if (document.contains(u.el)) await typeInto(u.el, u.value);
        undoRef.current = [];
        continue;
      }
      const el = a.id ? pressable(a.id) : null;
      if (!el) { notDone.push("Something I meant to use moved or closed; ask me again."); continue; }
      if (a.kind === "point") { setNow("points"); await point(el, a.say || "Here."); continue; }
      if (a.kind === "click") {
        if (NEVER_PRESS.test(labelOf(el))) { await point(el, "This one is yours to press."); continue; }
        setNow(`presses ${labelOf(el).slice(0, 40)}`); await move(el); await press(); el.click(); await sleep(700);
        continue;
      }
      if (a.kind === "fill") {
        if (!isField(el)) { notDone.push(`"${labelOf(el)}" isn't a box I can type into.`); continue; }
        setNow(`types into ${labelOf(el).slice(0, 40) || "a field"}`);
        undo.push({ el, value: el.value }); await typeInto(el, a.value ?? "");
      }
    }
    if (undo.length) undoRef.current = undo;
    return { notDone, filled: undo.length > 0 };
  }

  /** The page as it is now, and the model's answer to the conversation on it. */
  async function ask(turns: { role: string; text: string }[]): Promise<PageChatOut> {
    const path = location.pathname, priv = isPrivate(path);
    const controls = priv ? [] : pressables(140).map((p) => ({ ...p, href: p.kind === "link" ? pressable(p.id)?.getAttribute("href") ?? null : null }));
    return api.post<PageChatOut>("/page-agent/chat", { path, title: pageName(), page_text: priv ? "" : pageText(7000), controls, pages, messages: turns });
  }
  async function talk(text: string) {
    text = text.trim(); if (!text || busy || thinking) return;
    const here = pageName();
    setChat((c) => [...c, { me: true, text, page: here }]); setDraft("");
    let turns = [...chatRef.current, { me: true, text, page: here } as Msg].slice(-16).map((m) => ({
      role: m.me ? "user" : "assistant",
      text: (m.me && m.page && m.page !== here ? `[on ${m.page}] ` : "") + [m.text, ...(m.list ?? []).map((x) => `- ${x}`)].join("\n").slice(0, 3900),
    }));
    let notDone: string[] = [], filled = false, worked = false;
    // Up to two pages opened on the way: "go to quote requests and show only mine" is one request.
    for (let hop = 0; hop < 3; hop++) {
      setThinking(true);
      let res: PageChatOut;
      try { res = await ask(turns); } catch (e) {
        setThinking(false);
        if (hop === 0) setChat((c) => [...c, { text: e instanceof ApiError ? e.message : "I couldn't get an answer just now. Try again in a moment." }]);
        break;
      }
      setThinking(false);
      if (res.reply.trim() && (hop === 0 || res.actions.length)) setChat((c) => [...c, { text: res.reply }]);
      if (!res.actions.length) break;
      await sleep(500); setPanel(false); setBusy(true);
      const before = location.pathname, done = await act(res.actions);
      notDone = [...notDone, ...done.notDone]; filled = filled || done.filled; worked = worked || res.actions.some((a) => a.kind !== "point");
      setCursor((c) => ({ ...c, on: false })); setNow(null); setBusy(false);
      if (location.pathname === before) break;
      // A page was opened: read it, and finish the request there if anything is left.
      turns = [...turns, { role: "assistant", text: res.reply },
        { role: "user", text: `[${pageName()} is open now.] Finish my request above on this page if anything is left of it. If nothing is left, answer with an empty reply and no actions.` }];
    }
    if (notDone.length || worked) setChat((c) => [...c.map((m) => ({ ...m, undo: false })), { text: notDone.length ? "Not everything went through:" : "Done.", list: notDone.length ? notDone : undefined, undo: filled }]);
    setPanel(true); setTimeout(() => box.current?.focus(), 60);
  }
  async function undoLast() {
    setPanel(false); setBusy(true);
    const { notDone } = await act([{ kind: "undo" }]);
    setCursor((c) => ({ ...c, on: false })); setBusy(false);
    setChat((c) => [...c.map((m) => ({ ...m, undo: false })), { text: notDone.length ? notDone[0] : "Put back. Press Save if the page needs it." }]);
    setPanel(true);
  }

  /* size: from the left edge, the top edge or the top-left corner, up to half the screen; shared with the quote agent */
  const fit = (w: number, h: number) => ({ w: Math.round(Math.max(340, Math.min(w, innerWidth / 2, innerWidth - 40))), h: Math.round(Math.max(380, Math.min(h, innerHeight - 110))) });
  function resize(e: ReactPointerEvent, axis: "both" | "x" | "y") {
    e.preventDefault();
    const x0 = e.clientX, y0 = e.clientY, s0 = size; let last = s0;
    const onMove = (ev: PointerEvent) => { last = fit(axis === "y" ? s0.w : s0.w + (x0 - ev.clientX), axis === "x" ? s0.h : s0.h + (y0 - ev.clientY)); setSize(last); };
    const onUp = () => { removeEventListener("pointermove", onMove); removeEventListener("pointerup", onUp); try { localStorage.setItem(SIZE_KEY, JSON.stringify(last)); } catch { /* not kept */ } };
    addEventListener("pointermove", onMove); addEventListener("pointerup", onUp);
  }
  const half = mounted && size.w >= Math.floor(innerWidth / 2) - 2;
  function toggleHalf() { const next = half ? fit(400, 560) : fit(innerWidth / 2, innerHeight - 110); setSize(next); try { localStorage.setItem(SIZE_KEY, JSON.stringify(next)); } catch { /* not kept */ } }

  if (!mounted || QUOTE_PAGE.test(pathname) || !(sw?.enabled && sw.ai_enabled)) return null;
  const priv = isPrivate(pathname);

  return createPortal(
    <div data-companion="">
      {busy && now && (
        <div className="fixed bottom-[26px] right-[84px] z-[65] flex max-w-[min(440px,calc(100vw-110px))] items-center gap-2 rounded-full bg-panel py-2 pl-3 pr-3.5 text-[12.5px] shadow-[var(--shadow-float)] ring-1 ring-line">
          <b style={{ color: COLOR }}>Agent</b><span className="truncate text-ink-2">{now}</span>
        </div>
      )}
      <button type="button" aria-label={panel ? "Close the agent" : "Ask the agent"} title="Ask the agent" onClick={() => (busy ? null : setPanel((p) => !p))}
        className="fixed bottom-5 right-5 z-[65] grid size-[52px] place-items-center rounded-full bg-accent text-accent-ink shadow-[var(--shadow-float)] transition hover:scale-105">
        {busy ? <Loader2 className="size-5 animate-spin" strokeWidth={2.4} /> : panel ? <X className="size-5" strokeWidth={2.4} /> : <Sparkles className="size-5" strokeWidth={2.4} />}
      </button>
      {panel && (
        <div style={{ width: `min(${size.w}px, calc(100vw - 40px))`, height: `min(${size.h}px, calc(100vh - 110px))` }}
          className="fixed bottom-[84px] right-5 z-[64] flex flex-col overflow-hidden rounded-[16px] bg-panel shadow-[var(--shadow-float)] ring-1 ring-line">
          <div onPointerDown={(e) => resize(e, "x")} className="absolute inset-y-3 left-0 z-10 w-1.5 cursor-ew-resize hover:bg-accent/30" aria-hidden />
          <div onPointerDown={(e) => resize(e, "y")} className="absolute inset-x-3 top-0 z-10 h-1.5 cursor-ns-resize hover:bg-accent/30" aria-hidden />
          <div onPointerDown={(e) => resize(e, "both")} title="Drag to resize" className="absolute left-0 top-0 z-20 size-3.5 cursor-nwse-resize rounded-br-md hover:bg-accent/40" aria-hidden />
          <div className="flex items-center gap-2 border-b border-line px-3.5 py-2.5">
            <Sparkles className="size-4 text-info" strokeWidth={2.4} />
            <div className="min-w-0 flex-1"><div className="text-[13px] font-semibold">The agent</div><div className="truncate text-[11.5px] text-ink-4">{title ? `On ${title}` : "Ask about this page, or tell me what to do"}</div></div>
            <span className="rounded-full bg-panel-2 px-2 py-0.5 text-[10.5px] text-ink-3" title="Typed messages are understood by a text model">AI</span>
            <button type="button" onClick={() => { setChat([]); try { localStorage.removeItem(historyKey); } catch { /* nothing kept */ } }} className="text-[11px] text-ink-4 underline underline-offset-2 hover:text-ink">Clear</button>
            <button type="button" aria-label={half ? "Make the chat smaller" : "Make the chat half the screen"} title={half ? "Smaller" : "Half the screen"} onClick={toggleHalf} className="grid size-7 place-items-center rounded-lg text-ink-3 hover:bg-panel-2 hover:text-ink">{half ? <Minimize2 className="size-3.5" /> : <Maximize2 className="size-3.5" />}</button>
            <button type="button" aria-label="Close" onClick={() => setPanel(false)} className="grid size-7 place-items-center rounded-lg text-ink-3 hover:bg-panel-2 hover:text-ink"><X className="size-4" /></button>
          </div>
          {priv && (
            <div className="flex items-start gap-2 border-b border-line bg-panel-2 px-3.5 py-2 text-[12px] text-ink-3">
              <Lock className="mt-0.5 size-3.5 shrink-0" /> This page has pay or personal records, so I don&apos;t read it. I can still open other pages for you.
            </div>
          )}
          <div className="min-h-0 flex-1 space-y-3 overflow-auto px-3.5 py-3">
            {!chat.length && <p className="text-[13px] text-ink-3">Ask me about this page, or tell me what to do here: find something, fill a form, open another page. I won&apos;t send, approve, delete or pay anything; I&apos;ll point at those for you.</p>}
            {chat.map((m, i) => m.me ? (
              <div key={i} className="flex flex-col items-end gap-0.5">
                {m.page && (i === 0 || chat[i - 1]?.page !== m.page) && <span className="text-[10.5px] text-ink-4">on {m.page}</span>}
                <span className="max-w-[85%] rounded-2xl rounded-br-md bg-panel-3 px-3 py-1.5 text-[13px]">{m.text}</span>
              </div>
            ) : (
              <div key={i} className="flex gap-2">
                <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-md text-[10px] font-bold text-[#0a0a0e]" style={{ background: COLOR }}>A</span>
                <div className="min-w-0 flex-1 text-[13px] leading-relaxed">
                  <div className="whitespace-pre-line">{m.text}</div>
                  {m.list && <ul className="mt-1 list-disc space-y-1 pl-4 text-[12.5px] text-ink-2">{m.list.map((x, j) => <li key={j}>{x}</li>)}</ul>}
                  {m.undo && <button type="button" onClick={() => void undoLast()} disabled={busy} className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-panel-2 px-2.5 py-1 text-[11.5px] font-medium text-ink-2 hover:text-ink"><Undo2 className="size-3" /> Undo what I typed</button>}
                </div>
              </div>
            ))}
            {thinking && <div className="flex items-center gap-2 pl-8 text-[12px] text-ink-4"><Loader2 className="size-3.5 animate-spin" /> thinking</div>}
            <div ref={end} />
          </div>
          <div className="flex gap-1.5 overflow-x-auto border-t border-line px-3 pt-2 [scrollbar-width:none]">
            {SUGGEST.map((s) => <button key={s} type="button" onClick={() => void talk(s)} disabled={busy || thinking} className="shrink-0 rounded-full bg-panel-2 px-2.5 py-1 text-[11.5px] text-ink-3 hover:text-ink">{s}</button>)}
          </div>
          <form className="flex items-center gap-2 p-3" onSubmit={(e) => { e.preventDefault(); void talk(draft); }}>
            <input ref={box} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="e.g. show only my open tasks, open quote requests" aria-label="Ask the agent or tell it what to do"
              className="h-10 min-w-0 flex-1 rounded-xl border border-transparent bg-panel-2 px-3 text-[13px] outline-none placeholder:text-ink-4 focus:border-accent" />
            <button type="submit" aria-label="Send" disabled={!draft.trim() || busy || thinking} className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent text-accent-ink disabled:opacity-40"><Send className="size-4" /></button>
          </form>
        </div>
      )}
      {bubble && (
        <div className="fixed z-[66] w-[280px] rounded-xl bg-panel px-3 py-2 text-[12px] leading-snug shadow-[var(--shadow-float)] ring-1 ring-line-strong" style={{ left: bubble.x, top: bubble.y }}>
          <b style={{ color: COLOR }}>Agent</b> {bubble.text}
        </div>
      )}
      <div className="pointer-events-none fixed inset-0 z-[70]" aria-hidden>
        <div className="absolute left-0 top-0" style={{ transform: `translate(${cursor.x}px, ${cursor.y}px)`, transition: `transform ${cursor.dur}ms cubic-bezier(.3,.7,.2,1), opacity .4s`, opacity: cursor.on ? 1 : 0 }}>
          <svg width="20" height="20" viewBox="0 0 20 20" style={{ filter: "drop-shadow(0 2px 3px rgba(0,0,0,.45))" }}><path d="M2 2l6.5 15.5 2.2-6.3 6.3-2.2z" fill={COLOR} stroke="#fff" strokeWidth="1.3" strokeLinejoin="round" /></svg>
          <span className="absolute left-[15px] top-[18px] whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-bold text-[#0a0a0e]" style={{ background: COLOR }}>Agent</span>
          {cursor.clk > 0 && <span key={cursor.clk} className={clsx("absolute -left-2 -top-2 size-[18px] rounded-full border-2")} style={{ borderColor: COLOR, animation: "pageagentclk .45s ease-out forwards" }} />}
        </div>
      </div>
      <style>{`@keyframes pageagentclk{from{transform:scale(.3);opacity:1}to{transform:scale(2.1);opacity:0}}`}</style>
    </div>,
    document.body,
  );
}
