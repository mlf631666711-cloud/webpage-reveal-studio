#!/usr/bin/env node
/**
 * capture.mjs — 网页真实画面与元数据采集器（零外部依赖，基于 Chrome CDP）
 *
 * 用法：
 *   node capture.mjs <URL> [--theme=dark|light] [--out=captures/<slug>] [--build]
 *
 * 示例：
 *   node capture.mjs https://github.com/Wireless-TAG-Maker/ESP-CarPlay --build
 *   node capture.mjs https://linear.app --theme=dark --build
 */

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import net from 'node:net';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  path.join(process.env.LOCALAPPDATA || '', 'Google\\Chrome\\Application\\chrome.exe'),
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
].filter(Boolean);

export function findChrome() {
  for (const p of CHROME_CANDIDATES) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error('未找到 Chrome 或 Edge 浏览器，请设置环境变量 CHROME_PATH 指向浏览器可执行文件。');
}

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

export function slugifyUrl(rawUrl) {
  try {
    const u = new URL(rawUrl);
    const raw = (u.hostname + u.pathname).replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    return raw.slice(0, 64).toLowerCase() || 'webpage';
  } catch {
    return 'webpage';
  }
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

class CDPClient {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.id = 0;
    this.pending = new Map();
    this.listeners = new Map();
  }

  async connect() {
    this.ws = new WebSocket(this.wsUrl);
    await new Promise((resolve, reject) => {
      this.ws.onopen = resolve;
      this.ws.onerror = (e) => reject(new Error('CDP WebSocket 连接失败: ' + (e?.message || 'unknown')));
    });
    this.ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message || JSON.stringify(msg.error)));
        else resolve(msg.result);
      } else if (msg.method && this.listeners.has(msg.method)) {
        for (const fn of this.listeners.get(msg.method)) fn(msg.params);
      }
    };
  }

  on(method, fn) {
    if (!this.listeners.has(method)) this.listeners.set(method, []);
    this.listeners.get(method).push(fn);
  }

  send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const cid = ++this.id;
      this.pending.set(cid, { resolve, reject });
      this.ws.send(JSON.stringify({ id: cid, method, params }));
    });
  }

  close() {
    try { this.ws?.close(); } catch {}
  }
}

async function fetchFaviconDataUrl(faviconUrl) {
  if (!faviconUrl) return '';
  if (faviconUrl.startsWith('data:')) return faviconUrl;
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 5000);
    const res = await fetch(faviconUrl, { signal: ctrl.signal });
    clearTimeout(timer);
    if (!res.ok) return '';
    const ct = res.headers.get('content-type') || 'image/png';
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > 65536) return '';
    return `data:${ct.split(';')[0]};base64,${buf.toString('base64')}`;
  } catch {
    return '';
  }
}

/**
 * 采集目标网页的真实多视角截图 + DOM 结构元数据
 */
