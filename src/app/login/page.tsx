"use client";

import { useRouter, useSearchParams } from "next/navigation";
import {
  FormEvent,
  KeyboardEvent,
  Suspense,
  useRef,
  useState,
} from "react";
import { LoginBackdrop } from "@/components/login-backdrop";
import { withBasePath } from "@/lib/base-path";
import { safeNextPath } from "@/lib/login-guard";

function waitLabel(seconds: number) {
  const minutes = Math.ceil(seconds / 60);
  return minutes <= 1 ? "about a minute" : `${minutes} minutes`;
}

function LoginForm() {
  const router = useRouter();
  const search = useSearchParams();
  const inputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  const next = safeNextPath(search.get("next"));

  function fail(message: string) {
    setError(message);
    // Clear and refocus so the next try starts clean.
    if (inputRef.current) {
      inputRef.current.value = "";
      inputRef.current.focus();
    }
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setPending(true);
    setError(null);
    const form = new FormData(e.currentTarget);
    const password = String(form.get("password") ?? "");
    try {
      const res = await fetch(withBasePath("/api/auth"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      if (res.ok) {
        router.replace(next);
        router.refresh();
        return;
      }
      const body = (await res.json().catch(() => ({}))) as {
        attemptsLeft?: number;
        retryAfterSeconds?: number;
      };
      if (res.status === 429) {
        fail(
          `Too many attempts. Try again in ${waitLabel(body.retryAfterSeconds ?? 900)}.`,
        );
      } else if (res.status === 401) {
        const left = body.attemptsLeft;
        fail(
          left != null && left <= 2
            ? `That password didn't work. ${left === 0 ? "This was the last try before a short lockout." : `${left} ${left === 1 ? "try" : "tries"} left before a short lockout.`}`
            : "That password didn't work.",
        );
      } else {
        fail("Couldn't sign in. Try again in a moment.");
      }
    } catch {
      fail("Couldn't reach Exercise OS. Check your connection and try again.");
    } finally {
      setPending(false);
    }
  }

  function onKey(e: KeyboardEvent<HTMLInputElement>) {
    setCapsLock(e.getModifierState("CapsLock"));
  }

  return (
    <main className="relative min-h-svh overflow-hidden">
      <LoginBackdrop />
      <div className="relative z-10 mx-auto grid min-h-svh w-full max-w-[27rem] content-center items-center gap-10 px-6 py-12 lg:max-w-6xl lg:grid-cols-[1.15fr_minmax(0,24rem)] lg:gap-20">
        <section>
          <div className="mb-10 flex items-center gap-2.5">
            <span
              aria-hidden="true"
              className="grid h-9 w-9 place-items-center rounded-[var(--radius)] bg-[var(--accent)] text-sm font-bold text-[#0b1220]"
            >
              E
            </span>
            <span className="brand-wordmark">Exercise OS</span>
          </div>
          <p className="font-mono text-[0.7rem] font-medium uppercase tracking-[0.16em] text-[var(--muted)]">
            Plan · Log · Recover
          </p>
          <h1 className="login-hero-title mt-4">
            Every mile,
            <br />
            <em>on purpose.</em>
          </h1>
          <p className="mt-5 max-w-md text-base leading-relaxed text-[var(--muted)]">
            Your training block, your logbook and your recovery, all in one
            place and all on your own machine.
          </p>
        </section>

        <form onSubmit={onSubmit} aria-labelledby="login-title" className="panel login-card w-full space-y-5 p-6">
          <header>
            <h2 id="login-title" className="brand-wordmark text-2xl text-[var(--accent)]">Sign in</h2>
            <p className="mt-1.5 text-sm text-[var(--muted)]">
              Enter the Exercise OS password to continue.
            </p>
          </header>

          <div className="text-sm">
            <label htmlFor="password" className="text-[var(--muted)]">
              Password
            </label>
            <div className="relative mt-1">
              <input
                ref={inputRef}
                id="password"
                name="password"
                type={passwordVisible ? "text" : "password"}
                required
                autoFocus
                autoComplete="current-password"
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? "login-error" : capsLock ? "login-caps" : undefined}
                onKeyDown={onKey}
                onKeyUp={onKey}
                className="w-full rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-2 pr-16 aria-[invalid=true]:border-[var(--danger)]"
              />
              <button
                type="button"
                aria-label={passwordVisible ? "Hide password" : "Show password"}
                aria-pressed={passwordVisible}
                onClick={() => setPasswordVisible((visible) => !visible)}
                className="absolute inset-y-0 right-0 px-3 text-xs font-medium text-[var(--accent)] hover:underline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--accent)]"
              >
                {passwordVisible ? "Hide" : "Show"}
              </button>
            </div>
            {capsLock && !error ? (
              <p id="login-caps" className="mt-1.5 text-xs text-[var(--muted)]">
                Caps Lock is on.
              </p>
            ) : null}
          </div>

          <p
            id="login-error"
            role="alert"
            aria-live="assertive"
            className={error ? "text-sm text-[var(--danger)]" : "sr-only"}
          >
            {error ?? ""}
          </p>

          <button
            type="submit"
            disabled={pending}
            className="btn btn-primary w-full disabled:opacity-60"
          >
            {pending ? "Signing in…" : "Sign in"}
          </button>
        </form>
      </div>
    </main>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="min-h-screen" />}>
      <LoginForm />
    </Suspense>
  );
}
