import ExcelJS from "exceljs";
import { recordAuditEvent } from "@/lib/audit";
import { getDb, getSqliteConnection } from "@/lib/db";
import type { DataExportRequest } from "@/lib/db/schema";

const EXCEL_MAX_DATA_ROWS = 1_000_000;
const EXCEL_SAFE_CELL_CHARS = 30_000;
const TABLE_STYLE = "TableStyleMedium2";

type SqliteColumn = {
  cid: number;
  name: string;
  type: string;
  notnull: number;
  dflt_value: unknown;
  pk: number;
};

type SqliteRow = Record<string, unknown>;

type NonTabularChunk = {
  referenceId: string;
  sourceTable: string;
  sourceRecord: string;
  sourceColumn: string;
  contentType: string;
  encoding: string;
  chunkIndex: number;
  chunkCount: number;
  content: string;
};

type SheetIndexRow = {
  sourceTable: string;
  worksheet: string;
  rows: number;
  columns: number;
  nonTabularReferences: number;
};

type TableSnapshot = {
  name: string;
  columns: SqliteColumn[];
  rows: SqliteRow[];
};

function quoteIdentifier(value: string) {
  return `"${value.replaceAll('"', '""')}"`;
}

function cleanSheetName(value: string) {
  const cleaned = value.replace(/[\\/?*:[\]]/g, "_").trim() || "Data";
  return cleaned.slice(0, 31);
}

function uniqueSheetName(base: string, used: Set<string>) {
  const clean = cleanSheetName(base);
  let candidate = clean;
  let counter = 2;
  while (used.has(candidate.toLowerCase())) {
    const suffix = `_${counter}`;
    candidate = `${clean.slice(0, 31 - suffix.length)}${suffix}`;
    counter += 1;
  }
  used.add(candidate.toLowerCase());
  return candidate;
}

function tableName(value: string, counter: number) {
  const clean = value.replace(/[^A-Za-z0-9_]/g, "_").slice(0, 220);
  return `ExerciseOS_${clean || "Data"}_${counter}`;
}

function chunks(value: string) {
  if (!value.length) return [""];
  const result: string[] = [];
  for (let index = 0; index < value.length; index += EXCEL_SAFE_CELL_CHARS) {
    result.push(value.slice(index, index + EXCEL_SAFE_CELL_CHARS));
  }
  return result;
}

function isJsonDocument(value: string) {
  const trimmed = value.trim();
  if (!(trimmed.startsWith("{") || trimmed.startsWith("["))) return false;
  try {
    const parsed = JSON.parse(trimmed) as unknown;
    return typeof parsed === "object" && parsed !== null;
  } catch {
    return false;
  }
}

function hasIllegalXmlControl(value: string) {
  return /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value);
}

function sourceRecordLabel(
  row: SqliteRow,
  primaryKeys: string[],
  rowNumber: number,
) {
  if (!primaryKeys.length) return `row ${rowNumber}`;
  return primaryKeys
    .map((key) => `${key}=${String(row[key] ?? "null")}`)
    .join("; ");
}

function setSheetPresentation(
  worksheet: ExcelJS.Worksheet,
  columns: string[],
  rows: Array<Array<ExcelJS.CellValue>>,
) {
  worksheet.views = [
    { state: "frozen", xSplit: 0, ySplit: 1, showGridLines: false },
  ];
  columns.forEach((columnName, columnIndex) => {
    const samples = rows
      .slice(0, 200)
      .map((row) => row[columnIndex])
      .filter((value) => value !== null && value !== undefined)
      .map((value) => String(value));
    const longest = Math.max(
      columnName.length,
      ...samples.map((sample) => Math.min(sample.length, 50)),
    );
    const column = worksheet.getColumn(columnIndex + 1);
    column.width = Math.max(10, Math.min(50, longest + 2));
    column.alignment = {
      vertical: "top",
      horizontal: samples.some((sample) => /^-?\d+(\.\d+)?$/.test(sample))
        ? "right"
        : "left",
      wrapText: longest > 35,
    };
  });
  worksheet.getRow(1).height = 24;
}