export async function captureWebpage(rawUrl, options = {}) {
  const url = /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`;
  const theme = options.theme || 'auto'; // 'dark' | 'light' | 'auto'
  const slug = options.slug || slugifyUrl(url);
  const baseOutDir = options.outDir || path.join(__dirname, 'captures', slug);
  const onProgress = options.onProgress || ((msg) => console.log(`[capture] ${msg}`));

  fs.mkdirSync(baseOutDir, { recursive: true });
  const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'web-anim-cdp-'));
  const chromePath = findChrome();
  const port = await getFreePort();

  onProgress(`启动无头浏览器 (${path.basename(chromePath)})...`);

  const args = [
    '--headless=new',
    `--remote-debugging-port=${port}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-background-networking',
    '--disable-renderer-backgrounding',
    '--disable-gpu-sandbox',
    '--hide-scrollbars',
    '--window-size=1440,900',
    '--lang=zh-CN',
    `--user-data-dir=${profileDir}`,
    'about:blank',
  ];

  const proc = spawn(chromePath, args, { stdio: 'ignore' });
  let cdp = null;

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
    if (!target) throw new Error('无头浏览器启动超时，未能建立 CDP 连接。');

    cdp = new CDPClient(target.webSocketDebuggerUrl);
    await cdp.connect();

    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Network.enable');

    // 设置更自然的 User-Agent 避免被拦截
    await cdp.send('Network.setUserAgentOverride', {
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      acceptLanguage: 'zh-CN,zh;q=0.9,en;q=0.8',
    });

    if (theme === 'dark' || theme === 'light') {
      await cdp.send('Emulation.setEmulatedMedia', {
        features: [{ name: 'prefers-color-scheme', value: theme }],
      });
    }

    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1440,
      height: 900,
      deviceScaleFactor: 2,
      mobile: false,
    });

    onProgress(`正在加载页面: ${url}`);

    let loaded = false;
    cdp.on('Page.loadEventFired', () => { loaded = true; });

    await cdp.send('Page.navigate', { url });

    // 等待 loadEventFired 或最多 14s
    for (let i = 0; i < 70 && !loaded; i++) {
      await sleep(200);
    }

    // 等待字体、可见图片和动态首屏渲染完成
    onProgress('等待字体与页面图片解码...');
    await cdp.send('Runtime.evaluate', {
      awaitPromise: true,
      expression: `(async () => {
        try { await document.fonts.ready; } catch {}
        const imgs = Array.from(document.images).slice(0, 24);
        await Promise.all(imgs.map(img => img.complete ? Promise.resolve() : new Promise(r => {
          const t = setTimeout(r, 3500);
          img.addEventListener('load', () => { clearTimeout(t); r(); }, { once: true });
          img.addEventListener('error', () => { clearTimeout(t); r(); }, { once: true });
        })));
      })()`,
    });
    await sleep(900);

    // 提取丰富的页面元数据与兴趣区域（ROI）
    onProgress('提取页面结构与主题色...');
    const metaEval = await cdp.send('Runtime.evaluate', {
      returnByValue: true,
      expression: `(() => {
        const clean = (s) => (s || '').replace(/\\s+/g, ' ').trim();
        const title = clean(document.title);
        const ogTitle = clean(document.querySelector('meta[property="og:title"]')?.content);
        const desc = clean(
          document.querySelector('meta[property="og:description"]')?.content ||
          document.querySelector('meta[name="description"]')?.content ||
          document.querySelector('p')?.innerText || ''
        );

        // GitHub 仓库专项信息提取（如果刚好是 GitHub）
        const isGithub = location.hostname === 'github.com';
        let ghOwner = '', ghRepo = '', ghAbout = '', ghStars = '', ghForks = '', ghTags = [], ghLangs = [];
        if (isGithub) {
          const parts = location.pathname.split('/').filter(Boolean);
          ghOwner = parts[0] || '';
          ghRepo = parts[1] || '';
          ghAbout = clean(document.querySelector('.BorderGrid-cell p.f4, [data-pjax] p.f4')?.innerText);
          ghStars = clean(document.querySelector('#repo-stars-counter-star')?.innerText || '');
          ghForks = clean(document.querySelector('#repo-network-counter')?.innerText || '');
          ghTags = Array.from(document.querySelectorAll('.topic-tag')).slice(0, 5).map(el => clean(el.innerText));
          ghLangs = Array.from(document.querySelectorAll('a[href*="/search?l="] span.color-fg-default')).slice(0, 3).map(el => clean(el.innerText));
        }

        // 标题候选（过滤 sr-only 等不可见元素）
        const h1List = Array.from(document.querySelectorAll('h1, h2')).map(el => ({
          tag: el.tagName,
          text: clean(el.innerText),
          y: Math.round(el.getBoundingClientRect().top + window.scrollY),
          h: Math.round(el.getBoundingClientRect().height)
        })).filter(x => x.text && x.text.length >= 2 && x.text.length <= 120 && x.h >= 12);

        // README 或第二主视觉区的位置
        const readmeEl = document.querySelector('#readme, article.markdown-body, [data-testid="readme-content"]');
        let midScrollY = Math.round(Math.min(Math.max(0, document.documentElement.scrollHeight - 900), 860));
        const readmeH1 = h1List.find(h => h.tag === 'H1' && h.y > 260);
        if (isGithub && readmeEl) {
          const r = readmeEl.getBoundingClientRect();
          const absY = r.top + window.scrollY;
          if (absY > 220) midScrollY = Math.max(0, Math.round(absY - 96));
        } else if (readmeH1) {
          midScrollY = Math.max(0, Math.round(readmeH1.y - 120));
        }

        // 采样背景色与明暗度
        const bodyBg = getComputedStyle(document.body).backgroundColor || getComputedStyle(document.documentElement).backgroundColor || 'rgb(13, 17, 23)';
        const rgb = bodyBg.match(/\\d+/g)?.map(Number) || [13, 17, 23];
        const luma = (0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2]) / 255;
        const isDark = luma < 0.48;

        // 采样高饱和度强调色（跳过灰黑/纯白）
        const parseRgb = (c) => {
          if (!c) return null;
          if (c.startsWith('#')) {
            const hex = c.slice(1);
            const full = hex.length === 3 ? hex.split('').map(x => x + x).join('') : hex;
            if (full.length !== 6) return null;
            return [parseInt(full.slice(0,2),16), parseInt(full.slice(2,4),16), parseInt(full.slice(4,6),16)];
          }
          const m = c.match(/\\d+/g);
          return m && m.length >= 3 ? m.slice(0,3).map(Number) : null;
        };
        const isVibrant = (c) => {
          const v = parseRgb(c);
          if (!v) return false;
          const mx = Math.max(...v), mn = Math.min(...v);
          const sat = mx === 0 ? 0 : (mx - mn) / mx;
          const bri = (0.299*v[0] + 0.587*v[1] + 0.114*v[2]) / 255;
          return sat > 0.28 && bri > 0.22 && bri < 0.90;
        };
        let accent = '';
        const candidates = [
          document.querySelector('meta[name="theme-color"]')?.content,
          ...Array.from(document.querySelectorAll('a.btn-primary, button.btn-primary, [data-testid="hero"] a, a[href]')).slice(0, 12).map(el => {
            const cs = getComputedStyle(el);
            return [cs.backgroundColor, cs.color];
          }).flat()
        ];
        for (const c of candidates) {
          if (isVibrant(c)) { accent = c; break; }
        }
        if (!accent) accent = isDark ? '#58a6ff' : '#2f6df6';

        // Favicon
        const favLink = document.querySelector('link[rel~="icon"], link[rel="shortcut icon"]')?.href || (location.origin + '/favicon.ico');

        // 首屏关键 ROI（相对 1440×900 的归一化精准 DOM 坐标，确保不重叠且紧贴真实模块边界）
        const VW_R = 1440, VH_R = 900;
        const rois = [];
        const roiIoU = (a, b) => {
          const ix = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
          const iy = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
          const inter = ix * iy;
          if (inter <= 0) return 0;
          return inter / (a.w * a.h + b.w * b.h - inter);
        };
        const pushRoi = (label, el, pad = 6) => {
          if (!el || rois.length >= 3) return false;
          const r = el.getBoundingClientRect();
          if (r.width < 90 || r.height < 36 || r.top > VH_R - 40 || r.bottom < 20) return false;
          // 裁切到 1440×900 首屏可见范围内
          const x1 = Math.max(8, r.left - pad);
          const y1 = Math.max(8, r.top - pad);
          const x2 = Math.min(VW_R - 8, r.right + pad);
          const y2 = Math.min(VH_R - 10, r.bottom + pad);
          const w = x2 - x1;
          const h = y2 - y1;
          if (w < 90 || h < 36) return false;
          // 跳过几乎占满整屏的根容器
          if (w > VW_R * 0.94 && h > VH_R * 0.78) return false;
          const item = {
            id: 'focus-' + (rois.length + 1),
            label,
            enabled: true,
            x: +(x1 / VW_R).toFixed(4),
            y: +(y1 / VH_R).toFixed(4),
            w: +(w / VW_R).toFixed(4),
            h: +(h / VH_R).toFixed(4),
          };
          if (rois.some(prev => roiIoU(prev, item) > 0.42)) return false;
          rois.push(item);
          return true;
        };
        const isGhProfile = isGithub && ghOwner && !ghRepo;
        const isGhRepo = isGithub && ghOwner && ghRepo;
        if (isGhProfile) {
          // 精准合并左侧个人名片所有可见要素（大头像 + 昵称 + Follow + 简介），彻底避免命中顶部窄占位条
          const profParts = Array.from(document.querySelectorAll('.Layout-sidebar img.avatar-user, .Layout-sidebar .vcard-names-container, .Layout-sidebar .js-profile-editable-area, .Layout-sidebar .user-profile-bio, .Layout-sidebar .js-user-profile-follow-button'))
            .filter(el => !(el.tagName === 'IMG' && el.getBoundingClientRect().width < 120))
            .map(el => el.getBoundingClientRect())
            .filter(r => r.width > 20 && r.height > 16 && r.top < VH_R && r.bottom > 60);
          if (profParts.length) {
            const uRect = {
              left: Math.min(...profParts.map(r => r.left)),
              top: Math.min(...profParts.map(r => r.top)),
              right: Math.max(...profParts.map(r => r.right)),
              bottom: Math.max(...profParts.map(r => r.bottom)),
            };
            uRect.width = uRect.right - uRect.left;
            uRect.height = uRect.bottom - uRect.top;
            pushRoi('FOCUS 01 · 个人名片', { getBoundingClientRect: () => uRect }, 12);
          } else {
            pushRoi('FOCUS 01 · 个人名片', document.querySelector('.Layout-sidebar'), 10);
          }
          pushRoi('FOCUS 02 · 精选仓库', document.querySelector('.js-pinned-items-reorder-container, [data-testid="pinned-items"], .Layout-main ol'), 10);
          const contribEl = document.querySelector('.js-yearly-contributions, .ContributionCalendar, .js-calendar-graph')
            || Array.from(document.querySelectorAll('h2')).find(el => /contributions/i.test(el.innerText || ''))?.closest('div.position-relative, div.mt-4, section, div');
          pushRoi('FOCUS 03 · 活跃贡献', contribEl || document.querySelector('.pinned-item-list-item'), 10);
        } else if (isGhRepo) {
          pushRoi('FOCUS 01 · 项目顶栏', document.querySelector('#repository-container-header, [data-testid="repository-container-header"], .pagehead'), 6);
          const fileTable = document.querySelector('table[aria-labelledby="folders-and-files"], [aria-labelledby="folders-and-files"] table')
            || document.querySelector('.react-directory-row')?.closest('table, .Box');
          pushRoi('FOCUS 02 · 源码目录', fileTable, 8);
          pushRoi('FOCUS 03 · 项目概览', document.querySelector('.Layout-sidebar .BorderGrid-cell, .Layout-sidebar section, .Layout-sidebar'), 8);
        } else {
          const h1El = document.querySelector('h1');
          const heroBlock = h1El ? (h1El.closest('header, section, [class*="hero"], [class*="Hero"], div') || h1El) : null;
          if (heroBlock && heroBlock.getBoundingClientRect().height < 420) {
            pushRoi('FOCUS 01 · 核心标题', heroBlock, 10);
          } else {
            pushRoi('FOCUS 01 · 核心标题', h1El, 12);
          }
          const mainCands = Array.from(document.querySelectorAll('main section, main article, main table, main .grid, section, article, .card, [class*="card"], [class*="Card"], aside'));
          for (const el of mainCands) {
            if (rois.length >= 3) break;
            const r = el.getBoundingClientRect();
            if (r.width >= 200 && r.height >= 90 && r.width <= VW_R * 0.90 && r.height <= VH_R * 0.68 && r.top >= 12 && r.top < VH_R - 80) {
              const lbl = rois.length === 0 ? 'FOCUS 01 · 核心标题' : (rois.length === 1 ? 'FOCUS 02 · 核心内容区' : 'FOCUS 03 · 重点模块');
              pushRoi(lbl, el, 8);
            }
          }
        }

        const cleanDesc = desc.replace(/\\s*Contribute to [^ ]+ development by creating an account on GitHub\\.?/i, '').trim();
        const readmeLead = clean(document.querySelector('article.markdown-body p:not(:has(a:only-child))')?.innerText || '');

        const smartTrim = (s, maxLen) => {
          if (!s || s.length <= maxLen) return s;
          const sent = s.match(/^[\\s\\S]{14,126}?(?:[。！？!?]|\\.(?=\\s|$))/);
          if (sent && sent[0].length <= maxLen) return sent[0];
          const cut = s.slice(0, maxLen).replace(/\\s+\\S*$/, '').replace(/[,;，；、]+$/, '');
          return (cut || s.slice(0, maxLen)) + '…';
        };

        const ghFullName = isGhProfile ? clean(document.querySelector('.vcard-fullname, .p-name')?.innerText || '') : '';
        const displayTitle = isGhRepo
          ? ghRepo
          : (isGhProfile
            ? (ghFullName || ghOwner)
            : (h1List[0]?.text || ogTitle || title.split(/[|—–-]/)[0]?.trim() || location.hostname));

        const displaySubtitle = smartTrim(
          isGithub ? (readmeLead || ghAbout || cleanDesc || (ghOwner + ' / ' + ghRepo)) : (cleanDesc || title),
          135
        );

        // === 深度 DOM 拆解：提取真实组件区块 + 真实逐行文字坐标（相对 1440×900 归一化） ===
        const VW = 1440, VH = 900;
        const normRect = (r, padX = 0, padY = 0) => {
          const x1 = Math.max(0, r.left - padX);
          const y1 = Math.max(0, r.top - padY);
          const x2 = Math.min(VW, r.right + padX);
          const y2 = Math.min(VH, r.bottom + padY);
          return {
            x: +(x1 / VW).toFixed(4),
            y: +(y1 / VH).toFixed(4),
            w: +(Math.max(0, x2 - x1) / VW).toFixed(4),
            h: +(Math.max(0, y2 - y1) / VH).toFixed(4),
          };
        };
        const iou = (a, b) => {
          const ix = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
          const iy = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
          const inter = ix * iy;
          if (inter <= 0) return 0;
          return inter / (a.w * a.h + b.w * b.h - inter);
        };

        // 1) 提取页面真实语义组件块 (components)
        const components = [];
        const addComp = (el, role, padX = 2, padY = 2) => {
          if (!el) return;
          const r = el.getBoundingClientRect();
          if (r.width < 36 || r.height < 18 || r.bottom < 4 || r.top > VH - 8) return;
          if (r.width > VW * 0.98 && r.height > VH * 0.72) return; // 跳过整页根容器
          const nr = normRect(r, padX, padY);
          if (nr.w < 0.025 || nr.h < 0.02) return;
          if (components.some(c => iou(c, nr) > 0.62)) return;
          components.push({ ...nr, role });
        };

        // 顶栏与导航
        addComp(document.querySelector('header, .AppHeader, nav[aria-label], [role="banner"]'), 'header', 0, 0);
        if (isGhProfile) {
          addComp(document.querySelector('.AppHeader-globalBar'), 'header', 0, 0);
          addComp(document.querySelector('.AppHeader-localBar, .UnderlineNav'), 'nav', 0, 0);
          if (rois[0]) {
            components.push({ x: rois[0].x, y: rois[0].y, w: rois[0].w, h: rois[0].h, role: 'sidebar' });
          } else {
            addComp(document.querySelector('.Layout-sidebar'), 'sidebar', 4, 4);
          }
          Array.from(document.querySelectorAll('.pinned-item-list-item, .Layout-main ol > li')).slice(0, 8).forEach(el => addComp(el, 'card', 3, 3));
          addComp(document.querySelector('.js-yearly-contributions, .ContributionCalendar, .graph-before-activity-overview'), 'card', 4, 4);
        } else if (isGithub) {
          addComp(document.querySelector('.AppHeader-globalBar'), 'header', 0, 0);
          addComp(document.querySelector('.AppHeader-localBar, nav.js-repo-nav'), 'nav', 0, 0);
          // 项目标题行（包含 repo 名称 + Notifications / Fork / Star）
          addComp(document.querySelector('#repository-container-header, [data-testid="repository-container-header"], .pagehead'), 'title', 6, 4);
          if (!components.some(c => c.role === 'title')) {
            components.push({ x: 0.05, y: 0.145, w: 0.90, h: 0.115, role: 'title' });
          }
          addComp(document.querySelector('.file-navigation, [data-testid="latest-commit"]'), 'toolbar', 4, 2);
          // 每一行真实文件列表（最多 9 行）
          const rows = Array.from(document.querySelectorAll('tr.react-directory-row, .Box-row.js-navigation-item')).slice(0, 9);
          rows.forEach(row => addComp(row, 'row', 2, 1));
          // 右侧栏每个信息模块（兼容新旧 GitHub DOM，若未命中则按右栏文本聚类生成真实侧栏块）
          const sideBlocks = Array.from(document.querySelectorAll('.Layout-sidebar .BorderGrid-row, .Layout-sidebar section, .Layout-sidebar > div > div')).slice(0, 5);
          sideBlocks.forEach(sb => addComp(sb, 'sidebar', 4, 4));
          if (!components.some(c => c.role === 'sidebar')) {
            components.push({ x: 0.72, y: 0.27, w: 0.25, h: 0.34, role: 'sidebar' });
            components.push({ x: 0.72, y: 0.62, w: 0.25, h: 0.32, role: 'sidebar' });
          }
          // 如果页面上方能看到 README 卡片也加入
          addComp(document.querySelector('#readme, article.markdown-body'), 'card', 2, 2);
        } else {
          // 通用网页组件拆解
          Array.from(document.querySelectorAll('h1, h2')).slice(0, 3).forEach(el => addComp(el, 'title', 6, 4));
          Array.from(document.querySelectorAll('aside, [role="complementary"]')).slice(0, 2).forEach(el => addComp(el, 'sidebar', 4, 4));
          Array.from(document.querySelectorAll('article, .card, [class*="card"], [class*="Card"], li, tr')).slice(0, 14).forEach(el => {
            const r = el.getBoundingClientRect();
            if (r.height >= 26 && r.height <= 260 && r.width >= 160) addComp(el, r.height <= 64 ? 'row' : 'card', 3, 2);
          });
          Array.from(document.querySelectorAll('img, figure, video')).slice(0, 4).forEach(el => {
            const r = el.getBoundingClientRect();
            if (r.width * r.height > 12000) addComp(el, 'media', 2, 2);
          });
        }
        // 按视觉阅读顺序排列组件：header/nav -> title/toolbar -> row/card/media -> sidebar
        const roleOrder = { header: 0, nav: 1, title: 2, toolbar: 3, row: 4, card: 5, media: 5, sidebar: 6 };
        components.sort((a, b) => (roleOrder[a.role] ?? 5) - (roleOrder[b.role] ?? 5) || a.y - b.y || a.x - b.x);

        // 若主选择器未凑齐 3 个聚焦框，自动从真实 DOM 组件（剔除超薄顶栏与重叠项）精准补齐
        if (rois.length < 3) {
          const fallbackLabels = ['FOCUS 01 · 核心标题', 'FOCUS 02 · 核心内容区', 'FOCUS 03 · 重点模块'];
          for (const c of components) {
            if (rois.length >= 3) break;
            if (c.role === 'header' || c.role === 'nav' || c.w < 0.14 || c.h < 0.06) continue;
            const cand = {
              id: 'focus-' + (rois.length + 1),
              label: fallbackLabels[rois.length] || ('FOCUS 0' + (rois.length + 1)),
              enabled: true,
              x: +Math.max(0.01, c.x).toFixed(4),
              y: +Math.max(0.01, c.y).toFixed(4),
              w: +Math.min(0.98 - c.x, c.w).toFixed(4),
              h: +Math.min(0.98 - c.y, c.h).toFixed(4),
            };
            if (!rois.some(prev => roiIoU(prev, cand) > 0.38)) rois.push(cand);
          }
        }

        // 2) 提取真实逐行文字坐标 (Range.getClientRects) —— 用于打字机写入与逐块文字 3D 飞入
        const rawTextBoxes = [];
        const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        let node;
        const range = document.createRange();
        while ((node = walker.nextNode())) {
          const val = (node.nodeValue || '').trim();
          if (!val) continue;
          const parent = node.parentElement;
          if (!parent) continue;
          const tag = parent.tagName;
          if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT' || tag === 'SVG') continue;
          const cs = getComputedStyle(parent);
          if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) < 0.08) continue;
          range.selectNodeContents(node);
          const rects = range.getClientRects();
          const fs = parseFloat(cs.fontSize) || 14;
          for (const rc of rects) {
            if (rc.width < 6 || rc.height < 6 || rc.bottom < 4 || rc.top > VH - 6 || rc.right < 4 || rc.left > VW - 4) continue;
            // 跳过屏幕外 sr-only
            if (rc.width <= 2 && rc.height <= 2) continue;
            const zone = rc.top < 116 ? 'header' : (rc.left > VW * 0.67 ? 'sidebar' : 'main');
            rawTextBoxes.push({
              x1: Math.max(0, rc.left),
              y1: Math.max(0, rc.top),
              x2: Math.min(VW, rc.right),
              y2: Math.min(VH, rc.bottom),
              fs,
              zone,
              isHeading: /^H[1-4]$/.test(tag) || fs >= 19,
            });
          }
          if (rawTextBoxes.length > 420) break;
        }
        // 将同一行、同一栏、间距近的文字片段合并为干净的“文本行矩形”
        rawTextBoxes.sort((a, b) => (a.zone === b.zone ? 0 : a.zone.localeCompare(b.zone)) || a.y1 - b.y1 || a.x1 - b.x1);
        const mergedLines = [];
        for (const bx of rawTextBoxes) {
          const cy = (bx.y1 + bx.y2) / 2;
          const target = mergedLines.find(m =>
            m.zone === bx.zone &&
            Math.abs(((m.y1 + m.y2) / 2) - cy) <= Math.max(7, bx.fs * 0.48) &&
            bx.x1 <= m.x2 + 120 && bx.x2 >= m.x1 - 30
          );
          if (target) {
            target.x1 = Math.min(target.x1, bx.x1);
            target.y1 = Math.min(target.y1, bx.y1);
            target.x2 = Math.max(target.x2, bx.x2);
            target.y2 = Math.max(target.y2, bx.y2);
            target.fs = Math.max(target.fs, bx.fs);
            target.isHeading = target.isHeading || bx.isHeading;
          } else {
            mergedLines.push({ ...bx });
          }
        }
        // 按区域配额筛选：确保顶栏 + 主体 + 侧栏全部都有真实文字行参与动画！
        const hdrLines = mergedLines.filter(m => m.zone === 'header').sort((a, b) => a.y1 - b.y1 || a.x1 - b.x1).slice(0, 6);
        const mainLines = mergedLines.filter(m => m.zone === 'main').sort((a, b) => a.y1 - b.y1 || a.x1 - b.x1).slice(0, 22);
        const sideLines = mergedLines.filter(m => m.zone === 'sidebar').sort((a, b) => a.y1 - b.y1 || a.x1 - b.x1).slice(0, 12);
        const pickedLines = [...hdrLines, ...mainLines, ...sideLines];
        const textLines = pickedLines.map(m => {
          const padL = m.zone === 'main' ? 24 : 12; // 覆盖行首小图标/圆点
          const padR = 26; // 给足右侧余量，防止粗体/长文件名尾字被裁
          const padY = 4;
          const x1 = Math.max(0, m.x1 - padL);
          const y1 = Math.max(0, m.y1 - padY);
          const x2 = Math.min(VW, m.x2 + padR);
          const y2 = Math.min(VH, m.y2 + padY);
          return {
            x: +(x1 / VW).toFixed(4),
            y: +(y1 / VH).toFixed(4),
            w: +((x2 - x1) / VW).toFixed(4),
            h: +((y2 - y1) / VH).toFixed(4),
            zone: m.zone,
            fs: Math.round(m.fs),
            isHeading: !!m.isHeading,
          };
        });

        // 侧栏整体包围盒（供侧栏擦除动画使用）
        const sideItems = components.filter(c => c.role === 'sidebar');
        let sidebarBox = null;
        if (sideItems.length) {
          const sx1 = Math.min(...sideItems.map(s => s.x));
          const sy1 = Math.min(...sideItems.map(s => s.y));
          const sx2 = Math.max(...sideItems.map(s => s.x + s.w));
          const sy2 = Math.max(...sideItems.map(s => s.y + s.h));
          sidebarBox = { x: +sx1.toFixed(4), y: +sy1.toFixed(4), w: +(sx2 - sx1).toFixed(4), h: +(sy2 - sy1).toFixed(4) };
        }

        return JSON.stringify({
          url: location.href,
          host: location.hostname,
          pathname: location.pathname,
          title,
          displayTitle,
          displaySubtitle,
          isGithub,
          github: isGithub ? { owner: ghOwner, repo: ghRepo, about: ghAbout || cleanDesc, stars: ghStars, forks: ghForks, tags: ghTags, langs: ghLangs } : null,
          headings: h1List.slice(0, 8),
          scrollHeight: document.documentElement.scrollHeight,
          midScrollY,
          bodyBg,
          isDark,
          accent,
          faviconUrl: favLink,
          rois,
          layout: {
            components: components.slice(0, 22),
            textLines,
            sidebarBox,
          },
        });
      })()`,
    });

    const meta = JSON.parse(metaEval.result.value);
    meta.slug = slug;
    meta.capturedAt = new Date().toISOString();
    meta.faviconDataUrl = await fetchFaviconDataUrl(meta.faviconUrl);

    // 1. 桌面首屏截图 (1440×900 @2x = 2880×1800，100% 无损 PNG，杜绝 WebP 4:2:0 文字发虚)
    onProgress('截取桌面首屏无损高清图 (2880×1800 PNG)...');
    const heroShot = await cdp.send('Page.captureScreenshot', {
      format: 'png',
    });
    fs.writeFileSync(path.join(baseOutDir, 'desktop-hero.png'), Buffer.from(heroShot.data, 'base64'));

    // 1.5 无字骨架层截图（隐藏所有文字与图标，只保留真实页面卡片/框体/边框/分隔线，供拆解拼装动效使用！）
    onProgress('截取真实无字组件骨架层 (desktop-skeleton.png)...');
    await cdp.send('Runtime.evaluate', {
      expression: `(() => {
        const st = document.createElement('style');
        st.id = '__wr_skel_hide';
        st.textContent = '* { color: transparent !important; -webkit-text-fill-color: transparent !important; text-shadow: none !important; caret-color: transparent !important; } '
          + 'img, svg, picture, video, canvas, iframe { opacity: 0 !important; } '
          + 'input::placeholder, textarea::placeholder { color: transparent !important; }';
        document.head.appendChild(st);
      })()`,
    });
    await sleep(140);
    const skelShot = await cdp.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(baseOutDir, 'desktop-skeleton.png'), Buffer.from(skelShot.data, 'base64'));
    await cdp.send('Runtime.evaluate', {
      expression: `document.getElementById('__wr_skel_hide')?.remove();`,
    });
    await sleep(100);

    // 2. 桌面第二核心区截图（如 GitHub README 区域，2880×1800 无损 PNG）
    onProgress(`截取页面核心展开区无损图 (scrollY=${meta.midScrollY}px)...`);
    await cdp.send('Runtime.evaluate', {
      expression: `window.scrollTo({ top: ${meta.midScrollY}, behavior: 'instant' });`,
    });
    await sleep(650);
    const midShot = await cdp.send('Page.captureScreenshot', {
      format: 'png',
    });
    fs.writeFileSync(path.join(baseOutDir, 'desktop-mid.png'), Buffer.from(midShot.data, 'base64'));

    // 3. 桌面长卷截屏（2x Retina 无损 PNG：2880×(fullH*2)；注意 deviceScaleFactor 已为 2，不再叠加 clip.scale 避免 4× 爆内存）
    await cdp.send('Runtime.evaluate', { expression: `window.scrollTo({ top: 0, behavior: 'instant' });` });
    await sleep(300);
    const fullH = Math.min(Math.max(meta.scrollHeight, 1200), 2700);
    onProgress(`截取桌面长卷无损高清图 (1440×${fullH} @2x PNG)...`);
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1440,
      height: fullH,
      deviceScaleFactor: 2,
      mobile: false,
    });
    await sleep(450);
    const fullShot = await cdp.send('Page.captureScreenshot', {
      format: 'png',
    });
    fs.writeFileSync(path.join(baseOutDir, 'desktop-full.png'), Buffer.from(fullShot.data, 'base64'));
    meta.fullWidth = 1440;
    meta.fullHeight = fullH;

    // 4. 移动端视口截图 (390×844 @2x 无损 PNG)
    onProgress('截取移动端无损高清图 (780×1688 PNG)...');
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 390,
      height: 844,
      deviceScaleFactor: 2,
      mobile: true,
    });
    await cdp.send('Runtime.evaluate', { expression: `window.scrollTo({ top: 0, behavior: 'instant' });` });
    await sleep(650);
    const mobileShot = await cdp.send('Page.captureScreenshot', {
      format: 'png',
    });
    fs.writeFileSync(path.join(baseOutDir, 'mobile-hero.png'), Buffer.from(mobileShot.data, 'base64'));

    // 保存 manifest.json（不含 base64，体积轻）
    meta.imageFormat = 'png';
    meta.captureScale = 2;
    meta.files = {
      desktopHero: 'desktop-hero.png',
      desktopSkeleton: 'desktop-skeleton.png',
      desktopMid: 'desktop-mid.png',
      desktopFull: 'desktop-full.png',
      mobileHero: 'mobile-hero.png',
    };
    fs.writeFileSync(path.join(baseOutDir, 'manifest.json'), JSON.stringify(meta, null, 2), 'utf8');

    // 打包供 HTML 内联的数据对象
    const payload = {
      ...meta,
      images: {
        desktopHero: `data:image/png;base64,${heroShot.data}`,
        desktopSkeleton: `data:image/png;base64,${skelShot.data}`,
        desktopMid: `data:image/png;base64,${midShot.data}`,
        desktopFull: `data:image/png;base64,${fullShot.data}`,
        mobileHero: `data:image/png;base64,${mobileShot.data}`,
      },
    };

    onProgress(`采集完成: ${meta.displayTitle} (${meta.host}${meta.pathname})`);
    return { meta, payload, outDir: baseOutDir };
  } finally {
    cdp?.close();
    try { proc.kill('SIGKILL'); } catch {}
    await sleep(250);
    try { fs.rmSync(profileDir, { recursive: true, force: true }); } catch {}
  }
}

