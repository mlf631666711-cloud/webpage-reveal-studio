#!/usr/bin/env node
/**
 * build.mjs — 将采集到的网页素材与 5 种展开动效引擎编译为离线单文件展示页
 *
 * 用法：
 *   node build.mjs [slug]
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadCapturePayload } from './capture.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export function buildShowcase(payload, options = {}) {
  const tplPath = path.join(__dirname, 'src', 'studio-template.html');
  const enginePath = path.join(__dirname, 'src', 'animations.js');

  const tpl = fs.readFileSync(tplPath, 'utf8');
  const engineJs = fs.readFileSync(enginePath, 'utf8');
  const safePageJson = JSON.stringify(payload).replace(/<\/script>/gi, '<\\/script>');

  let html = tpl
    .replace('/*__ANIMATIONS_JS__*/', () => engineJs)
    .replace('/*__PAGE_DATA__*/', () => safePageJson);

  const mainOut = options.outPath || path.join(__dirname, 'index.html');
  fs.writeFileSync(mainOut, html, 'utf8');

  // 同时按网页 slug 归档一份到 output/<slug>.html
  const outputDir = path.join(__dirname, 'output');
  fs.mkdirSync(outputDir, { recursive: true });
  const archiveOut = path.join(outputDir, `${payload.slug || 'webpage'}.html`);
  fs.writeFileSync(archiveOut, html, 'utf8');

  return { mainOut, archiveOut, bytes: Buffer.byteLength(html, 'utf8') };
}

export function findLatestCaptureDir() {
  const capturesRoot = path.join(__dirname, 'captures');
  if (!fs.existsSync(capturesRoot)) return null;
  const dirs = fs.readdirSync(capturesRoot)
    .map((name) => path.join(capturesRoot, name))
    .filter((p) => fs.statSync(p).isDirectory() && fs.existsSync(path.join(p, 'manifest.json')))
    .sort((a, b) => fs.statSync(path.join(b, 'manifest.json')).mtimeMs - fs.statSync(path.join(a, 'manifest.json')).mtimeMs);
  return dirs[0] || null;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isMain) {
  const slugArg = process.argv[2];
  const targetDir = slugArg
    ? path.join(__dirname, 'captures', slugArg)
    : findLatestCaptureDir();

  if (!targetDir || !fs.existsSync(path.join(targetDir, 'manifest.json'))) {
    console.error('✗ 未找到采集数据，请先运行：node capture.mjs <URL> --build');
    process.exit(1);
  }

  const payload = loadCapturePayload(targetDir);
  const res = buildShowcase(payload);
  console.log(`✓ 已构建单文件展示页: ${res.mainOut} (${(res.bytes / 1024 / 1024).toFixed(2)} MB)`);
  console.log(`✓ 已归档至: ${res.archiveOut}`);
}
