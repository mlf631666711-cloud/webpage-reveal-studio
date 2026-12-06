#!/usr/bin/env node
/**
 * export-video.mjs — 逐帧渲染任意一种网页展开动效为高清 MP4 视频（Chrome CDP + ffmpeg）
 *
 * 用法：
 *   node export-video.mjs --effect=1 [--fps=30] [--width=1440] [--height=900] [--out=output/effect-01.mp4]
 */

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import net from 'node:net';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { findChrome } from './capture.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

async function exportVideo() {
  const args = process.argv.slice(2);
  const getArg = (name, def) => {
    const hit = args.find((a) => a.startsWith(`--${name}=`));
    return hit ? hit.split('=')[1] : def;
  };

  const effectArg = getArg('effect', '1');
  const fps = Math.max(15, Math.min(60, Number(getArg('fps', '30'))));
  const width = Number(getArg('width', '1920'));
  const height = Number(getArg('height', '1200'));
  const htmlPath = path.resolve(getArg('html', path.join(__dirname, 'index.html')));

  if (!fs.existsSync(htmlPath)) {
    throw new Error('找不到展示页 HTML：' + htmlPath);
  }

  const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'web-anim-vid-'));
  const chromePath = findChrome();
  const port = await getFreePort();
  const proc = spawn(chromePath, [
    '--headless=new',
    `--remote-debugging-port=${port}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--hide-scrollbars',
    `--window-size=${width},${height}`,
    `--user-data-dir=${profileDir}`,
    'about:blank',
  ], { stdio: 'ignore' });

  let ws = null;
  let ff = null;

  try {
    let target = null;
    for (let i = 0; i < 60; i++) {
      await sleep(200);
      try {
        const list = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
        target = list.find((t) => t.type === 'page');
        if (target?.webSocketDebuggerUrl) break;
      } catch {}
    }
    if (!target) throw new Error('Chrome CDP 启动失败');

    ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let cid = 0;
    const pending = new Map();
    ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.id && pending.has(m.id)) {
        const { res, rej } = pending.get(m.id);
        pending.delete(m.id);
        if (m.error) rej(new Error(m.error.message)); else res(m.result);
      }
    };
    const send = (method, params = {}) => new Promise((res, rej) => {
      const id = ++cid;
      pending.set(id, { res, rej });
      ws.send(JSON.stringify({ id, method, params }));
    });

    await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    await send('Page.navigate', { url: pathToFileURL(htmlPath).href });
    await sleep(1400);

    const effIdx = /^\d+$/.test(effectArg) ? Math.max(0, Number(effectArg) - 1) : effectArg;
    const infoRes = await send('Runtime.evaluate', {
      returnByValue: true,
      expression: `(() => {
        window.__STUDIO_API.setCinema(true);
        document.querySelector('.transport').style.display = 'none';
        document.querySelector('.cinema-exit').style.display = 'none';
        document.querySelector('.stage-box').style.height = '100vh';
        window.__STUDIO_API.selectEffect(${JSON.stringify(effIdx)});
        const list = window.__STUDIO_API.getEffects();
        const cur = typeof ${JSON.stringify(effIdx)} === 'number'
          ? list[${typeof effIdx === 'number' ? effIdx : 0}]
          : (list.find(e => e.id === ${JSON.stringify(effIdx)}) || list[0]);
        return JSON.stringify(cur);
      })()`,
    });
    const ef = JSON.parse(infoRes.result.value);
    const totalFrames = Math.ceil(ef.dur * fps);

    const outDir = path.join(__dirname, 'output');
    fs.mkdirSync(outDir, { recursive: true });
    const outMp4 = path.resolve(getArg('out', path.join(outDir, `effect-${ef.index}-${ef.id}.mp4`)));

    console.log(`[export] 渲染动效 ${ef.index} · ${ef.name} (${width}×${height} @ ${fps}fps, 共 ${totalFrames} 帧)...`);

    ff = spawn('ffmpeg', [
      '-y',
      '-f', 'image2pipe',
      '-vcodec', 'png',
      '-framerate', String(fps),
      '-i', '-',
      '-c:v', 'libx264',
      '-pix_fmt', 'yuv420p',
      '-crf', '15',
      '-preset', 'slow',
      '-movflags', '+faststart',
      outMp4,
    ], { stdio: ['pipe', 'ignore', 'pipe'] });

    let ffErr = '';
    ff.stderr.on('data', (d) => { ffErr += d.toString(); });

    for (let f = 0; f < totalFrames; f++) {
      const t = f / fps;
      await send('Runtime.evaluate', { expression: `window.__STUDIO_API.seek(${t.toFixed(4)})` });
      const shot = await send('Page.captureScreenshot', { format: 'png' });
      const buf = Buffer.from(shot.data, 'base64');
      if (!ff.stdin.write(buf)) {
        await new Promise((r) => ff.stdin.once('drain', r));
      }
      if ((f + 1) % 30 === 0 || f === totalFrames - 1) {
        process.stdout.write(`\r  进度: ${f + 1}/${totalFrames} (${Math.round(((f + 1) / totalFrames) * 100)}%)`);
      }
    }
    ff.stdin.end();
    const code = await new Promise((r) => ff.on('close', r));
    console.log('');
    if (code !== 0) throw new Error('ffmpeg 退出码 ' + code + '\n' + ffErr.slice(-400));
    console.log(`✓ 视频已导出: ${outMp4}`);
  } finally {
    try { ws?.close(); } catch {}
    try { proc.kill('SIGKILL'); } catch {}
    await sleep(250);
    try { fs.rmSync(profileDir, { recursive: true, force: true }); } catch {}
  }
}

exportVideo().catch((e) => {
  console.error('✗ 导出失败:', e.message);
  process.exit(1);
});
