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

function loadDefaultImageData() {
  const coverPath = path.join(__dirname, 'assets', 'demo-cover.jpg');
  if (!fs.existsSync(coverPath)) return null;
  const b64 = fs.readFileSync(coverPath).toString('base64');
  return {
    id: 'demo-cover',
    name: 'Halo WebStage 封面',
    title: 'HALO WEBSTAGE · 任意网页链接 一键出大片',
    subtitle: '1024×768 · 4:3 · IMAGE MOTION',
    width: 1024,
    height: 768,
    accent: '#28d2a0',
    isDark: true,
    fitMode: 'smart',
    sharpness: 'hd',
    src: 'data:image/jpeg;base64,' + b64,
  };
}

function loadDefaultOAData() {
  const p1 = path.join(__dirname, 'assets', 'oa-demo', 'demo-profile.png');
  const p2 = path.join(__dirname, 'assets', 'oa-demo', 'demo-chat.png');
  const img1 = fs.existsSync(p1) ? ('data:image/png;base64,' + fs.readFileSync(p1).toString('base64')) : '';
  const img2 = fs.existsSync(p2) ? ('data:image/png;base64,' + fs.readFileSync(p2).toString('base64')) : '';
  return {
    accountName: '星辰动效实验室',
    keyword: 'Halo2026',
    replyNote: '自动回复开源资料',
    hideAvatar: true,
    chatBg: '#1e1e1f',
    img1W: 1064,
    img1H: 1536,
    img2W: 1186,
    img2H: 1256,
    img1,
    img2,
  };
}

export function buildShowcase(payload, options = {}) {
  const tplPath = path.join(__dirname, 'src', 'studio-template.html');
  const themesPath = path.join(__dirname, 'src', 'stage-themes.js');
  const enginePath = path.join(__dirname, 'src', 'animations.js');
  const imgParserPath = path.join(__dirname, 'src', 'image-parser.js');
  const imgEnginePath = path.join(__dirname, 'src', 'image-animations.js');
  const oaEnginePath = path.join(__dirname, 'src', 'oa-templates.js');

  const tpl = fs.readFileSync(tplPath, 'utf8');
  const themesJs = fs.existsSync(themesPath) ? fs.readFileSync(themesPath, 'utf8') : '';
  const engineJs = fs.readFileSync(enginePath, 'utf8');
  const imgParserJs = fs.existsSync(imgParserPath) ? fs.readFileSync(imgParserPath, 'utf8') : '';
  const imgEngineJs = fs.existsSync(imgEnginePath) ? fs.readFileSync(imgEnginePath, 'utf8') : '';
  const oaEngineJs = fs.existsSync(oaEnginePath) ? fs.readFileSync(oaEnginePath, 'utf8') : '';
  const defaultImg = options.defaultImage || loadDefaultImageData();
  const defaultOA = options.defaultOA || loadDefaultOAData();
  const safePageJson = JSON.stringify(payload).replace(/<\/script>/gi, '<\\/script>');
  const safeImgJson = JSON.stringify(defaultImg || {}).replace(/<\/script>/gi, '<\\/script>');
  const safeOAJson = JSON.stringify(defaultOA || {}).replace(/<\/script>/gi, '<\\/script>');

  let html = tpl
    .replace('/*__STAGE_THEMES_JS__*/', () => themesJs)
    .replace('/*__ANIMATIONS_JS__*/', () => engineJs)
    .replace('/*__IMAGE_PARSER_JS__*/', () => imgParserJs)
    .replace('/*__IMAGE_ANIMATIONS_JS__*/', () => imgEngineJs)
    .replace('/*__OA_TEMPLATES_JS__*/', () => oaEngineJs)
    .replace('/*__PAGE_DATA__*/', () => safePageJson)
    .replace('/*__DEFAULT_IMAGE_DATA__*/', () => safeImgJson)
    .replace('/*__DEFAULT_OA_DATA__*/', () => safeOAJson);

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
