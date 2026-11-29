import { and, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { nutritionEntries } from "@/lib/db/schema";
import { recordAuditEvent } from "@/lib/audit";

function splitCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      cells.push(current);
      current = "";
    } else {
      current += ch;
    }
  }
  cells.push(current);
  return cells.map((c) => c.trim());
}

function parseCsv(text: string): Record<string, string>[] {
  const lines = text
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .map((l) => l.trimEnd())
    .filter((l) => l.length > 0);
  if (lines.length < 2) return [];
  const headers = splitCsvLine(lines[0]).map((h) => h.toLowerCase());
  return lines.slice(1).map((line) => {
    const cells = splitCsvLine(line);
    const row: Record<string, string> = {};
    headers.forEach((h, i) => {
      row[h] = cells[i] ?? "";
    });
    return row;
  });
}

function pick(row: Record<string, string>, keys: string[]) {
  for (const key of keys) {
    const found = Object.entries(row).find(([k]) => k === key || k.includes(key));
    if (found && found[1]) return found[1];
  }
  return "";
}

function numOrNull(raw: string) {
  if (!raw) return null;
  const n = Number(String(raw).replace(/,/g, ""));
  return Number.isFinite(n) ? n : null;
}

/** Cronometer daily summary / serving export — flexible header matching. */
export function importCronometerCsv(text: string) {
  const rows = parseCsv(text);
  if (!rows.length) {
    throw new Error("No Cronometer CSV rows found");
  }

  const db = getDb();
  let imported = 0;
  let duplicates = 0;

  for (const row of rows) {
    const dateRaw =
      pick(row, ["date", "day", "entry date"]) ||
      Object.values(row)[0] ||
      "";
    const entryDate = dateRaw.slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}/.test(entryDate) && !/^\d{1,2}\/\d{1,2}\/\d{2,4}/.test(dateRaw)) {
      continue;
    }
    const normalizedDate = /^\d{4}-\d{2}-\d{2}/.test(entryDate)
      ? entryDate
      : (() => {
          const m = dateRaw.match(/(\d{1,2})\/(\d{1,2})\/(\d{2,4})/);
          if (!m) return null;
          const year = m[3].length === 2 ? `20${m[3]}` : m[3];
          return `${year}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}`;
        })();
    if (!normalizedDate) continue;

    const calories = numOrNull(pick(row, ["calories", "energy (kcal)", "kcal"]));
    const proteinG = numOrNull(pick(row, ["protein", "protein (g)"]));
    const carbsG = numOrNull(pick(row, ["carbs", "carbohydrates", "net carbs"]));
    const fatG = numOrNull(pick(row, ["fat", "total fat", "lipids"]));
    const fiberG = numOrNull(pick(row, ["fiber", "fibre"]));

    const externalId = `cronometer:${normalizedDate}:${pick(row, ["food name", "item", "description"]) || "day"}`;

    const existing = db
      .select()
      .from(nutritionEntries)
      .where(
        and(
          eq(nutritionEntries.source, "cronometer"),
          eq(nutritionEntries.externalId, externalId),
        ),
      )
      .get();
    if (existing) {
      duplicates++;
      continue;
    }

    // Unique index allows null external ids multiple times; we always set externalId.
    db.insert(nutritionEntries)
      .values({
        source: "cronometer",
        entryDate: normalizedDate,
        externalId,
        calories,
        proteinG,
        carbsG,
        fatG,
        fiberG,
        rawJson: JSON.stringify(row),
      })
      .run();
    imported++;
  }

  recordAuditEvent({
    action: "cronometer.import",
    entityType: "nutrition",
    entityId: "batch",
    summary: `Cronometer CSV import: ${imported} new, ${duplicates} duplicate(s)`,
    metadataJson: JSON.stringify({ imported, duplicates }),
  });

  return { imported, duplicates, totalRows: rows.length };
}

export function listNutritionEntries(limit = 60) {
  const db = getDb();
  return db
    .select()
    .from(nutritionEntries)
    .all()
    .sort((a, b) => b.entryDate.localeCompare(a.entryDate))
    .slice(0, limit);
}
