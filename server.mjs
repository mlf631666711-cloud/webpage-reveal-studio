#!/usr/bin/env node
/**
 * server.mjs — 网页展示动画本地采集工作台服务（零外部依赖）
 *
 * 启动后在浏览器打开 http://127.0.0.1:4188
 * 可直接粘贴任意网页链接，实时抓取多视角高清截图并刷新 25 种展开/运镜/拆解/创意/线框动效！
 */

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { captureWebpage, loadCapturePayload } from './capture.mjs';
import { buildShowcase, findLatestCaptureDir } from './build.mjs';
import { renderEffectVideo } from './export-video.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const BASE_PORT = Number(process.env.PORT || 4188);
const SHOULD_OPEN = process.argv.includes('--open') || process.env.OPEN_BROWSER === '1';
let PORT = BASE_PORT;

function openBrowser(url) {
  try {
    if (process.platform === 'win32') {
      spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore' }).unref();
    } else if (process.platform === 'darwin') {
      spawn('open', [url], { detached: true, stdio: 'ignore' }).unref();
    } else {
      spawn('xdg-open', [url], { detached: true, stdio: 'ignore' }).unref();
    }
  } catch {}
}
const VIDEOS_DIR = path.join(__dirname, 'output', 'videos');
const SESSION_VIDEOS_ROOT = path.join(VIDEOS_DIR, '_session');
const IMAGES_DIR = path.join(__dirname, 'captures', '_images');

function sanitizeSid(raw) {
  const s = String(raw || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
  return s || 'default';
}

function getSessionDir(sid) {
  const safe = sanitizeSid(sid);
  const dir = path.resolve(SESSION_VIDEOS_ROOT, safe);
  if (!dir.startsWith(path.resolve(SESSION_VIDEOS_ROOT) + path.sep)) {
    return path.resolve(SESSION_VIDEOS_ROOT, 'default');
  }
  return dir;
}

function cleanupAllSessionVideos() {
  try {
    if (fs.existsSync(SESSION_VIDEOS_ROOT)) {
      fs.rmSync(SESSION_VIDEOS_ROOT, { recursive: true, force: true });
    }
  } catch {}
}

function sweepOtherSessions(keepSid) {
  if (!fs.existsSync(SESSION_VIDEOS_ROOT)) return;
  const keep = new Set([sanitizeSid(keepSid)]);
  if (exportJob.status === 'running' && exportJob.sessionId) {
    keep.add(sanitizeSid(exportJob.sessionId));
  }
  const now = Date.now();
  try {
    for (const entry of fs.readdirSync(SESSION_VIDEOS_ROOT)) {
      if (keep.has(entry)) continue;
      const fp = path.join(SESSION_VIDEOS_ROOT, entry);
      const st = fs.statSync(fp);
      // 仅清理超过 30 分钟未活跃的旧会话临时文件，避免多标签同时操作误删；退出/重启服务时会全量清空
      if (now - st.mtimeMs > 30 * 60 * 1000) {
        fs.rmSync(fp, { recursive: true, force: true });
      }
    }
  } catch {}
}

function listSavedImages() {
  if (!fs.existsSync(IMAGES_DIR)) return [];
  return fs.readdirSync(IMAGES_DIR)
    .filter((f) => f.endsWith('.json'))
    .map((f) => {
      try { return JSON.parse(fs.readFileSync(path.join(IMAGES_DIR, f), 'utf8')); }
      catch { return null; }
    })
    .filter(Boolean)
    .sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0));
}

let exportJob = { status: 'idle', phase: 'idle', percent: 0, frame: 0, totalFrames: 0, etaSec: 0, message: '', result: null, error: null, sessionId: '' };
let exportAbort = null;

