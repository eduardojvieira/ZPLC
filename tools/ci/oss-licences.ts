// OSS-002: the licence of the code, of the course and of every bundled asset family MUST be stated, and every bundled
// generated asset MUST carry its VIS-019 record of origin next to it.
//
//   bun tools/ci/oss-licences.ts [--root <dir>]
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';

export interface LicenceFinding {
  file: string;
  rule: 'licence-doc' | 'asset-family' | 'origin-record' | 'font-licence';
  message: string;
}

export const ORIGIN_FIELDS = ['tool', 'model', 'prompt', 'date', 'postProcessing', 'licence'] as const;

const IMAGE_EXT = /\.(png|jpe?g|webp|avif|gif|svg|ico|icns)$/i;
const FONT_EXT = /\.(woff2?|ttf|otf|eot)$/i;
const AUDIO_EXT = /\.(mp3|wav|ogg|flac|m4a|aac|opus)$/i;
const MODEL_3D_EXT = /\.(glb|gltf|obj|fbx|stl|usdz|dae|3ds|ply)$/i;

export const EN_LICENCE_DOC = 'docs/docs/reference/licences.md';
export const ES_LICENCE_DOC = 'docs/i18n/es/docusaurus-plugin-content-docs/current/reference/licences.md';

const EXCLUDED_ASSET = /^(?:specs\/|.*\/fixtures\/|firmware\/.*\/tests\/)/;

/** Broad source-code roots that cover code in the Source Code row, not individual binary/media asset families. */
const BROAD_CODE_ROOTS = new Set(['firmware/', 'packages/', 'tools/', 'scripts/', 'conformance/', 'examples/']);

/** Licence cell values that are placeholders or non-licences and MUST fail open checks. */
const INVALID_LICENCE =
  /^(?:tbd|todo|none|unknown|n\/a|not\s+applicable|ninguno|no\s+aplica|desconocid[oa]|pendiente|pending|to be decided|tbc|\?+|-+)$/i;

const REPO_PROMPT_PATH_RE = /\b((?:docs|packages|tools|specs|scripts|firmware)\/[A-Za-z0-9_.\-/]+)\b/g;

function isAssetFile(rel: string): boolean {
  return IMAGE_EXT.test(rel) || FONT_EXT.test(rel) || AUDIO_EXT.test(rel) || MODEL_3D_EXT.test(rel);
}

function isValidLicenceCell(cell: string): boolean {
  const trimmed = cell.trim();
  if (trimmed === '' || /^[-:]+$/.test(trimmed)) return false;
  return !INVALID_LICENCE.test(trimmed);
}

/** Enumerate repository files via `git ls-files`, falling back to a directory walk outside a git repository. */
function listRepoFiles(root: string): string[] {
  const git = Bun.spawnSync(['git', '-C', root, 'ls-files', '-z'], { stdout: 'pipe', stderr: 'pipe' });
  // an ignored folder of a repository lists nothing: walk it instead
  if (git.exitCode === 0 && git.stdout.length > 0) {
    return git.stdout
      .toString('utf8')
      .split('\0')
      .filter((entry) => entry !== '')
      .sort();
  }
  const skipDirs = new Set(['.git', 'node_modules', '.cache', 'build', 'dist']);
  const out: string[] = [];
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (skipDirs.has(entry.name)) continue;
      const full = join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else out.push(relative(root, full).split(sep).join('/'));
    }
  };
  if (existsSync(root)) walk(root);
  return out.sort();
}

interface ParsedTableRow {
  tokens: string[];
  licence: string;
}

