import type { SyncResult } from "@/lib/sync-types";
import { importHevyList, type HevyWorkoutPayload } from "@/lib/hevy";

export async function fetchHevyWorkouts(
  apiKey?: string,
): Promise<SyncResult> {
  if (!apiKey) {
    return {
      provider: "hevy",
      ok: false,
      mode: "api",
      message:
        "No Hevy API key. Save it in Settings, or drop JSON into data/inbox/hevy.",
    };
  }

  const workouts: HevyWorkoutPayload[] = [];
  let page = 1;
  for (;;) {
    const res = await fetch(
      `https://api.hevyapp.com/v1/workouts?page=${page}&pageSize=10`,
      {
        headers: {
          "api-key": apiKey,
          Accept: "application/json",
        },
      },
    );
    if (!res.ok) {
      throw new Error(
        `Hevy API ${res.status} — check API key (create at hevyapp.com developer settings)`,
      );
    }
    const data = (await res.json()) as {
      workouts?: HevyWorkoutPayload[];
      page_count?: number;
    };
    const batch = data.workouts ?? [];
    workouts.push(...batch);
    if (!batch.length || page >= (data.page_count ?? page) || page >= 5) break;
    page += 1;
  }

  const result = importHevyList(workouts);
  return {
    provider: "hevy",
    ok: true,
    mode: "api",
    message: `Hevy: ${result.imported} imported, ${result.duplicates} dup`,
    details: result,
  };
}