function addExcelTable(input: {
  worksheet: ExcelJS.Worksheet;
  columns: string[];
  rows: Array<Array<ExcelJS.CellValue>>;
  name: string;
}) {
  // Desktop Excel requires a table range to include at least one row beneath
  // the headers. A fully blank row is Excel's normal insertion row and does
  // not represent a source record; the manifest retains the authoritative 0.
  const tableRows = input.rows.length
    ? input.rows
    : [input.columns.map(() => null)];
  input.worksheet.addTable({
    name: input.name,
    ref: "A1",
    headerRow: true,
    totalsRow: false,
    style: { theme: TABLE_STYLE, showRowStripes: true },
    columns: input.columns.map((name) => ({ name, filterButton: true })),
    rows: tableRows,
  });
  setSheetPresentation(input.worksheet, input.columns, tableRows);
}

export function fullDataExportFilename(generatedAt = new Date()) {
  const stamp = generatedAt
    .toISOString()
    .replace(/[-:]/g, "")
    .replace("T", "-")
    .replace(/\.\d{3}Z$/, "Z");
  return `praxis-full-data-${stamp}.xlsx`;
}

export async function buildFullDataWorkbook(input: {
  request: DataExportRequest;
}) {
  getDb();
  // Work from one SQLite read transaction so a scheduled sync or manual log
  // cannot produce a workbook whose sheets represent different moments.
  const sqlite = getSqliteConnection();
  const readSnapshot = sqlite.transaction(() => {
    const tableNames = (
      sqlite
        .prepare(
          `SELECT name FROM sqlite_master
           WHERE type = 'table' AND name NOT LIKE 'sqlite_%'
           ORDER BY name`,
        )
        .all() as Array<{ name: string }>
    ).map((row) => row.name);
    return tableNames.map((name) => ({
      name,
      columns: sqlite
        .prepare(`PRAGMA table_info(${quoteIdentifier(name)})`)
        .all() as SqliteColumn[],
      rows: sqlite
        .prepare(`SELECT * FROM ${quoteIdentifier(name)}`)
        .all() as SqliteRow[],
    }));
  });
  const tableSnapshots: TableSnapshot[] = readSnapshot();
  const tableNames = tableSnapshots.map((table) => table.name);

  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Exercise OS";
  workbook.lastModifiedBy = "Exercise OS";
  workbook.created = new Date(input.request.requestedAt);
  workbook.modified = new Date();
  workbook.company = "Exercise OS — local exercise operating system";
  workbook.subject = "Complete local Exercise OS data export";
  workbook.title = "Exercise OS full data export";
  workbook.description =
    "Complete table-by-table export. Nested, binary, and oversized values are stored in Non-Tabular Data sheets.";

  const usedSheetNames = new Set<string>();
  const manifest = workbook.addWorksheet(
    uniqueSheetName("Export Manifest", usedSheetNames),
    { properties: { tabColor: { argb: "FF6B9EFF" } } },
  );
  const nonTabularChunks: NonTabularChunk[] = [];
  const indexRows: SheetIndexRow[] = [];
  let nextReference = 1;
  let nextTableNumber = 1;
  let totalRows = 0;

  function archiveNonTabular(inputValue: {
    sourceTable: string;
    sourceRecord: string;
    sourceColumn: string;
    contentType: string;
    encoding: string;
    content: string;
  }) {
    const referenceId = `NT${String(nextReference).padStart(7, "0")}`;
    nextReference += 1;
    const parts = chunks(inputValue.content);
    parts.forEach((content, index) => {
      nonTabularChunks.push({
        referenceId,
        sourceTable: inputValue.sourceTable,
        sourceRecord: inputValue.sourceRecord,
        sourceColumn: inputValue.sourceColumn,
        contentType: inputValue.contentType,
        encoding: inputValue.encoding,
        chunkIndex: index + 1,
        chunkCount: parts.length,
        content,
      });
    });
    return `[See Non-Tabular Data: ${referenceId}]`;
  }

  function excelValue(inputValue: {
    value: unknown;
    sourceTable: string;
    sourceRecord: string;
    sourceColumn: string;
  }): ExcelJS.CellValue {
    const { value } = inputValue;
    if (value === null || value === undefined) return null;
    if (typeof value === "number" || typeof value === "boolean") return value;
    if (typeof value === "bigint") return value.toString();
    if (Buffer.isBuffer(value)) {
      return archiveNonTabular({
        ...inputValue,
        contentType: "binary",
        encoding: "base64",
        content: value.toString("base64"),
      });
    }
    if (typeof value === "string") {
      if (hasIllegalXmlControl(value)) {
        return archiveNonTabular({
          ...inputValue,
          contentType: "text_with_xml_control_characters",
          encoding: "utf8_base64",
          content: Buffer.from(value, "utf8").toString("base64"),
        });
      }
      if (isJsonDocument(value)) {
        return archiveNonTabular({
          ...inputValue,
          contentType: "json",
          encoding: "utf8",
          content: value,
        });
      }
      if (value.length > EXCEL_SAFE_CELL_CHARS) {
        return archiveNonTabular({
          ...inputValue,
          contentType: "long_text",
          encoding: "utf8",
          content: value,
        });
      }
      return value;
    }
    const serialized = JSON.stringify(value);
    return archiveNonTabular({
      ...inputValue,
      contentType: "structured_value",
      encoding: "json_utf8",
      content: serialized ?? String(value),
    });
  }

  for (const tableSnapshot of tableSnapshots) {
    const sourceTable = tableSnapshot.name;
    const columns = tableSnapshot.columns;
    const columnNames = columns.map((column) => column.name);
    const primaryKeys = columns
      .filter((column) => column.pk > 0)
      .sort((a, b) => a.pk - b.pk)
      .map((column) => column.name);
    const sourceRows = tableSnapshot.rows;
    totalRows += sourceRows.length;
    const partCount = Math.max(
      1,
      Math.ceil(sourceRows.length / EXCEL_MAX_DATA_ROWS),
    );

    for (let part = 0; part < partCount; part += 1) {
      const start = part * EXCEL_MAX_DATA_ROWS;
      const sourcePart = sourceRows.slice(start, start + EXCEL_MAX_DATA_ROWS);
      const referenceBefore = nextReference;
      const rows = sourcePart.map((row, localIndex) => {
        const globalRowNumber = start + localIndex + 1;
        const sourceRecord = sourceRecordLabel(
          row,
          primaryKeys,
          globalRowNumber,
        );
        return columnNames.map((sourceColumn) =>
          excelValue({
            value: row[sourceColumn],
            sourceTable,
            sourceRecord,
            sourceColumn,
          }),
        );
      });
      const baseName =
        partCount === 1 ? sourceTable : `${sourceTable}_${part + 1}`;
      const worksheetName = uniqueSheetName(baseName, usedSheetNames);
      const worksheet = workbook.addWorksheet(worksheetName);
      addExcelTable({
        worksheet,
        columns: columnNames,
        rows,
        name: tableName(sourceTable, nextTableNumber),
      });
      nextTableNumber += 1;
      indexRows.push({
        sourceTable,
        worksheet: worksheetName,
        rows: sourcePart.length,
        columns: columnNames.length,
        nonTabularReferences: nextReference - referenceBefore,
      });
    }
  }

  const nonTabularSheetNames: string[] = [];
  const nonTabularHeaders = [
    "reference_id",
    "source_table",
    "source_record",
    "source_column",
    "content_type",
    "encoding",
    "chunk_index",
    "chunk_count",
    "content",
  ];
  const nonTabularPartCount = Math.max(
    1,
    Math.ceil(nonTabularChunks.length / EXCEL_MAX_DATA_ROWS),
  );
  for (let part = 0; part < nonTabularPartCount; part += 1) {
    const start = part * EXCEL_MAX_DATA_ROWS;
    const data = nonTabularChunks.slice(start, start + EXCEL_MAX_DATA_ROWS);
    const name = uniqueSheetName(
      nonTabularPartCount === 1
        ? "Non-Tabular Data"
        : `Non-Tabular Data ${part + 1}`,
      usedSheetNames,
    );
    nonTabularSheetNames.push(name);
    const worksheet = workbook.addWorksheet(name, {
      properties: { tabColor: { argb: "FFE0A85C" } },
    });
    addExcelTable({
      worksheet,
      columns: nonTabularHeaders,
      rows: data.map((row) => [
        row.referenceId,
        row.sourceTable,
        row.sourceRecord,
        row.sourceColumn,
        row.contentType,
        row.encoding,
        row.chunkIndex,
        row.chunkCount,
        row.content,
      ]),
      name: tableName("NonTabular", nextTableNumber),
    });
    nextTableNumber += 1;
    worksheet.getColumn(9).width = 80;
    worksheet.getColumn(9).alignment = { vertical: "top", wrapText: true };
  }

  const generatedAt = new Date();
  const summaryRows: Array<[string, ExcelJS.CellValue]> = [
    ["Export request ID", input.request.requestId],
    ["Requested at (UTC)", input.request.requestedAt],
    ["Workbook generated at (UTC)", generatedAt.toISOString()],
    ["Request IP", input.request.clientIp],
    ["Request location", input.request.requestLocation],
    ["Server machine", input.request.serverMachineName],
    ["Database tables exported", tableNames.length],
    ["Database rows exported", totalRows],
    ["Data worksheets", indexRows.length],
    ["Non-tabular references", nextReference - 1],
    ["Non-tabular chunks", nonTabularChunks.length],
    ["Non-tabular worksheets", nonTabularSheetNames.join(", ")],
    [
      "Completeness rule",
      "Every discovered SQLite table is exported. JSON, binary, XML-unsafe text, and values over 30,000 characters are referenced from source cells and preserved in chunked Non-Tabular Data sheets.",
    ],
    [
      "Security boundary",
      "Environment variables and data/sync-secrets.json credentials are intentionally excluded. This workbook contains the complete Exercise OS SQLite dataset and may still contain highly sensitive health and identifying information.",
    ],
  ];
  manifest.addTable({
    name: "ExerciseOS_Export_Summary",
    ref: "A1",
    headerRow: true,
    totalsRow: false,
    style: { theme: "TableStyleMedium2", showRowStripes: true },
    columns: [
      { name: "property", filterButton: true },
      { name: "value", filterButton: true },
    ],
    rows: summaryRows,
  });
  const indexStartRow = summaryRows.length + 4;
  manifest.addTable({
    name: "ExerciseOS_Export_Sheet_Index",
    ref: `A${indexStartRow}`,
    headerRow: true,
    totalsRow: false,
    style: { theme: "TableStyleMedium4", showRowStripes: true },
    columns: [
      { name: "source_table", filterButton: true },
      { name: "worksheet", filterButton: true },
      { name: "rows", filterButton: true },
      { name: "columns", filterButton: true },
      { name: "non_tabular_references", filterButton: true },
    ],
    rows: indexRows.map((row) => [
      row.sourceTable,
      row.worksheet,
      row.rows,
      row.columns,
      row.nonTabularReferences,
    ]),
  });
  manifest.views = [{ state: "frozen", ySplit: 1, showGridLines: false }];
  manifest.getColumn(1).width = 34;
  manifest.getColumn(2).width = 80;
  manifest.getColumn(2).alignment = { vertical: "top", wrapText: true };
  for (let column = 3; column <= 5; column += 1) {
    manifest.getColumn(column).width = 24;
  }

  const output = await workbook.xlsx.writeBuffer();
  const buffer = Buffer.from(output);
  recordAuditEvent({
    action: "data_export.generated",
    entityType: "data_export_request",
    entityId: input.request.requestId,
    summary: `Generated full XLSX export with ${tableNames.length} tables and ${totalRows} rows`,
    metadataJson: JSON.stringify({
      tableCount: tableNames.length,
      rowCount: totalRows,
      worksheetCount: workbook.worksheets.length,
      nonTabularReferences: nextReference - 1,
      byteSize: buffer.length,
    }),
  });
  return {
    buffer,
    generatedAt,
    meta: {
      tableCount: tableNames.length,
      rowCount: totalRows,
      worksheetCount: workbook.worksheets.length,
      nonTabularReferences: nextReference - 1,
      nonTabularChunks: nonTabularChunks.length,
    },
  };
}