function listExportedVideos(sid) {
  const dir = getSessionDir(sid);
  if (!fs.existsSync(dir)) return [];
  const safeSid = sanitizeSid(sid);
  return fs.readdirSync(dir)
    .filter((f) => /\.(mp4|mov|webm)$/i.test(f))
    .map((name) => {
      const st = fs.statSync(path.join(dir, name));
      return {
        name,
        bytes: st.size,
        mtime: st.mtimeMs,
        url: '/api/exports/' + encodeURIComponent(name) + '?sid=' + encodeURIComponent(safeSid),
      };
    })
    .sort((a, b) => b.mtime - a.mtime)
    .slice(0, 20);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 30 * 1024 * 1024) reject(new Error('Request body too large'));
    });
    req.on('end', () => {
      try { resolve(raw ? JSON.parse(raw) : {}); }
      catch (e) { reject(new Error('Invalid JSON')); }
    });
    req.on('error', reject);
  });
}

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function listCaptures() {
  const root = path.join(__dirname, 'captures');
  if (!fs.existsSync(root)) return [];
  return fs.readdirSync(root)
    .map((slug) => {
      const mp = path.join(root, slug, 'manifest.json');
      if (!fs.existsSync(mp)) return null;
      const m = JSON.parse(fs.readFileSync(mp, 'utf8'));
      return {
        slug,
        url: m.url,
        host: m.host,
        displayTitle: m.displayTitle || m.title || slug,
        faviconDataUrl: m.faviconDataUrl || '',
        capturedAt: m.capturedAt,
      };
    })
    .filter(Boolean)
    .sort((a, b) => String(b.capturedAt || '').localeCompare(String(a.capturedAt || '')));
}

let captureLock = false;

