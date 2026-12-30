"use client";

import { Suspense, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ArrowRight, LoaderCircle } from "lucide-react";
import { API_ROOT, beginSignIn } from "@/lib/api";
import { KoiPond } from "@/components/auth/KoiPond";
import { InlineNotice } from "@/components/ui/feedback";
import { ThemeSwitch } from "@/components/shell/ThemeSwitch";

/**
 * Sign-in.
 *
 * A door, not a landing page. Everyone who reaches it already works here and
 * already knows what the tool is, so there is nothing to sell — the whole job
 * is one button and a clear account of anything that went wrong.
 *
 * The button is a full-page navigation to the backend, not a fetch: the
 * backend owns the Entra round trip, and the PKCE verifier, nonce and return
 * path all ride in a cookie it sets along the way.
 */

/** What the backend can send back in ?error=, in words that suggest a fix. */
const REASONS: Record<string, string> = {
  expired_login:
    "The sign-in took too long, or this page was opened from a stale bookmark. Starting again should work.",
  state_mismatch:
    "The sign-in did not come back to the browser that started it. Start again in a single tab.",
  sign_in_failed: "Microsoft rejected the sign-in. The details are in the API log.",
  account_disabled:
    "This account has been deactivated in Hamdaz. An administrator can reactivate it.",
  missing_code: "Microsoft returned here without an authorisation code.",
  access_denied: "The sign-in was cancelled, or consent was refused.",
};

function LoginScreen() {
  const params = useSearchParams();
  const error = params.get("error");
  const next = params.get("next");
  const [going, setGoing] = useState(false);
  const logo = useRef<HTMLImageElement>(null);

  return (
    <main className="grid min-h-dvh place-items-center overflow-x-clip bg-panel px-5 py-16">
      <KoiPond logo={logo} />
      <div className="fixed right-5 top-5 z-10">
        <ThemeSwitch />
      </div>

      {/* The page's own colour behind the words, so a fish passing under them never costs a letter.
          It starts under the logo, whose shadow is in the water. */}
      <div className="relative w-full max-w-[400px] text-center before:absolute before:-inset-x-14 before:-bottom-12 before:top-[118px] before:-z-10 before:bg-[radial-gradient(closest-side,var(--panel)_45%,transparent)]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img ref={logo} src="/hamdaz-logo-clear.png" width={900} height={702} alt="Hamdaz" className="mx-auto h-auto w-[132px]" />
        <h1 className="mt-8 text-[28px] font-semibold leading-tight tracking-[-0.03em] text-ink">
          Sign in
        </h1>

        {error && (
          <InlineNotice tone="danger" className="mt-5 text-left">
            {REASONS[error] ?? `Sign-in failed: ${error}.`}
          </InlineNotice>
        )}

        <button
          type="button"
          disabled={going}
          onClick={() => {
            setGoing(true);
            beginSignIn(next ?? "/dashboard");
          }}
          className="group mt-7 flex h-[74px] w-full items-center gap-4 rounded-[22px] border border-line bg-panel/70 pl-6 pr-[14px] text-left shadow-[0_18px_50px_rgba(20,50,70,0.14)] backdrop-blur-xl transition hover:border-accent"
        >
          <MicrosoftMark />
          <span className="min-w-0 flex-1">
            <span className="block text-[15.5px] font-semibold tracking-[-0.01em] text-ink">
              Continue with Microsoft
            </span>
            <span className="block text-[13px] text-ink-3">Your Hamdaz work account</span>
          </span>
          <span className="grid size-[46px] shrink-0 place-items-center rounded-[16px] bg-accent text-accent-ink">
            {going ? (
              <LoaderCircle className="size-5 animate-spin" aria-label="Opening Microsoft" />
            ) : (
              <ArrowRight className="size-5 transition group-hover:translate-x-0.5" aria-hidden />
            )}
          </span>
        </button>

        {/* On a developer's machine only: signing in against the wrong backend is
            the most common cause of a login that appears to do nothing. */}
        {process.env.NODE_ENV !== "production" && (
          <p className="mt-4 font-mono text-[11px] text-ink-4">{API_ROOT}</p>
        )}
      </div>
    </main>
  );
}

function MicrosoftMark() {
  return (
    <svg width="21" height="21" viewBox="0 0 21 21" aria-hidden className="shrink-0">
      <path fill="#f25022" d="M0 0h10v10H0z" />
      <path fill="#7fba00" d="M11 0h10v10H11z" />
      <path fill="#00a4ef" d="M0 11h10v10H0z" />
      <path fill="#ffb900" d="M11 11h10v10H11z" />
    </svg>
  );
}

export default function LoginPage() {
  // useSearchParams needs a Suspense boundary in the App Router.
  return (
    <Suspense fallback={<div className="min-h-dvh bg-panel" />}>
      <LoginScreen />
    </Suspense>
  );
}
