import { NextResponse, type NextRequest } from "next/server";
import { authEnabled } from "@/lib/auth";
import { recordAuditEvent } from "@/lib/audit";
import {
  buildFullDataWorkbook,
  fullDataExportFilename,
} from "@/lib/full-data-export";
import { recordDataExportRequest } from "@/lib/data-export-history";
import { isLoggedInFromRequest } from "@/lib/session";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 300;

export async function GET(request: NextRequest) {
  if (authEnabled() && !(await isLoggedInFromRequest(request))) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }

  const requestRecord = recordDataExportRequest(request);
  try {
    const result = await buildFullDataWorkbook({ request: requestRecord });
    const filename = fullDataExportFilename(result.generatedAt);
    return new NextResponse(new Uint8Array(result.buffer), {
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Content-Length": String(result.buffer.length),
        "Cache-Control": "private, no-store",
        "X-Praxis-Export-Request-Id": requestRecord.requestId,
      },
    });
  } catch (error) {
    recordAuditEvent({
      action: "data_export.failed",
      entityType: "data_export_request",
      entityId: requestRecord.requestId,
      summary: "Full XLSX export generation failed",
      metadataJson: JSON.stringify({
        error: error instanceof Error ? error.message : "unknown error",
      }),
    });
    return NextResponse.json(
      {
        error: "The export request was recorded, but workbook generation failed.",
        requestId: requestRecord.requestId,
      },
      { status: 500 },
    );
  }
}
