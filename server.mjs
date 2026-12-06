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
import { fileURLToPath } from 'node:url';
import { captureWebpage, loadCapturePayload } from './capture.mjs';
import { buildShowcase, findLatestCaptureDir } from './build.mjs';
import { renderEffectVideo } from './export-video.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT || 4188);
const VIDEOS_DIR = path.join(__dirname, 'output', 'videos');

let exportJob = { status: 'idle', phase: 'idle', percent: 0, frame: 0, totalFrames: 0, etaSec: 0, message: '', result: null, error: null };
let exportAbort = null;

function listExportedVideos() {
  if (!fs.existsSync(VIDEOS_DIR)) return [];
  return fs.readdirSync(VIDEOS_DIR)
    .filter((f) => /\.(mp4|mov|webm)$/i.test(f))
    .map((name) => {
      const st = fs.statSync(path.join(VIDEOS_DIR, name));
      return { name, bytes: st.size, mtime: st.mtimeMs, url: '/api/exports/' + encodeURIComponent(name) };
    })
    .sort((a, b) => b.mtime - a.mtime)
    .slice(0, 20);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 1024 * 1024) reject(new Error('Request body too large'));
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
      const cleanRois = body.rois.slice(0, 6).map((r, i) => ({
        id: String(r.id || ('focus-' + (i + 1))),
        label: String(r.label ?? '').slice(0, 60),
        enabled: r.enabled !== false,
        x: Math.max(0, Math.min(0.95, Number(r.x) || 0)),
        y: Math.max(0, Math.min(0.95, Number(r.y) || 0)),
        w: Math.max(0.04, Math.min(1, Number(r.w) || 0.2)),
        h: Math.max(0.04, Math.min(1, Number(r.h) || 0.12)),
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
      return sendJson(res, 200, { job: exportJob, videos: listExportedVideos() });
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
      };

      console.log(`\n[export] 开始后台渲染: effect=${effect} res=${resPreset} format=${format} fps=${fps}`);
      renderEffectVideo({
        effect,
        res: resPreset,
        format,
        fps,
        stageMode,
        htmlPath,
        highlight: body.highlight,
        rois: body.rois,
        signal: exportAbort.signal,
        onProgress: (p) => {
          exportJob = { ...exportJob, status: 'running', ...p };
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
          result: { ...result, url: '/api/exports/' + encodeURIComponent(result.fileName) },
          error: null,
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
      const fileName = path.basename(decodeURIComponent(pathname.slice('/api/exports/'.length)));
      const fullPath = path.resolve(VIDEOS_DIR, fileName);
      if (!fullPath.startsWith(path.resolve(VIDEOS_DIR) + path.sep) || !fs.existsSync(fullPath)) {
        return sendJson(res, 404, { error: '找不到该导出视频文件' });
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
      const fileName = path.basename(decodeURIComponent(pathname.slice('/api/exports/'.length)));
      const fullPath = path.resolve(VIDEOS_DIR, fileName);
      if (fullPath.startsWith(path.resolve(VIDEOS_DIR) + path.sep) && fs.existsSync(fullPath)) {
        fs.unlinkSync(fullPath);
      }
      return sendJson(res, 200, { ok: true, videos: listExportedVideos() });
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

server.listen(PORT, '127.0.0.1', () => {
  console.log(`\n✦ Halo Stage 网页展示动画工作台已启动: http://127.0.0.1:${PORT}`);
  console.log(`  支持 25 式高清动效 · 全页高光自定义 · 4K/1080P MP4 & 带 Alpha 透明底 MOV 视频渲染导出！\n`);
});
