import Link from "next/link";
import {
  proposeReorderAction,
  proposeWeekPlanAction,
  rejectProposalAction,
} from "@/lib/actions";
import {
  buildCoachSnapshot,
  ensureConflictProposals,
  listPendingProposals,
} from "@/lib/coach";
import { listPlans } from "@/lib/plans";
import { WeekReshuffleForm } from "@/components/week-reshuffle-form";
import { ConflictVoteForm } from "@/components/conflict-vote-form";
import { ProposalCard } from "@/components/proposal-card";

export const dynamic = "force-dynamic";

function mondayOfThisWeek() {
  const d = new Date();
  const day = d.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export default function CoachPage() {
  ensureConflictProposals();
  const snap = buildCoachSnapshot();
  const proposals = listPendingProposals();
  const plans = listPlans();

  const weekSessionsForReshuffle = snap.upcomingUnlogged.map((s) => ({
    id: s.id,
    title: s.title,
    scheduledDate: s.scheduledDate,
    activityType: s.activityType,
    goalName: s.goalName,
  }));

  return (
    <div className="space-y-8">
      <header className="page-header">
        <h1>Coach</h1>
        <p className="page-sub">
          Suggestions and plan proposals — nothing changes until you accept.
        </p>
      </header>

      {snap.nextSession ? (
        <section className="panel border-[var(--accent)]/40 p-4">
          <h2 className="text-sm font-medium text-[var(--accent)]">
            {snap.nextSession.headline}
          </h2>
          <p className="mt-2 text-sm text-[var(--muted)]">{snap.nextSession.detail}</p>
          {snap.nextSession.alternatives.length > 0 ? (
            <div className="mt-3 space-y-2 border-t border-[var(--border)] pt-3">
              <p className="text-xs uppercase tracking-[0.14em] text-[var(--muted)]">
                Alternatives
              </p>
              <ul className="space-y-2">
                {snap.nextSession.alternatives.map((alt, i) => (
                  <li
                    key={i}
                    className="flex flex-wrap items-center justify-between gap-3 text-sm"
                  >
                    <div>
                      <span className="font-medium">{alt.label}</span>
                      <span className="ml-1 text-[var(--muted)]">{alt.detail}</span>
                    </div>
                    {alt.reorderSessionId != null && alt.reorderToDate ? (
                      <form action={proposeReorderAction}>
                        <input
                          type="hidden"
                          name="sessionId"
                          value={alt.reorderSessionId}
                        />
                        <input type="hidden" name="toDate" value={alt.reorderToDate} />
                        <button type="submit" className="btn btn-ghost btn-sm">
                          Propose this move
                        </button>
                      </form>
                    ) : null}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </section>
      ) : null}

      <section className="section-rule space-y-3">
        <h2 className="text-sm font-medium">Today · {snap.today}</h2>
        {snap.suggestions.length === 0 ? (
          <p className="text-sm text-[var(--muted)]">No suggestions yet.</p>
        ) : (
          <ul className="panel divide-y divide-[var(--border)]">
            {snap.suggestions.map((s) => (
              <li key={s.title} className="p-4">
                <p className="text-sm font-medium">{s.title}</p>
                <p className="mt-1 text-sm text-[var(--muted)]">{s.rationale}</p>
                <p className="mt-2 text-xs uppercase tracking-[0.14em] text-[var(--accent)]">
                  {s.activityType}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>

      {snap.reorderOptions.length > 0 ? (
        <section className="section-rule space-y-3">
          <h2 className="text-sm font-medium">Within-week reorder options</h2>
          <p className="text-sm text-[var(--muted)]">
            Move a single session onto today, or use the multi-session reshuffle
            below.
          </p>
          <ul className="panel divide-y divide-[var(--border)]">
            {snap.reorderOptions.map((o) => (
              <li
                key={o.sessionId}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
              >
                <div>
                  <p className="text-sm font-medium">{o.title}</p>
                  <p className="mt-1 text-xs text-[var(--muted)]">
                    Currently {o.currentlyOn} · {o.reason}
                  </p>
                </div>
                <form action={proposeReorderAction}>
                  <input type="hidden" name="sessionId" value={o.sessionId} />
                  <input type="hidden" name="toDate" value={snap.today} />
                  <button type="submit" className="btn btn-ghost btn-sm">
                    Propose move to today
                  </button>
                </form>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {weekSessionsForReshuffle.length > 0 ? (
        <section className="section-rule space-y-3">
          <h2 className="text-sm font-medium">Within-week multi-session reshuffle</h2>
          <WeekReshuffleForm
            today={snap.today}
            sessions={weekSessionsForReshuffle}
          />
        </section>
      ) : null}

      <section className="section-rule space-y-3">
        <h2 className="text-sm font-medium">Propose a week plan</h2>
        <p className="text-sm text-[var(--muted)]">
          Draft a week from the goal kind, then accept or reject under pending
          proposals.
        </p>
        {plans.length === 0 ? (
          <p className="text-sm text-[var(--muted)]">
            Create a{" "}
            <Link href="/plans" className="text-action">
              plan
            </Link>{" "}
            first.
          </p>
        ) : (
          <form
            action={proposeWeekPlanAction}
            className="panel grid gap-3 p-4 sm:grid-cols-2"
          >
            <label className="block text-sm sm:col-span-2">
              <span className="text-[var(--muted)]">Plan</span>
              <select
                name="planGoal"
                required
                className="mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-2"
                defaultValue=""
              >
                <option value="" disabled>
                  Select plan
                </option>
                {plans.map((p) => (
                  <option key={p.id} value={`${p.id}:${p.goalId}`}>
                    {p.name} — {p.goalName}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-sm">
              <span className="text-[var(--muted)]">Week start (Mon)</span>
              <input
                type="date"
                name="weekStart"
                required
                defaultValue={mondayOfThisWeek()}
                className="mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-2"
              />
            </label>
            <div className="flex flex-wrap items-end gap-3">
              <label className="flex items-center gap-2 text-sm text-[var(--muted)]">
                <input type="checkbox" name="useLlm" value="1" />
                Prefer LLM assist (if API key configured)
              </label>
              <button type="submit" className="btn btn-primary">
                Create proposal
              </button>
            </div>
          </form>
        )}
      </section>

      <section className="section-rule space-y-3">
        <h2 className="text-sm font-medium">Pending proposals</h2>
        {proposals.length === 0 ? (
          <p className="text-sm text-[var(--muted)]">None pending.</p>
        ) : (
          <ul className="space-y-3">
            {proposals.map((p) => {
              if (p.kind === "conflict") {
                let conflictSessions: Array<{
                  id: number;
                  title: string;
                  goalName: string;
                  activityType?: string;
                }> = [];
                let conflictDate = "";
                try {
                  const payload = JSON.parse(p.payloadJson) as {
                    sessions?: Array<{
                      title: string;
                      id?: number;
                      goalName?: string;
                      activityType?: string;
                    }>;
                    date?: string;
                  };
                  conflictDate = payload.date ?? "";
                  const fromSnap =
                    snap.conflicts.find((c) => c.date === payload.date)
                      ?.sessions ?? [];
                  if (fromSnap.length) {
                    conflictSessions = fromSnap.map((s) => ({
                      id: s.id,
                      title: s.title,
                      goalName: s.goalName,
                      activityType: s.activityType,
                    }));
                  } else if (payload.sessions?.every((s) => s.id != null)) {
                    conflictSessions = payload.sessions.map((s) => ({
                      id: s.id as number,
                      title: s.title,
                      goalName: s.goalName ?? "Goal",
                      activityType: s.activityType,
                    }));
                  }
                } catch {
                  // leave conflictSessions empty
                }
                return (
                  <li
                    key={p.id}
                    className="panel border-amber-500/40 p-4"
                  >
                    <p className="text-sm font-medium">{p.title}</p>
                    <p className="mt-1 text-sm text-[var(--muted)]">{p.summary}</p>
                    {conflictSessions.length > 0 ? (
                      <ConflictVoteForm
                        proposalId={p.id}
                        date={conflictDate}
                        sessions={conflictSessions}
                      />
                    ) : null}
                    <div className="mt-4 flex gap-2">
                      <form action={rejectProposalAction}>
                        <input type="hidden" name="id" value={p.id} />
                        <button type="submit" className="btn btn-danger btn-sm">
                          Dismiss
                        </button>
                      </form>
                    </div>
                  </li>
                );
              }
              return <ProposalCard key={p.id} proposal={p} />;
            })}
          </ul>
        )}
      </section>

      <details className="section-rule">
        <summary className="btn btn-ghost btn-sm inline-flex cursor-pointer list-none">
          How coaching works
        </summary>
        <div className="mt-3 space-y-2 text-xs text-[var(--muted)]">
          <p>
            Suggestions never change a plan until you accept. Plans are never
            auto-edited for injury or risk.
          </p>
          {snap.body ? (
            <p>
              Latest metrics on file: {snap.body.label} (
              <Link href="/metrics" className="text-action">
                manage
              </Link>
              )
            </p>
          ) : (
            <p>
              No DEXA/lab metrics yet.{" "}
              <Link href="/metrics" className="text-action">
                Add metrics
              </Link>{" "}
              to influence body-comp suggestions.
            </p>
          )}

          {snap.injuryNotes.length > 0 ? (
            <p>
              Open injuries considered:{" "}
              {snap.injuryNotes.map((i) => i.title).join(", ")} (
              <Link href="/injuries" className="text-action">
                manage
              </Link>
              ).
            </p>
          ) : null}

          {snap.residualRisks.length > 0 ? (
            <p>
              Closed injuries still weighted for re-aggravation risk:{" "}
              {snap.residualRisks
                .map((r) => `${r.bodyPart} (${r.tier})`)
                .join(", ")}{" "}
              (
              <Link href="/injuries" className="text-action">
                manage
              </Link>
              ).
            </p>
          ) : null}

          {snap.progressNotes.length > 0 ? (
            <p>
              Measured progress considered:{" "}
              {snap.progressNotes.map((n) => n.title).join(", ")}.
            </p>
          ) : null}

          <p>
            Recovery data:{" "}
            <Link href="/sleep" className="text-action">
              sleep
            </Link>
            {" · "}
            <Link href="/steps" className="text-action">
              steps
            </Link>
            {" · "}
            <Link href="/weigh-ins" className="text-action">
              weigh-ins
            </Link>
            .
          </p>
        </div>
      </details>
    </div>
  );
}
