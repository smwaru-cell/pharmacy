import {
  ADMIN_PASS_KEY,
  ADMIN_PASS_TS_KEY,
  PORTABLE_SAVED_AT_KEY,
  PORTABLE_SOURCE_TS_KEY,
} from '../data/initialData';
import { SystemDatabase } from '../types';

export interface PortablePayload {
  portableVersion: 1;
  exportedAt: number;
  db: SystemDatabase;
}

export function safeStorageGet(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function safeStorageSet(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Ignore storage errors (e.g. restricted mobile content:// viewers or private browsing)
  }
}

export function safeStorageRemove(key: string): void {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Ignore
  }
}

export function readEmbeddedPortableDb(): PortablePayload | null {
  if (typeof document === 'undefined') return null;
  const el = document.getElementById('portable-embedded-db');
  const raw = el?.textContent?.trim();
  if (!raw) return null;

  try {
    const parsed = JSON.parse(raw) as Partial<PortablePayload>;
    if (
      parsed &&
      parsed.db &&
      Array.isArray(parsed.db.members) &&
      Array.isArray(parsed.db.establishments)
    ) {
      return {
        portableVersion: 1,
        exportedAt: Number(parsed.exportedAt) || 0,
        db: parsed.db,
      };
    }
  } catch {
    return null;
  }
  return null;
}

export function isPortableMode(): boolean {
  return Boolean(readEmbeddedPortableDb());
}

export function getPortableExportTimestamp(): number {
  return readEmbeddedPortableDb()?.exportedAt || 0;
}

export function buildPortablePayload(db: SystemDatabase): PortablePayload {
  const cleanDb = JSON.parse(JSON.stringify(db)) as SystemDatabase;
  const localPass = safeStorageGet(ADMIN_PASS_KEY);
  const localPassTs = Number(safeStorageGet(ADMIN_PASS_TS_KEY) || 0);

  if (!cleanDb.adminPassword && localPass) {
    cleanDb.adminPassword = localPass;
  }
  if (!cleanDb.adminPassword) {
    cleanDb.adminPassword = '123';
  }
  if (!cleanDb.adminPassUpdatedAt) {
    cleanDb.adminPassUpdatedAt = localPassTs || Date.now();
  }

  return {
    portableVersion: 1,
    exportedAt: Date.now(),
    db: cleanDb,
  };
}

function buildPortableHtmlFromSelfDom(safeJson: string): string | null {
  const appJsEl = document.getElementById('portable-app-js');
  const appCssEl = document.getElementById('portable-app-css');
  if (!appJsEl || !appCssEl) return null;

  const rawJs = appJsEl.textContent || '';
  const rawCss = appCssEl.textContent || '';
  if (!rawJs.trim() || !rawCss.trim()) return null;

  const safeCss = rawCss.replace(new RegExp('<\\/style', 'gi'), '<\\/style');
  const safeJs = rawJs.replace(new RegExp('<\\/script', 'gi'), '<\\x2fscript');
  const lt = String.fromCharCode(60);

  return [
    `${lt}!doctype html>`,
    `<html lang="si">`,
    `  <head>`,
    `    <meta charset="UTF-8" />`,
    `    <meta name="viewport" content="width=device-width, initial-scale=1.0" />`,
    `    <meta name="color-scheme" content="light" />`,
    `    <meta name="theme-color" content="#061423" />`,
    `    <meta name="author" content="WA SHASHIKA MADUSANKA WARUSAPPERUMA" />`,
    `    <meta name="copyright" content="Copyright © 2026 WA SHASHIKA MADUSANKA WARUSAPPERUMA. All Rights Reserved." />`,
    `    <title>PHARMA AND DISPEN - Management System${lt}/title>`,
    `    <meta name="description" content="ඖෂධවේදී සහ ඖෂධ සංයෝජක ස්ථාන මාරු කළමනාකරණ හා සංඛ්‍යාලේඛන විශ්ලේෂණ පද්ධතිය" />`,
    `    <link rel="preconnect" href="https://fonts.googleapis.com" />`,
    `    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />`,
    `    <link href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@500;600&family=Noto+Sans+Sinhala:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@500;600;700&display=swap" rel="stylesheet" />`,
    `    <style id="portable-app-css">`,
    safeCss,
    `    ${lt}/style>`,
    `  ${lt}/head>`,
    `  <body class="bg-slate-50 text-slate-900 antialiased">`,
    `    <div id="root">${lt}/div>`,
    `    <script id="portable-embedded-db" type="application/json">${safeJson}${lt}/script>`,
    `    <script id="portable-app-js">`,
    safeJs,
    `    ${lt}/script>`,
    `  ${lt}/body>`,
    `${lt}/html>`,
  ].join('\n');
}

function injectEmbeddedDbIntoTemplate(templateHtml: string, safeJson: string): string {
  const lt = String.fromCharCode(60);
  const iframeRegex = new RegExp(`${lt}script[^>]*_aistudio-iframe\\.js[^>]*>${lt}\\/script>\\s*`, 'gi');
  const cleaned = templateHtml.replace(iframeRegex, '');
  const dbScriptTag = `<script id="portable-embedded-db" type="application/json">${safeJson}${lt}/script>`;
  const placeholderRegex = new RegExp(
    `${lt}script\\s+id=["']portable-embedded-db["'][^>]*>[\\s\\S]*?${lt}\\/script>`,
    'i'
  );

  if (placeholderRegex.test(cleaned)) {
    return cleaned.replace(placeholderRegex, () => dbScriptTag);
  }

  if (/<\/body>/i.test(cleaned)) {
    return cleaned.replace(/<\/body>/i, () => `  ${dbScriptTag}\n  ${lt}/body>`);
  }

  return `${cleaned}\n${dbScriptTag}`;
}

export function formatPortableFilename(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const datePart = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  const timePart = `${pad(now.getHours())}${pad(now.getMinutes())}`;
  return `PHARMA_AND_DISPEN_Portable_${datePart}_${timePart}.html`;
}

export async function exportPortableHtmlFile(
  db: SystemDatabase,
  customFilename?: string
): Promise<{ filename: string; exportedAt: number }> {
  const payload = buildPortablePayload(db);
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');

  let finalHtml = buildPortableHtmlFromSelfDom(safeJson);

  if (!finalHtml) {
    const res = await fetch('/pharma-dispen-system.txt', { cache: 'no-store' });
    if (!res.ok) {
      throw new Error('Standalone HTML template not found');
    }
    const rawTemplate = await res.text();
    finalHtml = injectEmbeddedDbIntoTemplate(rawTemplate, safeJson);
  }

  const filename = customFilename || formatPortableFilename();
  const blob = new Blob([finalHtml], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);

  safeStorageSet(PORTABLE_SOURCE_TS_KEY, String(payload.exportedAt));
  safeStorageSet(PORTABLE_SAVED_AT_KEY, String(payload.exportedAt));

  return { filename, exportedAt: payload.exportedAt };
}
