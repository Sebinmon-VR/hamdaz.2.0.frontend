"use client";

/**
 * The agent saying hello: a small bubble beside the character, with a line that
 * fits the page. Once per page per visit, gone by itself after a few seconds,
 * opens the chat when clicked; × keeps it quiet for the rest of the visit.
 * The lines are written here, not asked of a model: instant and free.
 */
import { useEffect, useState } from "react";
import { X } from "lucide-react";

const QUIET = "agent-hello:quiet";
const SEEN = "agent-hello:seen";

/** What the agent says on a page, by its path; its title fills the general one. */
export function helloFor(path: string, title: string): string {
  const p = path.replace(/\/+$/, "") || "/";
  const rules: [RegExp, string][] = [
    [/^\/dashboard$/, "Hi! Want to know what needs your attention today?"],
    [/^\/quote-requests$/, "Starting a new quote? Tap “Create a quote with me” and I'll pick the task."],
    [/^\/quote-requests\/new$/, "Starting a quote? Ask me and I'll walk you through it."],
    [/^\/quote-requests\/queue$/, "These are approved, waiting for Zoho. Want a quick summary?"],
    [/^\/quotes/, "Need a quote from Zoho? Tell me the customer or the number."],
    [/^\/website-enquiries$/, "Any new enquiries to take on? I can filter them for you."],
    [/^\/website-enquiries\//, "Want me to sum up this enquiry, or move it along?"],
    [/^\/enquiries/, "Have an RFQ to read? I can show you how to start an analysis."],
    [/^\/comparisons/, "Comparing suppliers? Ask me which one comes out cheapest."],
    [/^\/proposals/, "Want to see which of your tasks are due soon?"],
    [/^\/projects/, "Looking for a project? Tell me its name or customer."],
    [/^\/leave\/request/, "Need a hand filling in your leave? Ask me how."],
    [/^\/leave/, "Planning time off? I can walk you through a leave request."],
    [/^\/attendance/, "Need your hours, or who's in today? Just ask."],
    [/^\/payroll/, "Hi! I don't read pay pages, but I can take you anywhere else."],
    [/^\/zoho/, "Hi! I don't read the Zoho pages, but I can take you anywhere else."],
    [/^\/hr\/(people|me|reviews|my-reviews)/, "Hi! I don't read personal records, but I can take you anywhere else."],
    [/^\/hr/, "Need something from HR? Ask me where to find it."],
    [/^\/reports/, "Writing a report? I can show you where to start."],
    [/^\/notifications/, "Want me to go through what's new?"],
    [/^\/admin/, "Changing a setting? Tell me which, and I'll point you to it."],
    [/^\/settings/, "Changing your settings? Tell me what you're after."],
  ];
  for (const [rx, say] of rules) if (rx.test(p)) return say;
  return title ? `Hi! Need a hand with ${title}?` : "Hi! Can I help you with anything here?";
}

/** Whether to say hello on this page now: not muted this visit, not said here this visit. */
export function mayHello(key: string): boolean {
  try {
    if (sessionStorage.getItem(QUIET)) return false;
    const seen = JSON.parse(sessionStorage.getItem(SEEN) ?? "[]") as string[];
    if (seen.includes(key)) return false;
    sessionStorage.setItem(SEEN, JSON.stringify([...seen, key].slice(-200)));
    return true;
  } catch {
    return true;
  }
}

export function AgentHello({ text, onOpen, onClose }: { text: string; onOpen: () => void; onClose: () => void }) {
  const [hover, setHover] = useState(false);
  const [leaving, setLeaving] = useState(false);
  // Gone by itself after a while, unless the pointer is resting on it.
  useEffect(() => {
    if (hover) return;
    const fade = setTimeout(() => setLeaving(true), 7000);
    const gone = setTimeout(onClose, 7600);
    return () => { clearTimeout(fade); clearTimeout(gone); };
  }, [hover, onClose]);
  return (
    <div
      data-companion=""
      onMouseEnter={() => { setHover(true); setLeaving(false); }}
      onMouseLeave={() => setHover(false)}
      className="fixed bottom-[30px] right-[84px] z-[64] max-w-[min(300px,calc(100vw-110px))] transition-all duration-500"
      style={{ opacity: leaving ? 0 : 1, transform: leaving ? "translateX(8px)" : "none", animation: "agenthello .35s ease-out" }}
    >
      <button
        type="button"
        onClick={onOpen}
        className="relative block w-full rounded-2xl rounded-br-md bg-panel px-3.5 py-2.5 pr-8 text-left text-[13px] leading-snug text-ink shadow-[var(--shadow-float)] ring-1 ring-line hover:ring-accent"
      >
        {text}
      </button>
      <button
        type="button"
        aria-label="Stop the greetings for now"
        title="Quiet for the rest of this visit"
        onClick={() => { try { sessionStorage.setItem(QUIET, "1"); } catch { /* not kept */ } onClose(); }}
        className="absolute right-1.5 top-1.5 grid size-6 place-items-center rounded-full text-ink-4 hover:bg-panel-2 hover:text-ink"
      >
        <X className="size-3.5" />
      </button>
      <style>{`@keyframes agenthello{from{opacity:0;transform:translateY(6px) scale(.96)}to{opacity:1;transform:none}}`}</style>
    </div>
  );
}