const server = http.createServer(async (req, res) => {
  const urlObj = new URL(req.url, `http://127.0.0.1:${PORT}`);
  const pathname = urlObj.pathname;

  try {
    if (req.method === 'GET' && pathname === '/api/health') {
      return sendJson(res, 200, { ok: true, busy: captureLock });
    }

    if (req.method === 'GET' && pathname === '/api/captures') {
      return sendJson(res, 200, listCaptures());
    }

    if (req.method === 'GET' && pathname === '/api/images') {
      return sendJson(res, 200, listSavedImages());
    }

    if (req.method === 'POST' && pathname === '/api/images') {
      const body = await readJsonBody(req);
      if (!body || !body.src) return sendJson(res, 400, { error: '缺少图片数据' });
      const id = String(body.id || ('img-' + Date.now().toString(36))).replace(/[^a-zA-Z0-9_-]/g, '');
      fs.mkdirSync(IMAGES_DIR, { recursive: true });
      const rec = {
        id,
        name: String(body.name || '本地图片').slice(0, 60),
        title: String(body.title || body.name || '本地图片').slice(0, 80),
        subtitle: String(body.subtitle || '').slice(0, 80),
        width: Number(body.width) || 1024,
        height: Number(body.height) || 768,
        accent: String(body.accent || '#28d2a0').slice(0, 20),
        isDark: body.isDark !== false,
        fitMode: body.fitMode === 'cover' ? 'cover' : 'smart',
        sharpness: ['off', 'hd', 'ultra'].includes(body.sharpness) ? body.sharpness : 'hd',
        src: String(body.src),
        savedAt: Date.now(),
      };
      fs.writeFileSync(path.join(IMAGES_DIR, `${id}.json`), JSON.stringify(rec), 'utf8');
      return sendJson(res, 200, { ok: true, id });
    }

    if (req.method === 'DELETE' && pathname.startsWith('/api/images/')) {
      const id = decodeURIComponent(pathname.slice('/api/images/'.length)).replace(/[^a-zA-Z0-9_-]/g, '');
      const fp = path.join(IMAGES_DIR, `${id}.json`);
      if (fs.existsSync(fp)) fs.unlinkSync(fp);
      return sendJson(res, 200, { ok: true, deleted: id });
    }

    if (req.method === 'POST' && pathname.startsWith('/api/captures/') && pathname.endsWith('/highlight')) {
      const rawSlug = pathname.slice('/api/captures/'.length, -'/highlight'.length);
      const slug = decodeURIComponent(rawSlug).replace(/[^a-zA-Z0-9_-]/g, '');
      const dir = path.join(__dirname, 'captures', slug);
      const mp = path.join(dir, 'manifest.json');
      if (!fs.existsSync(mp)) {
        return sendJson(res, 404, { error: '未找到该采集记录' });
      }
      const body = await readJsonBody(req);
      const manifest = JSON.parse(fs.readFileSync(mp, 'utf8'));
      if (!body.highlight || body.highlight.enabled === false) {
        delete manifest.highlight;
      } else {
        const h = body.highlight;
        const x = Math.max(0, Math.min(0.94, Number(h.x) || 0));
        const y = Math.max(0, Math.min(0.94, Number(h.y) || 0));
        manifest.highlight = {
          enabled: true,
          showFrame: h.showFrame !== false,
          x: +x.toFixed(4),
          y: +y.toFixed(4),
          w: +Math.max(0.06, Math.min(1 - x, Number(h.w) || 0.5)).toFixed(4),
          h: +Math.max(0.04, Math.min(1 - y, Number(h.h) || 0.25)).toFixed(4),
          title: String(h.title ?? '').slice(0, 60),
          note: String(h.note ?? '').slice(0, 180),
        };
      }
      fs.writeFileSync(mp, JSON.stringify(manifest, null, 2), 'utf8');
      const payload = loadCapturePayload(dir);
      buildShowcase(payload);
      return sendJson(res, 200, { ok: true, highlight: manifest.highlight || null });
    }

    if (req.method === 'POST' && pathname.startsWith('/api/captures/') && pathname.endsWith('/rois')) {
      const rawSlug = pathname.slice('/api/captures/'.length, -'/rois'.length);
      const slug = decodeURIComponent(rawSlug).replace(/[^a-zA-Z0-9_-]/g, '');
      const dir = path.join(__dirname, 'captures', slug);
      const mp = path.join(dir, 'manifest.json');
      if (!fs.existsSync(mp)) {
        return sendJson(res, 404, { error: '未找到该采集记录' });
      }
      const body = await readJsonBody(req);
      if (!Array.isArray(body.rois)) {
        return sendJson(res, 400, { error: 'rois 必须为数组' });
      }
      const cleanRois = body.rois.slice(0, 10).map((r, i) => ({
        id: String(r.id || ('focus-' + (i + 1))),
        kind: ['focus', 'mask', 'blur'].includes(r.kind) ? r.kind : 'focus',
        label: String(r.label ?? '').slice(0, 60),
        enabled: r.enabled !== false,
        x: Math.max(0, Math.min(0.95, Number(r.x) || 0)),
        y: Math.max(0, Math.min(0.95, Number(r.y) || 0)),
        w: Math.max(0.03, Math.min(1, Number(r.w) || 0.2)),
        h: Math.max(0.03, Math.min(1, Number(r.h) || 0.12)),
      }));
      const manifest = JSON.parse(fs.readFileSync(mp, 'utf8'));
      manifest.rois = cleanRois;
      fs.writeFileSync(mp, JSON.stringify(manifest, null, 2), 'utf8');
      const payload = loadCapturePayload(dir);
      buildShowcase(payload);
      return sendJson(res, 200, { ok: true, rois: cleanRois });
    }

    if (req.method === 'DELETE' && pathname.startsWith('/api/captures/')) {
      if (captureLock) return sendJson(res, 429, { error: '正在执行采集任务，请稍候再删除' });
      const slug = decodeURIComponent(pathname.slice('/api/captures/'.length)).replace(/[^a-zA-Z0-9_-]/g, '');
      if (!slug) return sendJson(res, 400, { error: '无效的采集标识' });
      const capturesRoot = path.resolve(__dirname, 'captures');
      const dir = path.resolve(capturesRoot, slug);
      if (!dir.startsWith(capturesRoot + path.sep) || !fs.existsSync(dir)) {
        return sendJson(res, 404, { error: '未找到该采集记录' });
      }
      fs.rmSync(dir, { recursive: true, force: true });
      const outHtml = path.join(__dirname, 'output', `${slug}.html`);
      if (fs.existsSync(outHtml)) {
        try { fs.unlinkSync(outHtml); } catch {}
      }
      const remaining = listCaptures();
      let nextPayload = null;
      if (remaining.length > 0) {
        const nextDir = path.join(capturesRoot, remaining[0].slug);
        nextPayload = loadCapturePayload(nextDir);
        buildShowcase(nextPayload);
      }
      console.log(`[server] 已删除采集记录: ${slug} (剩余 ${remaining.length} 条)`);
      return sendJson(res, 200, { ok: true, deleted: slug, captures: remaining, nextPayload });
    }

    if (req.method === 'GET' && pathname.startsWith('/api/captures/')) {
      const slug = decodeURIComponent(pathname.slice('/api/captures/'.length)).replace(/[^a-zA-Z0-9_-]/g, '');
      const dir = path.join(__dirname, 'captures', slug);
      if (!fs.existsSync(path.join(dir, 'manifest.json'))) {
        return sendJson(res, 404, { error: '未找到该采集记录' });
      }
      const payload = loadCapturePayload(dir);
      return sendJson(res, 200, payload);
    }

    if (req.method === 'POST' && pathname === '/api/capture') {
      if (captureLock) return sendJson(res, 429, { error: '已有采集任务正在执行，请稍候...' });
      const body = await readJsonBody(req);
      const targetUrl = String(body.url || '').trim();
      const theme = ['auto', 'dark', 'light'].includes(body.theme) ? body.theme : 'auto';
      if (!targetUrl) return sendJson(res, 400, { error: '请提供有效的网页链接' });

      captureLock = true;
      try {
        console.log(`\n[server] 收到在线采集请求: ${targetUrl} (theme=${theme})`);
        const { payload } = await captureWebpage(targetUrl, { theme });
        buildShowcase(payload);
        return sendJson(res, 200, { ok: true, payload });
      } finally {
        captureLock = false;
      }
    }

    if (req.method === 'GET' && pathname === '/api/export/status') {
      const sid = sanitizeSid(urlObj.searchParams.get('sid'));
      sweepOtherSessions(sid);
      const visibleJob = (exportJob.status === 'running' || !exportJob.sessionId || exportJob.sessionId === sid)
        ? exportJob
        : { status: 'idle', phase: 'idle', percent: 0, frame: 0, totalFrames: 0, etaSec: 0, message: '', result: null, error: null, sessionId: sid };
      return sendJson(res, 200, { job: visibleJob, videos: listExportedVideos(sid) });
    }

    if (req.method === 'POST' && pathname === '/api/exports/clear') {
      const body = await readJsonBody(req).catch(() => ({}));
      const sid = sanitizeSid(body.sessionId || urlObj.searchParams.get('sid'));
      const dir = getSessionDir(sid);
      try {
        if (fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
      } catch {}
      if (exportJob.status !== 'running' && (!exportJob.sessionId || exportJob.sessionId === sid)) {
        exportJob = { status: 'idle', phase: 'idle', percent: 0, frame: 0, totalFrames: 0, etaSec: 0, message: '', result: null, error: null, sessionId: sid };
      }
      return sendJson(res, 200, { ok: true, videos: [] });
    }

    if (req.method === 'POST' && pathname === '/api/export/cancel') {
      if (exportAbort) {
        exportAbort.abort();
        exportJob = { ...exportJob, status: 'cancelled', phase: 'cancelled', message: '正在取消渲染...' };
      }
      return sendJson(res, 200, { ok: true, job: exportJob });
    }

    if (req.method === 'POST' && pathname === '/api/export') {
      if (exportJob.status === 'running') {
        return sendJson(res, 429, { error: '已有视频正在渲染中，请稍候或先取消当前任务' });
      }
      const body = await readJsonBody(req);
      const sid = sanitizeSid(body.sessionId);
      const outDir = getSessionDir(sid);
      sweepOtherSessions(sid);
      const slug = String(body.slug || '').replace(/[^a-zA-Z0-9_-]/g, '');
      const effect = String(body.effect || '21');
      const resPreset = String(body.res || '1080p');
      const format = String(body.format || 'mp4');
      const fps = Number(body.fps || 60);
      const stageMode = String(body.stageMode || 'auto');

      // 为选定站点准备精确的渲染输入 HTML（支持多站点切换后精准渲染）
      let htmlPath = path.join(__dirname, 'index.html');
      if (slug) {
        const capDir = path.join(__dirname, 'captures', slug);
        if (fs.existsSync(path.join(capDir, 'manifest.json'))) {
          const payload = loadCapturePayload(capDir);
          const tmpHtml = path.join(__dirname, 'output', `${slug}.html`);
          buildShowcase(payload, { outPath: tmpHtml });
          htmlPath = tmpHtml;
        }
      }

      exportAbort = new AbortController();
      exportJob = {
        status: 'running',
        phase: 'launching',
        percent: 1,
        frame: 0,
        totalFrames: 0,
        etaSec: 0,
        message: '正在启动 60fps 渲染引擎...',
        result: null,
        error: null,
        sessionId: sid,
      };

      console.log(`\n[export] 开始后台渲染: workspace=${body.workspace || 'auto'} effect=${effect} res=${resPreset} format=${format} fps=${fps} sid=${sid}`);
      renderEffectVideo({
        workspace: body.workspace,
        imageMedia: body.imageMedia,
        oaMedia: body.oaMedia,
        effect,
        res: resPreset,
        format,
        fps,
        stageMode,
        htmlPath,
        outDir,
        highlight: body.highlight,
        rois: body.rois,
        textOverrides: body.textOverrides,
        signal: exportAbort.signal,
        onProgress: (p) => {
          exportJob = { ...exportJob, status: 'running', sessionId: sid, ...p };
        },
      }).then((result) => {
        exportJob = {
          status: 'done',
          phase: 'done',
          percent: 100,
          frame: exportJob.totalFrames,
          totalFrames: exportJob.totalFrames,
          etaSec: 0,
          message: '视频渲染完成！',
          result: { ...result, mtime: Date.now(), url: '/api/exports/' + encodeURIComponent(result.fileName) + '?sid=' + encodeURIComponent(sid) },
          error: null,
          sessionId: sid,
        };
        exportAbort = null;
        console.log(`[export] 渲染完成: ${result.fileName} (${(result.bytes / 1024 / 1024).toFixed(2)} MB)`);
      }).catch((err) => {
        const aborted = exportAbort?.signal?.aborted;
        exportJob = {
          status: aborted ? 'cancelled' : 'error',
          phase: aborted ? 'cancelled' : 'error',
          percent: 0,
          frame: 0,
          totalFrames: 0,
          etaSec: 0,
          message: aborted ? '已取消渲染' : ('渲染失败: ' + (err.message || err)),
          result: null,
          error: err.message || String(err),
        };
        exportAbort = null;
        console.error('[export] 渲染终止:', err.message);
      });

      return sendJson(res, 202, { ok: true, job: exportJob });
    }

    if (req.method === 'GET' && pathname.startsWith('/api/exports/')) {
      const sid = sanitizeSid(urlObj.searchParams.get('sid'));
      const dir = getSessionDir(sid);
      const fileName = path.basename(decodeURIComponent(pathname.slice('/api/exports/'.length)));
      const fullPath = path.resolve(dir, fileName);
      if (!fullPath.startsWith(dir + path.sep) || !fs.existsSync(fullPath)) {
        return sendJson(res, 404, { error: '找不到该导出视频文件（可能已随会话结束自动清理）' });
      }
      const stat = fs.statSync(fullPath);
      const mime = fileName.endsWith('.mov') ? 'video/quicktime' : (fileName.endsWith('.webm') ? 'video/webm' : 'video/mp4');
      res.writeHead(200, {
        'Content-Type': mime,
        'Content-Length': stat.size,
        'Content-Disposition': `attachment; filename="${encodeURIComponent(fileName)}"`,
        'Cache-Control': 'no-store',
      });
      return fs.createReadStream(fullPath).pipe(res);
    }

    if (req.method === 'DELETE' && pathname.startsWith('/api/exports/')) {
      const sid = sanitizeSid(urlObj.searchParams.get('sid'));
      const dir = getSessionDir(sid);
      const fileName = path.basename(decodeURIComponent(pathname.slice('/api/exports/'.length)));
      const fullPath = path.resolve(dir, fileName);
      if (fullPath.startsWith(dir + path.sep) && fs.existsSync(fullPath)) {
        fs.unlinkSync(fullPath);
      }
      return sendJson(res, 200, { ok: true, videos: listExportedVideos(sid) });
    }

    if (req.method === 'GET' && (pathname === '/' || pathname === '/index.html')) {
      const indexPath = path.join(__dirname, 'index.html');
      if (!fs.existsSync(indexPath)) {
        const latest = findLatestCaptureDir();
        if (latest) buildShowcase(loadCapturePayload(latest));
      }
      if (!fs.existsSync(indexPath)) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        return res.end('index.html 尚未构建，请先运行 node capture.mjs <URL> --build');
      }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      return fs.createReadStream(indexPath).pipe(res);
    }

    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not Found');
  } catch (err) {
    console.error('[server] Error:', err);
    sendJson(res, 500, { error: err.message || '服务器内部错误' });
  }
});