function parseLicenceTableRows(markdown: string): ParsedTableRow[] {
  const rows: ParsedTableRow[] = [];
  for (const line of markdown.split('\n')) {
    if (!line.trim().startsWith('|')) continue;
    const cells = line
      .split('|')
      .slice(1, -1)
      .map((cell) => cell.trim());
    if (cells.length < 3) continue;
    if (cells.every((cell) => /^[-:]+$/.test(cell))) continue;
    const tokens = [...cells[1]!.matchAll(/`([^`]+)`/g)].map((m) => m[1]!.trim());
    rows.push({ tokens, licence: cells[2]! });
  }
  return rows;
}

function tokenCoversFile(token: string, rel: string): boolean {
  if (token.endsWith('/')) return rel.startsWith(token);
  return rel === token;
}

function checkOriginFields(root: string, file: string, subject: string, record: Record<string, unknown>): LicenceFinding[] {
  const findings: LicenceFinding[] = [];
  for (const field of ORIGIN_FIELDS) {
    const value = record[field];
    if (typeof value !== 'string' || value.trim() === '') {
      findings.push({ file, rule: 'origin-record', message: `${subject}: missing or empty "${field}" in origin record` });
      continue;
    }
    if (field === 'licence' && !isValidLicenceCell(value)) {
      findings.push({ file, rule: 'origin-record', message: `${subject}: invalid licence "${value.trim()}" in origin record` });
    }
    if (field === 'prompt') {
      for (const match of value.matchAll(REPO_PROMPT_PATH_RE)) {
        const promptRel = match[1]!;
        if (!existsSync(join(root, promptRel))) {
          findings.push({ file, rule: 'origin-record', message: `${subject}: prompt file "${promptRel}" does not exist` });
        }
      }
    }
  }
  return findings;
}

function checkPlantTextureProvenance(root: string): LicenceFinding[] {
  const findings: LicenceFinding[] = [];
  const texturesDir = join(root, 'packages/zplc-ide/src/plant/assets/textures');
  if (!existsSync(texturesDir)) return findings;
  for (const entry of readdirSync(texturesDir).sort()) {
    const full = join(texturesDir, entry);
    const rel = `packages/zplc-ide/src/plant/assets/textures/${entry}`;
    if (!statSync(full).isDirectory()) {
      if (IMAGE_EXT.test(entry)) {
        findings.push({ file: rel, rule: 'origin-record', message: 'bundled texture outside a material folder has no origin record' });
      }
      continue;
    }
    const provPath = join(full, 'provenance.json');
    const provRel = `${rel}/provenance.json`;
    if (!existsSync(provPath)) {
      findings.push({ file: provRel, rule: 'origin-record', message: 'missing provenance.json next to generated texture maps' });
      continue;
    }
    try {
      const parsed = JSON.parse(readFileSync(provPath, 'utf8')) as Record<string, unknown>;
      findings.push(...checkOriginFields(root, provRel, entry, parsed));
    } catch (error) {
      findings.push({ file: provRel, rule: 'origin-record', message: `invalid JSON: ${(error as Error).message}` });
    }
  }
  return findings;
}

function walkFilesRelative(dir: string, base: string = dir, out: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walkFilesRelative(full, base, out);
    else out.push(relative(base, full).split(sep).join('/'));
  }
  return out;
}

function checkGeneratedDocsProvenance(root: string): LicenceFinding[] {
  const findings: LicenceFinding[] = [];
  const genDir = join(root, 'docs/static/img/generated');
  if (!existsSync(genDir)) return findings;
  const generatedFiles = walkFilesRelative(genDir)
    .filter((rel) => rel !== 'provenance.json' && rel !== 'README.md')
    .sort();
  if (generatedFiles.length === 0) return findings;
  const provRel = 'docs/static/img/generated/provenance.json';
  const provPath = join(root, provRel);
  if (!existsSync(provPath)) {
    findings.push({ file: provRel, rule: 'origin-record', message: 'missing provenance.json next to generated documentation images' });
    return findings;
  }
  let parsed: { assets?: Record<string, Record<string, unknown>> };
  try {
    parsed = JSON.parse(readFileSync(provPath, 'utf8')) as { assets?: Record<string, Record<string, unknown>> };
  } catch (error) {
    findings.push({ file: provRel, rule: 'origin-record', message: `invalid JSON: ${(error as Error).message}` });
    return findings;
  }
  const assets = parsed.assets ?? {};
  for (const image of generatedFiles) {
    const entry = assets[image];
    if (!entry || typeof entry !== 'object') {
      findings.push({ file: `docs/static/img/generated/${image}`, rule: 'origin-record', message: 'no entry in provenance.json' });
      continue;
    }
    findings.push(...checkOriginFields(root, provRel, image, entry));
  }
  return findings;
}

function checkFontLicences(root: string): LicenceFinding[] {
  const findings: LicenceFinding[] = [];
  const fontsDir = join(root, 'packages/zplc-ide/src/assets/fonts');
  const registryRel = 'scripts/release/font-licences.json';
  const registryPath = join(root, registryRel);
  if (existsSync(fontsDir)) {
    const appFonts = walkFilesRelative(fontsDir)
      .filter((rel) => FONT_EXT.test(rel))
      .sort();
    if (appFonts.length > 0) {
      if (!existsSync(registryPath)) {
        findings.push({
          file: registryRel,
          rule: 'font-licence',
          message: 'font licence registry scripts/release/font-licences.json is missing',
        });
      } else {
        let patterns: RegExp[] = [];
        try {
          const parsed = JSON.parse(readFileSync(registryPath, 'utf8')) as { fonts?: Array<{ pattern: string; licence?: string }> };
          patterns = (parsed.fonts ?? [])
            .filter((f) => typeof f.licence === 'string' && isValidLicenceCell(f.licence))
            .map((f) => new RegExp(f.pattern));
        } catch (error) {
          findings.push({
            file: registryRel,
            rule: 'font-licence',
            message: `invalid JSON: ${(error as Error).message}`,
          });
          return findings;
        }
        for (const rel of appFonts) {
          const base = rel.slice(rel.lastIndexOf('/') + 1);
          if (!patterns.some((re) => re.test(base))) {
            findings.push({
              file: `packages/zplc-ide/src/assets/fonts/${rel}`,
              rule: 'font-licence',
              message: 'bundled font has no valid licence entry in scripts/release/font-licences.json',
            });
          }
        }
      }
    }
  }

  const docsFontsDir = join(root, 'docs/static/fonts');
  if (existsSync(docsFontsDir)) {
    const docsFonts = walkFilesRelative(docsFontsDir)
      .filter((rel) => FONT_EXT.test(rel))
      .sort();
    if (docsFonts.length > 0) {
      const docsRegistryRel = 'docs/static/fonts/LICENSES.md';
      const docsRegistryPath = join(root, docsRegistryRel);
      if (!existsSync(docsRegistryPath)) {
        findings.push({
          file: docsRegistryRel,
          rule: 'font-licence',
          message: 'documentation font licence file docs/static/fonts/LICENSES.md is missing',
        });
      } else {
        const text = readFileSync(docsRegistryPath, 'utf8');
        const fontRows = new Map<string, string>();
        for (const line of text.split('\n')) {
          if (!line.trim().startsWith('|')) continue;
          const cells = line
            .split('|')
            .slice(1, -1)
            .map((cell) => cell.trim());
          if (cells.length < 4 || cells.every((c) => /^[-:]+$/.test(c))) continue;
          const nameMatch = /`([^`]+)`/.exec(cells[0]!);
          if (nameMatch) fontRows.set(nameMatch[1]!, cells[3]!);
        }
        for (const rel of docsFonts) {
          const base = rel.slice(rel.lastIndexOf('/') + 1);
          const licenceCell = fontRows.get(base) ?? fontRows.get(rel);
          if (licenceCell === undefined || !isValidLicenceCell(licenceCell)) {
            findings.push({
              file: `docs/static/fonts/${rel}`,
              rule: 'font-licence',
              message: 'documentation font has no valid licence entry in docs/static/fonts/LICENSES.md',
            });
            continue;
          }
          const txtMatch = /`([^`]+\.txt)`/.exec(licenceCell);
          if (txtMatch && !existsSync(join(docsFontsDir, txtMatch[1]!))) {
            findings.push({
              file: `docs/static/fonts/${txtMatch[1]!}`,
              rule: 'font-licence',
              message: `licence text referenced for ${rel} does not exist in docs/static/fonts/`,
            });
          }
        }
      }
    }
  }
  return findings;
}

export function checkOssLicences(root: string = resolve(import.meta.dir, '..', '..')): LicenceFinding[] {
  const findings: LicenceFinding[] = [];
  for (const required of ['LICENSE', 'NOTICE.md', 'README.md']) {
    const full = join(root, required);
    if (!existsSync(full) || readFileSync(full, 'utf8').trim() === '') {
      findings.push({ file: required, rule: 'licence-doc', message: `${required} is missing or empty` });
    }
  }
  const readmePath = join(root, 'README.md');
  if (existsSync(readmePath)) {
    const readme = readFileSync(readmePath, 'utf8');
    for (const target of ['LICENSE', 'NOTICE.md', EN_LICENCE_DOC]) {
      if (!readme.includes(target)) {
        findings.push({ file: 'README.md', rule: 'licence-doc', message: `README.md does not link to ${target}` });
      }
    }
  }

  const repoFiles = listRepoFiles(root);
  const trackedAssets = repoFiles.filter((rel) => isAssetFile(rel) && !EXCLUDED_ASSET.test(rel));

  for (const docPath of [EN_LICENCE_DOC, ES_LICENCE_DOC]) {
    const full = join(root, docPath);
    if (!existsSync(full)) {
      findings.push({ file: docPath, rule: 'licence-doc', message: 'licence inventory page is missing' });
      continue;
    }
    const text = readFileSync(full, 'utf8');
    const rows = parseLicenceTableRows(text);

    for (const row of rows) {
      if (row.tokens.length > 0 && !isValidLicenceCell(row.licence)) {
        findings.push({
          file: docPath,
          rule: 'asset-family',
          message: `table row for ${row.tokens.join(', ')} has missing or placeholder licence "${row.licence}"`,
        });
      }
    }

    const validRows = rows.filter((row) => isValidLicenceCell(row.licence));

    for (const requiredCore of ['firmware/', 'packages/zplc-ide/lessons/']) {
      if (!existsSync(join(root, requiredCore))) continue;
      const covered = validRows.some((row) => row.tokens.includes(requiredCore));
      if (!covered) {
        findings.push({
          file: docPath,
          rule: 'asset-family',
          message: `core component "${requiredCore}" has no valid stated licence in table`,
        });
      }
    }

    for (const shipped of ['scripts/release/firmware-images.ts', 'scripts/release/binaries.ts']) {
      if (!existsSync(join(root, shipped))) continue;
      if (!validRows.some((row) => row.tokens.includes(shipped))) {
        findings.push({
          file: docPath,
          rule: 'asset-family',
          message: `shipped component staged by "${shipped}" has no valid stated licence in table`,
        });
      }
    }
    if (!text.includes('LICENSE.electron.txt') || !text.includes('LICENSES.chromium.html')) {
      findings.push({
        file: docPath,
        rule: 'asset-family',
        message: 'Electron and Chromium licence files (LICENSE.electron.txt, LICENSES.chromium.html) are not mentioned',
      });
    }

    const validAssetTokens = validRows.flatMap((row) => row.tokens.filter((token) => !BROAD_CODE_ROOTS.has(token)));
    for (const asset of trackedAssets) {
      if (!validAssetTokens.some((token) => tokenCoversFile(token, asset))) {
        findings.push({
          file: docPath,
          rule: 'asset-family',
          message: `tracked asset "${asset}" is not covered by any table row with a valid licence`,
        });
      }
    }
  }

  findings.push(...checkPlantTextureProvenance(root));
  findings.push(...checkGeneratedDocsProvenance(root));
  findings.push(...checkFontLicences(root));
  return findings;
}

if (import.meta.main) {
  const idx = process.argv.indexOf('--root');
  const root = idx !== -1 && process.argv[idx + 1] ? resolve(process.argv[idx + 1]!) : resolve(import.meta.dir, '..', '..');
  const findings = checkOssLicences(root);
  for (const finding of findings) {
    console.error(`${finding.rule}: ${finding.file}: ${finding.message}`);
  }
  console.log(`oss-licences: ${findings.length} finding(s)`);
  process.exit(findings.length > 0 ? 1 : 0);
}
