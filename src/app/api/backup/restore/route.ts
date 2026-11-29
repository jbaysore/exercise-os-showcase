import { NextResponse, type NextRequest } from "next/server";
import { restoreDatabaseFromBuffer } from "@/lib/backups";
import { authEnabled } from "@/lib/auth";
import { isLoggedInFromRequest } from "@/lib/session";
import { isDemoMode } from "@/lib/demo";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  // The sandbox demo hides this in the UI; refuse it at the endpoint too, so
  // swapping the demo database is not a matter of finding the URL.
  if (isDemoMode()) {
    return NextResponse.json(
      { error: "Restore is disabled in the demo sandbox." },
      { status: 403 },
    );
  }

  if (authEnabled() && !(await isLoggedInFromRequest(request))) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }

  const form = await request.formData();
  const file = form.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Missing backup file" }, { status: 400 });
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  try {
    restoreDatabaseFromBuffer(buffer);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : "Restore failed",
      },
      { status: 400 },
    );
  }
}