function startServer(tryPort, attempt = 0) {
  PORT = tryPort;
  server.once('error', (err) => {
    if (err.code === 'EADDRINUSE' && attempt < 5) {
      // 检查是否已有 Halo Stage 实例正在该端口运行
      http.get(`http://127.0.0.1:${tryPort}/api/health`, (r) => {
        if (r.statusCode === 200) {
          const url = `http://127.0.0.1:${tryPort}`;
          console.log(`\n✓ 检测到 Halo Stage 工作台已在 ${url} 运行，无需重复启动！`);
          if (SHOULD_OPEN) openBrowser(url);
          process.exit(0);
        } else {
          startServer(tryPort + 1, attempt + 1);
        }
      }).on('error', () => startServer(tryPort + 1, attempt + 1));
      return;
    }
    console.error('[server] 启动失败:', err.message);
    process.exit(1);
  });

  server.listen(tryPort, '127.0.0.1', () => {
    // 每次启动本地服务时清空上一次工作台遗留的临时渲染视频，保持无痕
    cleanupAllSessionVideos();
    let shuttingDown = false;
    const onShutdown = () => {
      if (shuttingDown) return;
      shuttingDown = true;
      cleanupAllSessionVideos();
      process.exit(0);
    };
    process.on('SIGINT', onShutdown);
    process.on('SIGTERM', onShutdown);
    process.on('SIGBREAK', onShutdown);
    process.on('exit', cleanupAllSessionVideos);

    const url = `http://127.0.0.1:${tryPort}`;
    const nodeMajor = parseInt(String(process.versions.node || '0').split('.')[0], 10);
    console.log(`\n✦ Halo Stage 动效工作台已启动: ${url}`);
    console.log(`  内置三大精选分类：🌐 21 式网页展示 · 🖼 20 式 2×超清图片动效 · 💬 13 式公众号回复模板（总计 54 式 · 8 套视觉背景主题）`);
    console.log(`  支持 8 路并发 4K / 1080P MP4 & 带 Alpha 透明底 MOV 视频渲染导出（本次会话无痕存储，退出自动清理）！`);
    if (nodeMajor < 22) {
      console.log(`  ⚠️ 当前 Node.js 版本为 v${process.versions.node}，网页实时采集与视频渲染建议升级至 Node.js 22+`);
    }
    console.log(`  ⚠️ 请保持此终端窗口不要关闭（关闭窗口会停止本地服务，按 Ctrl+C 可退出）\n`);
    if (SHOULD_OPEN) openBrowser(url);
  });
}

startServer(BASE_PORT);
