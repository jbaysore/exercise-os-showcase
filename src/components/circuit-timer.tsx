"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  circuitDurationSeconds,
  circuitTimeline,
  formatClock,
  type CircuitClock,
} from "@/lib/circuit";

/** Countdown before the first station, so you can get to it. */
const LEAD_IN_SECONDS = 10;

type Status = "idle" | "running" | "paused" | "done";

export type CircuitTimerResult = {
  roundsCompleted: number;
  elapsedSeconds: number;
};

type WakeLockSentinelLike = { release: () => Promise<void> };

/**
 * Runs the circuit's clock: a lead-in, then every work / rest interval from
 * `circuitTimeline()` with a beep on the last three seconds and a long tone on
 * each change. Stopping or finishing hands back the rounds finished and the
 * real elapsed time (pauses excluded) for the log.
 *
 * Time comes from wall-clock deadlines rather than counting ticks, so a
 * throttled background tab catches up instead of drifting.
 */
export function CircuitTimer({
  stations,
  clock,
  onFinish,
}: {
  stations: string[];
  clock: CircuitClock;
  onFinish: (result: CircuitTimerResult) => void;
}) {
  const timeline = useMemo(() => circuitTimeline(clock), [clock]);
  const total = useMemo(() => circuitDurationSeconds(clock), [clock]);

  const [status, setStatus] = useState<Status>("idle");
  /** -1 is the lead-in; otherwise an index into the timeline. */
  const [index, setIndex] = useState(-1);
  const [remainingMs, setRemainingMs] = useState(0);

  const deadlineRef = useRef(0);
  const indexRef = useRef(-1);
  const startedAtRef = useRef<number | null>(null);
  const pausedAtRef = useRef<number | null>(null);
  const pausedTotalRef = useRef(0);
  const lastBeepRef = useRef<number | null>(null);
  const audioRef = useRef<AudioContext | null>(null);
  const wakeRef = useRef<WakeLockSentinelLike | null>(null);
  const timelineRef = useRef(timeline);
  const onFinishRef = useRef(onFinish);
  useEffect(() => {
    timelineRef.current = timeline;
    onFinishRef.current = onFinish;
  });

  function beep(frequency: number, ms: number) {
    const ctx = audioRef.current;
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = frequency;
    gain.gain.setValueAtTime(0.15, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + ms / 1000);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + ms / 1000);
  }

  async function holdWakeLock() {
    try {
      const nav = navigator as Navigator & {
        wakeLock?: { request: (type: "screen") => Promise<WakeLockSentinelLike> };
      };
      wakeRef.current = (await nav.wakeLock?.request("screen")) ?? null;
    } catch {
      wakeRef.current = null;
    }
  }

  function releaseWakeLock() {
    void wakeRef.current?.release().catch(() => undefined);
    wakeRef.current = null;
  }

  function elapsedSeconds(now: number) {
    if (startedAtRef.current == null) return 0;
    return Math.max(0, Math.round((now - startedAtRef.current - pausedTotalRef.current) / 1000));
  }

  /** Full rounds whose last station has been worked. */
  function roundsDone(doneThrough: number) {
    let rounds = 0;
    const list = timelineRef.current;
    for (let i = 0; i < doneThrough && i < list.length; i++) {
      const item = list[i];
      if (item.kind === "work" && item.stationIndex === stations.length - 1) {
        rounds = item.round;
      }
    }
    return rounds;
  }

  function finish(doneThrough: number) {
    const now = Date.now();
    const pausedFor = pausedAtRef.current != null ? now - pausedAtRef.current : 0;
    pausedTotalRef.current += pausedFor;
    pausedAtRef.current = null;
    setStatus("done");
    releaseWakeLock();
    onFinishRef.current({
      roundsCompleted: roundsDone(doneThrough),
      elapsedSeconds: elapsedSeconds(now),
    });
  }

  function enter(next: number, at: number) {
    const list = timelineRef.current;
    if (next >= list.length) {
      beep(1320, 700);
      finish(list.length);
      return;
    }
    if (next === 0 && startedAtRef.current == null) startedAtRef.current = at;
    indexRef.current = next;
    setIndex(next);
    deadlineRef.current = at + list[next].seconds * 1000;
    lastBeepRef.current = null;
    beep(list[next].kind === "work" ? 990 : 660, 450);
  }

  useEffect(() => {
    if (status !== "running") return;
    const timer = window.setInterval(() => {
      const now = Date.now();
      // Catch up through any intervals a throttled tab slept past.
      while (now >= deadlineRef.current) {
        const overshoot = now - deadlineRef.current;
        const next = indexRef.current + 1;
        if (next >= timelineRef.current.length) {
          enter(next, now);
          return;
        }
        enter(next, now - overshoot);
      }
      const left = deadlineRef.current - now;
      setRemainingMs(left);
      const secondsLeft = Math.ceil(left / 1000);
      if (secondsLeft <= 3 && secondsLeft >= 1 && lastBeepRef.current !== secondsLeft) {
        lastBeepRef.current = secondsLeft;
        beep(880, 120);
      }
    }, 200);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status]);

  useEffect(() => () => releaseWakeLock(), []);

  function start() {
    const Ctx =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (Ctx && !audioRef.current) audioRef.current = new Ctx();
    void audioRef.current?.resume();
    void holdWakeLock();
    const now = Date.now();
    startedAtRef.current = null;
    pausedAtRef.current = null;
    pausedTotalRef.current = 0;
    indexRef.current = -1;
    setIndex(-1);
    deadlineRef.current = now + LEAD_IN_SECONDS * 1000;
    setRemainingMs(LEAD_IN_SECONDS * 1000);
    setStatus("running");
  }

  function pause() {
    pausedAtRef.current = Date.now();
    setRemainingMs(deadlineRef.current - Date.now());
    setStatus("paused");
  }

  function resume() {
    const now = Date.now();
    if (pausedAtRef.current != null && startedAtRef.current != null) {
      pausedTotalRef.current += now - pausedAtRef.current;
    }
    pausedAtRef.current = null;
    deadlineRef.current = now + remainingMs;
    void holdWakeLock();
    setStatus("running");
  }

  function skip() {
    const now = Date.now();
    if (status === "paused") resume();
    enter(indexRef.current + 1, now);
  }

  function stop() {
    // The interval in progress isn't finished, so it doesn't count.
    finish(Math.max(0, indexRef.current));
  }

  const ready = stations.length > 0 && timeline.length > 0;

  if (status === "idle" || status === "done") {
    return (
      <div className="panel panel-raised flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="text-sm">
          <p className="font-medium">
            {status === "done" ? "Circuit finished" : "Run it with the timer"}
          </p>
          <p className="mt-1 text-xs text-[var(--muted)]">
            {ready
              ? status === "done"
                ? "Rounds and time are filled in below — add reps if you counted them."
                : `${formatClock(total)} on the clock after a ${LEAD_IN_SECONDS}s lead-in. Keep this screen open; it beeps on every change.`
              : "Add at least one station and a work interval to start the timer."}
          </p>
        </div>
        <button type="button" className="btn btn-primary" disabled={!ready} onClick={start}>
          {status === "done" ? "Run again" : "Start circuit"}
        </button>
      </div>
    );
  }

  const current = index >= 0 ? timeline[index] : null;
  const nextWork = timeline.slice(index + 1).find((item) => item.kind === "work");
  const phase = current?.kind ?? "lead";
  const phaseLabel =
    phase === "work"
      ? "Work"
      : phase === "rest"
        ? "Rest"
        : phase === "roundRest"
          ? "Round rest"
          : "Get ready";
  const headline =
    current?.kind === "work"
      ? stations[current.stationIndex]
      : nextWork
        ? `Next: ${stations[nextWork.stationIndex]}`
        : "Last one";
  const phaseSeconds = current ? current.seconds : LEAD_IN_SECONDS;
  const progress = Math.min(1, Math.max(0, 1 - remainingMs / (phaseSeconds * 1000)));
  const round = current?.round ?? 1;
  const stationNumber = (current?.stationIndex ?? 0) + 1;

  return (
    <div
      className={`panel p-5 text-center ${
        phase === "work"
          ? "border-[var(--accent)]/60 bg-[var(--accent-muted)]"
          : "panel-raised"
      }`}
      aria-live="polite"
    >
      <p className="text-xs font-medium uppercase tracking-[0.18em] text-[var(--muted)]">
        {phaseLabel}
        {status === "paused" ? " · paused" : ""}
      </p>
      <p className="mt-2 text-xl font-semibold">{headline}</p>
      <p className="mt-3 font-mono text-6xl font-semibold tabular-nums sm:text-7xl">
        {formatClock(remainingMs / 1000)}
      </p>
      <div className="mx-auto mt-4 h-1.5 max-w-md overflow-hidden rounded-full bg-[var(--border)]">
        <div
          className="h-full bg-[var(--accent)] transition-[width] duration-200"
          style={{ width: `${progress * 100}%` }}
        />
      </div>
      <p className="mt-3 text-sm text-[var(--muted)]">
        Round {round}/{clock.rounds} · Station {stationNumber}/{stations.length}
        {current?.kind === "work" && nextWork ? ` · then ${stations[nextWork.stationIndex]}` : ""}
      </p>
      <div className="mt-4 flex flex-wrap justify-center gap-2">
        {status === "running" ? (
          <button type="button" className="btn" onClick={pause}>
            Pause
          </button>
        ) : (
          <button type="button" className="btn btn-primary" onClick={resume}>
            Resume
          </button>
        )}
        <button type="button" className="btn btn-ghost" onClick={skip}>
          Skip
        </button>
        <button type="button" className="btn btn-ghost" onClick={stop}>
          Stop &amp; log
        </button>
      </div>
    </div>
  );
}
