import { NextResponse } from "next/server";
import {
  currentBackupFilename,
  noteBackupDownloaded,
  serializeCurrentDatabase,
} from "@/lib/backups";
import { authEnabled } from "@/lib/auth";
import { isLoggedInFromRequest } from "@/lib/session";
import type { NextRequest } from "next/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  if (authEnabled() && !(await isLoggedInFromRequest(request))) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }

  const buffer = serializeCurrentDatabase();
  noteBackupDownloaded();
  const filename = currentBackupFilename();
  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      "Content-Type": "application/vnd.sqlite3",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Content-Length": String(buffer.length),
      "Cache-Control": "private, no-store",
    },
  });
}