export function loadCapturePayload(captureDir) {
  const manifestPath = path.join(captureDir, 'manifest.json');
  const meta = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const readB64 = (f) => {
    if (!f || !fs.existsSync(path.join(captureDir, f))) return '';
    const ext = path.extname(f).toLowerCase() === '.png' ? 'png' : 'webp';
    return `data:image/${ext};base64,${fs.readFileSync(path.join(captureDir, f)).toString('base64')}`;
  };
  return {
    ...meta,
    images: {
      desktopHero: readB64(meta.files.desktopHero),
      desktopSkeleton: readB64(meta.files.desktopSkeleton) || readB64(meta.files.desktopHero),
      desktopMid: readB64(meta.files.desktopMid),
      desktopFull: readB64(meta.files.desktopFull),
      mobileHero: readB64(meta.files.mobileHero),
    },
  };
}

// CLI 入口
const isMain = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isMain) {
  const args = process.argv.slice(2);
  const urlArg = args.find((a) => !a.startsWith('--')) || 'https://github.com/Wireless-TAG-Maker/ESP-CarPlay';
  const themeArg = args.find((a) => a.startsWith('--theme='))?.split('=')[1] || 'auto';
  const shouldBuild = args.includes('--build');

  captureWebpage(urlArg, { theme: themeArg })
    .then(async ({ payload, outDir }) => {
      console.log(`\n✓ 已保存至: ${outDir}`);
      if (shouldBuild) {
        const { buildShowcase } = await import('./build.mjs');
        const res = buildShowcase(payload);
        console.log(`✓ 已更新展示页: ${res.mainOut} (${(res.bytes / 1024 / 1024).toFixed(2)} MB)`);
      }
    })
    .catch((err) => {
      console.error('✗ 采集失败:', err.message);
      process.exit(1);
    });
}
