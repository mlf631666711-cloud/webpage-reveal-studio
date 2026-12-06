#!/usr/bin/env node
/**
 * export-video.mjs — 确定性 60fps 视频渲染导出引擎（Chrome CDP + ffmpeg）
 *
 * 支持规格：
 *   - 分辨率：1080p (1920×1080) / 4k (3840×2160) / 16x10 (1920×1200) 或自定义 --width/--height
 *   - 格式：
 *       mp4        : H.264 高清通用视频 (yuv420p, CRF 15, +faststart)
 *       mov-alpha  : Apple ProRes 4444 MOV（带 16-bit Alpha 透明底，PR/AE/FCP/剪映通用母版）
 *       mov-qtrle  : QuickTime Animation MOV（无损 ARGB Alpha 透明底，渲染快体积轻）
 *       mov        : Apple ProRes 422 HQ MOV（高码率广播级不透明母版）
 *   - 帧率：30fps / 60fps
 *
 * CLI 用法：
 *   node export-video.mjs --effect=21 --res=4k --format=mov-alpha --fps=60
 *   node export-video.mjs --effect=willphan-wireframe-reveal --res=1080p --format=mp4 --fps=60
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

export const RES_PRESETS = {
  '1080p': { width: 1920, height: 1080, dpr: 1, label: '1080P Full HD (1920×1080)' },
  '4k':    { width: 1920, height: 1080, dpr: 2, label: '4K UHD (3840×2160)' },
  '16x10': { width: 1920, height: 1200, dpr: 1, label: '16:10 Retina (1920×1200)' },
  '4k16x10': { width: 1920, height: 1200, dpr: 2, label: '4K 16:10 (3840×2400)' },
};

export const FORMAT_PRESETS = {
  'mp4': {
    ext: '.mp4',
    alpha: false,
    label: 'MP4 (H.264 高清通用)',
    ffArgs: ['-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '15', '-preset', 'medium', '-movflags', '+faststart'],
  },
  'mov-alpha': {
    ext: '.mov',
    alpha: true,
    label: 'MOV (ProRes 4444 · 带 Alpha 透明底)',
    ffArgs: ['-c:v', 'prores_ks', '-profile:v', '4444', '-pix_fmt', 'yuva444p10le', '-alpha_bits', '16', '-vendor', 'apl0', '-movflags', '+faststart'],
  },
  'mov-qtrle': {
    ext: '.mov',
    alpha: true,
    label: 'MOV (Animation · 无损 Alpha 透明底)',
    ffArgs: ['-c:v', 'qtrle', '-pix_fmt', 'argb', '-movflags', '+faststart'],
  },
  'mov': {
    ext: '.mov',
    alpha: false,
    label: 'MOV (ProRes 422 HQ · 高码率母版)',
    ffArgs: ['-c:v', 'prores_ks', '-profile:v', '3', '-pix_fmt', 'yuv422p10le', '-vendor', 'apl0', '-movflags', '+faststart'],
  },
};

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

export async function renderEffectVideo(opts = {}) {
  const effectArg = String(opts.effect ?? '21');
  const fps = Math.max(15, Math.min(60, Number(opts.fps || 60)));
  const formatKey = FORMAT_PRESETS[opts.format] ? opts.format : 'mp4';
  const fmtPreset = FORMAT_PRESETS[formatKey];
  const transparent = opts.transparent != null ? !!opts.transparent : fmtPreset.alpha;
  const stageMode = ['auto', 'dark', 'light'].includes(opts.stageMode) ? opts.stageMode : 'auto';

  const resKey = String(opts.res || '1080p').toLowerCase();
  const resPreset = RES_PRESETS[resKey];
  let cssWidth = resPreset ? resPreset.width : Number(opts.width || 1920);
  let cssHeight = resPreset ? resPreset.height : Number(opts.height || 1080);
  let dpr = resPreset ? resPreset.dpr : Number(opts.dpr || 1);
  if (opts.width && opts.height && !resPreset) {
    const wNum = Number(opts.width), hNum = Number(opts.height);
    if (wNum >= 3000) {
      cssWidth = Math.round(wNum / 2);
      cssHeight = Math.round(hNum / 2);
      dpr = 2;
    } else {
      cssWidth = wNum;
      cssHeight = hNum;
      dpr = 1;
    }
  }
  const outWidth = cssWidth * dpr;
  const outHeight = cssHeight * dpr;

  const htmlPath = path.resolve(opts.htmlPath || path.join(__dirname, 'index.html'));
  if (!fs.existsSync(htmlPath)) {
    throw new Error('找不到展示页 HTML：' + htmlPath);
  }

  const onProgress = typeof opts.onProgress === 'function' ? opts.onProgress : () => {};
  const signal = opts.signal || null;
  const checkAbort = () => {
    if (signal && signal.aborted) throw new Error('渲染已被用户取消');
  };

  onProgress({ phase: 'launching', frame: 0, totalFrames: 0, percent: 0, message: '正在启动无头 Chrome 渲染管线...' });

  const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'web-anim-vid-'));
  const chromePath = findChrome();
  const port = await getFreePort();
  const proc = spawn(chromePath, [
    '--headless=new',
    `--remote-debugging-port=${port}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--hide-scrollbars',
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
    '--force-color-profile=srgb',
    `--window-size=${cssWidth},${cssHeight}`,
    `--user-data-dir=${profileDir}`,
    'about:blank',
  ], { stdio: 'ignore' });

  let ws = null;
  let ff = null;

  try {
    let target = null;
    for (let i = 0; i < 60; i++) {
      checkAbort();
      await sleep(180);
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
    await send('Runtime.enable');
    await send('Emulation.setDeviceMetricsOverride', {
      width: cssWidth,
      height: cssHeight,
      deviceScaleFactor: dpr,
      mobile: false,
    });
    if (transparent) {
      await send('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } });
    }

    onProgress({ phase: 'loading', frame: 0, totalFrames: 0, percent: 2, message: '正在加载高清素材与动效引擎...' });
    await send('Page.navigate', { url: pathToFileURL(htmlPath).href });
    await sleep(1200);
    checkAbort();

    const effIdx = /^\d+$/.test(effectArg) ? Math.max(0, Number(effectArg) - 1) : effectArg;
    const customHighlightJson = opts.highlight !== undefined ? JSON.stringify(opts.highlight) : 'undefined';
    const customRoisJson = opts.rois !== undefined ? JSON.stringify(opts.rois) : 'undefined';

    const infoRes = await send('Runtime.evaluate', {
      returnByValue: true,
      expression: `(() => {
        if (${customRoisJson} !== undefined && window.__STUDIO_API.setRois) {
          window.__STUDIO_API.setRois(${customRoisJson});
        }
        if (${customHighlightJson} !== undefined && window.__STUDIO_API.setHighlight) {
          window.__STUDIO_API.setHighlight(${customHighlightJson});
        }
        window.__STUDIO_API.setStageMode(${JSON.stringify(stageMode)});
        window.__STUDIO_API.setCinema(true);
        document.querySelector('.transport').style.display = 'none';
        document.querySelector('.cinema-exit').style.display = 'none';
        document.querySelector('.stage-box').style.height = '100vh';
        window.__STUDIO_API.selectEffect(${JSON.stringify(effIdx)});
        if (window.__STUDIO_API.setTransparent) {
          window.__STUDIO_API.setTransparent(${transparent ? 'true' : 'false'});
        }
        if (!${transparent ? 'true' : 'false'}) {
          // 不透明 16:9 渲染时让外围底色无缝匹配舞台主背景，消除生硬黑边
          const bgEl = document.querySelector('#hero-stage .wr-bg, #hero-stage .w22-bg');
          if (bgEl) {
            const bgVal = bgEl.style.background || getComputedStyle(bgEl).backgroundImage || getComputedStyle(bgEl).backgroundColor;
            if (bgVal && bgVal !== 'none') {
              document.querySelector('.main-board').style.background = bgVal;
              document.querySelector('.stage-wrap').style.background = 'transparent';
              document.querySelector('.stage-box').style.background = 'transparent';
            }
          }
        }
        const list = window.__STUDIO_API.getEffects();
        const cur = typeof ${JSON.stringify(effIdx)} === 'number'
          ? list[${typeof effIdx === 'number' ? effIdx : 0}]
          : (list.find(e => e.id === ${JSON.stringify(effIdx)}) || list[0]);
        return JSON.stringify(cur);
      })()`,
    });
    const ef = JSON.parse(infoRes.result.value);
    const fullFrames = Math.ceil(ef.dur * fps);
    const totalFrames = opts.maxFrames ? Math.min(fullFrames, Number(opts.maxFrames)) : fullFrames;

    const outDir = path.join(__dirname, 'output', 'videos');
    fs.mkdirSync(outDir, { recursive: true });
    const tagRes = outWidth >= 3800 ? '4K' : (outHeight === 1080 ? '1080P' : `${outWidth}x${outHeight}`);
    const tagFmt = transparent ? `${formatKey}` : formatKey;
    const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
    const defaultName = `effect-${ef.index}-${ef.id}-${tagRes}-${fps}fps-${tagFmt}-${stamp}${fmtPreset.ext}`;
    const outFile = path.resolve(opts.outPath || path.join(outDir, defaultName));
    fs.mkdirSync(path.dirname(outFile), { recursive: true });

    const ffCmdArgs = [
      '-y',
      '-f', 'image2pipe',
      '-vcodec', 'png',
      '-framerate', String(fps),
      '-i', '-',
      ...fmtPreset.ffArgs,
      outFile,
    ];

    ff = spawn('ffmpeg', ffCmdArgs, { stdio: ['pipe', 'ignore', 'pipe'] });
    let ffErr = '';
    ff.stderr.on('data', (d) => { ffErr += d.toString(); });

    const startMs = Date.now();
    for (let f = 0; f < totalFrames; f++) {
      checkAbort();
      const t = f / fps;
      await send('Runtime.evaluate', { expression: `window.__STUDIO_API.seek(${t.toFixed(4)})` });
      const shot = await send('Page.captureScreenshot', {
        format: 'png',
        ...(transparent ? { omitBackground: true } : {}),
      });
      const buf = Buffer.from(shot.data, 'base64');
      if (!ff.stdin.write(buf)) {
        await new Promise((r) => ff.stdin.once('drain', r));
      }
      if (f === 0 || (f + 1) % 6 === 0 || f === totalFrames - 1) {
        const done = f + 1;
        const elapsed = (Date.now() - startMs) / 1000;
        const rate = done / Math.max(0.05, elapsed);
        const etaSec = Math.max(0, Math.round((totalFrames - done) / Math.max(0.1, rate)));
        onProgress({
          phase: 'rendering',
          frame: done,
          totalFrames,
          percent: Math.min(98, Math.round((done / totalFrames) * 95) + 3),
          etaSec,
          message: `正在逐帧渲染 ${done} / ${totalFrames} (${outWidth}×${outHeight} · ${fps}fps)`,
        });
      }
    }

    onProgress({ phase: 'encoding', frame: totalFrames, totalFrames, percent: 99, etaSec: 1, message: '正在封装输出视频文件...' });
    ff.stdin.end();
    const code = await new Promise((r) => ff.on('close', r));
    if (code !== 0) throw new Error('ffmpeg 退出码 ' + code + '\n' + ffErr.slice(-500));

    const stat = fs.statSync(outFile);
    const result = {
      ok: true,
      filePath: outFile,
      fileName: path.basename(outFile),
      bytes: stat.size,
      width: outWidth,
      height: outHeight,
      fps,
      format: formatKey,
      transparent,
      effect: ef,
      durationSec: +((Date.now() - startMs) / 1000).toFixed(1),
    };
    onProgress({ phase: 'done', frame: totalFrames, totalFrames, percent: 100, etaSec: 0, message: '渲染完成！', result });
    return result;
  } catch (err) {
    try { ff?.kill('SIGKILL'); } catch {}
    throw err;
  } finally {
    try { ws?.close(); } catch {}
    try { proc.kill('SIGKILL'); } catch {}
    await sleep(250);
    try { fs.rmSync(profileDir, { recursive: true, force: true }); } catch {}
  }
}

/* CLI 直接执行入口 */
const isMain = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isMain) {
  const args = process.argv.slice(2);
  const getArg = (name, def) => {
    const hit = args.find((a) => a.startsWith(`--${name}=`));
    return hit ? hit.split('=').slice(1).join('=') : def;
  };
  const hasFlag = (name) => args.includes(`--${name}`);

  const effect = getArg('effect', '21');
  const res = getArg('res', '1080p');
  const format = getArg('format', 'mp4');
  const fps = Number(getArg('fps', '60'));
  const width = getArg('width', undefined);
  const height = getArg('height', undefined);
  const outPath = getArg('out', undefined);
  const htmlPath = getArg('html', undefined);
  const stageMode = getArg('stage-mode', 'auto');
  const maxFrames = getArg('max-frames', undefined);
  const transparent = hasFlag('transparent') ? true : undefined;

  console.log(`[export] 启动渲染: effect=${effect}, res=${res}, format=${format}, fps=${fps}`);
  renderEffectVideo({
    effect, res, format, fps, width, height, outPath, htmlPath, stageMode, maxFrames, transparent,
    onProgress: (p) => {
      if (p.phase === 'rendering') {
        process.stdout.write(`\r  ${p.message} · 预计剩余 ${p.etaSec}s   `);
      } else if (p.phase === 'done') {
        process.stdout.write('\n');
      }
    },
  })
    .then((r) => {
      console.log(`✓ 视频已导出: ${r.filePath} (${(r.bytes / 1024 / 1024).toFixed(2)} MB, 耗时 ${r.durationSec}s)`);
    })
    .catch((e) => {
      console.error('\n✗ 导出失败:', e.message);
      process.exit(1);
    });
}
