import type { SyncProvider } from "@/lib/db/schema";

export type SyncResult = {
  provider: SyncProvider;
  ok: boolean;
  mode: string;
  message: string;
  details?: Record<string, unknown>;
};
