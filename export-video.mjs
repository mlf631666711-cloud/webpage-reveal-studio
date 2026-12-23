#!/usr/bin/env node
/**
 * export-video.mjs — 极速多进程并发 60fps 视频渲染导出引擎（Chrome CDP 集群 + ffmpeg 流水线）
 *
 * 极速架构：
 *   1. ?render=1 极简渲染模式：剥离工作台画廊/侧栏/光球等一切后台 DOM，单帧零额外重排。
 *   2. 自适应多 Chrome 进程 × 双标签流水线（1080P 默认 4 进程 × 2 标签 = 8 路并发，4K/透明底 3×2 = 6 路）：
 *      所有 40 式动效均为纯函数 tick(root, t)，多路并发抓取帧并通过有序环形缓冲零落盘直喂 ffmpeg。
 *   3. 分格式极速抓帧：
 *      - 不透明 MP4/MOV：Chrome GPU 硬件直出 JPEG q95 (mjpeg 管道) + libx264 veryfast (295fps+ 编码完全重叠)
 *      - 透明底 Alpha MOV：Chrome PNG optimizeForSpeed=true + omitBackground=true 无损 16-bit/ARGB 透明通道
 *
 * 支持规格：
 *   - 分辨率：1080p (1920×1080) / 4k (3840×2160) / 16x10 (1920×1200) 或自定义 --width/--height
 *   - 格式：
 *       mp4        : H.264 高清通用视频 (yuv420p, CRF 16, preset veryfast, +faststart)
 *       mov-alpha  : Apple ProRes 4444 MOV（带 16-bit Alpha 透明底，PR/AE/FCP/剪映通用母版）
 *       mov-qtrle  : QuickTime Animation MOV（无损 ARGB Alpha 透明底，渲染快体积轻）
 *       mov        : Apple ProRes 422 HQ MOV（高码率广播级不透明母版）
 *   - 帧率：30fps / 60fps
 *
 * CLI 用法：
 *   node export-video.mjs --effect=img-3d-levitate --res=1080p --format=mp4 --fps=60
 *   node export-video.mjs --effect=willphan-wireframe-reveal --res=4k --format=mov-alpha --fps=60
 *   node export-video.mjs --effect=img-holo-scan --res=1080p --fps=60 --duration=10 --procs=4 --tabs=2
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
  '1080p':    { width: 1920, height: 1080, dpr: 1, label: '1080P Full HD (1920×1080)' },
  '4k':       { width: 1920, height: 1080, dpr: 2, label: '4K UHD (3840×2160)' },
  '16x10':    { width: 1920, height: 1200, dpr: 1, label: '16:10 Retina (1920×1200)' },
  '4k16x10':  { width: 1920, height: 1200, dpr: 2, label: '4K 16:10 (3840×2400)' },
};

export const FORMAT_PRESETS = {
  'mp4': {
    ext: '.mp4',
    alpha: false,
    label: 'MP4 (H.264 超清母版)',
    ffArgs: ['-vf', 'scale=out_color_matrix=bt709:out_range=limited,format=yuv420p', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-color_range', 'tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-crf', '13', '-preset', 'veryfast', '-movflags', '+faststart'],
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

async function launchChromeInstance(chromePath, cssWidth, cssHeight, checkAbort) {
  const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'web-anim-vid-'));
  const port = await getFreePort();
  const proc = spawn(chromePath, [
    '--headless=new',
    `--remote-debugging-port=${port}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--hide-scrollbars',
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
    '--disable-extensions',
    '--disable-component-update',
    '--disable-sync',
    '--metrics-recording-only',
    '--force-color-profile=srgb',
    `--window-size=${cssWidth},${cssHeight}`,
    `--user-data-dir=${profileDir}`,
    'about:blank',
  ], { stdio: 'ignore' });

  let initWs = null;
  for (let i = 0; i < 80; i++) {
    checkAbort();
    await sleep(75);
    try {
      const list = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
      const target = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
      if (target) {
        initWs = target.webSocketDebuggerUrl;
        break;
      }
    } catch {}
  }
  if (!initWs) {
    try { proc.kill('SIGKILL'); } catch {}
    try { fs.rmSync(profileDir, { recursive: true, force: true }); } catch {}
    throw new Error('Chrome CDP 渲染节点启动超时');
  }

  return {
    port,
    profileDir,
    proc,
    initWs,
    close: async () => {
      try { proc.kill('SIGKILL'); } catch {}
      await sleep(120);
      try { fs.rmSync(profileDir, { recursive: true, force: true }); } catch {}
    },
  };
}

async function openRenderTab(chromeInst, existingWsUrl, cfg) {
  let wsUrl = existingWsUrl;
  if (!wsUrl) {
    const t = await (await fetch(`http://127.0.0.1:${chromeInst.port}/json/new?about:blank`, { method: 'PUT' })).json();
    wsUrl = t.webSocketDebuggerUrl;
  }

  const ws = new WebSocket(wsUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });

  let cid = 0;
  const pending = new Map();
  let loadResolver = null;

  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.method === 'Page.loadEventFired' && loadResolver) {
      const fn = loadResolver;
      loadResolver = null;
      fn();
    }
    if (m.id && pending.has(m.id)) {
      const { res, rej } = pending.get(m.id);
      pending.delete(m.id);
      if (m.error) rej(new Error(m.error.message)); else res(m.result);
    }
  };
  ws.onclose = () => {
    for (const { rej } of pending.values()) rej(new Error('CDP 连接关闭'));
    pending.clear();
  };

  const send = (method, params = {}) => new Promise((res, rej) => {
    const id = ++cid;
    pending.set(id, { res, rej });
    ws.send(JSON.stringify({ id, method, params }));
  });

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', {
    width: cfg.cssWidth,
    height: cfg.cssHeight,
    deviceScaleFactor: cfg.dpr,
    mobile: false,
  });
  if (cfg.transparent) {
    await send('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } });
  }

  const loaded = new Promise((res) => {
    loadResolver = res;
    setTimeout(() => { if (loadResolver) { loadResolver = null; res(); } }, 6000);
  });
  await send('Page.navigate', { url: cfg.renderUrl });
  await loaded;

  const infoRes = await send('Runtime.evaluate', {
    awaitPromise: true,
    returnByValue: true,
    expression: `(async () => {
      const api = window.__STUDIO_API;
      if (${JSON.stringify(cfg.wsHint)} && api.setWorkspace) {
        api.setWorkspace(${JSON.stringify(cfg.wsHint)});
      }
      if (${cfg.customImageJson} !== undefined && api.setImageMedia) {
        api.setImageMedia(${cfg.customImageJson});
      }
      if (${cfg.customOAJson} !== undefined && api.setOAMedia) {
        api.setOAMedia(${cfg.customOAJson});
      }
      if (api.prepareImageLayers) {
        await api.prepareImageLayers();
      }
      if (${cfg.customRoisJson} !== undefined && api.setRois) {
        api.setRois(${cfg.customRoisJson});
      }
      if (${cfg.customHighlightJson} !== undefined && api.setHighlight) {
        api.setHighlight(${cfg.customHighlightJson});
      }
      api.setStageMode(${JSON.stringify(cfg.stageMode)});
      api.setCinema(true);
      if (${cfg.customTextOverridesJson} && api.setTextOverrides) {
        const listAll = api.getAllEffects ? api.getAllEffects() : null;
        const targetId = typeof ${JSON.stringify(cfg.effIdx)} === 'string'
          ? ${JSON.stringify(cfg.effIdx)}
          : (api.getEffects()[${typeof cfg.effIdx === 'number' ? cfg.effIdx : 0}]?.id || '');
        if (targetId) api.setTextOverrides(targetId, ${cfg.customTextOverridesJson});
      }
      api.selectEffect(${JSON.stringify(cfg.effIdx)});
      if (api.setTransparent) {
        api.setTransparent(${cfg.transparent ? 'true' : 'false'});
      }
      if (!${cfg.transparent ? 'true' : 'false'}) {
        const bgEl = document.querySelector('#hero-stage .wr-bg, #hero-stage .w22-bg, #hero-stage .im-bg, #hero-stage .oa-bg');
        if (bgEl) {
          const bgVal = bgEl.style.background || getComputedStyle(bgEl).backgroundImage || getComputedStyle(bgEl).backgroundColor;
          if (bgVal && bgVal !== 'none') {
            document.querySelector('.main-board').style.background = bgVal;
            document.querySelector('.stage-wrap').style.background = 'transparent';
            document.querySelector('.stage-box').style.background = 'transparent';
          }
        }
      }
      const list = api.getEffects();
      const cur = typeof ${JSON.stringify(cfg.effIdx)} === 'number'
        ? list[${typeof cfg.effIdx === 'number' ? cfg.effIdx : 0}]
        : (list.find(e => e.id === ${JSON.stringify(cfg.effIdx)} || ('img-' + e.index) === ${JSON.stringify(cfg.effIdx)} || ('oa-' + e.index) === ${JSON.stringify(cfg.effIdx)}) || list[0]);
      return JSON.stringify(cur);
    })()`,
  });
  if (infoRes.exceptionDetails) {
    throw new Error('页面初始化脚本异常: ' + (infoRes.exceptionDetails.exception?.description || infoRes.exceptionDetails.text));
  }

  const ef = JSON.parse(infoRes.result.value);
  return { ws, send, ef };
}

export async function renderEffectVideo(opts = {}) {
  const totalStartMs = Date.now();
  const effectArg = String(opts.effect ?? '21');
  const fps = Math.max(15, Math.min(60, Number(opts.fps || 60)));
  const formatKey = FORMAT_PRESETS[opts.format] ? opts.format : 'mp4';
  const fmtPreset = FORMAT_PRESETS[formatKey];
  const transparent = opts.transparent != null ? !!opts.transparent : fmtPreset.alpha;
  const validStageModes = ['auto', 'cream', 'studio', 'sunset', 'mint', 'aurora', 'bauhaus', 'graphite', 'dark', 'light'];
  const stageMode = validStageModes.includes(opts.stageMode) ? opts.stageMode : 'auto';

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
  // 透明底或显式 --lossless 使用无损 PNG 抓帧；不透明 MP4 默认采用 JPEG q99 + CRF 13 超清高码率（兼具锐利文字边缘与 10 秒视频 <16 秒极速导出）
  const losslessCapture = opts.losslessCapture != null ? !!opts.losslessCapture : transparent;

  const htmlPath = path.resolve(opts.htmlPath || path.join(__dirname, 'index.html'));
  if (!fs.existsSync(htmlPath)) {
    throw new Error('找不到展示页 HTML：' + htmlPath);
  }

  const onProgress = typeof opts.onProgress === 'function' ? opts.onProgress : () => {};
  const signal = opts.signal || null;
  const checkAbort = () => {
    if (signal && signal.aborted) throw new Error('渲染已被用户取消');
  };

  // 按 CPU 核数、分辨率与透明通道自动选择最佳并行集群规模
  const cpuCount = Math.max(2, os.cpus().length || 8);
  const isHeavy = outWidth >= 3000 || transparent;
  const defaultProcs = isHeavy
    ? Math.min(3, Math.max(2, Math.floor(cpuCount / 5)))
    : Math.min(4, Math.max(2, Math.floor(cpuCount / 4)));
  const numProcs = Math.max(1, Math.min(6, Number(opts.procs || defaultProcs)));
  const tabsPerProc = Math.max(1, Math.min(3, Number(opts.tabs || 2)));
  const totalWorkers = numProcs * tabsPerProc;

  onProgress({
    phase: 'launching',
    frame: 0,
    totalFrames: 0,
    percent: 1,
    message: `正在启动 ${numProcs} 节点 × ${tabsPerProc} 路（共 ${totalWorkers} 并发）极速渲染集群...`,
  });

  const chromePath = findChrome();
  const effIdx = /^\d+$/.test(effectArg) ? Math.max(0, Number(effectArg) - 1) : effectArg;
  const wsHint = opts.workspace || (typeof effIdx === 'string' ? (effIdx.startsWith('oa-') ? 'oa' : (effIdx.startsWith('img-') ? 'image' : '')) : '');
  const renderUrl = pathToFileURL(htmlPath).href + '?render=1';
  const tabCfg = {
    cssWidth,
    cssHeight,
    dpr,
    transparent,
    stageMode,
    effIdx,
    wsHint,
    renderUrl,
    customHighlightJson: opts.highlight !== undefined ? JSON.stringify(opts.highlight) : 'undefined',
    customRoisJson: opts.rois !== undefined ? JSON.stringify(opts.rois) : 'undefined',
    customImageJson: opts.imageMedia ? JSON.stringify(opts.imageMedia) : 'undefined',
    customOAJson: opts.oaMedia ? JSON.stringify(opts.oaMedia) : 'undefined',
    customTextOverridesJson: opts.textOverrides ? JSON.stringify(opts.textOverrides) : 'null',
  };

  const chromes = [];
  const workers = [];
  let ff = null;

  try {
    const launched = await Promise.all(
      Array.from({ length: numProcs }, () => launchChromeInstance(chromePath, cssWidth, cssHeight, checkAbort))
    );
    chromes.push(...launched);
    checkAbort();

    onProgress({
      phase: 'loading',
      frame: 0,
      totalFrames: 0,
      percent: 4,
      message: `正在并行加载 ${totalWorkers} 路极简舞台（?render=1）...`,
    });

    await Promise.all(
      chromes.map(async (inst) => {
        const tabs = await Promise.all(
          Array.from({ length: tabsPerProc }, (_, i) =>
            openRenderTab(inst, i === 0 ? inst.initWs : null, tabCfg)
          )
        );
        workers.push(...tabs);
      })
    );
    checkAbort();

    const ef = workers[0].ef;
    const targetDur = opts.duration ? Math.max(0.5, Number(opts.duration)) : ef.dur;
    const fullFrames = Math.ceil(targetDur * fps);
    const totalFrames = opts.maxFrames ? Math.min(fullFrames, Number(opts.maxFrames)) : fullFrames;

    const outDir = opts.outDir ? path.resolve(opts.outDir) : path.join(__dirname, 'output', 'videos');
    fs.mkdirSync(outDir, { recursive: true });
    const tagRes = outWidth >= 3800 ? '4K' : (outHeight === 1080 ? '1080P' : `${outWidth}x${outHeight}`);
    const now = new Date();
    const pad2 = (n) => String(n).padStart(2, '0');
    const stamp = `${now.getFullYear()}${pad2(now.getMonth() + 1)}${pad2(now.getDate())}-${pad2(now.getHours())}${pad2(now.getMinutes())}${pad2(now.getSeconds())}`;
    const defaultName = `effect-${ef.index}-${ef.id}-${tagRes}-${fps}fps-${formatKey}-${stamp}${fmtPreset.ext}`;
    const outFile = path.resolve(opts.outPath || path.join(outDir, defaultName));
    fs.mkdirSync(path.dirname(outFile), { recursive: true });

    const usePngPipe = losslessCapture;
    const shotParams = usePngPipe
      ? { format: 'png', optimizeForSpeed: true, fromSurface: true, ...(transparent ? { omitBackground: true } : {}) }
      : { format: 'jpeg', quality: 99, fromSurface: true };

    const ffCmdArgs = [
      '-y',
      '-f', 'image2pipe',
      '-vcodec', usePngPipe ? 'png' : 'mjpeg',
      '-framerate', String(fps),
      '-i', '-',
      ...fmtPreset.ffArgs,
      outFile,
    ];

    ff = spawn('ffmpeg', ffCmdArgs, { stdio: ['pipe', 'ignore', 'pipe'] });
    let ffErr = '';
    ff.stderr.on('data', (d) => { ffErr += d.toString(); });
    let ffStdinError = null;
    ff.stdin.on('error', (e) => { ffStdinError = e; });

    // 有序流式环形缓冲 + 帧级超时重试：确保永不因单标签截图偶发卡顿而挂起
    const renderStartMs = Date.now();
    const maxBufferAhead = totalWorkers * 4;
    const readyFrames = new Map();
    const retryQueue = [];
    const inflight = new Map(); // workerIdx -> { f, since }
    let nextGrab = 0;
    let nextWrite = 0;
    let completedFrames = 0;
    let flushing = false;
    let flushWaiters = [];
    let workerFailure = null;

    function notifyDrainWaiters() {
      const list = flushWaiters;
      flushWaiters = [];
      for (const fn of list) fn();
    }

    async function flushReady() {
      if (flushing) return;
      flushing = true;
      try {
        while (readyFrames.has(nextWrite)) {
          if (ffStdinError) throw ffStdinError;
          const buf = readyFrames.get(nextWrite);
          readyFrames.delete(nextWrite);
          nextWrite++;
          if (!ff.stdin.write(buf)) {
            await new Promise((r) => ff.stdin.once('drain', r));
          }
          notifyDrainWaiters();
        }
      } finally {
        flushing = false;
        if (readyFrames.has(nextWrite) && !ffStdinError) {
          void flushReady();
        }
      }
    }

    function sendWithTimeout(worker, method, params, ms) {
      return Promise.race([
        worker.send(method, params),
        new Promise((_, rej) => setTimeout(() => rej(new Error(`CDP_TIMEOUT:${method}`)), ms)),
      ]);
    }

    async function runWorker(worker, wIdx) {
      while (!workerFailure) {
        checkAbort();
        let f;
        if (retryQueue.length > 0) {
          f = retryQueue.shift();
        } else {
          while (retryQueue.length === 0 && nextGrab < totalFrames && (nextGrab - nextWrite >= maxBufferAhead) && !workerFailure) {
            checkAbort();
            await new Promise((r) => flushWaiters.push(r));
          }
          if (retryQueue.length > 0) {
            f = retryQueue.shift();
          } else {
            if (nextGrab >= totalFrames) {
              // 若还有其它 worker 正在处理最后几帧，稍等确认是否有超时重试帧
              if (completedFrames >= totalFrames) break;
              await sleep(40);
              continue;
            }
            f = nextGrab++;
          }
        }
        if (readyFrames.has(f) || f < nextWrite) continue;

        const rawT = f / fps;
        const seekT = targetDur > ef.dur + 0.001 ? (rawT % ef.dur) : Math.min(ef.dur, rawT);
        inflight.set(wIdx, { f, since: Date.now() });

        try {
          await sendWithTimeout(worker, 'Runtime.evaluate', { expression: `window.__STUDIO_API.seek(${seekT.toFixed(4)})` }, 4000);
          const shot = await sendWithTimeout(worker, 'Page.captureScreenshot', shotParams, isHeavy ? 12000 : 3000);
          inflight.delete(wIdx);

          if (!readyFrames.has(f) && f >= nextWrite) {
            readyFrames.set(f, Buffer.from(shot.data, 'base64'));
            completedFrames++;
            void flushReady();
            if (completedFrames >= totalFrames) notifyDrainWaiters();
          }
        } catch (err) {
          inflight.delete(wIdx);
          if (String(err.message).startsWith('CDP_TIMEOUT:')) {
            // 将该帧放回重试队列，由其它健康节点秒级接手
            retryQueue.push(f);
            notifyDrainWaiters();
            // 本标签超时后主动退出，避免阻塞其余节点
            break;
          }
          throw err;
        }

        if (completedFrames === 1 || completedFrames % 8 === 0 || completedFrames === totalFrames) {
          const elapsed = (Date.now() - renderStartMs) / 1000;
          const rate = completedFrames / Math.max(0.05, elapsed);
          const etaSec = Math.max(0, Math.round((totalFrames - completedFrames) / Math.max(0.1, rate)));
          onProgress({
            phase: 'rendering',
            frame: completedFrames,
            totalFrames,
            percent: Math.min(97, Math.round((completedFrames / totalFrames) * 92) + 5),
            etaSec,
            renderFps: +rate.toFixed(1),
            message: `${totalWorkers}路并发渲染 ${completedFrames}/${totalFrames} (${rate.toFixed(1)} fps · ${outWidth}×${outHeight})`,
          });
        }
      }
    }

    await Promise.all(
      workers.map((w, idx) =>
        runWorker(w, idx).catch((err) => {
          if (!workerFailure) workerFailure = err;
          notifyDrainWaiters();
          throw err;
        })
      )
    );
    if (completedFrames < totalFrames) {
      throw new Error(`渲染未完整完成 (${completedFrames}/${totalFrames})，请重试`);
    }

    // 等待所有剩余缓冲帧写入 ffmpeg
    while (nextWrite < totalFrames) {
      await flushReady();
      if (nextWrite < totalFrames) await sleep(15);
    }

    onProgress({ phase: 'encoding', frame: totalFrames, totalFrames, percent: 99, etaSec: 1, message: '正在封装输出视频文件...' });
    ff.stdin.end();
    const code = await new Promise((r) => ff.on('close', r));
    if (code !== 0) throw new Error('ffmpeg 退出码 ' + code + '\n' + ffErr.slice(-500));

    const stat = fs.statSync(outFile);
    const totalSec = +((Date.now() - totalStartMs) / 1000).toFixed(2);
    const captureSec = +((Date.now() - renderStartMs) / 1000).toFixed(2);
    const result = {
      ok: true,
      filePath: outFile,
      fileName: path.basename(outFile),
      bytes: stat.size,
      width: outWidth,
      height: outHeight,
      fps,
      frames: totalFrames,
      format: formatKey,
      transparent,
      workers: totalWorkers,
      effect: ef,
      captureSec,
      durationSec: totalSec,
    };
    onProgress({ phase: 'done', frame: totalFrames, totalFrames, percent: 100, etaSec: 0, message: `渲染完成！总耗时 ${totalSec}s`, result });
    return result;
  } catch (err) {
    try { ff?.kill('SIGKILL'); } catch {}
    throw err;
  } finally {
    for (const w of workers) {
      try { w.ws?.close(); } catch {}
    }
    await Promise.all(chromes.map((c) => c.close()));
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

  const effect = getArg('effect', 'img-3d-levitate');
  const res = getArg('res', '1080p');
  const format = getArg('format', 'mp4');
  const fps = Number(getArg('fps', '60'));
  const width = getArg('width', undefined);
  const height = getArg('height', undefined);
  const outPath = getArg('out', undefined);
  const htmlPath = getArg('html', undefined);
  const stageMode = getArg('stage-mode', 'auto');
  const maxFrames = getArg('max-frames', undefined);
  const duration = getArg('duration', undefined);
  const procs = getArg('procs', undefined);
  const tabs = getArg('tabs', undefined);
  const transparent = hasFlag('transparent') ? true : undefined;
  const losslessCapture = hasFlag('lossless-capture');

  console.log(`[export] 启动极速并发渲染: effect=${effect}, res=${res}, format=${format}, fps=${fps}${duration ? `, duration=${duration}s` : ''}`);
  renderEffectVideo({
    effect, res, format, fps, width, height, outPath, htmlPath, stageMode, maxFrames, duration, procs, tabs, transparent, losslessCapture,
    onProgress: (p) => {
      if (p.phase === 'rendering') {
        process.stdout.write(`\r  ${p.message} · 预计剩余 ${p.etaSec}s   `);
      } else if (p.phase === 'done') {
        process.stdout.write('\n');
      }
    },
  })
    .then((r) => {
      console.log(`✓ 视频已导出: ${r.filePath}`);
      console.log(`  规格: ${r.width}×${r.height} @ ${r.fps}fps (${r.frames} 帧) | 大小: ${(r.bytes / 1024 / 1024).toFixed(2)} MB | 并发: ${r.workers} 路 | 抓帧编码: ${r.captureSec}s | 总耗时: ${r.durationSec}s`);
    })
    .catch((e) => {
      console.error('\n✗ 导出失败:', e.message);
      process.exit(1);
    });
}
