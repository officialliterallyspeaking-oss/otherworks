import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { parse } from 'csv-parse/sync';
import { stringify } from 'csv-stringify/sync';
import JSZip from 'jszip';

export interface HoldingRow {
  id: string;
  delivery_file: string;
  member: string;
  title: string;
  issuer_of_underlying_work: string;
  edition_or_date: string;
  evidence_class: string;
  local_form: string;
  extent: string;
  bytes: string;
  sha256: string;
  acquisition_source: string;
  publisher_or_reference_url: string;
  accessed_utc: string;
  limitations: string;
  repository_path: string;
}

export function loadManifest(rootDir: string): Map<string, HoldingRow> {
  const manifestPath = path.join(rootDir, 'manifest.csv');
  const raw = fs.readFileSync(manifestPath, 'utf-8');
  const records = parse(raw, {
    columns: true,
    bom: true,
    skip_empty_lines: true,
  }) as HoldingRow[];
  const holdings = new Map<string, HoldingRow>();
  for (const row of records) {
    holdings.set(row.id, row);
  }
  return holdings;
}

function parseUtcDate(dateStr: string): Date {
  const parts = dateStr.split('-').map((n) => Number.parseInt(n, 10));
  if (parts.length === 3 && parts.every((n) => Number.isFinite(n))) {
    return new Date(Date.UTC(parts[0], parts[1] - 1, parts[2], 0, 0, 0));
  }
  return new Date(Date.UTC(2026, 0, 1, 0, 0, 0));
}

function hashAndVerify(filePath: string, expectedBytes: string, expectedSha256: string): Buffer {
  const data = fs.readFileSync(filePath);
  const digest = createHash('sha256').update(data).digest('hex');
  if (data.length !== Number.parseInt(expectedBytes, 10) || digest !== expectedSha256) {
    throw new Error(`Source does not match manifest: ${filePath}`);
  }
  return data;
}

export async function buildArchives(
  rootDir: string,
  force = false
): Promise<Map<string, number>> {
  const holdings = loadManifest(rootDir);
  const groups = new Map<string, HoldingRow[]>();

  for (const row of holdings.values()) {
    if (row.member) {
      const existing = groups.get(row.delivery_file) ?? [];
      existing.push(row);
      groups.set(row.delivery_file, existing);
    }
  }

  fs.mkdirSync(rootDir, { recursive: true });
  const packagedCounts = new Map<string, number>();

  for (const [name, rows] of groups.entries()) {
    const presentRows = rows.filter((r) =>
      fs.existsSync(path.join(rootDir, r.repository_path))
    );
    packagedCounts.set(name, presentRows.length);

    if (presentRows.length < rows.length) {
      const missing = rows
        .filter((r) => !fs.existsSync(path.join(rootDir, r.repository_path)))
        .map((r) => r.repository_path);
      console.warn(
        `[archives] ${name}: skipping ${missing.length} file(s) not present in workspace: ${missing.join(', ')}`
      );
    }

    const columns = Object.keys(rows[0]);
    const inventoryText = stringify(presentRows, {
      header: true,
      columns,
      record_delimiter: '\n',
    });

    const dest = path.join(rootDir, name);
    if (fs.existsSync(dest) && !force) {
      try {
        const existingBuf = fs.readFileSync(dest);
        const existingZip = await JSZip.loadAsync(existingBuf);
        const contentsFile = existingZip.file('CONTENTS.csv');
        if (contentsFile) {
          const existingContentsRaw = await contentsFile.async('string');
          const existingRows = parse(existingContentsRaw, {
            columns: true,
            bom: true,
            skip_empty_lines: true,
          }) as HoldingRow[];
          const expectedMembers = new Set(['CONTENTS.csv', ...presentRows.map((r) => r.member)]);
          const actualMembers = new Set(
            Object.keys(existingZip.files).filter((k) => !existingZip.files[k].dir)
          );
          if (
            actualMembers.size === expectedMembers.size &&
            [...expectedMembers].every((m) => actualMembers.has(m)) &&
            existingRows.length === presentRows.length &&
            existingRows.every((er, idx) => er.id === presentRows[idx].id && er.sha256 === presentRows[idx].sha256)
          ) {
            continue;
          }
        }
      } catch {
        // Rebuild invalid or mismatched archive.
      }
    }

    const zip = new JSZip();
    const baseDate = parseUtcDate(presentRows[0]?.accessed_utc ?? rows[0].accessed_utc);
    zip.file('CONTENTS.csv', inventoryText, {
      date: baseDate,
      compression: 'DEFLATE',
      unixPermissions: 0o100644,
    });

    for (const r of presentRows) {
      const srcPath = path.join(rootDir, r.repository_path);
      const data = hashAndVerify(srcPath, r.bytes, r.sha256);
      zip.file(r.member, data, {
        date: parseUtcDate(r.accessed_utc),
        compression: 'DEFLATE',
        unixPermissions: 0o100644,
      });
    }

    const tmpPath = path.join(rootDir, `${name}.${process.pid}.part`);
    try {
      const zipBuffer = await zip.generateAsync({
        type: 'nodebuffer',
        platform: 'UNIX',
        compression: 'DEFLATE',
      });
      fs.writeFileSync(tmpPath, zipBuffer);
      fs.renameSync(tmpPath, dest);
      console.log(`Built ${name} (${presentRows.length} files)`);
    } finally {
      if (fs.existsSync(tmpPath)) {
        fs.unlinkSync(tmpPath);
      }
    }
  }

  return packagedCounts;
}
