/* ============================================================================
   WebRevealEngine · 10 式网页展示动画引擎（5 式展开入场 + 5 式电影运镜）
   ----------------------------------------------------------------------------
   设计画布：960 × 600（16:10 影院比例），由外层容器按比例无缝缩放。
   核心特性：
   1. 全纯函数 tick(root, t, ctx) —— 无 CSS wall-clock animation，任意帧 100% 确定。
   2. 真实 4 层物理光学扫光系统（柔光箱漫反射 + 菲涅尔锐芯 + 镀膜色散边 + 金属边框追光点）。
   3. 100% 适配任意采集网页（深浅主题、URL、标题、桌面首屏、README、长卷、移动端）。
   ========================================================================== */
(function (global) {
  'use strict';

  var W = 960;
  var H = 600;

  /* ---------- 数学与缓动工具 ---------- */
  function clamp(v, a, b) {
    if (a === undefined) a = 0;
    if (b === undefined) b = 1;
    return v < a ? a : (v > b ? b : v);
  }
  function lerp(a, b, p) { return a + (b - a) * p; }
  function inv(v, a, b) { return b === a ? 0 : clamp((v - a) / (b - a)); }

  var E = {
    linear: function (t) { return clamp(t); },
    outCubic: function (t) { t = clamp(t); return 1 - Math.pow(1 - t, 3); },
    inCubic: function (t) { t = clamp(t); return t * t * t; },
    inOutCubic: function (t) {
      t = clamp(t);
      return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    },
    outQuart: function (t) { t = clamp(t); return 1 - Math.pow(1 - t, 4); },
    outExpo: function (t) { t = clamp(t); return t >= 1 ? 1 : 1 - Math.pow(2, -10 * t); },
    inOutQuart: function (t) {
      t = clamp(t);
      return t < 0.5 ? 8 * t * t * t * t : 1 - Math.pow(-2 * t + 2, 4) / 2;
    },
    outBack: function (t) {
      t = clamp(t);
      var c1 = 1.48, c3 = c1 + 1;
      return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
    },
    outQuint: function (t) { t = clamp(t); return 1 - Math.pow(1 - t, 5); },
  };

  function seg(t, t0, t1, easeFn) {
    return (easeFn || E.outCubic)(inv(t, t0, t1));
  }

  /* 分段关键帧平滑插值（用于多点换焦运镜） */
  function poseAt(keys, t, fields) {
    var out = {};
    if (t <= keys[0].t) {
      for (var k = 0; k < fields.length; k++) out[fields[k]] = keys[0][fields[k]];
      return out;
    }
    var last = keys[keys.length - 1];
    if (t >= last.t) {
      for (var k2 = 0; k2 < fields.length; k2++) out[fields[k2]] = last[fields[k2]];
      return out;
    }
    for (var i = 1; i < keys.length; i++) {
      if (t <= keys[i].t) {
        var a = keys[i - 1], b = keys[i];
        var p = E.inOutCubic(inv(t, a.t, b.t));
        for (var j = 0; j < fields.length; j++) {
          var f = fields[j];
          out[f] = lerp(a[f], b[f], p);
        }
        return out;
      }
    }
    return out;
  }

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function formatDisplayUrl(page) {
    var host = (page && page.host) || 'github.com';
    var pathname = (page && page.pathname) || '';
    var full = host + (pathname === '/' ? '' : pathname);
    return full.length > 52 ? full.slice(0, 50) + '…' : full;
  }

  function getAccent(page) {
    return (page && page.accent) || '#58a6ff';
  }

  function getPalette(page, stageMode, effect) {
    var fallback = (effect && effect.defaultTheme) || 'cream';
    var customAcc = getAccent(page);
    var th = global.HaloStageThemes
      ? global.HaloStageThemes.resolve(stageMode, fallback, customAcc)
      : {
          id: 'studio', dark: false, accent: customAcc,
          bg: 'radial-gradient(ellipse 92% 80% at 50% 30%, #ffffff 0%, #f1f5f9 56%, #e2e8f0 100%)',
          orb1: 'radial-gradient(circle, rgba(148,163,184,0.18), transparent 68%)',
          orb2: 'radial-gradient(circle, rgba(96,165,250,0.12), transparent 68%)',
          pattern: 'grid', gridLine: 'rgba(15,23,42,0.055)', dotColor: 'rgba(51,65,85,0.16)',
          chromeBg: 'rgba(255,255,255,0.96)', chromeBorder: 'rgba(15,23,42,0.10)',
          chromeText: '#0f172a', chromeMuted: '#64748b',
          pillBg: 'rgba(255,255,255,0.94)', pillBorder: 'rgba(15,23,42,0.12)',
          ink: '#0f172a', inkSub: '#475569', inkQuiet: '#8290a5',
          cardShadow: '0 28px 70px rgba(15,23,42,0.14), 0 6px 20px rgba(15,23,42,0.07)',
          wireStroke: 'rgba(37,99,235,0.70)', wireGlow: 'rgba(37,99,235,0.24)',
          slabBg: 'linear-gradient(145deg,rgba(255,255,255,0.9),rgba(241,245,249,0.78))',
          slabBorder: 'rgba(37,99,235,0.28)',
        };
    return Object.assign({}, th, {
      stageBg: th.bg,
      pageBg: (page && page.bodyBg) || (th.dark ? '#111113' : '#ffffff'),
    });
  }

  function faviconHtml(page, size) {
    size = size || 16;
    if (page && page.faviconDataUrl) {
      return '<img class="wr-fav" src="' + page.faviconDataUrl + '" width="' + size + '" height="' + size + '" alt="">';
    }
    return '<span class="wr-fav-dot" style="width:' + size + 'px;height:' + size + 'px"></span>';
  }

  /* ==========================================================================
     统一聚焦框（ROI）精准解析器 —— 驱动 04 / 06 / 09 与可视化框选编辑器
     所有坐标均为相对 1440×900 desktopHero 首屏的归一化比例 [0..1]
     ======================================================================== */
  var DEFAULT_FOCUS_BOXES = [
    { id: 'focus-1', label: 'FOCUS 01 · 核心标题', enabled: true, x: 0.06, y: 0.14, w: 0.44, h: 0.16 },
    { id: 'focus-2', label: 'FOCUS 02 · 核心内容区', enabled: true, x: 0.06, y: 0.33, w: 0.63, h: 0.48 },
    { id: 'focus-3', label: 'FOCUS 03 · 右侧概览', enabled: true, x: 0.72, y: 0.28, w: 0.24, h: 0.50 },
  ];

  function getFocusBoxes(page) {
    var out = [];
    var raw = (page && Array.isArray(page.rois)) ? page.rois : [];
    for (var i = 0; i < raw.length && out.length < 6; i++) {
      var r = raw[i];
      if (!r || typeof r.x !== 'number' || typeof r.y !== 'number') continue;
      if (r.kind === 'mask' || r.kind === 'blur') continue;
      var x = clamp(r.x, 0, 0.94);
      var y = clamp(r.y, 0, 0.94);
      var w = clamp(r.w || 0.22, 0.04, 1 - x);
      var h = clamp(r.h || 0.12, 0.04, 1 - y);
      out.push({
        id: r.id || ('focus-' + (out.length + 1)),
        kind: 'focus',
        label: r.label != null ? String(r.label) : ('FOCUS 0' + (out.length + 1)),
        enabled: r.enabled !== false,
        x: x, y: y, w: w, h: h,
      });
    }
    // 旧采集若不足 3 个，优先从真实 DOM components 推导贴合框
    var comps = (page && page.layout && Array.isArray(page.layout.components)) ? page.layout.components : [];
    if (out.length < 3 && comps.length) {
      var pickRoles = [['title', 'header'], ['row', 'card', 'media'], ['sidebar', 'card']];
      var fallbackLbl = ['FOCUS 01 · 核心标题', 'FOCUS 02 · 核心内容区', 'FOCUS 03 · 重点模块'];
      for (var slot = out.length; slot < 3; slot++) {
        var matched = null;
        if (slot === 1) {
          // 将连续的文件行或主体卡片合并成一个精准大框
          var rows = comps.filter(function (c) { return c.role === 'row' || c.role === 'card'; });
          if (rows.length >= 2) {
            var x1 = 1, y1 = 1, x2 = 0, y2 = 0;
            rows.forEach(function (c) {
              x1 = Math.min(x1, c.x); y1 = Math.min(y1, c.y);
              x2 = Math.max(x2, c.x + c.w); y2 = Math.max(y2, c.y + c.h);
            });
            matched = { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
          }
        }
        if (!matched) {
          var roles = pickRoles[slot] || ['card'];
          for (var ci = 0; ci < comps.length; ci++) {
            var c = comps[ci];
            if (roles.indexOf(c.role) >= 0 && c.w >= 0.12 && c.h >= 0.05) {
              matched = c; break;
            }
          }
        }
        if (matched) {
          out.push({
            id: 'focus-' + (slot + 1),
            label: fallbackLbl[slot],
            enabled: true,
            x: clamp(matched.x, 0.01, 0.92),
            y: clamp(matched.y, 0.01, 0.92),
            w: clamp(matched.w, 0.06, 0.98 - clamp(matched.x, 0.01, 0.92)),
            h: clamp(matched.h, 0.05, 0.98 - clamp(matched.y, 0.01, 0.92)),
          });
        }
      }
    }
    while (out.length < 3) {
      var d = DEFAULT_FOCUS_BOXES[out.length];
      out.push({ id: d.id, label: d.label, enabled: true, x: d.x, y: d.y, w: d.w, h: d.h });
    }
    return out;
  }

  /* ==========================================================================
     全页自定义高光展示区（Highlight / Spotlight Director）
     坐标归一化至整页长卷 desktopFull (fullWidth × fullHeight)，统一驱动全部 15 式动效！
     ======================================================================== */
  function getHighlight(page) {
    var fullW = (page && page.fullWidth) || 1440;
    var fullH = Math.max(900, (page && page.fullHeight) || 2400);
    var raw = page && page.highlight;
    if (raw && raw.enabled !== false && typeof raw.x === 'number' && typeof raw.y === 'number') {
      var x = clamp(raw.x, 0, 0.94);
      var y = clamp(raw.y, 0, 0.94);
      var w = clamp(raw.w || 0.55, 0.06, 1 - x);
      var h = clamp(raw.h || 0.25, 0.04, 1 - y);
      return {
        enabled: true,
        isCustom: true,
        showFrame: raw.showFrame !== false,
        x: x, y: y, w: w, h: h,
        title: raw.title != null ? String(raw.title) : '',
        note: raw.note != null ? String(raw.note) : '',
      };
    }
    var defY = clamp(((page && page.midScrollY) || Math.min(480, fullH * 0.28)) / fullH, 0.06, 0.65);
    var defH = clamp(460 / fullH, 0.16, Math.min(0.46, 0.94 - defY));
    return {
      enabled: false,
      isCustom: false,
      showFrame: true,
      x: 0.08,
      y: +defY.toFixed(4),
      w: 0.84,
      h: +defH.toFixed(4),
      title: '核心亮点展示',
      note: '',
    };
  }

  function calcHighlightScroll(page, renderW, vpH, extra) {
    var fullW = (page && page.fullWidth) || 1440;
    var fullH = Math.max(900, (page && page.fullHeight) || 2400);
    var imgRenderH = renderW * (fullH / fullW);
    var maxScroll = Math.max(0, imgRenderH - vpH);
    var hl = getHighlight(page);
    if (hl.isCustom) {
      var centerY = (hl.y + hl.h * 0.5) * imgRenderH;
      return clamp(centerY - vpH * 0.5, 0, maxScroll);
    }
    var raw = (((page && page.midScrollY) || 780) / fullW) * renderW + (extra || 0);
    return clamp(raw, 0, maxScroll);
  }

  /* 计算滚动到位后，高光区中心在浏览器视口中的精确百分比坐标（用于 11/13/15 聚光灯与相机锚点） */
  function getHighlightViewportAnchor(page, renderW, vpH, scrollPx) {
    var fullW = (page && page.fullWidth) || 1440;
    var fullH = Math.max(900, (page && page.fullHeight) || 2400);
    var imgRenderH = renderW * (fullH / fullW);
    var hl = getHighlight(page);
    if (!hl.isCustom) {
      return { cxPct: 32, cyPct: 48, rxPct: 54, ryPct: 52, isCustom: false, hl: hl };
    }
    var lx = hl.x * renderW;
    var ty = hl.y * imgRenderH - scrollPx;
    var bw = hl.w * renderW;
    var bh = hl.h * imgRenderH;
    var cxPct = clamp(((lx + bw * 0.5) / renderW) * 100, 14, 86);
    var cyPct = clamp(((ty + bh * 0.5) / vpH) * 100, 16, 84);
    var rxPct = clamp((bw / renderW) * 78 + 18, 32, 72);
    var ryPct = clamp((bh / vpH) * 78 + 18, 32, 72);
    return { cxPct: cxPct, cyPct: cyPct, rxPct: rxPct, ryPct: ryPct, isCustom: true, hl: hl };
  }

  /* 将整页 2× 无损长卷按用户高光区无畸变精准裁切铺入任意细节卡片 (boxW × boxH) */
  function highlightCropHtml(page, boxW, boxH) {
    var hl = getHighlight(page);
    if (!hl.isCustom) {
      return '<img class="wr-img-cover" src="' + (page.images.desktopMid || page.images.desktopFull) + '" alt="">';
    }
    var fullW = (page && page.fullWidth) || 1440;
    var fullH = Math.max(900, (page && page.fullHeight) || 2400);
    var sx = hl.x * fullW, sy = hl.y * fullH;
    var sw = Math.max(80, hl.w * fullW), sh = Math.max(60, hl.h * fullH);
    var sc = Math.min(boxW / sw, boxH / sh);
    var minCoverSc = Math.max(boxW / fullW, boxH / fullH);
    if (sc < minCoverSc) sc = minCoverSc;
    var imgW = fullW * sc;
    var imgH = fullH * sc;
    var tx = clamp(boxW * 0.5 - (sx + sw * 0.5) * sc, Math.min(0, boxW - imgW), 0);
    var ty = clamp(boxH * 0.5 - (sy + sh * 0.5) * sc, Math.min(0, boxH - imgH), 0);
    return '<div style="position:relative;width:100%;height:100%;overflow:hidden;background:var(--wr-page-bg)">'
      + '<img src="' + page.images.desktopFull + '" style="position:absolute;left:0;top:0;width:' + imgW.toFixed(1)
      + 'px;height:auto;max-width:none;display:block;transform:translate(' + tx.toFixed(1) + 'px,' + ty.toFixed(1) + 'px)" alt="">'
      + '</div>';
  }

  /* 叠加在长卷 .scroll 层上的精准高光展示框（随页面像素 1:1 滚动，零偏移） */
  function highlightPinHtml(page, renderW) {
    var hl = getHighlight(page);
    if (!hl.isCustom || !hl.showFrame) return '';
    var fullW = (page && page.fullWidth) || 1440;
    var fullH = Math.max(900, (page && page.fullHeight) || 2400);
    var imgRenderH = renderW * (fullH / fullW);
    var bx = hl.x * renderW;
    var by = hl.y * imgRenderH;
    var bw = hl.w * renderW;
    var bh = hl.h * imgRenderH;
    var lbl = String(hl.title || '').trim();
    var insideCls = by < 30 ? ' inside' : '';
    return '<div class="wr-hl-pin" style="left:' + bx.toFixed(1) + 'px;top:' + by.toFixed(1)
      + 'px;width:' + bw.toFixed(1) + 'px;height:' + bh.toFixed(1) + 'px">'
      + (lbl ? ('<span class="wr-hl-tag' + insideCls + '">' + esc(lbl) + '</span>') : '')
      + '</div>';
  }

  /* ==========================================================================
     真实 4 层物理光学扫光系统 (Optical Specular Sweep)
     --------------------------------------------------------------------------
     告别廉价单条白带：
     1. 柔光箱宽域漫反射（Gaussian blur + 椭圆径向衰减，不露硬直边）
     2. 菲涅尔主锐芯 + 副伴生高光带（仿双窗棚拍玻璃折射，源自 light-fx.js）
     3. 抗反射镀膜微色散边（前沿冷青 / 后沿暖琥珀，仅 2-3px 偏移）
     4. 浏览器金属边框上下沿追光高光热点（严格按 22° 倾角相位锁死）
     ======================================================================== */
  function opticalSweepHtml(extraClass) {
    return '<div class="wr-opt ' + (extraClass || '') + '">'
      + '  <div class="wr-opt-env">'
      + '    <div class="wr-opt-broad"></div>'
      + '    <div class="wr-opt-ca-cool"></div>'
      + '    <div class="wr-opt-ca-warm"></div>'
      + '    <div class="wr-opt-core"></div>'
      + '    <div class="wr-opt-sub"></div>'
      + '  </div>'
      + '  <div class="wr-opt-rim wr-opt-rim-top"></div>'
      + '  <div class="wr-opt-rim wr-opt-rim-bot"></div>'
      + '</div>';
  }

  function queryOpticalSweep(root, selector) {
    var box = root.querySelector(selector || '.wr-opt');
    if (!box) return null;
    return {
      box: box,
      broad: box.querySelector('.wr-opt-broad'),
      cool: box.querySelector('.wr-opt-ca-cool'),
      warm: box.querySelector('.wr-opt-ca-warm'),
      core: box.querySelector('.wr-opt-core'),
      sub: box.querySelector('.wr-opt-sub'),
      rimTop: box.querySelector('.wr-opt-rim-top'),
      rimBot: box.querySelector('.wr-opt-rim-bot'),
    };
  }

  /**
   * 驱动真实光学扫光：p ∈ [0, 1]（超出范围自动熄灭）
   * opts: { intensity, widthPx, skewDeg, darkPage }
   */
  function updateOpticalSweep(sw, p, opts) {
    if (!sw) return;
    opts = opts || {};
    var intensity = opts.intensity != null ? opts.intensity : 1.0;
    var w = opts.widthPx || 840;
    var skew = opts.skewDeg != null ? opts.skewDeg : -22;
    var darkPage = opts.darkPage !== false;

    if (p <= 0.002 || p >= 0.998 || intensity <= 0.002) {
      sw.box.style.opacity = '0';
      return;
    }

    // 菲涅尔角度包络：进出渐亮渐暗，中段微高
    var env = Math.pow(Math.sin(p * Math.PI), 0.72) * intensity;
    // 浅色页面适当收敛屏幕漫反射强度，避免发白过曝
    var surfaceGain = darkPage ? 1.0 : 0.62;
    sw.box.style.opacity = clamp(env, 0, 1.2).toFixed(3);

    var x = lerp(-w * 0.42, w * 1.42, p);
    var skewStr = ' skewX(' + skew + 'deg)';

    // 1. 柔光箱宽域漫反射（防眩镀膜玻璃的丝绒感大面积反光）
    sw.broad.style.opacity = (0.30 * surfaceGain).toFixed(3);
    sw.broad.style.transform = 'translateX(' + (x - 190).toFixed(1) + 'px)' + skewStr;

    // 2. 镀膜冷青/暖琥珀微色散（防反射镀膜的微弱光学偏色）
    sw.cool.style.opacity = (0.20 * surfaceGain).toFixed(3);
    sw.cool.style.transform = 'translateX(' + (x - 54).toFixed(1) + 'px)' + skewStr;
    sw.warm.style.opacity = (0.16 * surfaceGain).toFixed(3);
    sw.warm.style.transform = 'translateX(' + (x - 86).toFixed(1) + 'px)' + skewStr;

    // 3. 镜面柔芯主高光（宽柔衰减，不割裂正文可读性）
    sw.core.style.opacity = (0.34 * surfaceGain).toFixed(3);
    sw.core.style.transform = 'translateX(' + (x - 48).toFixed(1) + 'px)' + skewStr;

    // 4. 伴生副光带（滞后 138px，更轻柔的次级窗影反射）
    sw.sub.style.opacity = (0.20 * surfaceGain).toFixed(3);
    sw.sub.style.transform = 'translateX(' + (x - 186).toFixed(1) + 'px)' + skewStr;

    // 5. 上下金属边框追光高光热点（按 skew 角度计算与上下边交点偏移）
    var edgeShift = Math.tan((-skew) * Math.PI / 180) * 230;
    var topX = x + edgeShift;
    var botX = x - edgeShift;
    var topVis = clamp(1 - Math.abs(topX / w - 0.5) * 1.65, 0, 1);
    var botVis = clamp(1 - Math.abs(botX / w - 0.5) * 1.65, 0, 1);

    sw.rimTop.style.opacity = (topVis * 0.96).toFixed(3);
    sw.rimTop.style.transform = 'translateX(' + (topX - 110).toFixed(1) + 'px)';
    sw.rimBot.style.opacity = (botVis * 0.72).toFixed(3);
    sw.rimBot.style.transform = 'translateX(' + (botX - 95).toFixed(1) + 'px)';
  }

  /* 公共舞台样式（含 4 层真实光学扫光样式） */
  var SHARED_CSS = ''
    + '.wr-root{position:relative;width:960px;height:600px;overflow:hidden;user-select:none;'
    + 'font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;'
    + '-webkit-font-smoothing:antialiased;text-rendering:optimizeLegibility;transform-origin:0 0;}'
    + '.wr-root img{image-rendering:-webkit-optimize-contrast;image-rendering:high-quality;}'
    + '.wr-bg{position:absolute;inset:0;overflow:hidden;}'
    + '.wr-dots{position:absolute;inset:0;background-image:radial-gradient(circle at 1px 1px,var(--wr-dot) 1px,transparent 0);background-size:22px 22px;opacity:.85;}'
    + '.wr-ambient{position:absolute;border-radius:50%;filter:blur(72px);pointer-events:none;will-change:transform,opacity;}'
    + '.wr-vignette{position:absolute;inset:0;pointer-events:none;box-shadow:inset 0 0 0 1px rgba(255,255,255,.06),inset 0 -40px 90px rgba(0,0,0,.18);}'
    + '.wr-fav{display:block;border-radius:4px;object-fit:contain;flex:0 0 auto;}'
    + '.wr-fav-dot{display:block;border-radius:50%;background:var(--wr-accent);flex:0 0 auto;}'
    + '.wr-tl{display:flex;align-items:center;gap:6px;flex:0 0 auto;}'
    + '.wr-tl i{width:10px;height:10px;border-radius:50%;display:block;}'
    + '.wr-tl i:nth-child(1){background:#ff5f57;}'
    + '.wr-tl i:nth-child(2){background:#febc2e;}'
    + '.wr-tl i:nth-child(3){background:#28c840;}'
    + '.wr-lock{width:12px;height:12px;opacity:.62;flex:0 0 auto;}'
    + '.wr-badge{position:absolute;display:inline-flex;align-items:center;gap:8px;padding:7px 13px;border-radius:999px;'
    + 'font:600 11.5px/1 ui-monospace,SFMono-Regular,Consolas,monospace;letter-spacing:.05em;'
    + 'background:var(--wr-pill-bg);border:1px solid var(--wr-pill-bd);color:var(--wr-chrome-tx);'
    + 'backdrop-filter:blur(14px);box-shadow:0 10px 28px rgba(0,0,0,.22);white-space:nowrap;will-change:transform,opacity;}'
    + '.wr-badge .dot{width:7px;height:7px;border-radius:50%;background:var(--wr-accent);box-shadow:0 0 10px var(--wr-accent);}'
    + '.wr-img-cover{display:block;width:100%;height:auto;pointer-events:none;}'
    /* 4 层真实光学扫光 */
    + '.wr-opt{position:absolute;inset:0;pointer-events:none;z-index:12;overflow:hidden;opacity:0;will-change:opacity;}'
    + '.wr-opt-env{position:absolute;inset:0;mix-blend-mode:screen;'
    + '-webkit-mask-image:radial-gradient(ellipse 92% 84% at 50% 42%,#000 32%,rgba(0,0,0,.55) 68%,rgba(0,0,0,.15) 100%);}'
    + '.wr-opt-broad{position:absolute;top:-24%;bottom:-24%;left:0;width:380px;'
    + 'background:linear-gradient(90deg,transparent 0%,rgba(220,236,255,.14) 26%,rgba(255,255,255,.36) 52%,rgba(235,244,255,.12) 78%,transparent 100%);'
    + 'filter:blur(36px);will-change:transform,opacity;}'
    + '.wr-opt-ca-cool{position:absolute;top:-22%;bottom:-22%;left:0;width:128px;'
    + 'background:linear-gradient(90deg,transparent,rgba(125,211,252,.34) 48%,transparent);'
    + 'filter:blur(20px);will-change:transform,opacity;}'
    + '.wr-opt-ca-warm{position:absolute;top:-22%;bottom:-22%;left:0;width:116px;'
    + 'background:linear-gradient(90deg,transparent,rgba(253,186,116,.28) 50%,transparent);'
    + 'filter:blur(22px);will-change:transform,opacity;}'
    + '.wr-opt-core{position:absolute;top:-24%;bottom:-24%;left:0;width:96px;'
    + 'background:linear-gradient(90deg,transparent 0%,rgba(255,255,255,.12) 24%,rgba(255,255,255,.58) 50%,rgba(255,255,255,.10) 76%,transparent 100%);'
    + 'filter:blur(17px);will-change:transform,opacity;}'
    + '.wr-opt-sub{position:absolute;top:-24%;bottom:-24%;left:0;width:44px;'
    + 'background:linear-gradient(90deg,transparent 0%,rgba(255,255,255,.42) 50%,transparent 100%);'
    + 'filter:blur(9px);will-change:transform,opacity;}'
    + '.wr-opt-rim{position:absolute;left:0;height:2px;pointer-events:none;mix-blend-mode:screen;will-change:transform,opacity;}'
    + '.wr-opt-rim-top{top:0;width:220px;'
    + 'background:linear-gradient(90deg,transparent,rgba(186,230,253,.45) 26%,#ffffff 50%,rgba(254,215,170,.35) 74%,transparent);'
    + 'box-shadow:0 0 10px rgba(255,255,255,.55);}'
    + '.wr-opt-rim-bot{bottom:0;width:190px;'
    + 'background:linear-gradient(90deg,transparent,rgba(255,255,255,.55) 50%,transparent);'
    + 'box-shadow:0 0 8px rgba(255,255,255,.35);}'
    + '.wr-hl-pin{position:absolute;border-radius:11px;border:2px solid var(--wr-accent);'
    + 'background:rgba(88,166,255,.08);box-shadow:0 0 28px rgba(88,166,255,.36),inset 0 0 0 1px rgba(255,255,255,.22);'
    + 'opacity:0;pointer-events:none;box-sizing:border-box;z-index:6;}'
    + '.wr-hl-tag{position:absolute;left:10px;top:-24px;padding:4px 10px;border-radius:6px;background:var(--wr-accent);color:#fff;'
    + 'font:700 10.5px/1 -apple-system,BlinkMacSystemFont,"Segoe UI",ui-monospace,sans-serif;letter-spacing:.04em;white-space:nowrap;'
    + 'box-shadow:0 6px 16px rgba(0,0,0,.32);}'
    + '.wr-hl-tag.inside{top:8px;}'
    /* Alpha 透明底导出与棋盘格预览模式：隐去所有不透明舞台底幕，仅保留主体浏览器/线框/3D 玻璃/浮卡与阴影 */
    + '.wr-root.wr-alpha,.wr-root.wr-alpha .wr-bg,.wr-root.wr-alpha .wr-vignette{background:transparent!important;box-shadow:none!important;}'
    + '.wr-root.wr-alpha .wr-bg,.wr-root.wr-alpha .wr-vignette,.wr-root.wr-alpha .w22-bg,.wr-root.wr-alpha .w22-gridbg,.wr-root.wr-alpha .e2-floor,.wr-root.wr-alpha .c19-floor{display:none!important;}';

  var LOCK_SVG = '<svg class="wr-lock" viewBox="0 0 16 16" fill="none"><rect x="3" y="7" width="10" height="7" rx="2" stroke="currentColor" stroke-width="1.5"/><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>';

  /* ==========================================================================
     动效 01 · 链接入框 · 聚光展屏 (url-pill-unfold) [展开入场]
     ======================================================================== */
  var effect01 = {
    id: 'url-pill-unfold',
    index: '01',
    group: 'reveal',
    name: '链接入框 · 聚光展屏',
    en: 'URL Pill to Browser Unfold',
    tag: '地址展开',
    dur: 6.4,
    rest: 3.3,
    refs: ['crd-expand-drawer', 'crd-border-beam', '331 原位展开'],
    summary: '悬浮玻璃 URL 胶囊逐字敲入目标链接，确认脉冲触发顶栏弹性拉宽，网页画布带 3D 微倾垂幕展开并掠过真实棚拍玻璃扫光，边框流光绕行后平滑下滚展示核心内容。',
    beats: [
      { t: 0.20, label: '胶囊落位' },
      { t: 1.05, label: '敲入链接' },
      { t: 1.72, label: '确认脉冲' },
      { t: 2.82, label: '真实玻璃扫光' },
      { t: 4.50, label: '巡航下滚' }
    ],
    html: function (page, pal) {
      var urlText = formatDisplayUrl(page);
      return ''
        + '<style>'
        + '.e1-scene{position:absolute;inset:0;perspective:1350px;perspective-origin:50% 24%;}'
        + '.e1-beam-wrap{position:absolute;left:58px;top:24px;width:844px;height:510px;border-radius:17px;overflow:hidden;opacity:0;pointer-events:none;will-change:opacity,transform;}'
        + '.e1-beam-rot{position:absolute;left:50%;top:50%;width:1100px;height:1100px;margin:-550px 0 0 -550px;'
        + 'background:conic-gradient(from 0deg,transparent 0deg,transparent 275deg,var(--wr-accent) 325deg,#ffffff 348deg,transparent 360deg);will-change:transform;}'
        + '.e1-shell{position:absolute;left:60px;top:26px;width:840px;height:506px;border-radius:15px;'
        + 'background:var(--wr-chrome-bg);border:1px solid var(--wr-chrome-bd);box-shadow:var(--wr-shadow);overflow:hidden;'
        + 'transform-origin:50% 0%;isolation:isolate;}'
        + '.e1-bar{position:relative;height:52px;padding:0 12px 0 14px;display:flex;align-items:center;gap:0;'
        + 'background:var(--wr-chrome-bg);border-bottom:1px solid transparent;z-index:4;box-sizing:border-box;}'
        + '.e1-urlbox{flex:1 1 auto;height:32px;border-radius:999px;padding:0 14px;display:flex;align-items:center;gap:8px;'
        + 'background:rgba(127,148,184,.11);border:1px solid rgba(127,148,184,.18);color:var(--wr-chrome-tx);overflow:hidden;}'
        + '.e1-urltxt{font:500 12.5px/1 ui-monospace,SFMono-Regular,Consolas,monospace;white-space:nowrap;overflow:hidden;letter-spacing:.01em;}'
        + '.e1-caret{display:inline-block;width:2px;height:14px;background:var(--wr-accent);vertical-align:-2px;margin-left:1px;}'
        + '.e1-go{margin-left:10px;padding:7px 13px;border-radius:999px;font:700 11px/1 ui-monospace,monospace;background:var(--wr-accent);color:#fff;flex:0 0 auto;will-change:transform,opacity;}'
        + '.e1-pulse{position:absolute;left:50%;top:50%;width:520px;height:54px;margin:-27px 0 0 -260px;border-radius:999px;'
        + 'border:2px solid var(--wr-accent);opacity:0;pointer-events:none;will-change:transform,opacity;}'
        + '.e1-vp{position:relative;width:840px;height:462px;overflow:hidden;background:var(--wr-page-bg);transform-origin:50% 0%;}'
        + '.e1-scroll{width:840px;}'
        + '.e1-sb-track{position:absolute;right:6px;top:10px;bottom:10px;width:4px;border-radius:2px;background:rgba(148,163,184,.16);z-index:5;opacity:0;}'
        + '.e1-sb-thumb{position:absolute;left:0;top:0;width:4px;height:110px;border-radius:2px;background:var(--wr-accent);opacity:.82;will-change:transform;}'
        + '</style>'
        + '<div class="wr-bg" style="background:' + pal.stageBg + '">'
        + '<div class="wr-dots"></div>'
        + '<div class="wr-ambient e1-glow" style="left:180px;top:60px;width:600px;height:360px;background:' + pal.accent + ';opacity:.18"></div>'
        + '</div>'
        + '<div class="e1-scene">'
        + '  <div class="e1-pulse"></div>'
        + '  <div class="e1-beam-wrap"><div class="e1-beam-rot"></div></div>'
        + '  <div class="e1-shell">'
        + '    <div class="e1-bar">'
        + '      <div class="wr-tl e1-tl"><i></i><i></i><i></i></div>'
        + '      <div class="e1-urlbox">'
        + '        ' + LOCK_SVG
        + '        ' + faviconHtml(page, 15)
        + '        <span class="e1-urltxt" data-full="' + esc(urlText) + '"></span><span class="e1-caret"></span>'
        + '      </div>'
        + '      <div class="e1-go">OPEN ↵</div>'
        + '    </div>'
        + '    <div class="e1-vp">'
        + '      <div class="e1-scroll" style="position:relative"><img class="wr-img-cover e1-img" src="' + page.images.desktopFull + '" alt="">' + highlightPinHtml(page, 840) + '</div>'
        + '      <div class="e1-sb-track"><div class="e1-sb-thumb"></div></div>'
        + '    </div>'
        + '    ' + opticalSweepHtml('e1-opt')
        + '  </div>'
        + '</div>'
        + '<div class="wr-badge e1-badge" style="left:60px;bottom:14px"><span class="dot"></span><span>' + esc(page.displayTitle) + ' · ' + esc(page.host) + '</span></div>'
        + '<div class="wr-vignette"></div>';
    },
    setup: function (r) {
      r._shell = r.querySelector('.e1-shell');
      r._bar = r.querySelector('.e1-bar');
      r._urlbox = r.querySelector('.e1-urlbox');
      r._tl = r.querySelector('.e1-tl');
      r._txt = r.querySelector('.e1-urltxt');
      r._fullUrl = r._txt.getAttribute('data-full') || '';
      r._caret = r.querySelector('.e1-caret');
      r._go = r.querySelector('.e1-go');
      r._pulse = r.querySelector('.e1-pulse');
      r._vp = r.querySelector('.e1-vp');
      r._scroll = r.querySelector('.e1-scroll');
      r._opt = queryOpticalSweep(r, '.e1-opt');
      r._beamWrap = r.querySelector('.e1-beam-wrap');
      r._beamRot = r.querySelector('.e1-beam-rot');
      r._sbTrack = r.querySelector('.e1-sb-track');
      r._sbThumb = r.querySelector('.e1-sb-thumb');
      r._glow = r.querySelector('.e1-glow');
      r._badge = r.querySelector('.e1-badge');
    },
    tick: function (r, t, ctx) {
      var page = ctx.page;
      var pIn = seg(t, 0.02, 0.48, E.outBack);
      var pType = seg(t, 0.42, 1.48, E.linear);
      var chars = Math.round(r._fullUrl.length * pType);
      r._txt.textContent = r._fullUrl.slice(0, chars);
      var blink = (t < 1.72) ? (Math.floor(t * 6.5) % 2 === 0 ? 1 : 0.15) : 0;
      r._caret.style.opacity = blink.toFixed(2);

      var pClick = Math.sin(clamp(inv(t, 1.55, 1.78)) * Math.PI);
      var pPulse = seg(t, 1.62, 2.20, E.outQuart);
      r._pulse.style.opacity = ((1 - pPulse) * (t >= 1.62 && t <= 2.25 ? 0.85 : 0)).toFixed(3);
      r._pulse.style.transform = 'scale(' + lerp(0.98, 1.24, pPulse).toFixed(3) + ',' + lerp(1.0, 2.05, pPulse).toFixed(3) + ')';

      var pMove = seg(t, 1.80, 2.55, E.inOutCubic);
      var pOpen = seg(t, 1.98, 2.95, E.outExpo);
      var pTilt = seg(t, 2.02, 3.05, E.outQuart);

      var curW = lerp(540, 840, pMove);
      var barH = lerp(52, 44, pMove);
      var curH = lerp(52, 506, pOpen);
      var curX = (W - curW) / 2;
      var curY = lerp(H / 2 - 26, 26, pMove);
      var radius = lerp(26, 15, pMove);
      var sc = lerp(0.84, 1.0, pIn) * (1 - 0.018 * pClick);
      var rotX = lerp(0, -14, seg(t, 1.92, 2.28, E.outCubic)) * (1 - pTilt);

      r._shell.style.left = curX.toFixed(2) + 'px';
      r._shell.style.top = curY.toFixed(2) + 'px';
      r._shell.style.width = curW.toFixed(2) + 'px';
      r._shell.style.height = curH.toFixed(2) + 'px';
      r._shell.style.borderRadius = radius.toFixed(1) + 'px';
      r._shell.style.opacity = clamp(pIn * 1.4).toFixed(3);
      r._shell.style.transform = 'scale(' + sc.toFixed(4) + ') rotateX(' + rotX.toFixed(2) + 'deg)';

      if (r._bar) {
        r._bar.style.height = barH.toFixed(1) + 'px';
        r._bar.style.borderBottomColor = pOpen > 0.04 ? 'var(--wr-chrome-bd)' : 'transparent';
      }
      if (r._urlbox) {
        r._urlbox.style.height = lerp(32, 28, pMove).toFixed(1) + 'px';
        r._urlbox.style.borderRadius = lerp(18, 8, pMove).toFixed(1) + 'px';
      }

      var tlP = seg(t, 1.90, 2.38, E.outCubic);
      r._tl.style.opacity = seg(t, 2.05, 2.48, E.outCubic).toFixed(3);
      r._tl.style.width = (lerp(0, 42, tlP)).toFixed(1) + 'px';
      r._tl.style.marginRight = (lerp(0, 12, tlP)).toFixed(1) + 'px';
      r._tl.style.overflow = 'hidden';
      var goHide = seg(t, 1.90, 2.32, E.outCubic);
      r._go.style.opacity = (1 - goHide).toFixed(3);
      r._go.style.marginLeft = (lerp(10, 0, goHide)).toFixed(1) + 'px';
      r._go.style.transform = 'scale(' + (1 - 0.14 * pClick).toFixed(3) + ')';

      var vpOp = seg(t, 1.98, 2.40, E.outCubic);
      r._vp.style.visibility = vpOp > 0.005 ? 'visible' : 'hidden';
      r._vp.style.opacity = vpOp.toFixed(3);
      r._vp.style.transform = 'translateY(' + lerp(-18, 0, pOpen).toFixed(2) + 'px) scale(' + lerp(1.03, 1.0, pOpen).toFixed(4) + ')';

      // 真实 4 层物理玻璃扫光掠过整个浏览器框与边框 (2.38 - 3.45)
      var pSw = seg(t, 2.38, 3.45, E.inOutCubic);
      updateOpticalSweep(r._opt, pSw, { intensity: 1.0, widthPx: 840, skewDeg: -22, darkPage: page.isDark });

      var pBeamIn = seg(t, 2.72, 3.20, E.outCubic);
      r._beamWrap.style.left = (curX - 2).toFixed(2) + 'px';
      r._beamWrap.style.top = (curY - 2).toFixed(2) + 'px';
      r._beamWrap.style.width = (curW + 4).toFixed(2) + 'px';
      r._beamWrap.style.height = (curH + 4).toFixed(2) + 'px';
      r._beamWrap.style.opacity = (pBeamIn * 0.88).toFixed(3);
      r._beamRot.style.transform = 'rotate(' + ((t - 2.7) * 108).toFixed(1) + 'deg)';

      var targetScroll = calcHighlightScroll(page, 840, 462, 40);
      var pScroll = seg(t, 3.45, 5.45, E.inOutCubic);
      r._scroll.style.transform = 'translateY(' + (-targetScroll * pScroll).toFixed(2) + 'px)';
      var hlPin1 = r.querySelector('.wr-hl-pin');
      if (hlPin1) hlPin1.style.opacity = seg(t, 4.95, 5.55, E.outCubic).toFixed(3);

      var sbAlpha = seg(t, 3.30, 3.65, E.outCubic) * (1 - seg(t, 5.70, 6.20, E.outCubic) * 0.4);
      r._sbTrack.style.opacity = sbAlpha.toFixed(3);
      r._sbThumb.style.transform = 'translateY(' + (pScroll * 318).toFixed(1) + 'px)';

      var pBadge = seg(t, 2.95, 3.45, E.outCubic);
      r._badge.style.opacity = pBadge.toFixed(3);
      r._badge.style.transform = 'translateY(' + lerp(16, 0, pBadge).toFixed(1) + 'px)';
      r._glow.style.opacity = lerp(0.12, 0.24, pOpen).toFixed(3);
    }
  };

  /* ==========================================================================
     动效 02 · 3D 倾角俯升 · 折翼展平 (oblique-rise-flatten) [展开入场]
     ======================================================================== */
  var effect02 = {
    id: 'oblique-rise-flatten',
    index: '02',
    group: 'reveal',
    name: '3D 倾角俯升 · 折翼展平',
    en: '3D Oblique Crane Rise & Flatten',
    tag: '3D 展平',
    dur: 6.8,
    rest: 3.25,
    refs: ['screen-cam-locked-oblique', 'crane-rise-reveal', 'Light Sweep'],
    summary: '网页以深景 3D 俯仰姿态从透视网格地面升起，自带厚度边框与软接触影；随后镜头沿升降臂拉升将页面丝滑展平至全幅正视，真实玻璃色散扫光掠过边框后切入正文巡航。',
    beats: [
      { t: 0.35, label: '低机位起升' },
      { t: 1.45, label: '3D 倾角巡航' },
      { t: 2.65, label: '折翼展平' },
      { t: 3.25, label: '光学扫光峰值' },
      { t: 4.90, label: '正文推读' }
    ],
    html: function (page, pal) {
      var urlText = formatDisplayUrl(page);
      return ''
        + '<style>'
        + '.e2-floor{position:absolute;left:-180px;right:-180px;bottom:-120px;height:420px;transform-origin:50% 100%;'
        + 'transform:perspective(700px) rotateX(68deg);pointer-events:none;'
        + 'background-image:linear-gradient(var(--wr-grid) 1px,transparent 1px),linear-gradient(90deg,var(--wr-grid) 1px,transparent 1px);'
        + 'background-size:48px 48px;-webkit-mask-image:radial-gradient(ellipse 68% 72% at 50% 60%,#000 18%,transparent 78%);}'
        + '.e2-scene{position:absolute;inset:0;perspective:1380px;perspective-origin:50% 45%;}'
        + '.e2-shadow{position:absolute;left:95px;top:92px;width:770px;height:460px;border-radius:26px;'
        + 'background:rgba(0,0,0,.55);filter:blur(44px);pointer-events:none;will-change:transform,opacity;}'
        + '.e2-slab{position:absolute;left:70px;top:30px;width:820px;height:504px;border-radius:16px;'
        + 'transform-style:preserve-3d;}'
        + '.e2-rim{position:absolute;inset:0;border-radius:16px;background:linear-gradient(180deg,rgba(255,255,255,.22),rgba(255,255,255,.04));'
        + 'transform:translateZ(-10px);box-shadow:0 22px 46px rgba(0,0,0,.45);}'
        + '.e2-win{position:absolute;inset:0;border-radius:15px;overflow:hidden;background:var(--wr-page-bg);'
        + 'border:1px solid var(--wr-chrome-bd);box-shadow:var(--wr-shadow);}'
        + '.e2-bar{height:40px;padding:0 15px;display:flex;align-items:center;justify-content:space-between;'
        + 'background:var(--wr-chrome-bg);border-bottom:1px solid var(--wr-chrome-bd);}'
        + '.e2-pill{display:flex;align-items:center;gap:7px;padding:4px 14px;border-radius:999px;'
        + 'background:rgba(127,148,184,.10);color:var(--wr-chrome-tx);font:500 11.5px/1 ui-monospace,monospace;}'
        + '.e2-vp{position:relative;width:820px;height:464px;overflow:hidden;background:var(--wr-page-bg);}'
        + '.e2-scroll{width:820px;}'
        + '.e2-meta{right:70px;bottom:14px;}'
        + '</style>'
        + '<div class="wr-bg" style="background:' + pal.stageBg + '">'
        + '<div class="wr-ambient e2-glow" style="left:210px;top:90px;width:540px;height:320px;background:' + pal.accent + ';opacity:.20"></div>'
        + '<div class="e2-floor"></div>'
        + '</div>'
        + '<div class="e2-scene">'
        + '  <div class="e2-shadow"></div>'
        + '  <div class="e2-slab">'
        + '    <div class="e2-rim"></div>'
        + '    <div class="e2-win">'
        + '      <div class="e2-bar">'
        + '        <div class="wr-tl"><i></i><i></i><i></i></div>'
        + '        <div class="e2-pill">' + faviconHtml(page, 13) + '<span>' + esc(urlText) + '</span></div>'
        + '        <div style="width:42px;text-align:right;font:600 10px/1 ui-monospace,monospace;color:var(--wr-chrome-muted)">2× HD</div>'
        + '      </div>'
        + '      <div class="e2-vp">'
        + '        <div class="e2-scroll" style="position:relative"><img class="wr-img-cover" src="' + page.images.desktopFull + '" alt="">' + highlightPinHtml(page, 820) + '</div>'
        + '      </div>'
        + '      ' + opticalSweepHtml('e2-opt')
        + '    </div>'
        + '  </div>'
        + '</div>'
        + '<div class="wr-badge e2-meta"><span class="dot"></span><span>OBLIQUE CRANE · ' + esc(page.displayTitle) + '</span></div>'
        + '<div class="wr-vignette"></div>';
    },
    setup: function (r) {
      r._slab = r.querySelector('.e2-slab');
      r._shadow = r.querySelector('.e2-shadow');
      r._scroll = r.querySelector('.e2-scroll');
      r._opt = queryOpticalSweep(r, '.e2-opt');
      r._floor = r.querySelector('.e2-floor');
      r._meta = r.querySelector('.e2-meta');
    },
    tick: function (r, t, ctx) {
      var page = ctx.page;
      var pRise = seg(t, 0.05, 1.95, E.outQuart);
      var pFlat = seg(t, 1.92, 3.32, E.inOutCubic);
      var pPush = seg(t, 3.55, 4.55, E.inOutCubic) * (1 - seg(t, 5.75, 6.65, E.inOutCubic));

      var rx = lerp(52, 30, pRise) * (1 - pFlat);
      var ry = lerp(-24, -10, pRise) * (1 - pFlat);
      var rz = lerp(8, 3.5, pRise) * (1 - pFlat);
      var ty = lerp(145, 22, pRise) * (1 - pFlat) + lerp(0, -2, pFlat);
      var sc = lerp(0.70, 0.86, pRise) + lerp(0, 0.14, pFlat) + 0.045 * pPush;
      var op = seg(t, 0.02, 0.55, E.outCubic);

      r._slab.style.opacity = op.toFixed(3);
      r._slab.style.transform =
        'translateY(' + ty.toFixed(2) + 'px) scale(' + sc.toFixed(4) + ')'
        + ' rotateX(' + rx.toFixed(2) + 'deg) rotateY(' + ry.toFixed(2) + 'deg) rotateZ(' + rz.toFixed(2) + 'deg)';

      r._shadow.style.opacity = (op * lerp(0.55, 0.28, pFlat)).toFixed(3);
      r._shadow.style.transform =
        'translate(' + lerp(28, 0, pFlat).toFixed(1) + 'px,' + (ty + lerp(58, 22, pFlat)).toFixed(1) + 'px)'
        + ' scale(' + lerp(0.84, 0.98, pFlat).toFixed(3) + ',' + lerp(0.56, 0.95, pFlat).toFixed(3) + ')';

      r._floor.style.opacity = lerp(0.85, 0.25, pFlat).toFixed(3);

      // 展平瞬间触发真实 4 层棚拍玻璃扫光 + 金属边框追光 (2.68 - 3.85)
      var pSw = seg(t, 2.68, 3.85, E.inOutCubic);
      updateOpticalSweep(r._opt, pSw, { intensity: 1.08, widthPx: 820, skewDeg: -24, darkPage: page.isDark });

      var targetScroll = calcHighlightScroll(page, 820, 464, 28);
      var pScroll = seg(t, 3.65, 5.55, E.inOutCubic);
      r._scroll.style.transform = 'translateY(' + (-targetScroll * pScroll).toFixed(2) + 'px)';
      var hlPin2 = r.querySelector('.wr-hl-pin');
      if (hlPin2) hlPin2.style.opacity = seg(t, 5.15, 5.75, E.outCubic).toFixed(3);

      var pMeta = seg(t, 2.95, 3.45, E.outCubic);
      r._meta.style.opacity = pMeta.toFixed(3);
      r._meta.style.transform = 'translateY(' + lerp(16, 0, pMeta).toFixed(1) + 'px)';
    }
  };

  /* ==========================================================================
     动效 03 · 百叶折幕 · 切片拼屏 (slice-curtain-assemble) [展开入场]
     ======================================================================== */
  var SLICES = 7;
  var effect03 = {
    id: 'slice-curtain-assemble',
    index: '03',
    group: 'reveal',
    name: '百叶折幕 · 切片拼屏',
    en: '3D Louver Slice Curtain Assemble',
    tag: '切片拼合',
    dur: 7.4,
    rest: 4.0,
    refs: ['curved-filmstrip-flatten', 'crd-mask-reveal', 'assemble-then-type-flyin'],
    summary: '先以精密测绘线框勾勒浏览器画幅，再将真实网页拆分为 7 道立体百叶切片错峰翻折归位；激光焊缝与光学柔光伴行扫过无缝锁死高清全屏，接续平滑巡视。',
    beats: [
      { t: 0.30, label: '测绘定框' },
      { t: 1.20, label: '七叶翻折' },
      { t: 2.48, label: '激光焊缝' },
      { t: 3.25, label: '高清锁定' },
      { t: 4.70, label: '微倾巡视' }
    ],
    html: function (page, pal) {
      var urlText = formatDisplayUrl(page);
      var winW = 840, winH = 506, barH = 40, vpH = winH - barH;
      var sliceW = winW / SLICES;
      var slicesHtml = '';
      for (var i = 0; i < SLICES; i++) {
        slicesHtml += ''
          + '<div class="e3-sl" data-i="' + i + '" style="left:' + (i * sliceW) + 'px;width:' + sliceW + 'px;height:' + vpH + 'px">'
          + '  <div class="e3-sl-in">'
          + '    <img src="' + page.images.desktopHero + '" style="position:absolute;left:' + (-i * sliceW) + 'px;top:0;width:' + winW + 'px;height:auto;max-width:none" alt="">'
          + '    <div class="e3-sl-shade"></div>'
          + '  </div>'
          + '</div>';
      }
      return ''
        + '<style>'
        + '.e3-guides{position:absolute;left:60px;top:28px;width:840px;height:506px;pointer-events:none;will-change:opacity;}'
        + '.e3-frame-line{position:absolute;inset:0;border:1px dashed var(--wr-accent);border-radius:15px;opacity:.45;}'
        + '.e3-corner{position:absolute;width:16px;height:16px;border-color:var(--wr-accent);border-style:solid;border-width:0;}'
        + '.e3-c1{left:-6px;top:-6px;border-left-width:2px;border-top-width:2px;}'
        + '.e3-c2{right:-6px;top:-6px;border-right-width:2px;border-top-width:2px;}'
        + '.e3-c3{left:-6px;bottom:-6px;border-left-width:2px;border-bottom-width:2px;}'
        + '.e3-c4{right:-6px;bottom:-6px;border-right-width:2px;border-bottom-width:2px;}'
        + '.e3-dim{position:absolute;left:50%;top:-22px;transform:translateX(-50%);font:600 10.5px/1 ui-monospace,monospace;letter-spacing:.14em;color:var(--wr-ink-quiet);}'
        + '.e3-stage{position:absolute;left:60px;top:28px;width:840px;height:506px;perspective:1250px;will-change:transform;}'
        + '.e3-win{position:absolute;inset:0;border-radius:15px;overflow:hidden;border:1px solid var(--wr-chrome-bd);'
        + 'box-shadow:var(--wr-shadow);background:transparent;transform-style:preserve-3d;will-change:transform,border-color,box-shadow;}'
        + '.e3-bar{position:relative;height:40px;padding:0 15px;display:flex;align-items:center;gap:12px;'
        + 'background:var(--wr-chrome-bg);border-bottom:1px solid var(--wr-chrome-bd);z-index:6;will-change:transform,opacity;}'
        + '.e3-addr{flex:1;font:500 12px/1 ui-monospace,monospace;color:var(--wr-chrome-tx);display:flex;align-items:center;gap:8px;overflow:hidden;}'
        + '.e3-vp{position:relative;width:840px;height:' + vpH + 'px;overflow:hidden;perspective:1100px;}'
        + '.e3-sl{position:absolute;top:0;transform-style:preserve-3d;will-change:transform,opacity;}'
        + '.e3-sl-in{position:relative;width:100%;height:100%;overflow:hidden;border-right:1px solid rgba(255,255,255,.06);box-sizing:border-box;background:var(--wr-page-bg);}'
        + '.e3-sl-shade{position:absolute;inset:0;background:linear-gradient(90deg,rgba(0,0,0,.55),transparent 60%,rgba(255,255,255,.12));pointer-events:none;will-change:opacity;}'
        + '.e3-solid{position:absolute;inset:0;background:var(--wr-page-bg);opacity:0;z-index:3;overflow:hidden;will-change:opacity;}'
        + '.e3-solid-scroll{width:840px;will-change:transform;}'
        + '.e3-laser{position:absolute;top:-10px;bottom:-10px;width:2px;background:#fff;'
        + 'box-shadow:0 0 14px 2px var(--wr-accent),0 0 34px 6px var(--wr-accent);z-index:8;opacity:0;pointer-events:none;will-change:transform,opacity;}'
        + '</style>'
        + '<div class="wr-bg" style="background:' + pal.stageBg + '">'
        + '<div class="wr-dots"></div>'
        + '<div class="wr-ambient" style="left:140px;top:110px;width:680px;height:360px;background:' + pal.accent + ';opacity:.15"></div>'
        + '</div>'
        + '<div class="e3-guides">'
        + '  <div class="e3-frame-line"></div>'
        + '  <i class="e3-corner e3-c1"></i><i class="e3-corner e3-c2"></i><i class="e3-corner e3-c3"></i><i class="e3-corner e3-c4"></i>'
        + '  <span class="e3-dim">VIEWPORT · 1440 × 900 · 07 SLICES</span>'
        + '</div>'
        + '<div class="e3-stage">'
        + '  <div class="e3-win">'
        + '    <div class="e3-bar">'
        + '      <div class="wr-tl"><i></i><i></i><i></i></div>'
        + '      <div class="e3-addr">' + faviconHtml(page, 14) + '<span>' + esc(urlText) + '</span></div>'
        + '      <span style="font:600 10.5px/1 ui-monospace,monospace;color:var(--wr-accent)">ASSEMBLED</span>'
        + '    </div>'
        + '    <div class="e3-vp">'
        + '      <div class="e3-slices">' + slicesHtml + '</div>'
        + '      <div class="e3-solid"><div class="e3-solid-scroll" style="position:relative"><img class="wr-img-cover" src="' + page.images.desktopFull + '" alt="">' + highlightPinHtml(page, 840) + '</div></div>'
        + '      <div class="e3-laser"></div>'
        + '    </div>'
        + '    ' + opticalSweepHtml('e3-opt')
        + '  </div>'
        + '</div>'
        + '<div class="wr-badge e3-badge" style="left:60px;bottom:14px"><span class="dot"></span><span>' + esc(page.displayTitle) + ' · 7-SLICE CURTAIN</span></div>'
        + '<div class="wr-vignette"></div>';
    },
    setup: function (r) {
      r._guides = r.querySelector('.e3-guides');
      r._win = r.querySelector('.e3-win');
      r._bar = r.querySelector('.e3-bar');
      r._slices = [].slice.call(r.querySelectorAll('.e3-sl'));
      r._shades = [].slice.call(r.querySelectorAll('.e3-sl-shade'));
      r._solid = r.querySelector('.e3-solid');
      r._solidScroll = r.querySelector('.e3-solid-scroll');
      r._laser = r.querySelector('.e3-laser');
      r._opt = queryOpticalSweep(r, '.e3-opt');
      r._badge = r.querySelector('.e3-badge');
    },
    tick: function (r, t, ctx) {
      var page = ctx.page;
      var gIn = seg(t, 0.04, 0.45, E.outCubic);
      var gOut = seg(t, 2.25, 2.75, E.outCubic);
      r._guides.style.opacity = (gIn * (1 - gOut)).toFixed(3);

      for (var i = 0; i < SLICES; i++) {
        var st = 0.36 + i * 0.095;
        var p = seg(t, st, st + 0.92, E.outExpo);
        var ry = lerp(-66, 0, p);
        var ty = lerp((i % 2 === 0 ? -42 : 42), 0, p);
        var tz = lerp(-140, 0, p);
        var sc = lerp(0.84, 1.0, p);
        r._slices[i].style.opacity = clamp(p * 1.65).toFixed(3);
        r._slices[i].style.transform =
          'translate3d(0,' + ty.toFixed(2) + 'px,' + tz.toFixed(1) + 'px) rotateY(' + ry.toFixed(2) + 'deg) scale(' + sc.toFixed(4) + ')';
        r._shades[i].style.opacity = (1 - p).toFixed(3);
      }

      var pLaser = seg(t, 2.10, 2.95, E.inOutCubic);
      var laserX = lerp(-24, 864, pLaser);
      r._laser.style.transform = 'translateX(' + laserX.toFixed(1) + 'px)';
      r._laser.style.opacity = (Math.sin(pLaser * Math.PI) * 1.05).toFixed(3);

      // 伴随激光焊缝掠过的真实玻璃漫反射余晖
      updateOpticalSweep(r._opt, pLaser, { intensity: 0.72, widthPx: 840, skewDeg: -10, darkPage: page.isDark });

      var revealPct = clamp((laserX / 840) * 100, 0, 100);
      r._solid.style.opacity = t >= 2.10 ? '1' : '0';
      r._solid.style.clipPath = 'inset(0 ' + (100 - revealPct).toFixed(2) + '% 0 0)';

      var pBar = seg(t, 2.02, 2.68, E.outQuart);
      r._bar.style.opacity = pBar.toFixed(3);
      r._bar.style.transform = 'translateY(' + lerp(-40, 0, pBar).toFixed(2) + 'px)';

      var drift = Math.sin(clamp(inv(t, 3.05, 5.95)) * Math.PI);
      var gentleRy = drift * 4.5 * Math.cos((t - 3.05) * 1.4);
      var gentleSc = 1 + 0.025 * drift;
      r._win.style.transform = 'scale(' + gentleSc.toFixed(4) + ') rotateY(' + gentleRy.toFixed(2) + 'deg)';
      r._win.style.borderColor = pBar > 0.05 ? '' : 'transparent';
      r._win.style.boxShadow = pBar > 0.1 ? '' : 'none';

      var targetScroll = calcHighlightScroll(page, 840, 466, 0);
      var pScroll = seg(t, 3.35, 5.25, E.inOutCubic);
      r._solidScroll.style.transform = 'translateY(' + (-targetScroll * pScroll).toFixed(2) + 'px)';
      var hlPin3 = r.querySelector('.wr-hl-pin');
      if (hlPin3) hlPin3.style.opacity = seg(t, 4.85, 5.45, E.outCubic).toFixed(3);

      var pBadge = seg(t, 2.75, 3.25, E.outCubic);
      r._badge.style.opacity = pBadge.toFixed(3);
      r._badge.style.transform = 'translateY(' + lerp(14, 0, pBadge).toFixed(1) + 'px)';
    }
  };

  /* ==========================================================================
     动效 04 · 等距分层 · 破面展阅 (isometric-layer-fanout) [展开入场]
     ======================================================================== */
  var effect04 = {
    id: 'isometric-layer-fanout',
    index: '04',
    group: 'reveal',
    name: '等距分层 · 破面展阅',
    en: 'Isometric Multi-Layer Fanout & Dock',
    tag: '多端层叠',
    dur: 7.2,
    rest: 2.8,
    refs: ['mg-isometric', 'card-stack', '334 桌面到手机'],
    summary: '在等距 3D 空间中将同一网页破面拆解为三层实景：桌面首屏、核心内容卡（README）与手机竖屏；陈列定格后流畅展平并掠过真实玻璃扫光，落稳双端同框。',
    beats: [
      { t: 0.45, label: '蓝图落底' },
      { t: 1.55, label: '三层破面' },
      { t: 2.80, label: '等距悬停' },
      { t: 4.35, label: '展平归位' },
      { t: 5.85, label: '双端同框' }
    ],
    html: function (page, pal) {
      var urlText = formatDisplayUrl(page);
      return ''
        + '<style>'
        + '.e4-scene{position:absolute;inset:0;perspective:1550px;perspective-origin:50% 48%;}'
        + '.e4-rig{position:absolute;left:50%;top:50%;width:0;height:0;transform-style:preserve-3d;will-change:transform;}'
        + '.e4-plate{position:absolute;left:-320px;top:-200px;width:640px;height:400px;border-radius:18px;'
        + 'border:1px solid var(--wr-accent);background:rgba(88,166,255,.04);'
        + 'background-image:linear-gradient(var(--wr-grid) 1px,transparent 1px),linear-gradient(90deg,var(--wr-grid) 1px,transparent 1px);'
        + 'background-size:32px 32px;will-change:transform,opacity;}'
        + '.e4-desk{position:absolute;left:-350px;top:-218px;width:700px;height:436px;border-radius:14px;overflow:hidden;'
        + 'background:var(--wr-page-bg);border:1px solid var(--wr-chrome-bd);box-shadow:var(--wr-shadow);will-change:transform,opacity;}'
        + '.e4-bar{height:34px;padding:0 12px;display:flex;align-items:center;gap:10px;background:var(--wr-chrome-bg);border-bottom:1px solid var(--wr-chrome-bd);}'
        + '.e4-bar span{font:500 11px/1 ui-monospace,monospace;color:var(--wr-chrome-tx);overflow:hidden;white-space:nowrap;text-overflow:ellipsis;}'
        + '.e4-desk-vp{position:relative;width:700px;height:402px;overflow:hidden;}'
        + '.e4-roi{position:absolute;left:36px;top:148px;width:458px;height:212px;border-radius:10px;'
        + 'border:2px solid var(--wr-accent);background:rgba(88,166,255,.08);box-shadow:0 0 28px rgba(88,166,255,.28);opacity:0;pointer-events:none;will-change:opacity,transform;}'
        + '.e4-roi-tag{position:absolute;left:10px;top:-24px;padding:4px 9px;border-radius:6px;background:var(--wr-accent);color:#fff;'
        + 'font:700 10px/1 -apple-system,BlinkMacSystemFont,"Segoe UI",ui-monospace,sans-serif;letter-spacing:.04em;white-space:nowrap;box-shadow:0 6px 14px rgba(0,0,0,.28);}'
        + '.e4-roi-tag.inside{top:8px;}'
        + '.e4-mid{position:absolute;left:-150px;top:-115px;width:360px;height:226px;border-radius:13px;overflow:hidden;'
        + 'background:var(--wr-page-bg);border:1.5px solid var(--wr-accent);box-shadow:0 26px 64px rgba(0,0,0,.48);will-change:transform,opacity;}'
        + '.e4-chip{position:absolute;left:10px;top:10px;z-index:3;padding:4px 9px;border-radius:999px;font:700 9.5px/1 ui-monospace,monospace;'
        + 'background:rgba(12,17,27,.84);color:#fff;border:1px solid rgba(255,255,255,.18);letter-spacing:.08em;}'
        + '.e4-phone{position:absolute;left:-92px;top:-192px;width:184px;height:384px;border-radius:30px;padding:7px;box-sizing:border-box;'
        + 'background:linear-gradient(155deg,#2b3344,#10141d);border:1px solid rgba(255,255,255,.22);'
        + 'box-shadow:0 28px 66px rgba(0,0,0,.52);will-change:transform,opacity;}'
        + '.e4-phone-scr{position:relative;width:100%;height:100%;border-radius:24px;overflow:hidden;background:var(--wr-page-bg);}'
        + '.e4-island{position:absolute;left:50%;top:8px;width:54px;height:14px;margin-left:-27px;border-radius:999px;background:#07090e;z-index:4;}'
        + '</style>'
        + '<div class="wr-bg" style="background:' + pal.stageBg + '">'
        + '<div class="wr-dots"></div>'
        + '<div class="wr-ambient" style="left:160px;top:80px;width:640px;height:400px;background:' + pal.accent + ';opacity:.17"></div>'
        + '</div>'
        + '<div class="e4-scene">'
        + '  <div class="e4-rig">'
        + '    <div class="e4-plate"></div>'
        + '    <div class="e4-desk">'
        + '      <div class="e4-bar"><div class="wr-tl"><i></i><i></i><i></i></div>' + faviconHtml(page, 13) + '<span>' + esc(urlText) + '</span></div>'
        + '      <div class="e4-desk-vp">'
        + '        <img class="wr-img-cover" src="' + page.images.desktopHero + '" alt="">'
        + '        <div class="e4-roi"><span class="e4-roi-tag"></span></div>'
        + '      </div>'
        + '      ' + opticalSweepHtml('e4-opt')
        + '    </div>'
        + '    <div class="e4-mid">'
        + '      <span class="e4-chip">' + esc((getHighlight(page).isCustom && getHighlight(page).title.trim()) ? getHighlight(page).title.trim() : 'SECTION / README') + '</span>'
        + highlightCropHtml(page, 360, 226)
        + '    </div>'
        + '    <div class="e4-phone">'
        + '      <div class="e4-phone-scr">'
        + '        <div class="e4-island"></div>'
        + '        <img class="wr-img-cover" src="' + page.images.mobileHero + '" alt="">'
        + '      </div>'
        + '    </div>'
        + '  </div>'
        + '</div>'
        + '<div class="wr-badge e4-badge" style="left:48px;bottom:18px"><span class="dot"></span><span>DESKTOP 1440px + MOBILE 390px · ' + esc(page.displayTitle) + '</span></div>'
        + '<div class="wr-vignette"></div>';
    },
    setup: function (r) {
      r._rig = r.querySelector('.e4-rig');
      r._plate = r.querySelector('.e4-plate');
      r._desk = r.querySelector('.e4-desk');
      r._opt = queryOpticalSweep(r, '.e4-opt');
      r._mid = r.querySelector('.e4-mid');
      r._phone = r.querySelector('.e4-phone');
      r._roi = r.querySelector('.e4-roi');
      r._roiTag = r.querySelector('.e4-roi-tag');
      r._badge = r.querySelector('.e4-badge');
    },
    tick: function (r, t, ctx) {
      var page = ctx.page;
      var pPlate = seg(t, 0.05, 0.72, E.outExpo);
      var pDesk = seg(t, 0.35, 1.35, E.outExpo);
      var pMid = seg(t, 0.65, 1.70, E.outExpo);
      var pPhone = seg(t, 0.92, 2.02, E.outBack);
      var drift = Math.sin(clamp(inv(t, 1.80, 3.70)) * Math.PI);
      var pDock = seg(t, 3.55, 5.10, E.inOutCubic);

      var rigRx = lerp(48 + drift * 3, 0, pDock);
      var rigRz = lerp(-26 + drift * 4, 0, pDock);
      var rigScale = lerp(0.86, 1.0, pDock);
      var rigY = lerp(28, 0, pDock);
      r._rig.style.transform =
        'translate3d(0,' + rigY.toFixed(2) + 'px,0) scale(' + rigScale.toFixed(4) + ')'
        + ' rotateX(' + rigRx.toFixed(2) + 'deg) rotateZ(' + rigRz.toFixed(2) + 'deg)';

      r._plate.style.opacity = (pPlate * (1 - pDock)).toFixed(3);
      r._plate.style.transform = 'translateZ(-56px) scale(' + lerp(0.75, 1.0, pPlate).toFixed(3) + ')';

      var dX = lerp(0, -82, pDock);
      var dY = lerp(0, -10, pDock);
      var dZ = lerp(lerp(-40, 32, pDesk), 0, pDock);
      var dSc = lerp(lerp(0.88, 1.0, pDesk), 1.04, pDock);
      r._desk.style.opacity = clamp(pDesk * 1.4).toFixed(3);
      r._desk.style.transform =
        'translate3d(' + dX.toFixed(1) + 'px,' + dY.toFixed(1) + 'px,' + dZ.toFixed(1) + 'px) scale(' + dSc.toFixed(4) + ')';

      var mOut = seg(t, 3.45, 4.35, E.inOutCubic);
      var mX = lerp(110, 148, pMid) + lerp(0, 80, mOut);
      var mY = lerp(-30, -96, pMid) + lerp(0, -40, mOut);
      var mZ = lerp(20, 130, pMid) * (1 - mOut);
      r._mid.style.opacity = (clamp(pMid * 1.4) * (1 - mOut)).toFixed(3);
      r._mid.style.transform =
        'translate3d(' + mX.toFixed(1) + 'px,' + mY.toFixed(1) + 'px,' + mZ.toFixed(1) + 'px) scale(' + lerp(0.82, 0.96, pMid).toFixed(3) + ')';

      var phX = lerp(-245, 316, pDock);
      var phY = lerp(65, 22, pDock);
      var phZ = lerp(lerp(40, 175, pPhone), 40, pDock);
      var phRz = lerp(12, 0, pDock);
      var phRx = lerp(-18, 0, pDock);
      var phSc = lerp(lerp(0.75, 0.86, pPhone), 0.96, pDock);
      r._phone.style.opacity = clamp(pPhone * 1.35).toFixed(3);
      r._phone.style.transform =
        'translate3d(' + phX.toFixed(1) + 'px,' + phY.toFixed(1) + 'px,' + phZ.toFixed(1) + 'px)'
        + ' rotateX(' + phRx.toFixed(2) + 'deg) rotateZ(' + phRz.toFixed(2) + 'deg) scale(' + phSc.toFixed(4) + ')';

      // 展平落位时掠过桌面屏幕的真实玻璃扫光
      updateOpticalSweep(r._opt, seg(t, 4.45, 5.45, E.inOutCubic), { intensity: 0.9, widthPx: 700, skewDeg: -20, darkPage: page.isDark });

      var boxes4 = getFocusBoxes(page);
      var roi = boxes4.find(function (b) { return b.enabled; }) || boxes4[0];
      if (roi && roi.enabled) {
        // 精准按 1440×900 原图比例映射到 700px 宽画幅（imgH = 437.5px），杜绝纵轴偏移
        var imgH4 = 700 * (900 / 1440);
        var rx = clamp(roi.x * 700, 4, 680);
        var ry = clamp(roi.y * imgH4, 4, 390);
        var rw = clamp(roi.w * 700, 24, 700 - rx - 4);
        var rh = clamp(roi.h * imgH4, 20, Math.min(402, imgH4) - ry - 4);
        r._roi.style.left = rx.toFixed(1) + 'px';
        r._roi.style.top = ry.toFixed(1) + 'px';
        r._roi.style.width = rw.toFixed(1) + 'px';
        r._roi.style.height = rh.toFixed(1) + 'px';
        if (r._roiTag) {
          var lbl4 = String(roi.label || '').trim();
          r._roiTag.textContent = lbl4;
          r._roiTag.style.display = lbl4 ? 'block' : 'none';
          r._roiTag.classList.toggle('inside', ry < 28);
        }
        var pRoi = seg(t, 5.20, 5.75, E.outCubic) * (1 - seg(t, 6.55, 7.05, E.outCubic) * 0.45);
        r._roi.style.opacity = pRoi.toFixed(3);
        r._roi.style.transform = 'scale(' + lerp(0.96, 1.0, seg(t, 5.20, 5.75, E.outCubic)).toFixed(4) + ')';
      } else {
        r._roi.style.opacity = '0';
      }

      var pBadge = seg(t, 4.70, 5.20, E.outCubic);
      r._badge.style.opacity = pBadge.toFixed(3);
      r._badge.style.transform = 'translateY(' + lerp(14, 0, pBadge).toFixed(1) + 'px)';
    }
  };

  /* ==========================================================================
     动效 05 · 标题让位 · 胶片推入 (hero-step-aside-reveal) [展开入场]
     ======================================================================== */
  var effect05 = {
    id: 'hero-step-aside-reveal',
    index: '05',
    group: 'reveal',
    name: '标题让位 · 胶片推入',
    en: 'Editorial Step-Aside & Filmstrip Glide',
    tag: '版式联动',
    dur: 7.0,
    rest: 3.0,
    refs: ['mg-ui-hero', '330 大字归位', 'screen-cam-refocus-swing'],
    summary: '杂志级大号排版率先揭示抓取到的项目主标题与摘要，随即向左栏优雅收拢让位；真实网页以 3D 弧形胶片姿态从右侧滑入展开并掠过真实玻璃扫光，顺滑切换至 README 后定格双栏。',
    beats: [
      { t: 0.40, label: '标题擦除' },
      { t: 1.85, label: '左栏让位' },
      { t: 2.85, label: '胶片推入+扫光' },
      { t: 4.30, label: '全幅换焦' },
      { t: 5.90, label: '双栏定格' }
    ],
    html: function (page, pal) {
      var urlText = formatDisplayUrl(page);
      var kicker = page.isGithub && page.github && page.github.owner
        ? (page.github.owner + ' / REPOSITORY').toUpperCase()
        : (page.host || 'WEBPAGE').toUpperCase();
      var rawSub = page.displaySubtitle || page.title || urlText;
      var sentMatch = rawSub.match(/^[\s\S]{14,124}?(?:[。！？!?]|\.(?=\s|$))/);
      var sub = sentMatch ? sentMatch[0] : (rawSub.length > 118 ? rawSub.slice(0, 118).replace(/\s+\S*$/, '') + '…' : rawSub);
      var tags = [];
      if (page.isGithub && page.github && page.github.langs && page.github.langs.length) {
        tags = page.github.langs.slice(0, 3);
      } else {
        tags = [page.host, page.isDark ? 'DARK UI' : 'LIGHT UI', '1440×900'];
      }
      var tagsHtml = tags.map(function (tg) {
        return '<span class="e5-tag">' + esc(tg) + '</span>';
      }).join('');

      return ''
        + '<style>'
        + '.e5-grid{position:absolute;inset:0;background-image:linear-gradient(90deg,var(--wr-grid) 1px,transparent 1px);background-size:80px 100%;opacity:.8;}'
        + '.e5-copy{position:absolute;left:0;top:0;width:540px;transform-origin:0 0;z-index:5;will-change:transform,opacity;}'
        + '.e5-kicker-mask,.e5-title-mask,.e5-sub-mask{overflow:hidden;}'
        + '.e5-kicker{display:inline-flex;align-items:center;gap:8px;font:700 12px/1.2 ui-monospace,SFMono-Regular,Consolas,monospace;'
        + 'letter-spacing:.18em;color:var(--wr-accent);margin-bottom:14px;will-change:transform,opacity;}'
        + '.e5-bar-accent{width:0;height:3px;border-radius:2px;background:var(--wr-accent);margin-bottom:16px;will-change:width;}'
        + '.e5-title{font:800 58px/1.05 -apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC",sans-serif;'
        + 'letter-spacing:-.03em;color:var(--wr-ink);margin:0 0 16px;will-change:transform,opacity;}'
        + '.e5-sub{font:400 17px/1.6 -apple-system,BlinkMacSystemFont,"PingFang SC",sans-serif;'
        + 'color:var(--wr-ink-sub);margin:0 0 22px;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;will-change:transform,opacity;}'
        + '.e5-tags{display:flex;flex-wrap:wrap;gap:8px;will-change:transform,opacity;}'
        + '.e5-tag{padding:5px 11px;border-radius:999px;font:600 11px/1 ui-monospace,monospace;'
        + 'background:var(--wr-pill-bg);border:1px solid var(--wr-pill-bd);color:var(--wr-chrome-tx);}'
        + '.e5-scene{position:absolute;inset:0;perspective:1350px;perspective-origin:64% 50%;z-index:4;}'
        + '.e5-browser{position:absolute;left:320px;top:64px;width:600px;height:472px;border-radius:15px;overflow:hidden;'
        + 'background:var(--wr-page-bg);border:1px solid var(--wr-chrome-bd);box-shadow:var(--wr-shadow);'
        + 'transform-origin:50% 50%;}'
        + '.e5-bbar{height:36px;padding:0 13px;display:flex;align-items:center;gap:10px;background:var(--wr-chrome-bg);border-bottom:1px solid var(--wr-chrome-bd);}'
        + '.e5-bbar span{font:500 11px/1 ui-monospace,monospace;color:var(--wr-chrome-tx);overflow:hidden;white-space:nowrap;text-overflow:ellipsis;}'
        + '.e5-bvp{position:relative;width:100%;height:436px;overflow:hidden;background:var(--wr-page-bg);}'
        + '.e5-bscroll{width:100%;will-change:transform;}'
        + '.e5-sec-pill{position:absolute;right:14px;bottom:14px;padding:5px 11px;border-radius:999px;z-index:6;'
        + 'font:600 10.5px/1 ui-monospace,monospace;background:rgba(12,17,28,.82);color:#fff;border:1px solid rgba(255,255,255,.16);backdrop-filter:blur(10px);}'
        + '</style>'
        + '<div class="wr-bg" style="background:' + pal.stageBg + '">'
        + '<div class="e5-grid"></div>'
        + '<div class="wr-ambient" style="left:-80px;top:120px;width:460px;height:360px;background:' + pal.accent + ';opacity:.16"></div>'
        + '<div class="wr-ambient" style="right:-60px;bottom:-40px;width:480px;height:340px;background:' + pal.accent + ';opacity:.14"></div>'
        + '</div>'
        + '<div class="e5-copy">'
        + '  <div class="e5-kicker-mask"><div class="e5-kicker">' + faviconHtml(page, 15) + '<span>' + esc(kicker) + '</span></div></div>'
        + '  <div class="e5-bar-accent"></div>'
        + '  <div class="e5-title-mask"><h2 class="e5-title">' + esc(page.displayTitle) + '</h2></div>'
        + '  <div class="e5-sub-mask"><p class="e5-sub">' + esc(sub) + '</p></div>'
        + '  <div class="e5-tags">' + tagsHtml + '</div>'
        + '</div>'
        + '<div class="e5-scene">'
        + '  <div class="e5-browser">'
        + '    <div class="e5-bbar"><div class="wr-tl"><i></i><i></i><i></i></div><span>' + esc(urlText) + '</span></div>'
        + '    <div class="e5-bvp">'
        + '      <div class="e5-bscroll"><img class="wr-img-cover" src="' + page.images.desktopFull + '" alt=""></div>'
        + '      <div class="e5-sec-pill">HERO VIEW</div>'
        + '    </div>'
        + '    ' + opticalSweepHtml('e5-opt')
        + '  </div>'
        + '</div>'
        + '<div class="wr-vignette"></div>';
    },
    setup: function (r) {
      r._copy = r.querySelector('.e5-copy');
      r._kicker = r.querySelector('.e5-kicker');
      r._accentBar = r.querySelector('.e5-bar-accent');
      r._title = r.querySelector('.e5-title');
      r._sub = r.querySelector('.e5-sub');
      r._tags = r.querySelector('.e5-tags');
      r._browser = r.querySelector('.e5-browser');
      r._bscroll = r.querySelector('.e5-bscroll');
      r._opt = queryOpticalSweep(r, '.e5-opt');
      r._secPill = r.querySelector('.e5-sec-pill');
    },
    tick: function (r, t, ctx) {
      var page = ctx.page;
      var pK = seg(t, 0.08, 0.55, E.outExpo);
      var pT = seg(t, 0.22, 0.85, E.outExpo);
      var pS = seg(t, 0.44, 1.05, E.outExpo);
      var pTg = seg(t, 0.62, 1.20, E.outCubic);
      var pBar = seg(t, 0.16, 0.72, E.outQuart);

      r._kicker.style.opacity = pK.toFixed(3);
      r._kicker.style.transform = 'translateY(' + lerp(24, 0, pK).toFixed(1) + 'px)';
      r._accentBar.style.width = (pBar * 64).toFixed(1) + 'px';
      r._title.style.opacity = pT.toFixed(3);
      r._title.style.transform = 'translateY(' + lerp(64, 0, pT).toFixed(1) + 'px)';
      r._sub.style.opacity = pS.toFixed(3);
      r._sub.style.transform = 'translateY(' + lerp(36, 0, pS).toFixed(1) + 'px)';
      r._tags.style.opacity = pTg.toFixed(3);
      r._tags.style.transform = 'translateY(' + lerp(18, 0, pTg).toFixed(1) + 'px)';

      var pAside = seg(t, 1.50, 2.62, E.inOutCubic);
      var pFocus = seg(t, 3.65, 4.45, E.inOutCubic) * (1 - seg(t, 5.55, 6.45, E.inOutCubic));

      var copyX = lerp(210, 42, pAside) - 90 * pFocus;
      var copyY = lerp(180, 142, pAside);
      var copySc = lerp(1.0, 0.52, pAside);
      r._copy.style.opacity = (1 - 0.88 * pFocus).toFixed(3);
      r._copy.style.transform = 'translate(' + copyX.toFixed(1) + 'px,' + copyY.toFixed(1) + 'px) scale(' + copySc.toFixed(4) + ')';

      var pGlide = seg(t, 1.72, 2.95, E.outExpo);
      var bX = lerp(640, 0, pGlide) + lerp(0, -140, pFocus);
      var bY = lerp(24, 0, pGlide) + lerp(0, -6, pFocus);
      var bRy = lerp(-34, -8, pGlide) * (1 - pFocus);
      var bSc = lerp(0.86, 1.0, pGlide) + 0.24 * pFocus;
      r._browser.style.opacity = clamp(pGlide * 1.6).toFixed(3);
      r._browser.style.transform =
        'translate3d(' + bX.toFixed(1) + 'px,' + bY.toFixed(1) + 'px,0) rotateY(' + bRy.toFixed(2) + 'deg) scale(' + bSc.toFixed(4) + ')';

      // 真实 4 层光学玻璃扫光（胶片推入就位）
      updateOpticalSweep(r._opt, seg(t, 2.40, 3.45, E.inOutCubic), { intensity: 1.0, widthPx: 600, skewDeg: -22, darkPage: page.isDark });

      var targetScroll = calcHighlightScroll(page, 600, 436, 18);
      var pScroll = seg(t, 4.15, 5.45, E.inOutCubic);
      r._bscroll.style.transform = 'translateY(' + (-targetScroll * pScroll).toFixed(2) + 'px)';
      var hl5 = getHighlight(page);
      r._secPill.textContent = pScroll > 0.45 ? ((hl5.isCustom && hl5.title.trim()) ? hl5.title.trim() : 'README · DETAIL') : 'HERO VIEW';
    }
  };

  /* ==========================================================================
     动效 06 · 推轨摇镜 · 多点换焦 (cam-refocus-swing) [电影运镜]
     参考动效库：screen-cam-refocus-swing + rackfocus
     ======================================================================== */
  var effect06 = {
    id: 'cam-refocus-swing',
    index: '06',
    group: 'camera',
    name: '推轨摇镜 · 多点换焦',
    en: 'Multi-Point 3D Refocus Camera Swing',
    tag: '多点换焦',
    dur: 7.4,
    rest: 2.0,
    refs: ['screen-cam-refocus-swing', 'rackfocus', '3D 摇镜'],
    summary: '电影摄影机沿 3D 弧线依次在网页三大信息落点（项目顶栏 → 核心目录区 → 右侧元数据栏）之间推近摇镜换焦，停稳即亮起精准焦点框并实时跳动焦距读数，末段拉回全貌扫光定格。',
    beats: [
      { t: 0.30, label: '全貌建场' },
      { t: 1.75, label: '焦点 01 · 顶栏' },
      { t: 3.55, label: '焦点 02 · 主体' },
      { t: 5.30, label: '焦点 03 · 侧栏' },
      { t: 6.75, label: '拉回扫光' }
    ],
    html: function (page, pal) {
      var urlText = formatDisplayUrl(page);
      var boxes = getFocusBoxes(page);
      var VPW = 820, VPH = 474, IMGH = VPW * (900 / 1440); // 512.5px 原图严格等比高度
      var hlHtml = boxes.map(function (b, idx) {
        var bx = clamp(b.x * VPW, 4, VPW - 28);
        var by = clamp(b.y * IMGH, 4, VPH - 24);
        var bw = clamp(b.w * VPW, 24, VPW - bx - 4);
        var bh = clamp(b.h * IMGH, 20, VPH - by - 4);
        var lbl = String(b.label || '').trim();
        var insideCls = by < 28 ? ' inside' : '';
        return '<div class="e6-hl" data-h="' + idx + '" style="left:' + bx.toFixed(1) + 'px;top:' + by.toFixed(1) + 'px;width:' + bw.toFixed(1) + 'px;height:' + bh.toFixed(1) + 'px' + (b.enabled ? '' : ';display:none') + '">'
          + (lbl ? ('<span class="e6-hl-tag' + insideCls + '">' + esc(lbl) + '</span>') : '')
          + '</div>';
      }).join('');
      return ''
        + '<style>'
        + '.e6-scene{position:absolute;inset:0;perspective:1150px;perspective-origin:50% 50%;}'
        + '.e6-win{position:absolute;left:70px;top:44px;width:820px;height:512px;border-radius:15px;overflow:hidden;'
        + 'background:var(--wr-page-bg);border:1px solid var(--wr-chrome-bd);box-shadow:var(--wr-shadow);}'
        + '.e6-bar{height:38px;padding:0 14px;display:flex;align-items:center;gap:10px;background:var(--wr-chrome-bg);border-bottom:1px solid var(--wr-chrome-bd);}'
        + '.e6-bar span{font:500 11.5px/1 ui-monospace,monospace;color:var(--wr-chrome-tx);}'
        + '.e6-vp{position:relative;width:820px;height:474px;overflow:hidden;}'
        + '.e6-hl{position:absolute;border-radius:10px;border:2px solid var(--wr-accent);background:rgba(88,166,255,.09);'
        + 'box-shadow:0 0 26px rgba(88,166,255,.32),inset 0 0 0 1px rgba(255,255,255,.16);opacity:0;pointer-events:none;box-sizing:border-box;will-change:opacity,transform;}'
        + '.e6-hl-tag{position:absolute;left:10px;top:-24px;padding:4px 9px;border-radius:6px;background:var(--wr-accent);color:#fff;'
        + 'font:700 10.5px/1 -apple-system,BlinkMacSystemFont,"Segoe UI",ui-monospace,sans-serif;letter-spacing:.04em;white-space:nowrap;box-shadow:0 6px 16px rgba(0,0,0,.32);}'
        + '.e6-hl-tag.inside{top:8px;}'
        + '.e6-hud{position:absolute;inset:18px;pointer-events:none;z-index:20;}'
        + '.e6-hud-tl{position:absolute;left:0;top:0;display:flex;align-items:center;gap:8px;padding:6px 11px;border-radius:8px;'
        + 'background:rgba(10,14,22,.72);border:1px solid rgba(255,255,255,.14);color:#e2e8f0;font:600 11px/1 ui-monospace,monospace;backdrop-filter:blur(10px);}'
        + '.e6-rec{width:7px;height:7px;border-radius:50%;background:#ef4444;box-shadow:0 0 8px #ef4444;}'
        + '.e6-hud-br{position:absolute;right:0;bottom:0;padding:6px 11px;border-radius:8px;'
        + 'background:rgba(10,14,22,.72);border:1px solid rgba(255,255,255,.14);color:#cbd5e1;font:600 11px/1 ui-monospace,monospace;backdrop-filter:blur(10px);}'
        + '.e6-reticle{position:absolute;left:50%;top:50%;width:44px;height:44px;margin:-22px 0 0 -22px;opacity:.35;}'
        + '.e6-reticle:before,.e6-reticle:after{content:"";position:absolute;background:#fff;}'
        + '.e6-reticle:before{left:21px;top:0;width:2px;height:44px;mask:linear-gradient(#000 0 14px,transparent 14px 30px,#000 30px);-webkit-mask:linear-gradient(#000 0 14px,transparent 14px 30px,#000 30px);}'
        + '.e6-reticle:after{top:21px;left:0;height:2px;width:44px;mask:linear-gradient(90deg,#000 0 14px,transparent 14px 30px,#000 30px);-webkit-mask:linear-gradient(90deg,#000 0 14px,transparent 14px 30px,#000 30px);}'
        + '</style>'
        + '<div class="wr-bg" style="background:' + pal.stageBg + '">'
        + '<div class="wr-dots"></div>'
        + '<div class="wr-ambient" style="left:170px;top:90px;width:620px;height:380px;background:' + pal.accent + ';opacity:.16"></div>'
        + '</div>'
        + '<div class="e6-scene">'
        + '  <div class="e6-win">'
        + '    <div class="e6-bar"><div class="wr-tl"><i></i><i></i><i></i></div>' + faviconHtml(page, 13) + '<span>' + esc(urlText) + '</span></div>'
        + '    <div class="e6-vp">'
        + '      <img class="wr-img-cover" src="' + page.images.desktopHero + '" alt="">'
        + hlHtml
        + '    </div>'
        + '    ' + opticalSweepHtml('e6-opt')
        + '  </div>'
        + '</div>'
        + '<div class="e6-hud">'
        + '  <div class="e6-hud-tl"><i class="e6-rec"></i><span>CAM-06 · REFOCUS SWING</span></div>'
        + '  <div class="e6-reticle"></div>'
        + '  <div class="e6-hud-br e6-mm">28mm · F1.8</div>'
        + '</div>'
        + '<div class="wr-vignette"></div>';
    },
    setup: function (r, ctx) {
      r._win = r.querySelector('.e6-win');
      r._hls = [].slice.call(r.querySelectorAll('.e6-hl'));
      r._mm = r.querySelector('.e6-mm');
      r._opt = queryOpticalSweep(r, '.e6-opt');
      r._ret = r.querySelector('.e6-reticle');
      // 根据当前 3 个聚焦框的真实中心与尺寸动态计算 3D 推轨摇镜关键帧
      var boxes = getFocusBoxes(ctx.page);
      var PW = 820, PH = 512, BAR = 38, IMGH = PW * (900 / 1440);
      r._focusTargets = boxes.map(function (b, idx) {
        var cxPx = (b.x + b.w * 0.5) * PW;
        var cyPx = BAR + Math.min(470, (b.y + b.h * 0.5) * IMGH);
        var fx = clamp(cxPx / PW, 0.16, 0.84);
        var fy = clamp(cyPx / PH, 0.16, 0.84);
        var span = Math.max(b.w, b.h);
        var z = clamp(1.56 - span * 0.45, 1.24, 1.52);
        var yaw = (fx < 0.48 ? -1 : 1) * lerp(10, 17, clamp(Math.abs(fx - 0.5) * 2.4));
        if (idx === 1 && Math.abs(yaw) < 10) yaw = 12;
        var pit = (fy < 0.48 ? 1 : -1) * lerp(4, 8, clamp(Math.abs(fy - 0.5) * 2.4));
        return { fx: fx, fy: fy, yaw: yaw, pit: pit, z: z, enabled: b.enabled };
      });
    },
    tick: function (r, t, ctx) {
      var page = ctx.page;
      var ft = r._focusTargets;
      var f0 = ft[0], f1 = ft[1], f2 = ft[2];
      var KEYS = [
        { t: 0.00, fx: 0.50, fy: 0.50, yaw: 0, pit: 0, z: 0.96 },
        { t: 0.55, fx: 0.50, fy: 0.50, yaw: 0, pit: 0, z: 0.96 },
        { t: 1.35, fx: f0.fx, fy: f0.fy, yaw: f0.yaw, pit: f0.pit, z: f0.z },
        { t: 2.35, fx: f0.fx, fy: f0.fy, yaw: f0.yaw, pit: f0.pit, z: f0.z },
        { t: 3.10, fx: f1.fx, fy: f1.fy, yaw: f1.yaw, pit: f1.pit, z: f1.z },
        { t: 4.15, fx: f1.fx, fy: f1.fy, yaw: f1.yaw, pit: f1.pit, z: f1.z },
        { t: 4.90, fx: f2.fx, fy: f2.fy, yaw: f2.yaw, pit: f2.pit, z: f2.z },
        { t: 5.85, fx: f2.fx, fy: f2.fy, yaw: f2.yaw, pit: f2.pit, z: f2.z },
        { t: 6.65, fx: 0.50, fy: 0.50, yaw: 0, pit: 0, z: 1.00 },
        { t: 7.40, fx: 0.50, fy: 0.50, yaw: 0, pit: 0, z: 1.00 },
      ];
      var p = poseAt(KEYS, t, ['fx', 'fy', 'yaw', 'pit', 'z']);
      var PW = 820, PH = 512, PX = 70, PY = 44;
      var ox = p.fx * PW, oy = p.fy * PH;
      var tx = W / 2 - PX - ox;
      var ty = H / 2 - PY - oy;

      r._win.style.transformOrigin = ox.toFixed(1) + 'px ' + oy.toFixed(1) + 'px';
      r._win.style.transform =
        'translate(' + tx.toFixed(2) + 'px,' + ty.toFixed(2) + 'px)'
        + ' rotateY(' + p.yaw.toFixed(2) + 'deg) rotateX(' + p.pit.toFixed(2) + 'deg) scale(' + p.z.toFixed(4) + ')';

      var wins = [[1.42, 2.32], [3.18, 4.12], [4.98, 5.82]];
      for (var i = 0; i < 3; i++) {
        if (!ft[i].enabled) { r._hls[i].style.opacity = '0'; continue; }
        var aIn = seg(t, wins[i][0], wins[i][0] + 0.25, E.outCubic);
        var aOut = seg(t, wins[i][1] - 0.18, wins[i][1], E.outCubic);
        var a = aIn * (1 - aOut);
        r._hls[i].style.opacity = a.toFixed(3);
        r._hls[i].style.transform = 'scale(' + lerp(0.95, 1.0, aIn).toFixed(4) + ')';
      }

      var focal = Math.round(lerp(28, 68, clamp((p.z - 0.96) / 0.52)));
      r._mm.textContent = focal + 'mm · YAW ' + (p.yaw >= 0 ? '+' : '') + p.yaw.toFixed(0) + '°';
      r._ret.style.opacity = (0.14 + 0.26 * clamp((p.z - 1.0) / 0.48)).toFixed(3);

      // 拉回全貌时掠过一记真实光学扫光
      updateOpticalSweep(r._opt, seg(t, 6.25, 7.25, E.inOutCubic), { intensity: 1.0, widthPx: 820, skewDeg: -22, darkPage: page.isDark });
    }
  };

  /* ==========================================================================
     动效 07 · 微距斜推 · 景深巡航 (cam-macro-dolly-glide) [电影运镜]
     参考动效库：screen-cam-locked-oblique + dollyin + rackfocus
     ======================================================================== */
  var effect07 = {
    id: 'cam-macro-dolly-glide',
    index: '07',
    group: 'camera',
    name: '微距斜推 · 景深巡航',
    en: 'Macro Tilt-Shift Dolly Glide',
    tag: '微距景深',
    dur: 7.2,
    rest: 2.6,
    refs: ['screen-cam-locked-oblique', 'dollyin', 'Tilt-Shift DoF'],
    summary: 'Apple 发布会级微距贴面巡航：开场镜头紧贴 3D 倾角网页表面，伴随真实上下浅景深虚化带横向滑过首屏再深入 README，末段丝滑拉升退远并扫过镀膜玻璃反光。',
    beats: [
      { t: 0.40, label: '贴面微距' },
      { t: 2.10, label: '横向掠扫' },
      { t: 3.70, label: '深入 README' },
      { t: 5.45, label: '拉升全览' },
      { t: 6.45, label: '玻璃反光' }
    ],
    html: function (page, pal) {
      var urlText = formatDisplayUrl(page);
      return ''
        + '<style>'
        + '.e7-scene{position:absolute;inset:0;perspective:1100px;perspective-origin:50% 48%;}'
        + '.e7-rig{position:absolute;left:70px;top:36px;width:820px;height:520px;transform-style:preserve-3d;}'
        + '.e7-win{position:absolute;inset:0;border-radius:16px;overflow:hidden;background:var(--wr-page-bg);'
        + 'border:1px solid var(--wr-chrome-bd);box-shadow:var(--wr-shadow);}'
        + '.e7-bar{height:38px;padding:0 14px;display:flex;align-items:center;gap:10px;background:var(--wr-chrome-bg);border-bottom:1px solid var(--wr-chrome-bd);}'
        + '.e7-bar span{font:500 11.5px/1 ui-monospace,monospace;color:var(--wr-chrome-tx);}'
        + '.e7-vp{position:relative;width:820px;height:482px;overflow:hidden;}'
        + '.e7-scroll{width:820px;}'
        /* 浅景深移轴模糊幕（仅作用在最顶/最底 18%，保证中间 64% 画面极致锐利） */
        + '.e7-dof{position:absolute;inset:0;pointer-events:none;z-index:16;}'
        + '.e7-dof-top{position:absolute;left:0;right:0;top:0;height:112px;backdrop-filter:blur(4px);'
        + '-webkit-mask-image:linear-gradient(180deg,#000 0%,rgba(0,0,0,.45) 38%,transparent 100%);}'
        + '.e7-dof-bot{position:absolute;left:0;right:0;bottom:0;height:112px;backdrop-filter:blur(4px);'
        + '-webkit-mask-image:linear-gradient(0deg,#000 0%,rgba(0,0,0,.45) 38%,transparent 100%);}'
        + '</style>'
        + '<div class="wr-bg" style="background:' + pal.stageBg + '">'
        + '<div class="wr-dots"></div>'
        + '<div class="wr-ambient" style="left:160px;top:60px;width:640px;height:420px;background:' + pal.accent + ';opacity:.20"></div>'
        + '</div>'
        + '<div class="e7-scene">'
        + '  <div class="e7-rig">'
        + '    <div class="e7-win">'
        + '      <div class="e7-bar"><div class="wr-tl"><i></i><i></i><i></i></div>' + faviconHtml(page, 13) + '<span>' + esc(urlText) + '</span></div>'
        + '      <div class="e7-vp">'
        + '        <div class="e7-scroll"><img class="wr-img-cover" src="' + page.images.desktopFull + '" alt=""></div>'
        + '      </div>'
        + '      ' + opticalSweepHtml('e7-opt')
        + '    </div>'
        + '  </div>'
        + '</div>'
        + '<div class="e7-dof"><div class="e7-dof-top"></div><div class="e7-dof-bot"></div></div>'
        + '<div class="wr-badge e7-badge" style="left:40px;bottom:18px"><span class="dot"></span><span>MACRO DOLLY · TILT-SHIFT DoF</span></div>'
        + '<div class="wr-vignette"></div>';
    },
    setup: function (r) {
      r._rig = r.querySelector('.e7-rig');
      r._scroll = r.querySelector('.e7-scroll');
      r._dof = r.querySelector('.e7-dof');
      r._opt = queryOpticalSweep(r, '.e7-opt');
      r._badge = r.querySelector('.e7-badge');
    },
    tick: function (r, t, ctx) {
      var page = ctx.page;
      // 阶段 1: 贴面微距横向掠扫 (0.00 - 2.60)
      var pPan = seg(t, 0.00, 2.85, E.inOutCubic);
      // 阶段 2: 深入 README (2.45 - 4.75)
      var pScroll = seg(t, 2.35, 4.70, E.inOutCubic);
      // 阶段 3: 拉升退远回正全貌 (4.70 - 6.35)
      var pPull = seg(t, 4.70, 6.35, E.outExpo);

      var rx = lerp(38, 30, pPan) * (1 - pPull);
      var ry = lerp(18, -14, pPan) * (1 - pPull);
      var rz = lerp(-5, 3, pPan) * (1 - pPull);
      var sc = lerp(1.76, 1.56, pPan) * (1 - pPull) + 0.98 * pPull;
      var tx = lerp(150, -90, pPan) * (1 - pPull);
      var ty = lerp(75, -18, pPan) * (1 - pPull);

      r._rig.style.transform =
        'translate3d(' + tx.toFixed(1) + 'px,' + ty.toFixed(1) + 'px,0) scale(' + sc.toFixed(4) + ')'
        + ' rotateX(' + rx.toFixed(2) + 'deg) rotateY(' + ry.toFixed(2) + 'deg) rotateZ(' + rz.toFixed(2) + 'deg)';

      // 真实长页滚动，拉升全览时优雅回滚到首屏偏上
      var targetScroll = calcHighlightScroll(page, 820, 482, 18);
      var curScroll = targetScroll * pScroll * (1 - 0.85 * pPull);
      r._scroll.style.transform = 'translateY(' + (-curScroll).toFixed(2) + 'px)';

      // 浅景深移轴模糊在微距阶段全开，拉远正视后自然消退
      r._dof.style.opacity = (1 - pPull).toFixed(3);

      // 两段真实扫光：微距斜掠时一段微光 + 拉升正视定格时一段棚拍主扫光
      var sw1 = seg(t, 0.70, 2.40, E.inOutCubic);
      var sw2 = seg(t, 5.55, 6.85, E.inOutCubic);
      if (t < 3.0) {
        updateOpticalSweep(r._opt, sw1, { intensity: 0.72, widthPx: 820, skewDeg: -16, darkPage: page.isDark });
      } else {
        updateOpticalSweep(r._opt, sw2, { intensity: 1.05, widthPx: 820, skewDeg: -24, darkPage: page.isDark });
      }

      var pBadge = seg(t, 0.25, 0.80, E.outCubic);
      r._badge.style.opacity = pBadge.toFixed(3);
    }
  };

  /* ==========================================================================
     动效 08 · 弧轨环绕 · 玻璃追光 (cam-arc-orbit-sweep) [电影运镜]
     参考动效库：arcshot + crd-tilt-follow + lightSweep
     ======================================================================== */
  var effect08 = {
    id: 'cam-arc-orbit-sweep',
    index: '08',
    group: 'camera',
    name: '弧轨环绕 · 玻璃追光',
    en: '3D Arc Orbit & Physical Specular Sweep',
    tag: '弧轨环绕',
    dur: 6.6,
    rest: 3.15,
    refs: ['arcshot', 'crd-tilt-follow', '4-Layer Optical Sweep'],
    summary: '相机沿前弧轨道绕 3D 厚度网页板大跨度环绕，背景点阵反向视差流动；当板面绕过棚灯法线夹角时，4 层物理玻璃扫光与金属边框热点严格按真实反射角反向掠过。',
    beats: [
      { t: 0.45, label: '左弧入镜' },
      { t: 2.10, label: '绕过光源' },
      { t: 3.15, label: '法线反射峰值' },
      { t: 4.55, label: '右弧延展' },
      { t: 5.95, label: '正中落稳' }
    ],
    html: function (page, pal) {
      var urlText = formatDisplayUrl(page);
      return ''
        + '<style>'
        + '.e8-bg-para{position:absolute;inset:-60px;background-image:radial-gradient(circle at 1px 1px,var(--wr-dot) 1.2px,transparent 0);background-size:28px 28px;will-change:transform;}'
        + '.e8-orbit-arc{position:absolute;left:130px;bottom:48px;width:700px;height:120px;border-radius:50%;'
        + 'border:1px dashed var(--wr-grid);pointer-events:none;opacity:.75;}'
        + '.e8-scene{position:absolute;inset:0;perspective:1300px;perspective-origin:50% 48%;}'
        + '.e8-shadow{position:absolute;left:120px;top:492px;width:720px;height:56px;border-radius:50%;'
        + 'background:radial-gradient(ellipse at center,rgba(0,0,0,.62),transparent 72%);filter:blur(18px);will-change:transform,opacity;}'
        + '.e8-board{position:absolute;left:90px;top:44px;width:780px;height:486px;transform-style:preserve-3d;}'
        /* 真实立体厚度多层背板 */
        + '.e8-back1{position:absolute;inset:0;border-radius:16px;background:rgba(148,176,220,.14);border:1px solid rgba(255,255,255,.16);transform:translateZ(-6px);}'
        + '.e8-back2{position:absolute;inset:0;border-radius:16px;background:rgba(12,18,30,.92);border:1px solid rgba(255,255,255,.08);transform:translateZ(-13px);}'
        + '.e8-win{position:absolute;inset:0;border-radius:15px;overflow:hidden;background:var(--wr-page-bg);'
        + 'border:1px solid rgba(255,255,255,.18);box-shadow:0 28px 72px rgba(0,0,0,.55);}'
        + '.e8-bar{height:38px;padding:0 14px;display:flex;align-items:center;gap:10px;background:var(--wr-chrome-bg);border-bottom:1px solid var(--wr-chrome-bd);}'
        + '.e8-bar span{font:500 11.5px/1 ui-monospace,monospace;color:var(--wr-chrome-tx);}'
        + '.e8-vp{position:relative;width:780px;height:448px;overflow:hidden;}'
        + '.e8-angle{right:48px;bottom:16px;}'
        + '</style>'
        + '<div class="wr-bg" style="background:' + pal.stageBg + '">'
        + '<div class="e8-bg-para"></div>'
        + '<div class="wr-ambient e8-lamp" style="left:280px;top:-60px;width:420px;height:260px;background:#ffffff;opacity:.14"></div>'
        + '<div class="wr-ambient" style="left:160px;top:140px;width:640px;height:360px;background:' + pal.accent + ';opacity:.18"></div>'
        + '<div class="e8-orbit-arc"></div>'
        + '</div>'
        + '<div class="e8-scene">'
        + '  <div class="e8-shadow"></div>'
        + '  <div class="e8-board">'
        + '    <div class="e8-back2"></div>'
        + '    <div class="e8-back1"></div>'
        + '    <div class="e8-win">'
        + '      <div class="e8-bar"><div class="wr-tl"><i></i><i></i><i></i></div>' + faviconHtml(page, 13) + '<span>' + esc(urlText) + '</span></div>'
        + '      <div class="e8-vp"><img class="wr-img-cover" src="' + page.images.desktopHero + '" alt=""></div>'
        + '      ' + opticalSweepHtml('e8-opt')
        + '    </div>'
        + '  </div>'
        + '</div>'
        + '<div class="wr-badge e8-angle"><span class="dot"></span><span class="e8-ang-txt">ARC ORBIT · YAW 0°</span></div>'
        + '<div class="wr-vignette"></div>';
    },
    setup: function (r) {
      r._board = r.querySelector('.e8-board');
      r._para = r.querySelector('.e8-bg-para');
      r._lamp = r.querySelector('.e8-lamp');
      r._shadow = r.querySelector('.e8-shadow');
      r._opt = queryOpticalSweep(r, '.e8-opt');
      r._angTxt = r.querySelector('.e8-ang-txt');
    },
    tick: function (r, t, ctx) {
      var page = ctx.page;
      // 弧轨轨迹：左弧 (-34°) → 掠过正面 → 右弧 (+26°) → 优雅回正 (0°)
      var KEYS = [
        { t: 0.00, ry: -36, rx: 14, sc: 0.86, tx: -36 },
        { t: 1.40, ry: -24, rx: 10, sc: 0.94, tx: -18 },
        { t: 4.30, ry: 26, rx: 7, sc: 0.98, tx: 20 },
        { t: 5.95, ry: 0, rx: 0, sc: 1.00, tx: 0 },
        { t: 6.60, ry: 0, rx: 0, sc: 1.00, tx: 0 },
      ];
      var p = poseAt(KEYS, t, ['ry', 'rx', 'sc', 'tx']);
      var op = seg(t, 0.02, 0.45, E.outCubic);

      r._board.style.opacity = op.toFixed(3);
      r._board.style.transform =
        'translate3d(' + p.tx.toFixed(1) + 'px,' + lerp(28, 0, op).toFixed(1) + 'px,0)'
        + ' rotateY(' + p.ry.toFixed(2) + 'deg) rotateX(' + p.rx.toFixed(2) + 'deg) scale(' + p.sc.toFixed(4) + ')';

      // 背景点阵 & 棚灯反向视差平移
      r._para.style.transform = 'translateX(' + (-p.ry * 1.65).toFixed(1) + 'px)';
      r._lamp.style.transform = 'translateX(' + (-p.ry * 4.2).toFixed(1) + 'px)';
      r._shadow.style.transform = 'translateX(' + (p.tx * 0.8 + p.ry * 0.9).toFixed(1) + 'px) scaleX(' + (1 - Math.abs(p.ry) / 140).toFixed(3) + ')';

      // ★ 物理反射扫光严格与板面偏航角 ry 耦合！
      // 当板面从 -24° 转向 +26° 时，反射高光自然由左向右扫过，且回正时再掠一次柔光
      var swOrbit = inv(p.ry, -26, 26);
      var inOrbitPhase = t >= 1.25 && t <= 4.55;
      var swBack = seg(t, 4.70, 6.05, E.inOutCubic);
      if (inOrbitPhase) {
        updateOpticalSweep(r._opt, swOrbit, { intensity: 1.15, widthPx: 780, skewDeg: -22 + p.ry * 0.25, darkPage: page.isDark });
      } else if (t > 4.55) {
        // 回正过程中反向轻柔掠过一次余辉
        updateOpticalSweep(r._opt, 1 - swBack, { intensity: 0.78, widthPx: 780, skewDeg: -18, darkPage: page.isDark });
      } else {
        updateOpticalSweep(r._opt, 0, { intensity: 0 });
      }

      r._angTxt.textContent = 'ARC ORBIT · YAW ' + (p.ry >= 0 ? '+' : '') + p.ry.toFixed(0) + '°';
    }
  };

  /* ==========================================================================
     动效 09 · 放大镜巡检 · 局部聚焦 (cam-magnifier-roi-lift) [电影运镜]
     参考动效库：magnifier-lens-scan + screen-roi-lift
     ======================================================================== */
  var effect09 = {
    id: 'cam-magnifier-roi-lift',
    index: '09',
    group: 'camera',
    name: '放大镜巡检 · 局部聚焦',
    en: 'Optical Magnifier Scan & Spotlight',
    tag: '光学放大',
    dur: 7.0,
    rest: 2.2,
    refs: ['magnifier-lens-scan', 'screen-roi-lift', '2.1× 重采样'],
    summary: '真实 2.1× 玻璃光学放大镜（带折射镜圈、镜面弧光与精准坐标重采样）滑入网页依次巡检项目标识与右侧元数据区；镜片退场后切入 README 压暗聚光聚焦。',
    beats: [
      { t: 0.45, label: '镜片入画' },
      { t: 1.65, label: '停靠 01 · 项目区' },
      { t: 3.45, label: '停靠 02 · 概览区' },
      { t: 4.85, label: '切读 README' },
      { t: 6.10, label: '聚光定格' }
    ],
    html: function (page, pal) {
      var urlText = formatDisplayUrl(page);
      var PW = 820, PH = 504, BAR = 38, VPH = PH - BAR;
      var D = 216, R = D / 2;
      return ''
        + '<style>'
        + '.e9-win{position:absolute;left:70px;top:36px;width:' + PW + 'px;height:' + PH + 'px;border-radius:15px;overflow:hidden;'
        + 'background:var(--wr-page-bg);border:1px solid var(--wr-chrome-bd);box-shadow:var(--wr-shadow);will-change:transform;}'
        + '.e9-bar{height:' + BAR + 'px;padding:0 14px;display:flex;align-items:center;gap:10px;background:var(--wr-chrome-bg);border-bottom:1px solid var(--wr-chrome-bd);}'
        + '.e9-bar span{font:500 11.5px/1 ui-monospace,monospace;color:var(--wr-chrome-tx);}'
        + '.e9-vp{position:relative;width:' + PW + 'px;height:' + VPH + 'px;overflow:hidden;background:var(--wr-page-bg);}'
        + '.e9-scroll{width:' + PW + 'px;will-change:transform;}'
        + '.e9-dim{position:absolute;inset:0;background:radial-gradient(ellipse 64% 48% at 44% 42%,transparent 35%,rgba(5,8,14,.62) 100%);opacity:0;pointer-events:none;z-index:5;will-change:opacity;}'
        /* 光学放大镜（内部按 2.1× 原生宽度 1722px 渲染，不做 CSS scale 拉伸，彻底杜绝放大发虚） */
        + '.e9-lens{position:absolute;left:0;top:0;width:' + D + 'px;height:' + D + 'px;border-radius:50%;overflow:hidden;z-index:15;'
        + 'border:5px solid rgba(255,255,255,.88);box-sizing:border-box;background:var(--wr-page-bg);'
        + 'box-shadow:0 24px 56px rgba(0,0,0,.52),0 0 0 1px rgba(125,211,252,.45),inset 0 0 22px rgba(255,255,255,.22);'
        + 'pointer-events:none;}'
        + '.e9-lens-in{position:absolute;left:0;top:0;width:' + Math.round(PW * 2.1) + 'px;height:auto;}'
        /* 镜片真实曲面玻璃弧光 */
        + '.e9-lens-glint{position:absolute;inset:0;border-radius:50%;pointer-events:none;z-index:6;'
        + 'background:radial-gradient(ellipse 68% 42% at 32% 20%,rgba(255,255,255,.32),rgba(255,255,255,.04) 55%,transparent 70%),'
        + 'radial-gradient(circle at 74% 82%,rgba(125,211,252,.18),transparent 42%);}'
        + '.e9-lens-tag{position:absolute;left:50%;bottom:12px;transform:translateX(-50%);padding:4px 9px;border-radius:999px;z-index:7;'
        + 'background:rgba(10,14,22,.82);color:#fff;font:700 10px/1 -apple-system,BlinkMacSystemFont,"Segoe UI",ui-monospace,sans-serif;'
        + 'letter-spacing:.04em;border:1px solid rgba(255,255,255,.18);white-space:nowrap;max-width:152px;overflow:hidden;text-overflow:ellipsis;}'
        + '</style>'
        + '<div class="wr-bg" style="background:' + pal.stageBg + '">'
        + '<div class="wr-dots"></div>'
        + '<div class="wr-ambient" style="left:170px;top:90px;width:620px;height:360px;background:' + pal.accent + ';opacity:.15"></div>'
        + '</div>'
        + '<div class="e9-win">'
        + '  <div class="e9-bar"><div class="wr-tl"><i></i><i></i><i></i></div>' + faviconHtml(page, 13) + '<span>' + esc(urlText) + '</span></div>'
        + '  <div class="e9-vp">'
        + '    <div class="e9-scroll" style="position:relative"><img class="wr-img-cover" src="' + page.images.desktopFull + '" alt="">' + highlightPinHtml(page, PW) + '</div>'
        + '    <div class="e9-dim"></div>'
        + '  </div>'
        + '  ' + opticalSweepHtml('e9-opt')
        + '</div>'
        + '<div class="e9-lens">'
        + '  <div class="e9-lens-in"><img class="wr-img-cover" src="' + page.images.desktopHero + '" alt=""></div>'
        + '  <div class="e9-lens-glint"></div>'
        + '  <span class="e9-lens-tag">2.1× OPTIC</span>'
        + '</div>'
        + '<div class="wr-badge e9-badge" style="left:70px;bottom:14px"><span class="dot"></span><span>OPTICAL MAGNIFIER · ' + esc(page.displayTitle) + '</span></div>'
        + '<div class="wr-vignette"></div>';
    },
    setup: function (r, ctx) {
      r._win = r.querySelector('.e9-win');
      r._scroll = r.querySelector('.e9-scroll');
      r._dim = r.querySelector('.e9-dim');
      r._lens = r.querySelector('.e9-lens');
      r._lensIn = r.querySelector('.e9-lens-in');
      r._lensTag = r.querySelector('.e9-lens-tag');
      r._opt = queryOpticalSweep(r, '.e9-opt');
      // 放大镜两个停靠点动态对齐到真实/自定义聚焦框中心！
      var boxes = getFocusBoxes(ctx.page);
      var enabled = boxes.filter(function (b) { return b.enabled; });
      var b1 = enabled[0] || boxes[0];
      var b2 = enabled[2] || enabled[1] || boxes[2] || boxes[1];
      var PX = 70, PY = 74, PW = 820, IMGH = PW * (900 / 1440);
      r._stop1 = {
        x: clamp(PX + (b1.x + b1.w * 0.5) * PW, 155, 795),
        y: clamp(PY + (b1.y + b1.h * 0.5) * IMGH, 150, 445),
        label: String(b1.label || '').trim(),
      };
      r._stop2 = {
        x: clamp(PX + (b2.x + b2.w * 0.5) * PW, 155, 795),
        y: clamp(PY + (b2.y + b2.h * 0.5) * IMGH, 150, 445),
        label: String(b2.label || '').trim(),
      };
    },
    tick: function (r, t, ctx) {
      var page = ctx.page;
      var PX = 70, PY = 36 + 38; // vp 左上角在舞台坐标 (70, 74)
      var R = 108, ZOOM = 2.1;
      var s1 = r._stop1, s2 = r._stop2;

      // 镜心运动轨迹：入画 → 停靠 1 → 停靠 2 → 滑出
      var STOPS = [
        { t: 0.00, x: Math.max(84, s1.x - 110), y: Math.max(105, s1.y - 75), op: 0, sc: 0.72 },
        { t: 0.72, x: s1.x, y: s1.y, op: 1, sc: 1.00 },
        { t: 2.35, x: s1.x, y: s1.y, op: 1, sc: 1.00 },
        { t: 3.05, x: s2.x, y: s2.y, op: 1, sc: 1.00 },
        { t: 4.35, x: s2.x, y: s2.y, op: 1, sc: 1.00 },
        { t: 4.95, x: Math.min(890, s2.x + 180), y: Math.min(450, s2.y + 90), op: 0, sc: 0.80 },
        { t: 7.00, x: Math.min(890, s2.x + 180), y: Math.min(450, s2.y + 90), op: 0, sc: 0.80 },
      ];
      var mp = poseAt(STOPS, t, ['x', 'y', 'op', 'sc']);
      if (r._lensTag) {
        var curLbl = t < 2.72 ? s1.label : s2.label;
        r._lensTag.textContent = curLbl ? curLbl.slice(0, 18) : '2.1× OPTIC';
      }

      r._lens.style.opacity = mp.op.toFixed(3);
      r._lens.style.transform = 'translate(' + (mp.x - R).toFixed(1) + 'px,' + (mp.y - R).toFixed(1) + 'px) scale(' + mp.sc.toFixed(3) + ')';

      // 精准镜心重采样：直接以 1722px 原生宽度平移 2880px 无损 PNG（无 CSS scale 拉伸，2.1× 放大依然超清）
      var lx = mp.x - PX;
      var ly = mp.y - PY;
      var innerR = R - 5;
      r._lensIn.style.transform =
        'translate(' + (innerR - lx * ZOOM).toFixed(2) + 'px,' + (innerR - ly * ZOOM).toFixed(2) + 'px)';

      // 镜片离开后：顺滑滚动切入自定义高光区 / README，窗口轻微推近 + 聚光压暗周围
      var targetScroll = calcHighlightScroll(page, 820, 466, 18);
      var pScroll = seg(t, 4.70, 5.95, E.inOutCubic);
      r._scroll.style.transform = 'translateY(' + (-targetScroll * pScroll).toFixed(2) + 'px)';
      var hlPin9 = r.querySelector('.wr-hl-pin');
      if (hlPin9) hlPin9.style.opacity = seg(t, 5.55, 6.10, E.outCubic).toFixed(3);

      var pZoom = seg(t, 4.85, 6.05, E.outCubic);
      r._win.style.transform = 'scale(' + lerp(1.0, 1.035, pZoom).toFixed(4) + ')';
      r._dim.style.opacity = (pZoom * 0.85).toFixed(3);

      // 聚光定格时掠过真实玻璃扫光
      updateOpticalSweep(r._opt, seg(t, 5.75, 6.80, E.inOutCubic), { intensity: 0.95, widthPx: 820, skewDeg: -20, darkPage: page.isDark });
    }
  };

  /* ==========================================================================
     动效 10 · 希区柯克变焦 · 变速冲击 (cam-vertigo-dolly-zoom) [电影运镜]
     参考动效库：dollyzoom + speedramp + crane-rise-reveal
     ======================================================================== */
  var effect10 = {
    id: 'cam-vertigo-dolly-zoom',
    index: '10',
    group: 'camera',
    name: '希区柯克变焦 · 变速冲击',
    en: 'Vertigo Dolly-Zoom & Speed Ramp',
    tag: '滑动变焦',
    dur: 6.4,
    rest: 3.6,
    refs: ['dollyzoom', 'speedramp', 'Anamorphic Sweep'],
    summary: '高能量剪辑开场运镜：主体网页锁在视野中心的同时，背景透视隧道做强烈反向抽吸（希区柯克变焦）；随后触发 Speed Ramp 变速推入与弹性回拉，配真实光学扫光收尾。',
    beats: [
      { t: 0.45, label: '空间抽吸起势' },
      { t: 1.85, label: '希区柯克峰值' },
      { t: 2.95, label: '变速冲击推近' },
      { t: 3.90, label: '阻尼回拉锁帧' },
      { t: 5.10, label: '高光定格' }
    ],
    html: function (page, pal) {
      var urlText = formatDisplayUrl(page);
      var ringsHtml = '';
      for (var i = 0; i < 5; i++) {
        ringsHtml += '<i class="e10-ring" data-r="' + i + '"></i>';
      }
      return ''
        + '<style>'
        + '.e10-tun-wrap{position:absolute;inset:0;perspective:720px;overflow:hidden;pointer-events:none;}'
        + '.e10-tun{position:absolute;inset:0;transform-style:preserve-3d;will-change:transform;}'
        + '.e10-ring{position:absolute;left:50%;top:50%;width:860px;height:540px;margin:-270px 0 0 -430px;'
        + 'border-radius:26px;border:1.5px solid var(--wr-accent);opacity:.28;box-sizing:border-box;will-change:transform,opacity;}'
        + '.e10-scene{position:absolute;inset:0;perspective:1200px;perspective-origin:50% 50%;}'
        + '.e10-win{position:absolute;left:70px;top:38px;width:820px;height:504px;border-radius:15px;overflow:hidden;'
        + 'background:var(--wr-page-bg);border:1px solid var(--wr-chrome-bd);box-shadow:var(--wr-shadow);}'
        + '.e10-bar{height:38px;padding:0 14px;display:flex;align-items:center;justify-content:space-between;'
        + 'background:var(--wr-chrome-bg);border-bottom:1px solid var(--wr-chrome-bd);}'
        + '.e10-bar-l{display:flex;align-items:center;gap:10px;min-width:0;}'
        + '.e10-bar-l span{font:500 11.5px/1 ui-monospace,monospace;color:var(--wr-chrome-tx);overflow:hidden;white-space:nowrap;text-overflow:ellipsis;}'
        + '.e10-spd{font:700 10.5px/1 ui-monospace,monospace;color:var(--wr-accent);padding:3px 7px;border-radius:5px;background:rgba(88,166,255,.14);}'
        + '.e10-vp{position:relative;width:820px;height:466px;overflow:hidden;}'
        + '.e10-scroll{width:820px;will-change:transform;}'
        + '</style>'
        + '<div class="wr-bg" style="background:' + pal.stageBg + '">'
        + '<div class="wr-ambient e10-glow" style="left:180px;top:80px;width:600px;height:400px;background:' + pal.accent + ';opacity:.20"></div>'
        + '<div class="e10-tun-wrap"><div class="e10-tun">' + ringsHtml + '</div></div>'
        + '</div>'
        + '<div class="e10-scene">'
        + '  <div class="e10-win">'
        + '    <div class="e10-bar">'
        + '      <div class="e10-bar-l"><div class="wr-tl"><i></i><i></i><i></i></div>' + faviconHtml(page, 13) + '<span>' + esc(urlText) + '</span></div>'
        + '      <span class="e10-spd">1.0×</span>'
        + '    </div>'
        + '    <div class="e10-vp"><div class="e10-scroll"><img class="wr-img-cover" src="' + page.images.desktopFull + '" alt=""></div></div>'
        + '    ' + opticalSweepHtml('e10-opt')
        + '  </div>'
        + '</div>'
        + '<div class="wr-badge e10-badge" style="left:70px;bottom:14px"><span class="dot"></span><span class="e10-hud">VERTIGO DOLLY ZOOM · 24mm</span></div>'
        + '<div class="wr-vignette"></div>';
    },
    setup: function (r) {
      r._tunWrap = r.querySelector('.e10-tun-wrap');
      r._rings = [].slice.call(r.querySelectorAll('.e10-ring'));
      r._scene = r.querySelector('.e10-scene');
      r._win = r.querySelector('.e10-win');
      r._scroll = r.querySelector('.e10-scroll');
      r._spd = r.querySelector('.e10-spd');
      r._hud = r.querySelector('.e10-hud');
      r._opt = queryOpticalSweep(r, '.e10-opt');
    },
    tick: function (r, t, ctx) {
      var page = ctx.page;
      // 1. 希区柯克反向景深抽吸 (0.00 - 2.35): 背景隧道疯狂拉远压缩，前景主体稳住略带张力
      var pVert = seg(t, 0.08, 2.30, E.inOutCubic);
      // 2. Speed Ramp 变速推入 README 特写 (2.45 - 3.35) + 阻尼回拉锁帧 (3.45 - 4.55)
      var pRampIn = seg(t, 2.40, 3.25, E.outExpo);
      var pRampOut = seg(t, 3.55, 4.65, E.outBack);

      // 背景景深环：强透视畸变（perspective 420 → 1600）+ 深度反向拉伸
      var persp = lerp(420, 1550, pVert);
      r._tunWrap.style.perspective = persp.toFixed(0) + 'px';
      for (var i = 0; i < r._rings.length; i++) {
        var baseZ = -180 - i * 170;
        var zShift = baseZ + lerp(-220, 340, pVert) - pRampIn * 140 + pRampOut * 110;
        var scR = lerp(0.86, 1.34, pVert) * (1 - i * 0.05);
        r._rings[i].style.transform = 'translateZ(' + zShift.toFixed(1) + 'px) scale(' + scR.toFixed(3) + ')';
        r._rings[i].style.opacity = (clamp(0.32 - i * 0.045) * (1 - 0.55 * pRampOut)).toFixed(3);
      }

      // 前景主体：希区柯克阶段稳中微胀 + 倾角收直；Speed Ramp 瞬间推近 1.24× 再弹性回落 1.00×
      var op = seg(t, 0.02, 0.35, E.outCubic);
      var winSc = lerp(0.92, 1.02, pVert) + 0.22 * pRampIn * (1 - clamp(pRampOut));
      var winRx = lerp(16, 0, pVert) + lerp(0, -6, pRampIn) * (1 - clamp(pRampOut));
      var winRy = lerp(-10, 4, pVert) * (1 - pRampIn);

      r._win.style.opacity = op.toFixed(3);
      r._win.style.transform =
        'scale(' + winSc.toFixed(4) + ') rotateX(' + winRx.toFixed(2) + 'deg) rotateY(' + winRy.toFixed(2) + 'deg)';

      // 变速推入同步高速卷动到自定义高光区 / README
      var targetScroll = calcHighlightScroll(page, 820, 466, 24);
      var pScroll = seg(t, 2.48, 3.32, E.outExpo) * (1 - 0.85 * seg(t, 4.90, 6.05, E.inOutCubic));
      r._scroll.style.transform = 'translateY(' + (-targetScroll * pScroll).toFixed(2) + 'px)';

      // 变速速率与焦距遥测读数
      var mm = Math.round(lerp(24, 85, pVert));
      var spdLabel = (t > 2.40 && t < 3.20) ? '4.0× RAMP' : (t >= 3.20 && t < 3.70) ? '0.4× SLOW' : '1.0× LOCK';
      r._spd.textContent = spdLabel;
      r._hud.textContent = 'VERTIGO DOLLY ZOOM · ' + mm + 'mm';

      // 回拉锁帧后掠过真实 4 层光学扫光
      updateOpticalSweep(r._opt, seg(t, 4.35, 5.55, E.inOutCubic), { intensity: 1.1, widthPx: 820, skewDeg: -22, darkPage: page.isDark });
    }
  };

  /* ---------- 全流程叙事落版共用文案提取与逐字拆分工具 ---------- */
  function extractStoryCopy(page) {
    var urlText = formatDisplayUrl(page);
    var kicker = (page.isGithub && page.github && page.github.owner)
      ? (page.github.owner + ' / OPEN SOURCE').toUpperCase()
      : (page.host || 'WEB SHOWCASE').toUpperCase();
    var title = page.displayTitle || page.host || 'Webpage';
    var rawSub = page.displaySubtitle || page.title || urlText;
    var sentMatch = rawSub.match(/^[\s\S]{14,120}?(?:[。！？!?]|\.(?=\s|$))/);
    var sub = sentMatch ? sentMatch[0] : (rawSub.length > 112 ? rawSub.slice(0, 112).replace(/\s+\S*$/, '') + '…' : rawSub);
    var readmeTitle = '核心内容与文档';
    if (page.headings && page.headings.length) {
      for (var i = 0; i < page.headings.length; i++) {
        if (page.headings[i].tag === 'H1' && page.headings[i].y > 240) {
          readmeTitle = page.headings[i].text;
          break;
        }
      }
    }
    var pills = [];
    if (page.isGithub && page.github && page.github.langs && page.github.langs.length) {
      pills = page.github.langs.slice(0, 3);
    } else {
      pills = [page.host || 'WEB', page.isDark ? 'DARK MODE' : 'LIGHT MODE', '2× RETINA'];
    }
    return {
      urlText: urlText,
      kicker: kicker,
      title: title,
      sub: sub,
      readmeTitle: readmeTitle,
      pills: pills,
    };
  }

  function splitCharsHtml(text, cls) {
    var arr = Array.from(String(text || ''));
    return arr.map(function (ch, idx) {
      var safe = ch === ' ' ? '&nbsp;' : esc(ch);
      return '<span class="' + cls + '" data-ci="' + idx + '" style="display:inline-block">' + safe + '</span>';
    }).join('');
  }

  /* 通用长卷目标滚动距离计算（自动优先采用用户自定义高光展示区） */
  function calcMidScroll(page, renderW, vpH, extra) {
    return calcHighlightScroll(page, renderW, vpH, extra);
  }

  /* ---------- 真实页面 DOM 拆解拼装共用引擎 (Deconstruction Kit) ---------- */
  function hash01(i) {
    var x = Math.sin(i * 127.1 + 311.7) * 43758.5453123;
    return x - Math.floor(x);
  }

  function getDeconLayout(page) {
    var lay = (page && page.layout) || {};
    var comps = Array.isArray(lay.components) && lay.components.length >= 4 ? lay.components : [
      { x: 0, y: 0, w: 1, h: 0.13, role: 'header' },
      { x: 0.06, y: 0.16, w: 0.88, h: 0.11, role: 'title' },
      { x: 0.06, y: 0.30, w: 0.62, h: 0.11, role: 'row' },
      { x: 0.06, y: 0.42, w: 0.62, h: 0.11, role: 'row' },
      { x: 0.06, y: 0.54, w: 0.62, h: 0.11, role: 'row' },
      { x: 0.06, y: 0.66, w: 0.62, h: 0.11, role: 'row' },
      { x: 0.71, y: 0.30, w: 0.23, h: 0.28, role: 'sidebar' },
      { x: 0.71, y: 0.60, w: 0.23, h: 0.26, role: 'sidebar' },
    ];
    var lines = Array.isArray(lay.textLines) && lay.textLines.length >= 6 ? lay.textLines : (function () {
      var out = [];
      for (var i = 0; i < 14; i++) {
        out.push({
          x: i < 2 ? 0.05 : (i < 10 ? 0.08 : 0.72),
          y: i < 2 ? (0.04 + i * 0.06) : (i < 10 ? (0.20 + (i - 2) * 0.082) : (0.24 + (i - 10) * 0.12)),
          w: i < 2 ? 0.65 : (i < 10 ? 0.54 : 0.21),
          h: 0.042,
          zone: i < 2 ? 'header' : (i < 10 ? 'main' : 'sidebar'),
          fs: i === 2 ? 24 : 14,
          isHeading: i === 2,
        });
      }
      return out;
    })();
    var sidebarBox = lay.sidebarBox || (function () {
      var sbs = comps.filter(function (c) { return c.role === 'sidebar'; });
      if (sbs.length) {
        var x1 = Math.min.apply(null, sbs.map(function (s) { return s.x; }));
        var y1 = Math.min.apply(null, sbs.map(function (s) { return s.y; }));
        var x2 = Math.max.apply(null, sbs.map(function (s) { return s.x + s.w; }));
        var y2 = Math.max.apply(null, sbs.map(function (s) { return s.y + s.h; }));
        return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
      }
      return { x: 0.70, y: 0.18, w: 0.28, h: 0.78 };
    })();
    return { components: comps, textLines: lines, sidebarBox: sidebarBox };
  }

  /* 从 1440×900 (16:10) 真实原图精确裁切任意组件或文字块（严格按 imgH = vpW * 0.625 映射，亚像素对齐） */
  function cropHtml(imgSrc, rect, vpW, cls, dataAttr) {
    var imgH = vpW * 0.625;
    var left = rect.x * vpW;
    var top = rect.y * imgH;
    var w = Math.max(4, rect.w * vpW);
    var h = Math.max(4, rect.h * imgH);
    return '<div class="' + cls + '" ' + (dataAttr || '')
      + ' style="position:absolute;left:' + left.toFixed(2) + 'px;top:' + top.toFixed(2) + 'px;width:' + w.toFixed(2) + 'px;height:' + h.toFixed(2) + 'px;overflow:hidden">'
      + '<img src="' + imgSrc + '" style="position:absolute;left:' + (-left).toFixed(2) + 'px;top:' + (-top).toFixed(2) + 'px;width:' + vpW + 'px;height:auto;max-width:none;display:block;pointer-events:none" alt="">'
      + '</div>';
  }

  /* ==========================================================================
     动效 11 · 整页打字机 · 逐行写入 (decon-typewriter-reveal) [拆解拼装]
     1:1 承袭《动效库》document-typewriter-reveal：
     空骨架页起手 → 真实排版文字逐行在唯一光标后“写”出来 → 侧栏擦除 + 列表行落轨 → 全幅总览 → 下滑 → 细节
     ======================================================================== */
  var effect11 = {
    id: 'decon-typewriter-reveal',
    index: '11',
    group: 'story',
    name: '整页打字机 · 逐行写入',
    en: 'Document Typewriter Reveal → Full Tour',
    tag: '逐行写入',
    dur: 9.6,
    rest: 1.85,
    refs: ['document-typewriter-reveal', '唯一光标笔尖', '侧栏擦除+落轨'],
    summary: '浏览器先呈现无字真实骨架页，随即依据采集到的真实文本坐标，让整页排版文字在唯一 2px 光标后逐行“写”出来，侧栏沿发光引导线擦除入场、文件行逐条落入轨道；拼完后总览扫光、下滑展示正文并推近局部细节。',
    beats: [
      { t: 0.25, label: '空骨架出场' },
      { t: 1.55, label: '光标逐行写入' },
      { t: 2.85, label: '侧栏擦除+行落轨' },
      { t: 4.10, label: '全幅总览扫光' },
      { t: 6.20, label: '下滑+细节聚焦' }
    ],
    html: function (page, pal) {
      var c = extractStoryCopy(page);
      var lay = getDeconLayout(page);
      var vpW = 820, vpH = 472, imgH = vpW * 0.625;
      var skelImg = (page.images && page.images.desktopSkeleton) || page.images.desktopHero;

      var mainLines = lay.textLines.filter(function (l) { return l.zone !== 'sidebar'; }).slice(0, 22);
      var rowComps = lay.components.filter(function (cm) { return cm.role === 'row'; }).slice(0, 8);
      var sb = lay.sidebarBox;

      var linesHtml = mainLines.map(function (ln, i) {
        return cropHtml(page.images.desktopHero, ln, vpW, 'd11-line', 'data-li="' + i + '"');
      }).join('');

      var rowsHtml = rowComps.map(function (rc, i) {
        return cropHtml(page.images.desktopHero, rc, vpW, 'd11-row', 'data-ri="' + i + '"');
      }).join('');

      var sideHtml = cropHtml(page.images.desktopHero, sb, vpW, 'd11-side', '');

      return ''
        + '<style>'
        + '.d11-stepbar{position:absolute;left:50%;top:12px;transform:translateX(-50%);z-index:20;display:flex;gap:5px;padding:4px 6px;'
        + 'border-radius:999px;background:var(--wr-pill-bg);border:1px solid var(--wr-pill-bd);backdrop-filter:blur(12px);}'
        + '.d11-st{padding:4px 10px;border-radius:999px;font:600 10.5px/1 ui-monospace,monospace;color:var(--wr-chrome-muted);}'
        + '.d11-st.on{background:var(--wr-accent);color:#fff;}'
        + '.d11-win{position:absolute;left:70px;top:48px;width:' + vpW + 'px;height:' + (vpH + 38) + 'px;border-radius:15px;overflow:hidden;'
        + 'background:var(--wr-page-bg);border:1px solid var(--wr-chrome-bd);box-shadow:var(--wr-shadow);transform-origin:24% 26%;}'
        + '.d11-bar{height:38px;padding:0 14px;display:flex;align-items:center;gap:10px;background:var(--wr-chrome-bg);border-bottom:1px solid var(--wr-chrome-bd);}'
        + '.d11-bar span{font:500 11.5px/1 ui-monospace,monospace;color:var(--wr-chrome-tx);}'
        + '.d11-vp{position:relative;width:' + vpW + 'px;height:' + vpH + 'px;overflow:hidden;background:var(--wr-page-bg);}'
        + '.d11-skel{position:absolute;left:0;top:0;width:' + vpW + 'px;height:' + imgH + 'px;opacity:0;}'
        + '.d11-decon{position:absolute;left:0;top:0;width:' + vpW + 'px;height:' + imgH + 'px;}'
        + '.d11-line{clip-path:inset(0 100% 0 0);z-index:3;}'
        + '.d11-row{opacity:0;z-index:4;border-radius:4px;}'
        + '.d11-side{clip-path:inset(0 0 100% 0);z-index:5;}'
        + '.d11-sideline{position:absolute;left:' + (sb.x * vpW - 2).toFixed(1) + 'px;top:' + (sb.y * imgH).toFixed(1) + 'px;width:2px;height:0;background:var(--wr-accent);box-shadow:0 0 10px var(--wr-accent);z-index:7;opacity:0;}'
        /* 全屏唯一光标笔尖 */
        + '.d11-caret{position:absolute;left:0;top:0;width:2.5px;height:18px;border-radius:1px;background:var(--wr-accent);'
        + 'box-shadow:0 0 10px var(--wr-accent),0 0 2px #fff;z-index:9;opacity:0;pointer-events:none;}'
        /* 拼合完成后的真长卷层 */
        + '.d11-full{position:absolute;inset:0;opacity:0;z-index:10;background:var(--wr-page-bg);overflow:hidden;}'
        + '.d11-scroll{width:' + vpW + 'px;}'
        + '.d11-spot{position:absolute;inset:0;background:radial-gradient(ellipse 56% 52% at 34% 48%,transparent 36%,rgba(5,8,14,.62) 100%);opacity:0;pointer-events:none;z-index:11;}'
        + '.d11-notes{position:absolute;right:34px;top:154px;width:266px;display:flex;flex-direction:column;gap:12px;z-index:19;pointer-events:none;}'
        + '.d11-note{padding:12px 14px;border-radius:12px;background:rgba(13,18,29,.90);border:1px solid rgba(255,255,255,.16);backdrop-filter:blur(14px);opacity:0;}'
        + '.d11-note b{display:block;font:700 10.5px/1 ui-monospace,monospace;color:var(--wr-accent);letter-spacing:.10em;margin-bottom:6px;}'
        + '.d11-note p{margin:0;font:500 12.5px/1.55 -apple-system,"PingFang SC",sans-serif;color:#f1f5f9;}'
        + '</style>'
        + '<div class="wr-bg" style="background:' + pal.stageBg + '">'
        + '<div class="wr-dots"></div>'
        + '<div class="wr-ambient" style="left:190px;top:80px;width:580px;height:380px;background:' + pal.accent + ';opacity:.17"></div>'
        + '</div>'
        + '<div class="d11-stepbar">'
        + '  <span class="d11-st" data-s="0">01 逐行写入</span>'
        + '  <span class="d11-st" data-s="1">02 全幅总览</span>'
        + '  <span class="d11-st" data-s="2">03 下滑展示</span>'
        + '  <span class="d11-st" data-s="3">04 局部细节</span>'
        + '</div>'
        + '<div class="d11-win">'
        + '  <div class="d11-bar"><div class="wr-tl"><i></i><i></i><i></i></div>' + faviconHtml(page, 13) + '<span>' + esc(c.urlText) + '</span></div>'
        + '  <div class="d11-vp">'
        + '    <div class="d11-skel"><img class="wr-img-cover" src="' + skelImg + '" alt=""></div>'
        + '    <div class="d11-decon">' + linesHtml + rowsHtml + sideHtml + '<div class="d11-sideline"></div><div class="d11-caret"></div></div>'
        + '    <div class="d11-full"><div class="d11-scroll" style="position:relative"><img class="wr-img-cover" src="' + page.images.desktopFull + '" alt="">' + highlightPinHtml(page, vpW) + '</div></div>'
        + '    <div class="d11-spot"></div>'
        + '  </div>'
        + '  ' + opticalSweepHtml('d11-opt')
        + '</div>'
        + '<div class="d11-notes">'
        + '  <div class="d11-note" data-n="0"><b>' + (getHighlight(page).isCustom ? 'HIGHLIGHT · 高光展示' : 'DETAIL 01 · 正文定位') + '</b><p>' + esc((getHighlight(page).isCustom && getHighlight(page).title.trim()) ? getHighlight(page).title.trim() : c.readmeTitle) + '</p></div>'
        + '  <div class="d11-note" data-n="1"><b>' + (getHighlight(page).isCustom ? 'HIGHLIGHT NOTE · 要点解读' : 'DETAIL 02 · 核心简介') + '</b><p>' + esc((getHighlight(page).isCustom && getHighlight(page).note.trim()) ? getHighlight(page).note.trim() : c.sub) + '</p></div>'
        + '</div>'
        + '<div class="wr-vignette"></div>';
    },
    setup: function (r, ctx) {
      var lay = getDeconLayout(ctx.page);
      r._mainMeta = lay.textLines.filter(function (l) { return l.zone !== 'sidebar'; }).slice(0, 22);
      r._sb = lay.sidebarBox;
      r._steps = [].slice.call(r.querySelectorAll('.d11-st'));
      r._win = r.querySelector('.d11-win');
      r._skel = r.querySelector('.d11-skel');
      r._lines = [].slice.call(r.querySelectorAll('.d11-line'));
      r._rows = [].slice.call(r.querySelectorAll('.d11-row'));
      r._side = r.querySelector('.d11-side');
      r._sideline = r.querySelector('.d11-sideline');
      r._caret = r.querySelector('.d11-caret');
      r._full = r.querySelector('.d11-full');
      r._scroll = r.querySelector('.d11-scroll');
      r._spot = r.querySelector('.d11-spot');
      r._notes = [].slice.call(r.querySelectorAll('.d11-note'));
      r._opt = queryOpticalSweep(r, '.d11-opt');
    },
    tick: function (r, t, ctx) {
      var page = ctx.page;
      var vpW = 820, imgH = vpW * 0.625;

      var activeSt = t < 3.55 ? 0 : (t < 4.90 ? 1 : (t < 6.85 ? 2 : 3));
      for (var s = 0; s < 4; s++) r._steps[s].classList.toggle('on', s === activeSt);

      // 1. 骨架底页先淡入（0.05 - 0.45，此时无文字）
      r._skel.style.opacity = seg(t, 0.05, 0.45, E.outCubic).toFixed(3);

      // 2. 真实排版文字逐行写入（0.38 - 2.65）+ 全屏唯一光标笔尖跟随最新行
      var n = Math.max(1, r._lines.length);
      var span = 1.92;
      var step = span / n;
      var durLine = Math.max(0.16, step * 1.65);
      var caretX = -99, caretY = -99, caretH = 16, caretOn = false;

      for (var i = 0; i < r._lines.length; i++) {
        var st = 0.36 + i * step;
        var p = seg(t, st, st + durLine, E.inOutCubic);
        r._lines[i].style.clipPath = 'inset(0 ' + ((1 - p) * 100).toFixed(2) + '% 0 0)';
        if (t >= st && t <= st + durLine + 0.06) {
          var m = r._mainMeta[i];
          caretX = (m.x + m.w * p) * vpW;
          caretY = m.y * imgH + 1;
          caretH = Math.max(12, Math.min(28, m.h * imgH - 2));
          caretOn = true;
        }
      }
      if (caretOn && t < 2.80) {
        r._caret.style.opacity = '1';
        r._caret.style.height = caretH.toFixed(1) + 'px';
        r._caret.style.transform = 'translate(' + caretX.toFixed(1) + 'px,' + caretY.toFixed(1) + 'px)';
      } else {
        r._caret.style.opacity = '0';
      }

      // 3. 侧栏上→下擦除入场 + 内缘强调色生长引导线 (2.15 - 3.05)
      var pSide = seg(t, 2.15, 2.95, E.outQuart);
      r._side.style.clipPath = 'inset(0 0 ' + ((1 - pSide) * 100).toFixed(2) + '% 0)';
      var slFade = 1 - seg(t, 3.05, 3.55, E.outCubic);
      r._sideline.style.opacity = (pSide > 0.01 ? slFade * 0.9 : 0).toFixed(3);
      r._sideline.style.height = (pSide * r._sb.h * imgH).toFixed(1) + 'px';

      // 4. 文件列表行逐条从上方 -26px 带轻弹跳 + 空中影落入轨道 (2.25 - 3.45)
      for (var j = 0; j < r._rows.length; j++) {
        var rp = seg(t, 2.22 + j * 0.11, 2.66 + j * 0.11, E.outBack);
        var air = Math.max(0, 1 - clamp(rp));
        r._rows[j].style.opacity = clamp(rp * 1.6).toFixed(3);
        r._rows[j].style.transform = 'translateY(' + lerp(-26, 0, rp).toFixed(1) + 'px)';
        r._rows[j].style.boxShadow = air > 0.02 ? ('0 ' + (10 * air).toFixed(1) + 'px ' + (18 * air).toFixed(1) + 'px rgba(0,0,0,' + (0.35 * air).toFixed(2) + ')') : 'none';
      }

      // 5. 拼装完毕平滑锁死 2× 完整高清长卷 (3.40 - 3.68)
      r._full.style.opacity = seg(t, 3.38, 3.68, E.linear).toFixed(3);

      // 6. 下滑展示高光区 / README (4.90 - 6.80)
      var targetScroll = calcMidScroll(page, 820, 472, 20);
      r._scroll.style.transform = 'translateY(' + (-targetScroll * seg(t, 4.90, 6.78, E.inOutCubic)).toFixed(2) + 'px)';
      var anc11 = getHighlightViewportAnchor(page, 820, 472, targetScroll);

      // 相机：写入期微推 1.15× → 总览拉回 1.00× → 精准推近自定义高光中心 1.28×
      var pPullBack = seg(t, 2.95, 3.85, E.inOutCubic);
      var pDetail = seg(t, 6.85, 7.80, E.inOutCubic);
      var camSc = lerp(1.16, 1.00, pPullBack) + 0.28 * pDetail;
      var camTx = lerp(24, 0, pPullBack) - (anc11.isCustom ? lerp(-24, 24, (anc11.cxPct - 50) / 50) : 22) * pDetail;
      var camTy = lerp(18, 0, pPullBack) + 10 * pDetail;
      r._win.style.transformOrigin = t < 5.0 ? '24% 26%' : (anc11.isCustom ? (anc11.cxPct.toFixed(1) + '% ' + anc11.cyPct.toFixed(1) + '%') : '16% 42%');
      r._win.style.transform = 'translate(' + camTx.toFixed(1) + 'px,' + camTy.toFixed(1) + 'px) scale(' + camSc.toFixed(4) + ')';

      // 总览真实扫光
      updateOpticalSweep(r._opt, seg(t, 3.70, 4.75, E.inOutCubic), { intensity: 1.0, widthPx: 820, skewDeg: -22, darkPage: page.isDark });

      // 7. 局部细节聚光（精准锁定用户高光中心）+ 高光框 + 2 条标注飘入
      if (anc11.isCustom) {
        r._spot.style.background = 'radial-gradient(ellipse ' + anc11.rxPct.toFixed(1) + '% ' + anc11.ryPct.toFixed(1)
          + '% at ' + anc11.cxPct.toFixed(1) + '% ' + anc11.cyPct.toFixed(1) + '%,transparent 36%,rgba(5,8,14,.66) 100%)';
      }
      r._spot.style.opacity = (pDetail * 0.90).toFixed(3);
      var hlPin11 = r.querySelector('.wr-hl-pin');
      if (hlPin11) hlPin11.style.opacity = pDetail.toFixed(3);
      for (var k = 0; k < r._notes.length; k++) {
        var np = seg(t, 7.45 + k * 0.34, 8.05 + k * 0.34, E.outExpo);
        r._notes[k].style.opacity = np.toFixed(3);
        r._notes[k].style.transform = 'translateX(' + lerp(36, 0, np).toFixed(1) + 'px)';
      }
    }
  };

  /* ==========================================================================
     动效 12 · 骨架先拼 · 文字 3D 飞入 (decon-skeleton-then-type) [拆解拼装]
     1:1 承袭《动效库》assemble-then-type-flyin：
     空网格起手 → 无字组件骨架四面八方飞入拼合 → 真实文字块 3D 旋转飞来落位 → 总览扫光 → 下滑 → 细节提起
     ======================================================================== */
  var effect12 = {
    id: 'decon-skeleton-then-type',
    index: '12',
    group: 'story',
    name: '骨架先拼 · 文字 3D 飞入',
    en: 'Assemble Skeleton → 3D Text Fly-In → Tour',
    tag: '骨架+文字',
    dur: 9.6,
    rest: 2.35,
    refs: ['assemble-then-type-flyin', '无字骨架拼合', 'screen-roi-lift'],
    summary: '空的网格舞台上，先将真实无字 UI 组件骨架从四面八方弹性飞入拼齐，再将整页真实文字块带 3D 空间翻转逐块飞入贴合到对应位置；成形后扫光总览、下滑展示并立体提起高清细节卡。',
    beats: [
      { t: 0.95, label: '无字骨架飞入' },
      { t: 2.35, label: '文字 3D 翻飞' },
      { t: 4.15, label: '全幅总览扫光' },
      { t: 5.85, label: '下滑展示正文' },
      { t: 8.05, label: '细节卡片提起' }
    ],
    html: function (page, pal) {
      var c = extractStoryCopy(page);
      var lay = getDeconLayout(page);
      var vpW = 820, vpH = 472, imgH = vpW * 0.625;
      var skelImg = (page.images && page.images.desktopSkeleton) || page.images.desktopHero;

      var comps = lay.components.slice(0, 16);
      var lines = lay.textLines.slice(0, 28);

      var skelPieces = comps.map(function (cm, i) {
        return cropHtml(skelImg, cm, vpW, 'd12-sk', 'data-si="' + i + '"');
      }).join('');
      var textPieces = lines.map(function (ln, i) {
        return cropHtml(page.images.desktopHero, ln, vpW, 'd12-tx', 'data-ti="' + i + '"');
      }).join('');

      return ''
        + '<style>'
        + '.d12-win{position:absolute;left:70px;top:38px;width:' + vpW + 'px;height:' + (vpH + 38) + 'px;border-radius:15px;overflow:hidden;'
        + 'background:var(--wr-page-bg);border:1px solid var(--wr-chrome-bd);box-shadow:var(--wr-shadow);}'
        + '.d12-bar{height:38px;padding:0 14px;display:flex;align-items:center;justify-content:space-between;background:var(--wr-chrome-bg);border-bottom:1px solid var(--wr-chrome-bd);}'
        + '.d12-bar-l{display:flex;align-items:center;gap:10px;font:500 11.5px/1 ui-monospace,monospace;color:var(--wr-chrome-tx);}'
        + '.d12-stat{font:700 10px/1 ui-monospace,monospace;color:var(--wr-accent);letter-spacing:.10em;}'
        + '.d12-vp{position:relative;width:' + vpW + 'px;height:' + vpH + 'px;overflow:hidden;background:var(--wr-page-bg);}'
        + '.d12-grid{position:absolute;inset:0;background-image:linear-gradient(var(--wr-grid) 1px,transparent 1px),linear-gradient(90deg,var(--wr-grid) 1px,transparent 1px);background-size:32px 32px;}'
        + '.d12-layer{position:absolute;left:0;top:0;width:' + vpW + 'px;height:' + imgH + 'px;}'
        + '.d12-sk{opacity:0;z-index:2;border-radius:4px;}'
        + '.d12-tx{opacity:0;z-index:4;}'
        + '.d12-full{position:absolute;inset:0;opacity:0;z-index:8;background:var(--wr-page-bg);overflow:hidden;}'
        + '.d12-scroll{width:' + vpW + 'px;}'
        + '.d12-dim{position:absolute;inset:0;background:rgba(5,9,16,.62);opacity:0;pointer-events:none;z-index:10;}'
        /* 尾段立体提起的高清细节浮卡 */
        + '.d12-lift{position:absolute;left:76px;top:114px;width:496px;border-radius:14px;overflow:hidden;z-index:16;'
        + 'background:var(--wr-page-bg);border:1.5px solid var(--wr-accent);box-shadow:0 32px 76px rgba(0,0,0,.62);opacity:0;}'
        + '.d12-lift-hd{height:30px;padding:0 12px;display:flex;align-items:center;justify-content:space-between;'
        + 'background:var(--wr-chrome-bg);border-bottom:1px solid var(--wr-chrome-bd);font:700 10.5px/1 ui-monospace,monospace;color:var(--wr-accent);}'
        + '.d12-lift-img{height:298px;overflow:hidden;}'
        + '.d12-cos{position:absolute;left:598px;top:150px;width:296px;display:flex;flex-direction:column;gap:14px;z-index:17;pointer-events:none;}'
        + '.d12-co{padding:13px 15px;border-radius:12px;background:rgba(14,19,30,.92);border:1px solid rgba(255,255,255,.15);backdrop-filter:blur(12px);opacity:0;}'
        + '.d12-co b{display:block;font:700 10px/1 ui-monospace,monospace;color:var(--wr-accent);letter-spacing:.12em;margin-bottom:6px;}'
        + '.d12-co p{margin:0;font:500 13px/1.55 -apple-system,"PingFang SC",sans-serif;color:#f8fafc;}'
        + '</style>'
        + '<div class="wr-bg" style="background:' + pal.stageBg + '">'
        + '<div class="wr-dots"></div>'
        + '<div class="wr-ambient" style="left:160px;top:90px;width:640px;height:380px;background:' + pal.accent + ';opacity:.16"></div>'
        + '</div>'
        + '<div class="d12-win">'
        + '  <div class="d12-bar"><div class="d12-bar-l"><div class="wr-tl"><i></i><i></i><i></i></div>' + faviconHtml(page, 13) + '<span>' + esc(c.urlText) + '</span></div><span class="d12-stat">STEP 1 · SKELETON</span></div>'
        + '  <div class="d12-vp">'
        + '    <div class="d12-grid"></div>'
        + '    <div class="d12-layer">' + skelPieces + textPieces + '</div>'
        + '    <div class="d12-full"><div class="d12-scroll"><img class="wr-img-cover" src="' + page.images.desktopFull + '" alt=""></div></div>'
        + '    <div class="d12-dim"></div>'
        + '  </div>'
        + '  ' + opticalSweepHtml('d12-opt')
        + '</div>'
        + '<div class="d12-lift">'
        + '  <div class="d12-lift-hd"><span>' + esc((getHighlight(page).isCustom && getHighlight(page).title.trim()) ? ('HIGHLIGHT · ' + getHighlight(page).title.trim()) : 'DETAIL LIFT · 局部细节提起') + '</span><span>2× PNG</span></div>'
        + '  <div class="d12-lift-img">' + highlightCropHtml(page, 496, 298) + '</div>'
        + '</div>'
        + '<div class="d12-cos">'
        + '  <div class="d12-co" data-c="0"><b>' + (getHighlight(page).isCustom ? 'CUSTOM HIGHLIGHT' : 'CORE SECTION') + '</b><p>' + esc((getHighlight(page).isCustom && getHighlight(page).title.trim()) ? getHighlight(page).title.trim() : c.readmeTitle) + '</p></div>'
        + '  <div class="d12-co" data-c="1"><b>' + (getHighlight(page).isCustom ? 'KEY NOTE' : 'SUMMARY') + '</b><p>' + esc((getHighlight(page).isCustom && getHighlight(page).note.trim()) ? getHighlight(page).note.trim() : c.sub) + '</p></div>'
        + '</div>'
        + '<div class="wr-vignette"></div>';
    },
    setup: function (r) {
      r._win = r.querySelector('.d12-win');
      r._stat = r.querySelector('.d12-stat');
      r._sks = [].slice.call(r.querySelectorAll('.d12-sk'));
      r._txs = [].slice.call(r.querySelectorAll('.d12-tx'));
      r._full = r.querySelector('.d12-full');
      r._scroll = r.querySelector('.d12-scroll');
      r._dim = r.querySelector('.d12-dim');
      r._lift = r.querySelector('.d12-lift');
      r._cos = [].slice.call(r.querySelectorAll('.d12-co'));
      r._opt = queryOpticalSweep(r, '.d12-opt');
    },
    tick: function (r, t, ctx) {
      var page = ctx.page;

      // 阶段 1 (0.15 - 1.75): 无字组件骨架四面八方飞入（outBack 过冲贴合）
      var sn = Math.max(1, r._sks.length);
      for (var i = 0; i < r._sks.length; i++) {
        var st = 0.14 + (i / sn) * 0.95;
        var p = seg(t, st, st + 0.56, E.outBack);
        var dx = (hash01(i * 3 + 1) - 0.5) * 320;
        var dy = (hash01(i * 3 + 2) - 0.5) * 200;
        var rz = (hash01(i * 3 + 3) - 0.5) * 14;
        var el = r._sks[i];
        el.style.opacity = clamp(p * 1.5).toFixed(3);
        el.style.transform = p >= 0.999 ? 'none'
          : ('translate(' + lerp(dx, 0, p).toFixed(1) + 'px,' + lerp(dy, 0, p).toFixed(1) + 'px) rotate(' + lerp(rz, 0, p).toFixed(2) + 'deg)');
        el.style.filter = p < 0.96 ? 'blur(' + lerp(2.2, 0, clamp(p)).toFixed(1) + 'px)' : 'none';
      }

      // 阶段 2 (1.60 - 3.45): 真实文字块带 3D 透视翻转一个个飞入贴死到骨架上
      var tn = Math.max(1, r._txs.length);
      for (var j = 0; j < r._txs.length; j++) {
        var ts = 1.58 + (j / tn) * 1.28;
        var q = seg(t, ts, ts + 0.52, E.outExpo);
        var tdx = (hash01(j * 5 + 11) - 0.5) * 220;
        var tdy = (hash01(j * 5 + 12) - 0.5) * 150;
        var tdz = -140 - hash01(j * 5 + 13) * 240;
        var trx = (hash01(j * 5 + 14) - 0.5) * 150;
        var tryy = (hash01(j * 5 + 15) - 0.5) * 150;
        var tel = r._txs[j];
        tel.style.opacity = clamp(q * 1.45).toFixed(3);
        tel.style.transform = q >= 0.999 ? 'none'
          : ('perspective(620px) translate3d(' + lerp(tdx, 0, q).toFixed(1) + 'px,' + lerp(tdy, 0, q).toFixed(1) + 'px,' + lerp(tdz, 0, q).toFixed(0) + 'px) rotateX(' + lerp(trx, 0, q).toFixed(1) + 'deg) rotateY(' + lerp(tryy, 0, q).toFixed(1) + 'deg)');
      }

      // 阶段 3: 无缝锁死完整 2× 高清页 → 扫光总览 (3.45 - 4.85) → 下滑 (4.85 - 6.75) → 局部细节提起 (6.85 - 9.60)
      r._full.style.opacity = seg(t, 3.40, 3.70, E.linear).toFixed(3);
      updateOpticalSweep(r._opt, seg(t, 3.70, 4.75, E.inOutCubic), { intensity: 1.05, widthPx: 820, skewDeg: -22, darkPage: page.isDark });

      var targetScroll = calcMidScroll(page, 820, 472, 20);
      r._scroll.style.transform = 'translateY(' + (-targetScroll * seg(t, 4.85, 6.75, E.inOutCubic)).toFixed(2) + 'px)';

      var pLift = seg(t, 6.85, 7.75, E.outExpo);
      r._win.style.transform = 'scale(' + lerp(1.0, 0.94, pLift).toFixed(4) + ')';
      r._dim.style.opacity = (pLift * 0.88).toFixed(3);

      r._lift.style.opacity = pLift.toFixed(3);
      r._lift.style.transform = 'translateY(' + lerp(54, 0, pLift).toFixed(1) + 'px) scale(' + lerp(0.88, 1.0, pLift).toFixed(4) + ')';
      for (var k = 0; k < r._cos.length; k++) {
        var cp = seg(t, 7.40 + k * 0.32, 7.98 + k * 0.32, E.outExpo);
        r._cos[k].style.opacity = cp.toFixed(3);
        r._cos[k].style.transform = 'translateY(' + lerp(24, 0, cp).toFixed(1) + 'px)';
      }

      r._stat.textContent = t < 1.65 ? '01 · 骨架飞入'
        : (t < 3.55 ? '02 · 文字 3D 落位'
          : (t < 4.85 ? '03 · 全幅总览'
            : (t < 6.85 ? '04 · 下滑展示' : '05 · 细节提起')));
    }
  };

  /* ==========================================================================
     动效 13 · 积木磁吸 · 逐块拼页 (decon-magnetic-puzzle) [拆解拼装]
     结构：版面参考线浮现 → 真实语义组件块（顶栏/标题/文件行/侧栏）逐个磁吸弹入 → 总览扫光 → 下滑 → 双点特写
     ======================================================================== */
  var effect13 = {
    id: 'decon-magnetic-puzzle',
    index: '13',
    group: 'story',
    name: '积木磁吸 · 逐块拼页',
    en: 'Magnetic Component Snap → Scroll → Close-Up',
    tag: '磁吸拼装',
    dur: 9.6,
    rest: 1.8,
    refs: ['组件语义拆解', '磁吸高光边', '双点细节摇镜'],
    summary: '空舞台先铺开精密版面参考线，随后把真实网页拆解为顶栏、标题、每一条文件行与侧栏卡片等独立 UI 积木，按阅读顺序一块块带强调色磁吸边弹入贴合；拼齐后总览扫光、下滑并进行双点特写。',
    beats: [
      { t: 0.35, label: '版面线定位' },
      { t: 1.75, label: '积木逐块磁吸' },
      { t: 3.95, label: '全幅总览扫光' },
      { t: 5.75, label: '下滑展开正文' },
      { t: 7.80, label: '双点细节特写' }
    ],
    html: function (page, pal) {
      var c = extractStoryCopy(page);
      var lay = getDeconLayout(page);
      var vpW = 820, vpH = 472, imgH = vpW * 0.625;
      var comps = lay.components.slice(0, 18);

      var blocksHtml = comps.map(function (cm, i) {
        return cropHtml(page.images.desktopHero, cm, vpW, 'd13-blk', 'data-bi="' + i + '" data-role="' + cm.role + '"');
      }).join('');

      // 依据真实组件边缘生成淡淡的磁吸定位参考框
      var ghostsHtml = comps.map(function (cm) {
        return '<div class="d13-ghost" style="left:' + (cm.x * vpW).toFixed(1) + 'px;top:' + (cm.y * imgH).toFixed(1)
          + 'px;width:' + (cm.w * vpW).toFixed(1) + 'px;height:' + (cm.h * imgH).toFixed(1) + 'px"></div>';
      }).join('');

      return ''
        + '<style>'
        + '.d13-topbar{position:absolute;left:70px;right:70px;top:12px;display:flex;align-items:center;justify-content:space-between;z-index:18;}'
        + '.d13-topbar strong{font:700 12.5px/1 -apple-system,"PingFang SC",sans-serif;color:var(--wr-ink);display:flex;align-items:center;gap:8px;}'
        + '.d13-phase{font:700 11px/1 ui-monospace,monospace;color:var(--wr-accent);letter-spacing:.10em;}'
        + '.d13-scene{position:absolute;inset:0;perspective:1300px;perspective-origin:50% 48%;}'
        + '.d13-win{position:absolute;left:70px;top:44px;width:' + vpW + 'px;height:' + (vpH + 38) + 'px;border-radius:15px;overflow:hidden;'
        + 'background:var(--wr-page-bg);border:1px solid var(--wr-chrome-bd);box-shadow:var(--wr-shadow);}'
        + '.d13-bar{height:38px;padding:0 14px;display:flex;align-items:center;gap:10px;background:var(--wr-chrome-bg);border-bottom:1px solid var(--wr-chrome-bd);}'
        + '.d13-bar span{font:500 11.5px/1 ui-monospace,monospace;color:var(--wr-chrome-tx);}'
        + '.d13-vp{position:relative;width:' + vpW + 'px;height:' + vpH + 'px;overflow:hidden;background:var(--wr-page-bg);}'
        + '.d13-ghosts{position:absolute;left:0;top:0;width:' + vpW + 'px;height:' + imgH + 'px;pointer-events:none;}'
        + '.d13-ghost{position:absolute;border:1px dashed rgba(88,166,255,.26);border-radius:6px;box-sizing:border-box;}'
        + '.d13-blk{opacity:0;z-index:4;border-radius:6px;box-sizing:border-box;}'
        + '.d13-full{position:absolute;inset:0;opacity:0;z-index:8;background:var(--wr-page-bg);overflow:hidden;}'
        + '.d13-scroll{width:' + vpW + 'px;}'
        + '.d13-tag{position:absolute;left:44px;bottom:20px;z-index:20;padding:10px 16px;border-radius:12px;'
        + 'background:rgba(11,16,26,.90);border:1px solid rgba(255,255,255,.16);backdrop-filter:blur(12px);opacity:0;}'
        + '.d13-tag b{display:block;font:700 10px/1 ui-monospace,monospace;color:var(--wr-accent);margin-bottom:5px;letter-spacing:.12em;}'
        + '.d13-tag span{font:500 13px/1.4 -apple-system,"PingFang SC",sans-serif;color:#f8fafc;}'
        + '</style>'
        + '<div class="wr-bg" style="background:' + pal.stageBg + '">'
        + '<div class="wr-dots"></div>'
        + '<div class="wr-ambient" style="left:170px;top:90px;width:620px;height:360px;background:' + pal.accent + ';opacity:.17"></div>'
        + '</div>'
        + '<div class="d13-topbar">'
        + '  <strong>' + faviconHtml(page, 14) + '<span>' + esc(c.title) + '</span></strong>'
        + '  <span class="d13-phase">01 · 组件磁吸拼装</span>'
        + '</div>'
        + '<div class="d13-scene">'
        + '  <div class="d13-win">'
        + '    <div class="d13-bar"><div class="wr-tl"><i></i><i></i><i></i></div><span>' + esc(c.urlText) + '</span></div>'
        + '    <div class="d13-vp">'
        + '      <div class="d13-ghosts">' + ghostsHtml + '</div>'
        + '      <div class="d13-layer">' + blocksHtml + '</div>'
        + '      <div class="d13-full"><div class="d13-scroll" style="position:relative"><img class="wr-img-cover" src="' + page.images.desktopFull + '" alt="">' + highlightPinHtml(page, vpW) + '</div></div>'
        + '    </div>'
        + '    ' + opticalSweepHtml('d13-opt')
        + '  </div>'
        + '</div>'
        + '<div class="d13-tag"><b>DETAIL CLOSE-UP</b><span></span></div>'
        + '<div class="wr-vignette"></div>';
    },
    setup: function (r) {
      r._phase = r.querySelector('.d13-phase');
      r._win = r.querySelector('.d13-win');
      r._ghosts = r.querySelector('.d13-ghosts');
      r._blks = [].slice.call(r.querySelectorAll('.d13-blk'));
      r._full = r.querySelector('.d13-full');
      r._scroll = r.querySelector('.d13-scroll');
      r._tag = r.querySelector('.d13-tag');
      r._tagSpan = r.querySelector('.d13-tag span');
      r._opt = queryOpticalSweep(r, '.d13-opt');
    },
    tick: function (r, t, ctx) {
      var page = ctx.page;
      var c = extractStoryCopy(page);

      // 1. 定位参考框先亮，拼完后退隐
      r._ghosts.style.opacity = (seg(t, 0.05, 0.40, E.outCubic) * (1 - seg(t, 3.15, 3.55, E.outCubic))).toFixed(3);

      // 2. 真实组件积木按语义顺序逐块磁吸落位 (0.28 - 3.30)
      var n = Math.max(1, r._blks.length);
      for (var i = 0; i < r._blks.length; i++) {
        var el = r._blks[i];
        var role = el.getAttribute('data-role') || 'row';
        var st = 0.25 + (i / n) * 2.25;
        var p = seg(t, st, st + 0.56, E.outBack);
        var sx = role === 'sidebar' ? 90 : (role === 'header' || role === 'nav' ? 0 : -55);
        var sy = role === 'header' || role === 'nav' ? -44 : (role === 'card' ? 60 : 22);
        el.style.opacity = clamp(p * 1.55).toFixed(3);
        el.style.transform = p >= 0.999 ? 'none'
          : ('translate(' + lerp(sx, 0, p).toFixed(1) + 'px,' + lerp(sy, 0, p).toFixed(1) + 'px) scale(' + lerp(0.92, 1.0, p).toFixed(4) + ')');
        // 吸附落定瞬间亮起一道强调色磁吸高光边，随即消失
        var snapGlow = Math.max(0, 1 - Math.abs(t - (st + 0.44)) / 0.22);
        el.style.boxShadow = snapGlow > 0.03
          ? ('inset 0 0 0 1.5px rgba(88,166,255,' + (0.85 * snapGlow).toFixed(2) + '), 0 0 16px rgba(88,166,255,' + (0.35 * snapGlow).toFixed(2) + ')')
          : 'none';
      }

      // 3. 完整页面锁帧 → 总览扫光 → 下滑 → 双点摇镜特写
      r._full.style.opacity = seg(t, 3.25, 3.58, E.linear).toFixed(3);
      updateOpticalSweep(r._opt, seg(t, 3.58, 4.65, E.inOutCubic), { intensity: 1.05, widthPx: 820, skewDeg: -22, darkPage: page.isDark });

      var targetScroll = calcMidScroll(page, 820, 472, 20);
      r._scroll.style.transform = 'translateY(' + (-targetScroll * seg(t, 4.75, 6.60, E.inOutCubic)).toFixed(2) + 'px)';
      var anc13 = getHighlightViewportAnchor(page, 820, 472, targetScroll);
      var fx1 = anc13.isCustom ? clamp(anc13.cxPct / 100, 0.18, 0.82) : 0.28;
      var fy1 = anc13.isCustom ? clamp((38 + anc13.cyPct * 4.72) / 510, 0.20, 0.82) : 0.34;
      var fx2 = anc13.isCustom ? clamp(fx1 + (fx1 < 0.5 ? 0.14 : -0.14), 0.22, 0.78) : 0.42;
      var fy2 = anc13.isCustom ? clamp(fy1 + 0.12, 0.24, 0.80) : 0.72;

      var KEYS = [
        { t: 0.00, fx: 0.50, fy: 0.50, z: 1.00, ry: 0, rx: 0 },
        { t: 6.65, fx: 0.50, fy: 0.50, z: 1.00, ry: 0, rx: 0 },
        { t: 7.35, fx: fx1, fy: fy1, z: 1.42, ry: -11, rx: 4 },
        { t: 8.15, fx: fx1, fy: fy1, z: 1.42, ry: -11, rx: 4 },
        { t: 8.70, fx: fx2, fy: fy2, z: 1.36, ry: 9, rx: -4 },
        { t: 9.18, fx: fx2, fy: fy2, z: 1.36, ry: 9, rx: -4 },
        { t: 9.60, fx: 0.50, fy: 0.50, z: 1.00, ry: 0, rx: 0 },
      ];
      var cam = poseAt(KEYS, t, ['fx', 'fy', 'z', 'ry', 'rx']);
      var ox = cam.fx * 820, oy = cam.fy * 510;
      r._win.style.transformOrigin = ox.toFixed(1) + 'px ' + oy.toFixed(1) + 'px';
      r._win.style.transform =
        'translate3d(' + (W / 2 - 70 - ox).toFixed(1) + 'px,' + (H / 2 - 44 - oy).toFixed(1) + 'px,0)'
        + ' rotateY(' + cam.ry.toFixed(2) + 'deg) rotateX(' + cam.rx.toFixed(2) + 'deg) scale(' + cam.z.toFixed(4) + ')';

      var tagA = seg(t, 7.10, 7.45, E.outCubic) * (1 - seg(t, 9.15, 9.50, E.outCubic));
      r._tag.style.opacity = tagA.toFixed(3);
      var hlPin13 = r.querySelector('.wr-hl-pin');
      if (hlPin13) hlPin13.style.opacity = tagA.toFixed(3);
      var hl13Title = (anc13.isCustom && anc13.hl.title.trim()) ? anc13.hl.title.trim() : c.readmeTitle;
      var hl13Note = (anc13.isCustom && anc13.hl.note.trim()) ? anc13.hl.note.trim() : '正文与核心视觉';
      r._tagSpan.textContent = t < 8.35 ? ('高光特写 01 · ' + hl13Title) : ('高光特写 02 · ' + hl13Note);
      r._phase.textContent = t < 3.45 ? '01 · 组件磁吸拼装'
        : (t < 4.75 ? '02 · 全幅总览'
          : (t < 6.65 ? '03 · 下滑展示' : '04 · 双点细节特写'));
    }
  };

  /* ==========================================================================
     动效 14 · 图层逐亮 · 破壁建构 (decon-layer-compose) [拆解拼装]
     结构：4 层设计图层依次浮现（底框 → 卡片骨架 → 波浪文字逐行浮入 → 完整色彩点亮）→ 总览 → 下滑 → 多端细节浮卡
     ======================================================================== */
  var effect14 = {
    id: 'decon-layer-compose',
    index: '14',
    group: 'story',
    name: '图层逐亮 · 破壁建构',
    en: '4-Layer UI Build → Scroll → Multi-Device Detail',
    tag: '图层建构',
    dur: 9.4,
    rest: 2.1,
    refs: ['Figma 图层点亮', '波浪文字入场', '多端细节浮卡'],
    summary: '模拟设计师逐层搭建界面：先落浏览器底框，再显露无字卡片容器骨架，接着所有真实文字行如波浪般自上而下错峰柔焦填入，最后点亮图标与完整细节总览，下滑后切出 README + 手机多端细节同框。',
    beats: [
      { t: 0.75, label: 'L1-L2 骨架层' },
      { t: 2.05, label: 'L3 文字波浪填入' },
      { t: 3.65, label: 'L4 点亮总览' },
      { t: 5.55, label: '下滑浏览全文' },
      { t: 7.95, label: '多端细节同框' }
    ],
    html: function (page, pal) {
      var c = extractStoryCopy(page);
      var lay = getDeconLayout(page);
      var vpW = 820, vpH = 472, imgH = vpW * 0.625;
      var skelImg = (page.images && page.images.desktopSkeleton) || page.images.desktopHero;
      var lines = lay.textLines.slice(0, 30);
      var linesHtml = lines.map(function (ln, i) {
        return cropHtml(page.images.desktopHero, ln, vpW, 'd14-ln', 'data-li="' + i + '"');
      }).join('');

      return ''
        + '<style>'
        + '.d14-hud{position:absolute;left:70px;top:12px;z-index:20;display:flex;gap:6px;}'
        + '.d14-chip{padding:4px 10px;border-radius:7px;font:700 10px/1 ui-monospace,monospace;'
        + 'background:var(--wr-pill-bg);border:1px solid var(--wr-pill-bd);color:var(--wr-chrome-muted);}'
        + '.d14-chip.on{background:var(--wr-accent);border-color:var(--wr-accent);color:#fff;}'
        + '.d14-win{position:absolute;left:70px;top:44px;width:' + vpW + 'px;height:' + (vpH + 38) + 'px;border-radius:15px;overflow:hidden;'
        + 'background:var(--wr-page-bg);border:1px solid var(--wr-chrome-bd);box-shadow:var(--wr-shadow);transform-origin:0 50%;}'
        + '.d14-bar{height:38px;padding:0 14px;display:flex;align-items:center;gap:10px;background:var(--wr-chrome-bg);border-bottom:1px solid var(--wr-chrome-bd);}'
        + '.d14-bar span{font:500 11.5px/1 ui-monospace,monospace;color:var(--wr-chrome-tx);}'
        + '.d14-vp{position:relative;width:' + vpW + 'px;height:' + vpH + 'px;overflow:hidden;background:var(--wr-page-bg);}'
        + '.d14-skel{position:absolute;left:0;top:0;width:' + vpW + 'px;height:' + imgH + 'px;clip-path:inset(0 0 100% 0);}'
        + '.d14-ln{opacity:0;z-index:4;}'
        + '.d14-full{position:absolute;inset:0;opacity:0;z-index:8;background:var(--wr-page-bg);overflow:hidden;}'
        + '.d14-scroll{width:' + vpW + 'px;}'
        /* 右侧 README + 手机细节浮卡 */
        + '.d14-side{position:absolute;right:34px;top:44px;width:286px;display:flex;flex-direction:column;gap:14px;z-index:16;pointer-events:none;}'
        + '.d14-card{border-radius:14px;overflow:hidden;background:var(--wr-page-bg);border:1px solid var(--wr-chrome-bd);box-shadow:0 24px 56px rgba(0,0,0,.48);opacity:0;}'
        + '.d14-chd{height:28px;padding:0 11px;display:flex;align-items:center;justify-content:space-between;background:var(--wr-chrome-bg);border-bottom:1px solid var(--wr-chrome-bd);font:700 10px/1 ui-monospace,monospace;color:var(--wr-accent);}'
        + '.d14-cbody{height:162px;overflow:hidden;}'
        + '.d14-mobcard{display:flex;gap:12px;align-items:center;padding:12px;border-radius:14px;background:rgba(15,21,34,.92);border:1px solid rgba(255,255,255,.15);backdrop-filter:blur(12px);box-shadow:0 24px 56px rgba(0,0,0,.48);opacity:0;}'
        + '.d14-mini-phone{width:104px;height:212px;border-radius:18px;padding:4px;background:linear-gradient(150deg,#2e384b,#111622);border:1px solid rgba(255,255,255,.20);flex:0 0 auto;overflow:hidden;}'
        + '.d14-mini-scr{width:100%;height:100%;border-radius:14px;overflow:hidden;background:var(--wr-page-bg);}'
        + '.d14-mobtxt b{display:block;font:700 10px/1 ui-monospace,monospace;color:var(--wr-accent);letter-spacing:.1em;margin-bottom:8px;}'
        + '.d14-mobtxt strong{display:block;font:700 14px/1.3 -apple-system,"PingFang SC",sans-serif;color:#f8fafc;margin-bottom:6px;}'
        + '.d14-mobtxt p{margin:0;font:400 11.5px/1.55 -apple-system,"PingFang SC",sans-serif;color:rgba(203,213,225,.78);}'
        + '</style>'
        + '<div class="wr-bg" style="background:' + pal.stageBg + '">'
        + '<div class="wr-dots"></div>'
        + '<div class="wr-ambient" style="left:160px;top:90px;width:640px;height:380px;background:' + pal.accent + ';opacity:.16"></div>'
        + '</div>'
        + '<div class="d14-hud">'
        + '  <span class="d14-chip" data-h="0">L1 FRAME</span>'
        + '  <span class="d14-chip" data-h="1">L2 SKELETON</span>'
        + '  <span class="d14-chip" data-h="2">L3 TYPOGRAPHY</span>'
        + '  <span class="d14-chip" data-h="3">L4 FULL LIVE</span>'
        + '</div>'
        + '<div class="d14-win">'
        + '  <div class="d14-bar"><div class="wr-tl"><i></i><i></i><i></i></div>' + faviconHtml(page, 13) + '<span>' + esc(c.urlText) + '</span></div>'
        + '  <div class="d14-vp">'
        + '    <div class="d14-skel"><img class="wr-img-cover" src="' + skelImg + '" alt=""></div>'
        + '    <div class="d14-lines">' + linesHtml + '</div>'
        + '    <div class="d14-full"><div class="d14-scroll"><img class="wr-img-cover" src="' + page.images.desktopFull + '" alt=""></div></div>'
        + '  </div>'
        + '  ' + opticalSweepHtml('d14-opt')
        + '</div>'
        + '<div class="d14-side">'
        + '  <div class="d14-card"><div class="d14-chd"><span>' + esc((getHighlight(page).isCustom && getHighlight(page).title.trim()) ? ('HIGHLIGHT · ' + getHighlight(page).title.trim()) : 'DETAIL · README') + '</span><span>2× PNG</span></div><div class="d14-cbody">' + highlightCropHtml(page, 286, 162) + '</div></div>'
        + '  <div class="d14-mobcard">'
        + '    <div class="d14-mini-phone"><div class="d14-mini-scr"><img class="wr-img-cover" src="' + page.images.mobileHero + '" alt=""></div></div>'
        + '    <div class="d14-mobtxt"><b>MOBILE 390PX</b><strong>' + esc(c.title) + '</strong><p>从底层骨架到文字拼合，再到桌面/文档/移动端多维细节。</p></div>'
        + '  </div>'
        + '</div>'
        + '<div class="wr-vignette"></div>';
    },
    setup: function (r) {
      r._hud = r.querySelector('.d14-hud');
      r._chips = [].slice.call(r.querySelectorAll('.d14-chip'));
      r._win = r.querySelector('.d14-win');
      r._skel = r.querySelector('.d14-skel');
      r._lns = [].slice.call(r.querySelectorAll('.d14-ln'));
      r._full = r.querySelector('.d14-full');
      r._scroll = r.querySelector('.d14-scroll');
      r._card = r.querySelector('.d14-card');
      r._mob = r.querySelector('.d14-mobcard');
      r._opt = queryOpticalSweep(r, '.d14-opt');
    },
    tick: function (r, t, ctx) {
      var page = ctx.page;
      var activeL = t < 0.55 ? 0 : (t < 1.35 ? 1 : (t < 3.10 ? 2 : 3));
      for (var h = 0; h < 4; h++) r._chips[h].classList.toggle('on', h <= activeL);
      r._hud.style.opacity = (1 - seg(t, 6.20, 6.65, E.outCubic)).toFixed(3);

      // L1: 外框浮入 (0.05 - 0.55)
      var pFrame = seg(t, 0.05, 0.55, E.outExpo);
      // L2: 无字骨架层自上而下展开 (0.48 - 1.35)
      var pSkel = seg(t, 0.48, 1.35, E.outQuart);
      r._skel.style.clipPath = 'inset(0 0 ' + ((1 - pSkel) * 100).toFixed(2) + '% 0)';

      // L3: 所有真实文字行自上而下波浪柔焦填入 (1.20 - 3.05)
      var n = Math.max(1, r._lns.length);
      for (var i = 0; i < r._lns.length; i++) {
        var st = 1.18 + (i / n) * 1.45;
        var p = seg(t, st, st + 0.42, E.outExpo);
        r._lns[i].style.opacity = p.toFixed(3);
        r._lns[i].style.transform = p >= 0.999 ? 'none' : ('translateY(' + lerp(16, 0, p).toFixed(1) + 'px)');
        r._lns[i].style.filter = p < 0.95 ? 'blur(' + lerp(4, 0, p).toFixed(1) + 'px)' : 'none';
      }

      // L4: 完整色彩与图标融合点亮 + 扫光总览 (3.00 - 4.55)
      r._full.style.opacity = seg(t, 3.00, 3.45, E.outCubic).toFixed(3);
      updateOpticalSweep(r._opt, seg(t, 3.30, 4.40, E.inOutCubic), { intensity: 1.0, widthPx: 820, skewDeg: -22, darkPage: page.isDark });

      // 下滑展示 (4.60 - 6.45)
      var targetScroll = calcMidScroll(page, 820, 472, 18);
      r._scroll.style.transform = 'translateY(' + (-targetScroll * seg(t, 4.60, 6.45, E.inOutCubic)).toFixed(2) + 'px)';

      // 桌面左移 + 右侧 README 与手机浮卡错峰飘入 (6.55 - 9.40)
      var pSplit = seg(t, 6.50, 7.45, E.inOutCubic);
      r._win.style.opacity = clamp(pFrame * 1.5).toFixed(3);
      r._win.style.transform = 'translate(' + lerp(0, -34, pSplit).toFixed(1) + 'px,' + lerp(36, 0, pFrame).toFixed(1) + 'px) scale(' + (lerp(0.92, 1.0, pFrame) * lerp(1.0, 0.72, pSplit)).toFixed(4) + ')';

      var pC1 = seg(t, 6.85, 7.65, E.outExpo);
      r._card.style.opacity = pC1.toFixed(3);
      r._card.style.transform = 'translateX(' + lerp(54, 0, pC1).toFixed(1) + 'px)';

      var pC2 = seg(t, 7.22, 8.05, E.outExpo);
      r._mob.style.opacity = pC2.toFixed(3);
      r._mob.style.transform = 'translateX(' + lerp(54, 0, pC2).toFixed(1) + 'px)';
    }
  };

  /* ==========================================================================
     动效 15 · 光束建构 · 聚光精读 (decon-scan-construct) [拆解拼装]
     结构：空浏览器壳 → 全息横向光束自上而下扫描打印骨架与逐行弹出文字 → 总览扫光 → 下滑 → 聚光精读
     ======================================================================== */
  var effect15 = {
    id: 'decon-scan-construct',
    index: '15',
    group: 'story',
    name: '光束建构 · 聚光精读',
    en: 'Hologram Scan Construct → Scroll → Spotlight',
    tag: '光束建构',
    dur: 9.6,
    rest: 1.85,
    refs: ['光束打印建构', '骨架先行+文字紧随', '影院聚光精读'],
    summary: '全息扫描光束自浏览器顶部匀速扫向底部：光束过处先打印出真实无字组件骨架，紧随其后每一行真实文字弹性弹出填入；全页成形后扫光总览、滑轨下滑，最后以聚光灯精读细节并飘入 3 条核心信息。',
    beats: [
      { t: 0.45, label: '空壳起势' },
      { t: 1.75, label: '光束打印骨架+文字' },
      { t: 3.95, label: '全幅总览扫光' },
      { t: 5.85, label: '滑轨下滑巡览' },
      { t: 8.15, label: '聚光精读细节' }
    ],
    html: function (page, pal) {
      var c = extractStoryCopy(page);
      var lay = getDeconLayout(page);
      var vpW = 820, vpH = 472, imgH = vpW * 0.625;
      var skelImg = (page.images && page.images.desktopSkeleton) || page.images.desktopHero;
      var lines = lay.textLines.slice(0, 32);
      var linesHtml = lines.map(function (ln, i) {
        return cropHtml(page.images.desktopHero, ln, vpW, 'd15-ln', 'data-li="' + i + '" data-y="' + ln.y + '"');
      }).join('');
      var hl15 = getHighlight(page);
      var points = [
        { k: '01 · SOURCE', v: c.urlText },
        { k: hl15.isCustom ? '02 · HIGHLIGHT' : '02 · SECTION', v: (hl15.isCustom && hl15.title.trim()) ? hl15.title.trim() : c.readmeTitle },
        { k: hl15.isCustom ? '03 · KEY NOTE' : '03 · SUMMARY', v: (hl15.isCustom && hl15.note.trim()) ? hl15.note.trim() : c.sub },
      ];

      return ''
        + '<style>'
        + '.d15-win{position:absolute;left:70px;top:38px;width:' + vpW + 'px;height:' + (vpH + 38) + 'px;border-radius:15px;overflow:hidden;'
        + 'background:var(--wr-page-bg);border:1px solid var(--wr-chrome-bd);box-shadow:var(--wr-shadow);}'
        + '.d15-bar{height:38px;padding:0 14px;display:flex;align-items:center;gap:10px;background:var(--wr-chrome-bg);border-bottom:1px solid var(--wr-chrome-bd);}'
        + '.d15-bar span{font:500 11.5px/1 ui-monospace,monospace;color:var(--wr-chrome-tx);}'
        + '.d15-vp{position:relative;width:' + vpW + 'px;height:' + vpH + 'px;overflow:hidden;background:var(--wr-page-bg);}'
        + '.d15-skel{position:absolute;left:0;top:0;width:' + vpW + 'px;height:' + imgH + 'px;clip-path:inset(0 0 100% 0);}'
        + '.d15-ln{opacity:0;z-index:4;}'
        /* 横向全息扫描打印光束 */
        + '.d15-beam{position:absolute;left:0;right:0;top:0;height:3px;z-index:10;opacity:0;pointer-events:none;'
        + 'background:linear-gradient(90deg,transparent,var(--wr-accent) 18%,#ffffff 50%,var(--wr-accent) 82%,transparent);'
        + 'box-shadow:0 0 18px 4px var(--wr-accent),0 -14px 28px rgba(88,166,255,.35);}'
        + '.d15-full{position:absolute;inset:0;opacity:0;z-index:8;background:var(--wr-page-bg);overflow:hidden;}'
        + '.d15-scroll{width:' + vpW + 'px;}'
        + '.d15-spot{position:absolute;inset:0;background:radial-gradient(ellipse 52% 54% at 32% 48%,transparent 34%,rgba(3,6,12,.72) 100%);opacity:0;pointer-events:none;z-index:11;}'
        + '.d15-list{position:absolute;right:38px;top:142px;width:274px;display:flex;flex-direction:column;gap:12px;z-index:19;pointer-events:none;}'
        + '.d15-li{padding:11px 14px;border-radius:11px;background:rgba(8,12,20,.92);border-left:3px solid var(--wr-accent);'
        + 'border-top:1px solid rgba(255,255,255,.12);border-right:1px solid rgba(255,255,255,.12);border-bottom:1px solid rgba(255,255,255,.12);backdrop-filter:blur(14px);opacity:0;}'
        + '.d15-li b{display:block;font:700 10px/1 ui-monospace,monospace;color:var(--wr-accent);letter-spacing:.12em;margin-bottom:5px;}'
        + '.d15-li span{display:block;font:500 12px/1.5 -apple-system,"PingFang SC",sans-serif;color:#f1f5f9;word-break:break-word;}'
        + '.d15-act{left:44px;bottom:16px;z-index:20;}'
        + '</style>'
        + '<div class="wr-bg" style="background:radial-gradient(ellipse 84% 72% at 50% 42%,#141d31 0%,#080c14 58%,#04060a 100%)">'
        + '<div class="wr-dots"></div>'
        + '<div class="wr-ambient" style="left:200px;top:90px;width:560px;height:360px;background:' + pal.accent + ';opacity:.18"></div>'
        + '</div>'
        + '<div class="d15-win">'
        + '  <div class="d15-bar"><div class="wr-tl"><i></i><i></i><i></i></div>' + faviconHtml(page, 13) + '<span>' + esc(c.urlText) + '</span></div>'
        + '  <div class="d15-vp">'
        + '    <div class="d15-skel"><img class="wr-img-cover" src="' + skelImg + '" alt=""></div>'
        + '    <div class="d15-lines">' + linesHtml + '</div>'
        + '    <div class="d15-beam"></div>'
        + '    <div class="d15-full"><div class="d15-scroll" style="position:relative"><img class="wr-img-cover" src="' + page.images.desktopFull + '" alt="">' + highlightPinHtml(page, vpW) + '</div></div>'
        + '    <div class="d15-spot"></div>'
        + '  </div>'
        + '  ' + opticalSweepHtml('d15-opt')
        + '</div>'
        + '<div class="d15-list">'
        + points.map(function (pt, idx) {
          return '<div class="d15-li" data-li="' + idx + '"><b>' + esc(pt.k) + '</b><span>' + esc(pt.v) + '</span></div>';
        }).join('')
        + '</div>'
        + '<div class="wr-badge d15-act"><span class="dot"></span><span class="d15-act-txt">01 · 光束建构页面</span></div>'
        + '<div class="wr-vignette"></div>';
    },
    setup: function (r) {
      r._win = r.querySelector('.d15-win');
      r._skel = r.querySelector('.d15-skel');
      r._lns = [].slice.call(r.querySelectorAll('.d15-ln'));
      r._beam = r.querySelector('.d15-beam');
      r._full = r.querySelector('.d15-full');
      r._scroll = r.querySelector('.d15-scroll');
      r._spot = r.querySelector('.d15-spot');
      r._lis = [].slice.call(r.querySelectorAll('.d15-li'));
      r._actTxt = r.querySelector('.d15-act-txt');
      r._opt = queryOpticalSweep(r, '.d15-opt');
    },
    tick: function (r, t, ctx) {
      var page = ctx.page;
      var vpH = 472;

      // 1. 全息横向光束自上而下扫描 (0.35 - 3.15)，骨架随光束显形，文字紧随光束后 0.16s 弹出！
      var pScan = seg(t, 0.35, 3.05, E.inOutCubic);
      var beamY = pScan * vpH;
      r._beam.style.transform = 'translateY(' + beamY.toFixed(1) + 'px)';
      r._beam.style.opacity = (t >= 0.32 && t <= 3.12 ? Math.sin(clamp(inv(t, 0.32, 3.12)) * Math.PI) * 1.15 : 0).toFixed(3);
      r._skel.style.clipPath = 'inset(0 0 ' + ((1 - pScan) * 100).toFixed(2) + '% 0)';

      for (var i = 0; i < r._lns.length; i++) {
        var el = r._lns[i];
        var ny = parseFloat(el.getAttribute('data-y')) || 0;
        // 对应扫描光束到达该行高度之后 0.14s，文字行弹性浮现
        var hitT = 0.45 + ny * 2.38;
        var p = seg(t, hitT, hitT + 0.42, E.outBack);
        el.style.opacity = clamp(p * 1.5).toFixed(3);
        el.style.transform = p >= 0.999 ? 'none' : ('translateY(' + lerp(14, 0, p).toFixed(1) + 'px) scale(' + lerp(0.95, 1.0, p).toFixed(4) + ')');
      }

      // 2. 扫描完无缝锁死高清全图 → 扫光总览 (3.25 - 4.70)
      r._full.style.opacity = seg(t, 3.18, 3.50, E.linear).toFixed(3);
      updateOpticalSweep(r._opt, seg(t, 3.55, 4.65, E.inOutCubic), { intensity: 1.05, widthPx: 820, skewDeg: -22, darkPage: page.isDark });

      // 3. 滑轨下滑展示自定义高光区 / README (4.75 - 6.75)
      var targetScroll = calcMidScroll(page, 820, vpH, 22);
      r._scroll.style.transform = 'translateY(' + (-targetScroll * seg(t, 4.75, 6.70, E.inOutCubic)).toFixed(2) + 'px)';
      var anc15 = getHighlightViewportAnchor(page, 820, vpH, targetScroll);

      // 4. 影院聚光细节特写（精准锁定自定义高光中心）+ 高光框 + 3 条要点依次飘入 (6.80 - 9.60)
      var pSpot = seg(t, 6.80, 7.75, E.inOutCubic);
      r._win.style.transformOrigin = anc15.isCustom ? (anc15.cxPct.toFixed(1) + '% ' + anc15.cyPct.toFixed(1) + '%') : '14% 45%';
      r._win.style.transform = 'translate(' + lerp(0, anc15.isCustom ? -16 : -22, pSpot).toFixed(1) + 'px,' + lerp(0, 10, pSpot).toFixed(1) + 'px) scale(' + (1.0 + 0.26 * pSpot).toFixed(4) + ')';
      if (anc15.isCustom) {
        r._spot.style.background = 'radial-gradient(ellipse ' + anc15.rxPct.toFixed(1) + '% ' + anc15.ryPct.toFixed(1)
          + '% at ' + anc15.cxPct.toFixed(1) + '% ' + anc15.cyPct.toFixed(1) + '%,transparent 34%,rgba(3,6,12,.74) 100%)';
      }
      r._spot.style.opacity = pSpot.toFixed(3);
      var hlPin15 = r.querySelector('.wr-hl-pin');
      if (hlPin15) hlPin15.style.opacity = pSpot.toFixed(3);

      for (var k = 0; k < r._lis.length; k++) {
        var lp = seg(t, 7.35 + k * 0.30, 7.92 + k * 0.30, E.outExpo);
        r._lis[k].style.opacity = lp.toFixed(3);
        r._lis[k].style.transform = 'translateX(' + lerp(40, 0, lp).toFixed(1) + 'px)';
      }

      r._actTxt.textContent = t < 3.35 ? '01 · 光束打印骨架与文字'
        : (t < 4.75 ? '02 · 全幅总览'
          : (t < 6.80 ? '03 · 下滑展示' : '04 · 聚光精读细节'));
    }
  };

  /* ==========================================================================
     动效 16 · 折纸书页 · 立体展卷 (creative-origami-unfold) [创意展示]
     三折立体铰链展开 → 真实折痕光影消散 → 2×高清锁帧扫光 → 精准下滑至高光区
     ======================================================================== */
  var effect16 = {
    id: 'creative-origami-unfold',
    index: '16',
    group: 'creative',
    name: '折纸书页 · 立体展卷',
    en: '3D Tri-Fold Origami Brochure Unfold',
    tag: '折纸展卷',
    dur: 7.2,
    rest: 1.45,
    refs: ['Tri-Fold 3D Hinge', '折痕光影', '高光巡航'],
    summary: '将真实网页化作三折立体精装画册：中脊先行立起，左右双翼沿真实 3D 铰链顺滑展平并伴随动态折痕阴影自然消退；合缝瞬间掠过棚拍玻璃扫光，并精准下滑至自定义高光区。',
    beats: [
      { t: 0.30, label: '中脊立起' },
      { t: 1.45, label: '双翼折纸展开' },
      { t: 2.75, label: '无缝展平锁帧' },
      { t: 3.65, label: '光学玻璃扫光' },
      { t: 5.70, label: '高光区精确定位' }
    ],
    html: function (page, pal) {
      var urlText = formatDisplayUrl(page);
      var W0 = 840, H0 = 510, BAR = 38, VPH = H0 - BAR, PW = W0 / 3;
      return ''
        + '<style>'
        + '.c16-scene{position:absolute;inset:0;perspective:1480px;perspective-origin:50% 48%;}'
        + '.c16-rig{position:absolute;left:60px;top:36px;width:' + W0 + 'px;height:' + H0 + 'px;transform-style:preserve-3d;}'
        + '.c16-wing{position:absolute;top:0;width:' + PW + 'px;height:' + H0 + 'px;overflow:hidden;backface-visibility:hidden;'
        + 'background:var(--wr-page-bg);border-top:1px solid var(--wr-chrome-bd);border-bottom:1px solid var(--wr-chrome-bd);box-sizing:border-box;}'
        + '.c16-mid{left:' + PW + 'px;z-index:3;box-shadow:0 26px 64px rgba(0,0,0,.46);}'
        + '.c16-left{left:0;transform-origin:100% 50%;border-left:1px solid var(--wr-chrome-bd);border-radius:15px 0 0 15px;z-index:2;}'
        + '.c16-right{left:' + (PW * 2) + 'px;transform-origin:0% 50%;border-right:1px solid var(--wr-chrome-bd);border-radius:0 15px 15px 0;z-index:2;}'
        + '.c16-bar{height:' + BAR + 'px;background:var(--wr-chrome-bg);border-bottom:1px solid var(--wr-chrome-bd);display:flex;align-items:center;padding:0 14px;gap:10px;width:' + W0 + 'px;box-sizing:border-box;}'
        + '.c16-bar span{font:500 11.5px/1 ui-monospace,monospace;color:var(--wr-chrome-tx);}'
        + '.c16-crop{position:relative;width:' + W0 + 'px;height:' + H0 + 'px;}'
        + '.c16-vp-img{width:' + W0 + 'px;height:' + VPH + 'px;overflow:hidden;}'
        + '.c16-shade{position:absolute;inset:0;pointer-events:none;z-index:5;}'
        + '.c16-left .c16-shade{background:linear-gradient(90deg,rgba(0,0,0,.06),rgba(0,0,0,.58));}'
        + '.c16-right .c16-shade{background:linear-gradient(270deg,rgba(0,0,0,.06),rgba(0,0,0,.58));}'
        + '.c16-solid{position:absolute;inset:0;border-radius:15px;overflow:hidden;opacity:0;z-index:6;'
        + 'background:var(--wr-page-bg);border:1px solid var(--wr-chrome-bd);box-shadow:var(--wr-shadow);}'
        + '.c16-svp{position:relative;width:' + W0 + 'px;height:' + VPH + 'px;overflow:hidden;}'
        + '.c16-scroll{width:' + W0 + 'px;position:relative;}'
        + '</style>'
        + '<div class="wr-bg" style="background:' + pal.stageBg + '">'
        + '<div class="wr-dots"></div>'
        + '<div class="wr-ambient" style="left:160px;top:90px;width:640px;height:380px;background:' + pal.accent + ';opacity:.18"></div>'
        + '</div>'
        + '<div class="c16-scene">'
        + '  <div class="c16-rig">'
        + '    <div class="c16-wing c16-left"><div class="c16-crop" style="transform:translateX(0px)">'
        + '      <div class="c16-bar"><div class="wr-tl"><i></i><i></i><i></i></div>' + faviconHtml(page, 13) + '<span>' + esc(urlText) + '</span></div>'
        + '      <div class="c16-vp-img"><img class="wr-img-cover" src="' + page.images.desktopHero + '" alt=""></div>'
        + '    </div><div class="c16-shade"></div></div>'
        + '    <div class="c16-wing c16-mid"><div class="c16-crop" style="transform:translateX(' + (-PW) + 'px)">'
        + '      <div class="c16-bar"><div class="wr-tl"><i></i><i></i><i></i></div>' + faviconHtml(page, 13) + '<span>' + esc(urlText) + '</span></div>'
        + '      <div class="c16-vp-img"><img class="wr-img-cover" src="' + page.images.desktopHero + '" alt=""></div>'
        + '    </div></div>'
        + '    <div class="c16-wing c16-right"><div class="c16-crop" style="transform:translateX(' + (-PW * 2) + 'px)">'
        + '      <div class="c16-bar"><div class="wr-tl"><i></i><i></i><i></i></div>' + faviconHtml(page, 13) + '<span>' + esc(urlText) + '</span></div>'
        + '      <div class="c16-vp-img"><img class="wr-img-cover" src="' + page.images.desktopHero + '" alt=""></div>'
        + '    </div><div class="c16-shade"></div></div>'
        + '    <div class="c16-solid">'
        + '      <div class="c16-bar"><div class="wr-tl"><i></i><i></i><i></i></div>' + faviconHtml(page, 13) + '<span>' + esc(urlText) + '</span></div>'
        + '      <div class="c16-svp"><div class="c16-scroll"><img class="wr-img-cover" src="' + page.images.desktopFull + '" alt="">' + highlightPinHtml(page, W0) + '</div></div>'
        + '      ' + opticalSweepHtml('c16-opt')
        + '    </div>'
        + '  </div>'
        + '</div>'
        + '<div class="wr-badge c16-badge" style="left:60px;bottom:14px"><span class="dot"></span><span>ORIGAMI TRI-FOLD · ' + esc(page.displayTitle) + '</span></div>'
        + '<div class="wr-vignette"></div>';
    },
    setup: function (r) {
      r._rig = r.querySelector('.c16-rig');
      r._left = r.querySelector('.c16-left');
      r._right = r.querySelector('.c16-right');
      r._lShade = r.querySelector('.c16-left .c16-shade');
      r._rShade = r.querySelector('.c16-right .c16-shade');
      r._solid = r.querySelector('.c16-solid');
      r._scroll = r.querySelector('.c16-scroll');
      r._opt = queryOpticalSweep(r, '.c16-opt');
      r._badge = r.querySelector('.c16-badge');
    },
    tick: function (r, t, ctx) {
      var page = ctx.page;
      var pIn = seg(t, 0.04, 0.72, E.outExpo);
      var pLeft = seg(t, 0.62, 2.15, E.outExpo);
      var pRight = seg(t, 0.85, 2.45, E.outExpo);
      var pFlat = seg(t, 1.85, 2.95, E.inOutCubic);

      var rigRx = lerp(28, 0, pFlat);
      var rigRy = lerp(-18, 0, pFlat);
      var rigSc = lerp(0.76, 1.0, pIn * 0.55 + pFlat * 0.45);
      var rigTy = lerp(42, 0, pIn);
      r._rig.style.opacity = clamp(pIn * 1.5).toFixed(3);
      r._rig.style.transform = 'translateY(' + rigTy.toFixed(1) + 'px) scale(' + rigSc.toFixed(4)
        + ') rotateX(' + rigRx.toFixed(2) + 'deg) rotateY(' + rigRy.toFixed(2) + 'deg)';

      r._left.style.transform = 'rotateY(' + lerp(118, 0, pLeft).toFixed(2) + 'deg)';
      r._right.style.transform = 'rotateY(' + lerp(-118, 0, pRight).toFixed(2) + 'deg)';
      r._lShade.style.opacity = (1 - pLeft).toFixed(3);
      r._rShade.style.opacity = (1 - pRight).toFixed(3);

      var solidA = seg(t, 2.48, 2.82, E.linear);
      r._solid.style.opacity = solidA.toFixed(3);
      updateOpticalSweep(r._opt, seg(t, 3.05, 4.25, E.inOutCubic), { intensity: 1.08, widthPx: 840, skewDeg: -22, darkPage: page.isDark });

      var targetScroll = calcHighlightScroll(page, 840, 472, 24);
      r._scroll.style.transform = 'translateY(' + (-targetScroll * seg(t, 4.25, 6.05, E.inOutCubic)).toFixed(2) + 'px)';
      var hlPin = r.querySelector('.wr-hl-pin');
      if (hlPin) hlPin.style.opacity = seg(t, 5.55, 6.20, E.outCubic).toFixed(3);

      var pBadge = seg(t, 2.60, 3.15, E.outCubic);
      r._badge.style.opacity = pBadge.toFixed(3);
      r._badge.style.transform = 'translateY(' + lerp(14, 0, pBadge).toFixed(1) + 'px)';
    }
  };

  /* ==========================================================================
     动效 17 · 空间视窗 · 视差陈列 (creative-portal-prism) [创意展示]
     VisionOS 风格空间光窗由胶囊破壁张开 + 左右移动端与高光细节双翼 3D 视差伴飞
     ======================================================================== */
  var effect17 = {
    id: 'creative-portal-prism',
    index: '17',
    group: 'creative',
    name: '空间视窗 · 视差陈列',
    en: 'Spatial Portal Expansion & Parallax Wings',
    tag: '空间视窗',
    dur: 7.4,
    rest: 2.35,
    refs: ['Spatial Portal', '双翼视差', '高光同步'],
    summary: '空间计算风格光窗开场：一枚晶莹液态光窗由中心胶囊平滑破壁张开为高清主屏，左右两侧同步浮现 3D 视差移动竖屏与自定义高光细节浮翼，随后双翼收敛主屏扫光并滑至高光区。',
    beats: [
      { t: 0.35, label: '光窗胶囊起势' },
      { t: 1.45, label: '视窗破壁展开' },
      { t: 2.35, label: '双翼视差陈列' },
      { t: 4.15, label: '全屏扫光收翼' },
      { t: 6.05, label: '高光区定格' }
    ],
    html: function (page, pal) {
      var urlText = formatDisplayUrl(page);
      var hl = getHighlight(page);
      var hlTitle = (hl.isCustom && hl.title.trim()) ? hl.title.trim() : 'HIGHLIGHT DETAIL';
      return ''
        + '<style>'
        + '.c17-scene{position:absolute;inset:0;perspective:1400px;perspective-origin:50% 50%;}'
        + '.c17-portal{position:absolute;left:70px;top:36px;width:820px;height:510px;border-radius:16px;overflow:hidden;'
        + 'background:var(--wr-page-bg);border:1px solid var(--wr-chrome-bd);box-shadow:var(--wr-shadow);z-index:4;}'
        + '.c17-bar{height:38px;padding:0 14px;display:flex;align-items:center;gap:10px;background:var(--wr-chrome-bg);border-bottom:1px solid var(--wr-chrome-bd);}'
        + '.c17-bar span{font:500 11.5px/1 ui-monospace,monospace;color:var(--wr-chrome-tx);}'
        + '.c17-vp{position:relative;width:820px;height:472px;overflow:hidden;}'
        + '.c17-scroll{width:820px;position:relative;}'
        + '.c17-ring{position:absolute;left:50%;top:50%;width:220px;height:220px;margin:-110px 0 0 -110px;border-radius:50%;'
        + 'border:1.5px solid var(--wr-accent);box-shadow:0 0 44px var(--wr-accent);pointer-events:none;z-index:2;opacity:0;}'
        /* 左右 3D 视差伴飞翼 */
        + '.c17-wing-l{position:absolute;left:26px;top:114px;width:162px;height:336px;border-radius:26px;padding:6px;box-sizing:border-box;z-index:9;'
        + 'background:linear-gradient(155deg,rgba(255,255,255,.28),rgba(20,28,42,.88));border:1px solid rgba(255,255,255,.32);'
        + 'box-shadow:0 26px 56px rgba(0,0,0,.52);backdrop-filter:blur(12px);opacity:0;}'
        + '.c17-wing-l-scr{width:100%;height:100%;border-radius:20px;overflow:hidden;background:var(--wr-page-bg);}'
        + '.c17-wing-r{position:absolute;right:24px;top:148px;width:276px;border-radius:16px;overflow:hidden;z-index:9;'
        + 'background:var(--wr-page-bg);border:1.5px solid var(--wr-accent);box-shadow:0 26px 60px rgba(0,0,0,.52);opacity:0;}'
        + '.c17-wr-hd{height:28px;padding:0 11px;display:flex;align-items:center;justify-content:space-between;'
        + 'background:var(--wr-chrome-bg);border-bottom:1px solid var(--wr-chrome-bd);font:700 10px/1 -apple-system,ui-monospace,sans-serif;color:var(--wr-accent);}'
        + '.c17-wr-body{width:276px;height:164px;overflow:hidden;}'
        + '</style>'
        + '<div class="wr-bg" style="background:' + pal.stageBg + '">'
        + '<div class="wr-dots"></div>'
        + '<div class="wr-ambient" style="left:160px;top:70px;width:640px;height:420px;background:' + pal.accent + ';opacity:.20"></div>'
        + '</div>'
        + '<div class="c17-scene">'
        + '  <div class="c17-ring"></div>'
        + '  <div class="c17-portal">'
        + '    <div class="c17-bar"><div class="wr-tl"><i></i><i></i><i></i></div>' + faviconHtml(page, 13) + '<span>' + esc(urlText) + '</span></div>'
        + '    <div class="c17-vp"><div class="c17-scroll"><img class="wr-img-cover" src="' + page.images.desktopFull + '" alt="">' + highlightPinHtml(page, 820) + '</div></div>'
        + '    ' + opticalSweepHtml('c17-opt')
        + '  </div>'
        + '  <div class="c17-wing-l"><div class="c17-wing-l-scr"><img class="wr-img-cover" src="' + page.images.mobileHero + '" alt=""></div></div>'
        + '  <div class="c17-wing-r"><div class="c17-wr-hd"><span>' + esc(hlTitle) + '</span><span>2× PNG</span></div><div class="c17-wr-body">' + highlightCropHtml(page, 276, 164) + '</div></div>'
        + '</div>'
        + '<div class="wr-badge c17-badge" style="left:70px;bottom:14px"><span class="dot"></span><span>SPATIAL PORTAL · ' + esc(page.displayTitle) + '</span></div>'
        + '<div class="wr-vignette"></div>';
    },
    setup: function (r) {
      r._ring = r.querySelector('.c17-ring');
      r._portal = r.querySelector('.c17-portal');
      r._scroll = r.querySelector('.c17-scroll');
      r._wl = r.querySelector('.c17-wing-l');
      r._wr = r.querySelector('.c17-wing-r');
      r._opt = queryOpticalSweep(r, '.c17-opt');
      r._badge = r.querySelector('.c17-badge');
    },
    tick: function (r, t, ctx) {
      var page = ctx.page;
      var pOpen = seg(t, 0.15, 1.75, E.outExpo);
      var pWingIn = seg(t, 1.35, 2.35, E.outBack);
      var pWingOut = seg(t, 3.70, 4.60, E.inOutCubic);
      var wingVis = clamp(pWingIn) * (1 - pWingOut);

      // 中心空间脉冲光环
      var ringP = seg(t, 0.05, 1.25, E.outQuart);
      r._ring.style.opacity = (Math.sin(ringP * Math.PI) * 0.72).toFixed(3);
      r._ring.style.transform = 'scale(' + lerp(0.55, 3.6, ringP).toFixed(3) + ')';

      // 主光窗从胶囊态顺滑破壁张开
      var insV = lerp(34, 0, pOpen);
      var insH = lerp(38, 0, pOpen);
      var rad = lerp(180, 16, pOpen);
      r._portal.style.clipPath = 'inset(' + insV.toFixed(2) + '% ' + insH.toFixed(2) + '% round ' + rad.toFixed(1) + 'px)';
      var pSc = lerp(0.86, 0.92, pOpen) + lerp(0, 0.08, pWingOut);
      r._portal.style.transform = 'scale(' + pSc.toFixed(4) + ')';

      // 左右双翼 3D 视差伴飞
      var sway = Math.sin(t * 2.1) * 5;
      r._wl.style.opacity = wingVis.toFixed(3);
      r._wl.style.transform = 'translate3d(' + (lerp(-90, 0, clamp(pWingIn)) - 95 * pWingOut).toFixed(1) + 'px,' + sway.toFixed(1) + 'px,0) rotateY(' + lerp(28, 16, clamp(pWingIn)).toFixed(1) + 'deg)';
      r._wr.style.opacity = wingVis.toFixed(3);
      r._wr.style.transform = 'translate3d(' + (lerp(90, 0, clamp(pWingIn)) + 100 * pWingOut).toFixed(1) + 'px,' + (-sway).toFixed(1) + 'px,0) rotateY(' + lerp(-28, -15, clamp(pWingIn)).toFixed(1) + 'deg)';

      updateOpticalSweep(r._opt, seg(t, 3.95, 5.05, E.inOutCubic), { intensity: 1.05, widthPx: 820, skewDeg: -22, darkPage: page.isDark });

      var targetScroll = calcHighlightScroll(page, 820, 472, 22);
      r._scroll.style.transform = 'translateY(' + (-targetScroll * seg(t, 4.75, 6.45, E.inOutCubic)).toFixed(2) + 'px)';
      var hlPin = r.querySelector('.wr-hl-pin');
      if (hlPin) hlPin.style.opacity = seg(t, 5.95, 6.55, E.outCubic).toFixed(3);

      r._badge.style.opacity = seg(t, 1.55, 2.10, E.outCubic).toFixed(3);
    }
  };

  /* ==========================================================================
     动效 18 · 暗房显影 · 快门定格 (creative-shutter-develop) [创意展示]
     电影宽银幕快门弹开 + 银盐黑白蓝图经斜向曝光光波显影为 2× 全彩 + 高光取景框锁焦
     ======================================================================== */
  var effect18 = {
    id: 'creative-shutter-develop',
    index: '18',
    group: 'creative',
    name: '暗房显影 · 快门定格',
    en: 'Cinema Shutter Flash & Darkroom Color Develop',
    tag: '快门显影',
    dur: 7.0,
    rest: 2.15,
    refs: ['Aperture Shutter', '黑白显影全彩', '取景框锁焦'],
    summary: '徕卡暗房级电影显影动效：上下宽幅遮幅快门利落弹开并闪现曝光白光，先呈现银盐黑白高反差线稿质感，随即一道斜向显影光波伴随光学扫光将页面洗印为 2× 鲜活全彩并滑向高光区。',
    beats: [
      { t: 0.35, label: '快门曝光弹开' },
      { t: 1.25, label: '银盐黑白定稿' },
      { t: 2.15, label: '斜向显影全彩' },
      { t: 4.55, label: '下滑定位高光' },
      { t: 6.10, label: '取景器锁焦' }
    ],
    html: function (page, pal) {
      var urlText = formatDisplayUrl(page);
      return ''
        + '<style>'
        + '.c18-win{position:absolute;left:70px;top:38px;width:820px;height:508px;border-radius:15px;overflow:hidden;'
        + 'background:var(--wr-page-bg);border:1px solid var(--wr-chrome-bd);box-shadow:var(--wr-shadow);}'
        + '.c18-bar{height:38px;padding:0 14px;display:flex;align-items:center;justify-content:space-between;background:var(--wr-chrome-bg);border-bottom:1px solid var(--wr-chrome-bd);}'
        + '.c18-bar-l{display:flex;align-items:center;gap:10px;font:500 11.5px/1 ui-monospace,monospace;color:var(--wr-chrome-tx);}'
        + '.c18-iso{font:700 10px/1 ui-monospace,monospace;color:var(--wr-accent);padding:3px 7px;border-radius:5px;background:rgba(88,166,255,.14);}'
        + '.c18-vp{position:relative;width:820px;height:470px;overflow:hidden;}'
        + '.c18-bw{position:absolute;inset:0;filter:grayscale(1) contrast(1.22) brightness(.92);overflow:hidden;}'
        + '.c18-color{position:absolute;inset:0;overflow:hidden;clip-path:polygon(0 0,0 0,0 100%,0 100%);}'
        + '.c18-scroll-bw,.c18-scroll-col{width:820px;position:relative;}'
        + '.c18-edge{position:absolute;top:-40px;bottom:-40px;width:4px;background:#fff;transform:skewX(-16deg);'
        + 'box-shadow:0 0 18px 4px var(--wr-accent), 0 0 36px 8px rgba(255,255,255,.45);z-index:10;opacity:0;pointer-events:none;}'
        + '.c18-shutter-t,.c18-shutter-b{position:absolute;left:0;right:0;height:52%;background:#06090f;z-index:16;pointer-events:none;}'
        + '.c18-shutter-t{top:0;border-bottom:1px solid rgba(255,255,255,.22);}'
        + '.c18-shutter-b{bottom:0;border-top:1px solid rgba(255,255,255,.22);}'
        + '.c18-flash{position:absolute;inset:0;background:#fff;z-index:18;opacity:0;pointer-events:none;}'
        + '.c18-corners{position:absolute;inset:22px;pointer-events:none;z-index:20;opacity:.65;}'
        + '.c18-corners i{position:absolute;width:18px;height:18px;border:2px solid rgba(255,255,255,.65);}'
        + '.c18-corners .k1{left:0;top:0;border-right:0;border-bottom:0;}'
        + '.c18-corners .k2{right:0;top:0;border-left:0;border-bottom:0;}'
        + '.c18-corners .k3{left:0;bottom:0;border-right:0;border-top:0;}'
        + '.c18-corners .k4{right:0;bottom:0;border-left:0;border-top:0;}'
        + '</style>'
        + '<div class="wr-bg" style="background:' + pal.stageBg + '">'
        + '<div class="wr-dots"></div>'
        + '<div class="wr-ambient" style="left:170px;top:90px;width:620px;height:360px;background:' + pal.accent + ';opacity:.16"></div>'
        + '</div>'
        + '<div class="c18-win">'
        + '  <div class="c18-bar"><div class="c18-bar-l"><div class="wr-tl"><i></i><i></i><i></i></div>' + faviconHtml(page, 13) + '<span>' + esc(urlText) + '</span></div><span class="c18-iso">ISO 100 · RAW</span></div>'
        + '  <div class="c18-vp">'
        + '    <div class="c18-bw"><div class="c18-scroll-bw"><img class="wr-img-cover" src="' + page.images.desktopFull + '" alt=""></div></div>'
        + '    <div class="c18-color"><div class="c18-scroll-col"><img class="wr-img-cover" src="' + page.images.desktopFull + '" alt="">' + highlightPinHtml(page, 820) + '</div></div>'
        + '    <div class="c18-edge"></div>'
        + '  </div>'
        + '  ' + opticalSweepHtml('c18-opt')
        + '  <div class="c18-shutter-t"></div><div class="c18-shutter-b"></div>'
        + '  <div class="c18-flash"></div>'
        + '</div>'
        + '<div class="c18-corners"><i class="k1"></i><i class="k2"></i><i class="k3"></i><i class="k4"></i></div>'
        + '<div class="wr-badge" style="left:70px;bottom:14px"><span class="dot"></span><span class="c18-st">DARKROOM DEVELOP · 1/250s</span></div>'
        + '<div class="wr-vignette"></div>';
    },
    setup: function (r) {
      r._win = r.querySelector('.c18-win');
      r._st = r.querySelector('.c18-shutter-t');
      r._sb = r.querySelector('.c18-shutter-b');
      r._flash = r.querySelector('.c18-flash');
      r._col = r.querySelector('.c18-color');
      r._edge = r.querySelector('.c18-edge');
      r._sbw = r.querySelector('.c18-scroll-bw');
      r._scol = r.querySelector('.c18-scroll-col');
      r._iso = r.querySelector('.c18-iso');
      r._stTxt = r.querySelector('.c18-st');
      r._opt = queryOpticalSweep(r, '.c18-opt');
    },
    tick: function (r, t, ctx) {
      var page = ctx.page;
      // 1. 快门瞬间弹开 + 曝光闪烁 (0.12 - 0.72)
      var pOpen = seg(t, 0.14, 0.72, E.outExpo);
      r._st.style.transform = 'translateY(' + (-102 * pOpen).toFixed(2) + '%)';
      r._sb.style.transform = 'translateY(' + (102 * pOpen).toFixed(2) + '%)';
      var pFl = seg(t, 0.14, 0.52, E.outCubic);
      r._flash.style.opacity = (t >= 0.14 && t <= 0.55 ? (1 - pFl) * 0.78 : 0).toFixed(3);

      // 2. 斜向显影波将银盐黑白洗印为 2× 全彩 (1.35 - 3.15)
      var pDev = seg(t, 1.35, 3.15, E.inOutCubic);
      var xTop = lerp(-18, 122, pDev);
      var xBot = xTop - 16;
      r._col.style.clipPath = 'polygon(0 0,' + clamp(xTop, 0, 100).toFixed(2) + '% 0,' + clamp(xBot, 0, 100).toFixed(2) + '% 100%,0 100%)';
      r._edge.style.left = (lerp(-140, 960, pDev)).toFixed(1) + 'px';
      r._edge.style.opacity = (t >= 1.35 && t <= 3.15 ? Math.sin(pDev * Math.PI) * 1.1 : 0).toFixed(3);
      updateOpticalSweep(r._opt, pDev, { intensity: 0.95, widthPx: 820, skewDeg: -16, darkPage: page.isDark });

      // 3. 精准滑向自定义高光区并轻微推焦 (3.85 - 5.75)
      var targetScroll = calcHighlightScroll(page, 820, 470, 20);
      var pScroll = seg(t, 3.85, 5.65, E.inOutCubic);
      var sy = (-targetScroll * pScroll).toFixed(2);
      r._sbw.style.transform = 'translateY(' + sy + 'px)';
      r._scol.style.transform = 'translateY(' + sy + 'px)';
      var pLock = seg(t, 5.20, 6.20, E.outCubic);
      r._win.style.transform = 'scale(' + lerp(1.03, 1.00, pOpen).toFixed(4) + ')';
      var hlPin = r.querySelector('.wr-hl-pin');
      if (hlPin) hlPin.style.opacity = pLock.toFixed(3);

      r._iso.textContent = pDev < 0.1 ? 'B&W · SILVER' : (pDev < 0.98 ? 'DEVELOPING…' : '2× COLOR LOCK');
      r._stTxt.textContent = t < 1.35 ? 'SHUTTER OPEN · B&W FILM' : (t < 3.40 ? 'COLOR DEVELOP WAVE' : 'HIGHLIGHT VIEWFINDER');
    }
  };

  /* ==========================================================================
     动效 19 · 极简陈列 · 桌面双端 (creative-macbook-studio) [创意展示]
     旗舰发布会铝制极简显示器 + 真实地面倒影 + 右侧伴生钛金属手机双端联动高光展示
     ======================================================================== */
  var effect19 = {
    id: 'creative-macbook-studio',
    index: '19',
    group: 'creative',
    name: '极简陈列 · 桌面双端',
    en: 'Flagship Studio Display & Floor Reflection',
    tag: '硬件陈列',
    dur: 7.6,
    rest: 3.15,
    refs: ['Studio Display', '真实地面倒影', '双端同台'],
    summary: '旗舰硬件发布会棚拍视觉：超窄边框极简显示器配真实渐隐地面镜面倒影优雅升起，屏内无缝扫光并精准滑至自定义高光展示区，右侧同步滑入 390px 手机实屏形成双端高阶陈列。',
    beats: [
      { t: 0.45, label: '硬件棚拍升起' },
      { t: 1.85, label: '正位镜面扫光' },
      { t: 3.15, label: '手机双端同台' },
      { t: 4.95, label: '屏内高光巡航' },
      { t: 6.45, label: '高光定格收尾' }
    ],
    html: function (page, pal) {
      return ''
        + '<style>'
        + '.c19-floor{position:absolute;left:0;right:0;bottom:0;height:132px;'
        + 'background:linear-gradient(180deg,rgba(255,255,255,.06),rgba(0,0,0,.38));border-top:1px solid rgba(255,255,255,.10);pointer-events:none;}'
        + '.c19-scene{position:absolute;inset:0;perspective:1400px;perspective-origin:50% 44%;}'
        + '.c19-desk-grp{position:absolute;left:90px;top:30px;width:680px;height:476px;transform-style:preserve-3d;}'
        + '.c19-mon{position:relative;width:680px;height:418px;border-radius:16px;padding:11px;box-sizing:border-box;'
        + 'background:linear-gradient(160deg,#252b36 0%,#12161e 65%,#1c212b 100%);border:1.5px solid rgba(255,255,255,.22);'
        + 'box-shadow:0 28px 66px rgba(0,0,0,.55), inset 0 1px 0 rgba(255,255,255,.28);}'
        + '.c19-scr{position:relative;width:100%;height:100%;border-radius:8px;overflow:hidden;background:var(--wr-page-bg);}'
        + '.c19-scroll{width:658px;position:relative;}'
        + '.c19-neck{width:118px;height:42px;margin:0 auto;background:linear-gradient(180deg,#525d6d,#94a3b8 55%,#475569);'
        + 'clip-path:polygon(14% 0,86% 0,100% 100%,0 100%);}'
        + '.c19-foot{width:196px;height:8px;margin:0 auto;border-radius:4px;'
        + 'background:linear-gradient(90deg,#64748b,#e2e8f0 50%,#64748b);box-shadow:0 8px 22px rgba(0,0,0,.6);}'
        + '.c19-refl{position:absolute;left:90px;top:492px;width:680px;height:94px;overflow:hidden;opacity:.26;pointer-events:none;'
        + '-webkit-mask-image:linear-gradient(180deg,rgba(0,0,0,.65) 0%,transparent 85%);filter:blur(2px);}'
        + '.c19-refl img{width:680px;transform:scaleY(-1);transform-origin:top center;}'
        /* 右侧伴生钛金属手机 */
        + '.c19-phone{position:absolute;right:52px;top:128px;width:176px;height:364px;border-radius:30px;padding:7px;box-sizing:border-box;z-index:10;'
        + 'background:linear-gradient(155deg,#475569,#0f172a 55%,#334155);border:1.5px solid rgba(255,255,255,.28);'
        + 'box-shadow:0 30px 64px rgba(0,0,0,.58);opacity:0;}'
        + '.c19-pscr{position:relative;width:100%;height:100%;border-radius:23px;overflow:hidden;background:var(--wr-page-bg);}'
        + '.c19-isl{position:absolute;left:50%;top:7px;width:48px;height:13px;margin-left:-24px;border-radius:999px;background:#05070b;z-index:4;}'
        + '</style>'
        + '<div class="wr-bg" style="background:' + pal.stageBg + '">'
        + '<div class="wr-ambient" style="left:160px;top:30px;width:640px;height:360px;background:' + pal.accent + ';opacity:.20"></div>'
        + '<div class="c19-floor"></div>'
        + '</div>'
        + '<div class="c19-scene">'
        + '  <div class="c19-refl"><img src="' + page.images.desktopHero + '" alt=""></div>'
        + '  <div class="c19-desk-grp">'
        + '    <div class="c19-mon">'
        + '      <div class="c19-scr"><div class="c19-scroll"><img class="wr-img-cover" src="' + page.images.desktopFull + '" alt="">' + highlightPinHtml(page, 658) + '</div>'
        + '      ' + opticalSweepHtml('c19-opt') + '</div>'
        + '    </div>'
        + '    <div class="c19-neck"></div><div class="c19-foot"></div>'
        + '  </div>'
        + '  <div class="c19-phone"><div class="c19-pscr"><div class="c19-isl"></div><img class="wr-img-cover" src="' + page.images.mobileHero + '" alt=""></div></div>'
        + '</div>'
        + '<div class="wr-badge c19-badge" style="left:44px;bottom:16px"><span class="dot"></span><span>STUDIO HARDWARE · ' + esc(page.displayTitle) + '</span></div>'
        + '<div class="wr-vignette"></div>';
    },
    setup: function (r) {
      r._desk = r.querySelector('.c19-desk-grp');
      r._refl = r.querySelector('.c19-refl');
      r._scroll = r.querySelector('.c19-scroll');
      r._phone = r.querySelector('.c19-phone');
      r._opt = queryOpticalSweep(r, '.c19-opt');
      r._badge = r.querySelector('.c19-badge');
    },
    tick: function (r, t, ctx) {
      var page = ctx.page;
      var pRise = seg(t, 0.05, 1.55, E.outExpo);
      var pShift = seg(t, 2.25, 3.35, E.inOutCubic);
      var pPhone = seg(t, 2.55, 3.65, E.outBack);

      var dx = lerp(50, -34, pShift);
      var dy = lerp(70, 0, pRise);
      var rx = lerp(24, 0, pRise);
      var ry = lerp(-14, 6, pShift);
      var sc = lerp(0.84, 1.0, pRise) * lerp(1.0, 0.96, pShift);
      r._desk.style.opacity = clamp(pRise * 1.5).toFixed(3);
      r._desk.style.transform = 'translate3d(' + dx.toFixed(1) + 'px,' + dy.toFixed(1) + 'px,0) scale(' + sc.toFixed(4)
        + ') rotateX(' + rx.toFixed(2) + 'deg) rotateY(' + ry.toFixed(2) + 'deg)';
      r._refl.style.opacity = (pRise * 0.24).toFixed(3);
      r._refl.style.transform = 'translateX(' + dx.toFixed(1) + 'px) scale(' + sc.toFixed(4) + ')';

      r._phone.style.opacity = clamp(pPhone * 1.4).toFixed(3);
      r._phone.style.transform = 'translate3d(' + lerp(110, 0, pPhone).toFixed(1) + 'px,' + lerp(40, 0, pPhone).toFixed(1) + 'px,0) rotateY(' + lerp(-24, -10, pPhone).toFixed(1) + 'deg)';

      updateOpticalSweep(r._opt, seg(t, 1.50, 2.65, E.inOutCubic), { intensity: 1.05, widthPx: 658, skewDeg: -22, darkPage: page.isDark });

      var targetScroll = calcHighlightScroll(page, 658, 396, 18);
      r._scroll.style.transform = 'translateY(' + (-targetScroll * seg(t, 3.85, 5.85, E.inOutCubic)).toFixed(2) + 'px)';
      var hlPin = r.querySelector('.wr-hl-pin');
      if (hlPin) hlPin.style.opacity = seg(t, 5.45, 6.10, E.outCubic).toFixed(3);
      r._badge.style.opacity = seg(t, 1.25, 1.85, E.outCubic).toFixed(3);
    }
  };

  /* ==========================================================================
     动效 20 · 液态折射 · 晶幕高光 (creative-liquid-refract) [创意展示]
     VS-10 液态玻璃美学专属动效：雾青晶幕斜向折射揭幕 → 精准滑至高光区 → 液态玻璃放大浮卡立体呈现
     ======================================================================== */
  var effect20 = {
    id: 'creative-liquid-refract',
    index: '20',
    group: 'creative',
    name: '液态折射 · 晶幕高光',
    en: 'Liquid Glass Veil Reveal & Highlight Loupe',
    tag: '液态高光',
    dur: 7.6,
    rest: 5.85,
    refs: ['VS-10 Liquid Glass', '晶幕斜切揭幕', '高光放大浮卡'],
    summary: '致敬 VS-10 液态玻璃美学：悬浮毛玻璃折射晶幕携冰青高光边斜向滑开揭示 2× 原页，平滑滚动锁定自定义高光展示区后，升起一枚带镜面高光内描边的液态玻璃特写浮卡与要点解读。',
    beats: [
      { t: 0.35, label: '液态晶幕折射' },
      { t: 1.75, label: '玻璃揭幕全览' },
      { t: 3.35, label: '巡航至高光区' },
      { t: 5.20, label: '液态高光卡升起' },
      { t: 6.60, label: '镜面扫光定格' }
    ],
    html: function (page, pal) {
      var c = extractStoryCopy(page);
      var hl = getHighlight(page);
      var hlTitle = (hl.isCustom && hl.title.trim()) ? hl.title.trim() : c.readmeTitle;
      var hlNote = (hl.isCustom && hl.note.trim()) ? hl.note.trim() : c.sub;
      return ''
        + '<style>'
        + '.c20-orb1{position:absolute;left:-60px;top:-70px;width:440px;height:440px;border-radius:50%;background:radial-gradient(circle,rgba(79,191,166,.42),transparent 66%);filter:blur(54px);}'
        + '.c20-orb2{position:absolute;right:-60px;bottom:-80px;width:460px;height:460px;border-radius:50%;background:radial-gradient(circle,rgba(120,170,225,.38),transparent 66%);filter:blur(58px);}'
        + '.c20-win{position:absolute;left:70px;top:36px;width:820px;height:510px;border-radius:18px;overflow:hidden;'
        + 'background:var(--wr-page-bg);border:1px solid rgba(255,255,255,.32);box-shadow:var(--wr-shadow);}'
        + '.c20-bar{height:38px;padding:0 14px;display:flex;align-items:center;gap:10px;background:var(--wr-chrome-bg);border-bottom:1px solid var(--wr-chrome-bd);}'
        + '.c20-bar span{font:500 11.5px/1 ui-monospace,monospace;color:var(--wr-chrome-tx);}'
        + '.c20-vp{position:relative;width:820px;height:472px;overflow:hidden;}'
        + '.c20-scroll{width:820px;position:relative;}'
        + '.c20-veil{position:absolute;inset:0;z-index:12;pointer-events:none;'
        + 'background:linear-gradient(142deg,rgba(232,246,244,.52),rgba(160,214,206,.24) 52%,rgba(14,42,46,.32));'
        + 'backdrop-filter:blur(18px) saturate(1.5);-webkit-backdrop-filter:blur(18px) saturate(1.5);'
        + 'border:1px solid rgba(255,255,255,.45);}'
        + '.c20-dim{position:absolute;inset:0;background:rgba(6,22,26,.54);opacity:0;pointer-events:none;z-index:13;}'
        /* 液态玻璃镜面高光浮卡 */
        + '.c20-loupe{position:absolute;left:84px;top:102px;width:512px;border-radius:22px;padding:10px;box-sizing:border-box;z-index:18;opacity:0;'
        + 'background:linear-gradient(164deg,rgba(246,253,251,.84),rgba(220,242,238,.62) 60%,rgba(238,250,248,.78));'
        + 'border:1.5px solid rgba(255,255,255,.92);backdrop-filter:blur(26px) saturate(1.5);-webkit-backdrop-filter:blur(26px) saturate(1.5);'
        + 'box-shadow:inset 0 1px 0 #fff, 0 32px 76px rgba(6,24,28,.45);}'
        + '.c20-lhd{display:flex;align-items:center;justify-content:space-between;padding:2px 6px 9px;color:#0E2328;}'
        + '.c20-lhd strong{font:750 13px/1 -apple-system,"PingFang SC",sans-serif;letter-spacing:-.2px;}'
        + '.c20-lhd span{font:700 10px/1 ui-monospace,monospace;padding:4px 8px;border-radius:999px;background:#0B6A5B;color:#fff;}'
        + '.c20-limg{width:492px;height:282px;border-radius:14px;overflow:hidden;border:1px solid rgba(14,35,40,.14);position:relative;}'
        + '.c20-card-r{position:absolute;right:46px;top:156px;width:288px;border-radius:20px;padding:18px 18px;box-sizing:border-box;z-index:19;opacity:0;'
        + 'background:linear-gradient(168deg,#14383C 0%,#0E2A2E 60%,#0A2024 100%);border:1px solid rgba(159,196,192,.28);'
        + 'box-shadow:inset 0 1px 0 rgba(255,255,255,.18), 0 28px 64px rgba(4,16,20,.48);color:#EEF8F6;}'
        + '.c20-card-r b{display:block;font:700 10px/1 ui-monospace,monospace;letter-spacing:2px;color:#7AE3CA;margin-bottom:9px;}'
        + '.c20-card-r h4{margin:0 0 8px;font:750 16px/1.3 -apple-system,"PingFang SC",sans-serif;color:#fff;}'
        + '.c20-card-r p{margin:0;font:400 12.5px/1.62 -apple-system,"PingFang SC",sans-serif;color:rgba(218,238,234,.82);}'
        + '</style>'
        + '<div class="wr-bg" style="background:' + pal.stageBg + '">'
        + '<div class="c20-orb1" style="background:' + (pal.orb1 || '') + '"></div><div class="c20-orb2" style="background:' + (pal.orb2 || '') + '"></div><div class="wr-dots"></div>'
        + '</div>'
        + '<div class="c20-win">'
        + '  <div class="c20-bar"><div class="wr-tl"><i></i><i></i><i></i></div>' + faviconHtml(page, 13) + '<span>' + esc(c.urlText) + '</span></div>'
        + '  <div class="c20-vp">'
        + '    <div class="c20-scroll"><img class="wr-img-cover" src="' + page.images.desktopFull + '" alt="">' + highlightPinHtml(page, 820) + '</div>'
        + '    <div class="c20-veil"></div>'
        + '    <div class="c20-dim"></div>'
        + '  </div>'
        + '  ' + opticalSweepHtml('c20-opt')
        + '</div>'
        + '<div class="c20-loupe">'
        + '  <div class="c20-lhd"><strong>' + esc(hlTitle) + '</strong><span>LIQUID HIGHLIGHT</span></div>'
        + '  <div class="c20-limg">' + highlightCropHtml(page, 492, 282) + opticalSweepHtml('c20-lopt') + '</div>'
        + '</div>'
        + '<div class="c20-card-r">'
        + '  <b>HIGHLIGHT SPOTLIGHT</b>'
        + '  <h4>' + esc(hlTitle) + '</h4>'
        + '  <p>' + esc(hlNote) + '</p>'
        + '</div>'
        + '<div class="wr-vignette"></div>';
    },
    setup: function (r) {
      r._win = r.querySelector('.c20-win');
      r._veil = r.querySelector('.c20-veil');
      r._dim = r.querySelector('.c20-dim');
      r._scroll = r.querySelector('.c20-scroll');
      r._loupe = r.querySelector('.c20-loupe');
      r._cardR = r.querySelector('.c20-card-r');
      r._opt = queryOpticalSweep(r, '.c20-opt');
      r._lopt = queryOpticalSweep(r, '.c20-lopt');
    },
    tick: function (r, t, ctx) {
      var page = ctx.page;
      // 1. 液态玻璃雾幕斜切滑开揭幕 (0.20 - 1.85)
      var pVeil = seg(t, 0.20, 1.85, E.inOutCubic);
      var edge = lerp(-15, 130, pVeil);
      r._veil.style.clipPath = 'polygon(' + clamp(edge, 0, 100).toFixed(1) + '% 0,100% 0,100% 100%,' + clamp(edge - 20, 0, 100).toFixed(1) + '% 100%)';
      r._veil.style.opacity = (1 - seg(t, 1.60, 1.95, E.outCubic)).toFixed(3);
      updateOpticalSweep(r._opt, pVeil, { intensity: 1.0, widthPx: 820, skewDeg: -20, darkPage: page.isDark });

      // 2. 平滑滚动锁定自定义高光展示区 (2.25 - 4.25)
      var targetScroll = calcHighlightScroll(page, 820, 472, 20);
      r._scroll.style.transform = 'translateY(' + (-targetScroll * seg(t, 2.25, 4.25, E.inOutCubic)).toFixed(2) + 'px)';
      var hlPin = r.querySelector('.wr-hl-pin');
      if (hlPin) hlPin.style.opacity = (seg(t, 3.85, 4.35, E.outCubic) * (1 - seg(t, 4.75, 5.25, E.outCubic))).toFixed(3);

      // 3. 液态玻璃特写浮卡 + 深墨绿反色要点卡优雅升起 (4.55 - 7.60)
      var pLoupe = seg(t, 4.55, 5.55, E.outExpo);
      var pNote = seg(t, 4.95, 5.85, E.outExpo);
      r._win.style.transform = 'scale(' + lerp(1.0, 0.94, pLoupe).toFixed(4) + ')';
      r._dim.style.opacity = (pLoupe * 0.92).toFixed(3);

      r._loupe.style.opacity = pLoupe.toFixed(3);
      r._loupe.style.transform = 'translateY(' + lerp(48, 0, pLoupe).toFixed(1) + 'px) scale(' + lerp(0.90, 1.0, pLoupe).toFixed(4) + ')';
      r._cardR.style.opacity = pNote.toFixed(3);
      r._cardR.style.transform = 'translateX(' + lerp(44, 0, pNote).toFixed(1) + 'px)';

      updateOpticalSweep(r._lopt, seg(t, 5.85, 7.05, E.inOutCubic), { intensity: 1.05, widthPx: 492, skewDeg: -22, darkPage: page.isDark });
    }
  };

  /* ==========================================================================
     动效 21 · 线框玻璃 · 显影落板 (willphan-wireframe-reveal) [创意展示]
     1:1 致敬开源仓库 willdphan/willphan-skills (ui-wireframe-reveal)：
     0.0-3.0s 俯仰正交相机 + 地面虚线投影/镜面反射/尺寸标尺 + 真实 DOM 线框与文字虚线自绘 + 浮尘
     3.0-5.2s 真实组件化作厚壁 3D 磨砂玻璃块从线框腾空悬停，再错峰落回并融为实屏
     5.2-8.0s 金属倒角实体平板落稳地面，光学扫光掠过边框并保持鲜活高光巡航
     ======================================================================== */
  /* ---------- 线框美学共用绘制内核（供 21–25 线框专组共享） ---------- */
  function buildWireframeKit(page, FW, FH, opts) {
    opts = opts || {};
    var lay = getDeconLayout(page);
    var isDark = !!page.isDark;
    var strokeMain = opts.strokeMain || (isDark ? 'rgba(244,248,255,.92)' : 'rgba(218,236,255,.92)');
    var strokeSub = opts.strokeSub || (isDark ? 'rgba(226,236,250,.56)' : 'rgba(196,222,250,.58)');
    var strokeDash = opts.strokeDash || (isDark ? 'rgba(236,244,255,.46)' : 'rgba(208,228,252,.48)');
    var comps = lay.components.slice(0, 16);
    var lines = lay.textLines.slice(0, 26);
    var outerPerim = Math.round(2 * (FW + FH) + 40);

    var svgComps = comps.map(function (c, i) {
      var rx = c.x * FW, ry = c.y * FH, rw = Math.max(12, c.w * FW), rh = Math.max(10, c.h * FH);
      var perim = Math.round(2 * (rw + rh) + 12);
      return '<rect class="wf-crect" data-i="' + i + '" data-p="' + perim + '" x="' + rx.toFixed(1) + '" y="' + ry.toFixed(1)
        + '" width="' + rw.toFixed(1) + '" height="' + rh.toFixed(1) + '" rx="6" fill="none" stroke="' + strokeSub
        + '" stroke-width="0.95" stroke-dasharray="' + perim + '" stroke-dashoffset="' + perim + '"/>';
    }).join('');

    var svgText = lines.map(function (ln, i) {
      var x1 = ln.x * FW + 2, x2 = Math.min(FW - 6, (ln.x + ln.w) * FW - 2);
      var ym = (ln.y + ln.h * 0.5) * FH;
      var sw = ln.isHeading ? 2.1 : 1.15;
      var segA = (14 + (i % 4) * 9).toFixed(0);
      var segB = (4 + (i % 3) * 3).toFixed(0);
      return '<line class="wf-tline" data-i="' + i + '" x1="' + x1.toFixed(1) + '" y1="' + ym.toFixed(1)
        + '" x2="' + x2.toFixed(1) + '" y2="' + ym.toFixed(1) + '" stroke="' + (ln.isHeading ? strokeMain : strokeDash)
        + '" stroke-width="' + sw + '" stroke-linecap="round" stroke-dasharray="' + segA + ' ' + segB + '" opacity="0"/>';
    }).join('');

    var outerRect = '<rect class="wf-outer" data-p="' + outerPerim + '" x="1" y="1" width="' + (FW - 2) + '" height="' + (FH - 2)
      + '" rx="13" fill="none" stroke="' + strokeMain + '" stroke-width="1.35" stroke-dasharray="' + outerPerim + '" stroke-dashoffset="' + outerPerim + '"/>';

    var dustHtml = '';
    for (var di = 0; di < 16; di++) {
      var dx = 60 + hash01(di * 11 + 3) * 840;
      var dy = 40 + hash01(di * 11 + 5) * 510;
      var ds = 1.6 + hash01(di * 11 + 7) * 2.3;
      dustHtml += '<i class="wf-dust" style="left:' + dx.toFixed(0) + 'px;top:' + dy.toFixed(0) + 'px;width:' + ds.toFixed(1) + 'px;height:' + ds.toFixed(1) + 'px"></i>';
    }

    var bezelCol = isDark
      ? 'linear-gradient(180deg,#525a66 0%,#262b33 50%,#14171d 100%)'
      : 'linear-gradient(180deg,#eef3f8 0%,#b8c4d4 52%,#6c788a 100%)';

    return {
      comps: comps, lines: lines, outerPerim: outerPerim,
      strokeMain: strokeMain, strokeSub: strokeSub, strokeDash: strokeDash,
      bezelCol: bezelCol, outerRect: outerRect, svgComps: svgComps, svgText: svgText,
      dustHtml: dustHtml,
      fullSvg: '<svg width="' + FW + '" height="' + FH + '" viewBox="0 0 ' + FW + ' ' + FH + '">' + outerRect + svgComps + svgText + '</svg>',
    };
  }

  function animateWireframeStrokes(root, t, tEnd) {
    var span = tEnd || 2.4;
    var outer = root.querySelector('.wf-outer');
    if (outer) {
      var op = parseFloat(outer.getAttribute('data-p')) || 2200;
      outer.style.strokeDashoffset = (op * (1 - seg(t, 0.02, span * 0.54, E.inOutCubic))).toFixed(1);
    }
    var crects = root.querySelectorAll('.wf-crect');
    var cn = Math.max(1, crects.length);
    for (var i = 0; i < crects.length; i++) {
      var cp = parseFloat(crects[i].getAttribute('data-p')) || 400;
      var st = span * 0.10 + (i / cn) * span * 0.52;
      crects[i].style.strokeDashoffset = (cp * (1 - seg(t, st, st + span * 0.36, E.inOutCubic))).toFixed(1);
    }
    var tlines = root.querySelectorAll('.wf-tline');
    var tn = Math.max(1, tlines.length);
    for (var j = 0; j < tlines.length; j++) {
      var tst = span * 0.24 + (j / tn) * span * 0.62;
      tlines[j].style.opacity = seg(t, tst, tst + span * 0.22, E.outCubic).toFixed(3);
    }
  }

  function animateDusts(dusts, t, fadeStart, fadeEnd) {
    var env = seg(t, 0.12, 0.85, E.outCubic) * (1 - seg(t, fadeStart, fadeEnd, E.inOutCubic));
    for (var d = 0; d < dusts.length; d++) {
      var driftY = -t * (5.5 + (d % 5) * 2.4);
      var driftX = Math.sin(t * 0.9 + d) * 7;
      var tw = 0.45 + 0.55 * Math.sin(t * 2.3 + d * 1.7);
      dusts[d].style.opacity = (env * tw * 0.72).toFixed(3);
      dusts[d].style.transform = 'translate(' + driftX.toFixed(1) + 'px,' + driftY.toFixed(1) + 'px)';
    }
  }

  var effect21 = {
    id: 'willphan-wireframe-reveal',
    index: '21',
    group: 'wireframe',
    name: '线框玻璃 · 显影落板',
    en: 'WillPhan UI Wireframe → 3D Glass → Metal Slab',
    tag: '线框显影',
    dur: 8.0,
    rest: 3.65,
    refs: ['willphan-skills', 'ui-wireframe-reveal', 'SVG 线框+厚壁玻璃'],
    summary: '复刻 GitHub 开源仓库 willdphan/willphan-skills 招牌动效：俯仰对称机位下，地面投影网格、尺寸标注与真实 DOM 线框/文字虚线伴浮尘逐笔自绘；核心组件化作厚壁 3D 磨砂玻璃块腾空悬停并依次柔和融屏显影，最后整个高清画面顺滑抬升回正至正视全幅。',
    beats: [
      { t: 0.45, label: '地面网格与外框自绘' },
      { t: 2.35, label: '线框与标尺绘成' },
      { t: 3.55, label: '3D 玻璃块腾空悬停' },
      { t: 4.85, label: '玻璃融屏柔和显影' },
      { t: 6.75, label: '画面回正全幅定格' }
    ],
    html: function (page, pal) {
      var lay = getDeconLayout(page);
      var isDark = !!pal.dark;
      var FW = 660, FH = 412.5;
      var strokeMain = isDark ? 'rgba(250,245,235,.92)' : (pal.wireStroke || 'rgba(37,99,235,.78)');
      var strokeSub = isDark ? 'rgba(235,228,216,.56)' : 'rgba(51,65,85,.42)';
      var strokeDash = isDark ? 'rgba(244,238,228,.46)' : 'rgba(71,85,105,.38)';
      var groundBg = pal.stageBg;
      var wallCol = isDark ? 'rgba(42,40,38,.92)' : 'rgba(255,255,255,.86)';
      var wallSide = isDark ? 'rgba(72,68,62,.86)' : 'rgba(186,196,210,.88)';
      var bezelCol = isDark
        ? 'linear-gradient(180deg,#52504b 0%,#262523 50%,#141312 100%)'
        : 'linear-gradient(180deg,#ffffff 0%,#e2e8f0 52%,#cbd5e1 100%)';
      var lipCol = isDark
        ? 'linear-gradient(180deg,#64605a 0%,#2a2826 36%,#141312 68%,#383633 86%,#0e0d0c 100%)'
        : 'linear-gradient(180deg,#ffffff 0%,#cbd5e1 34%,#94a3b8 68%,#e2e8f0 86%,#64748b 100%)';

      // 1) 构建真实 DOM 组件的 SVG 线框路径（精细 .85px 线宽）
      var comps = lay.components.slice(0, 16);
      var svgComps = comps.map(function (c, i) {
        var rx = c.x * FW, ry = c.y * FH, rw = Math.max(12, c.w * FW), rh = Math.max(10, c.h * FH);
        var perim = Math.round(2 * (rw + rh) + 12);
        return '<rect class="w21-crect" data-i="' + i + '" data-p="' + perim + '" x="' + rx.toFixed(1) + '" y="' + ry.toFixed(1)
          + '" width="' + rw.toFixed(1) + '" height="' + rh.toFixed(1) + '" rx="6" fill="none" stroke="' + strokeSub
          + '" stroke-width="0.95" stroke-dasharray="' + perim + '" stroke-dashoffset="' + perim + '"/>';
      }).join('');

      // 2) 构建真实文本行的“断续蓝图短横线”（words as dashes）
      var lines = lay.textLines.slice(0, 26);
      var svgText = lines.map(function (ln, i) {
        var x1 = ln.x * FW + 2, x2 = Math.min(FW - 6, (ln.x + ln.w) * FW - 2);
        var ym = (ln.y + ln.h * 0.5) * FH;
        var sw = ln.isHeading ? 2.1 : 1.15;
        var len = Math.max(12, x2 - x1);
        var segA = (14 + (i % 4) * 9).toFixed(0);
        var segB = (4 + (i % 3) * 3).toFixed(0);
        return '<line class="w21-tline" data-i="' + i + '" data-len="' + len.toFixed(0) + '" x1="' + x1.toFixed(1) + '" y1="' + ym.toFixed(1)
          + '" x2="' + x2.toFixed(1) + '" y2="' + ym.toFixed(1) + '" stroke="' + (ln.isHeading ? strokeMain : strokeDash)
          + '" stroke-width="' + sw + '" stroke-linecap="round" stroke-dasharray="' + segA + ' ' + segB + '" opacity="0"/>';
      }).join('');

      // 3) 精选最多 6 块真实组件作为腾空的 3D 厚壁磨砂玻璃块（优先选大小适中、有辨识度的 UI 卡片/行/标题/侧栏，组件较少时自动纳入聚焦框）
      var glassPool = comps.slice();
      if (glassPool.length < 7 && Array.isArray(page.rois)) {
        page.rois.forEach(function (r) { if (r && r.enabled !== false) glassPool.push({ x: r.x, y: r.y, w: r.w, h: r.h, role: 'card' }); });
      }
      var glassCands = glassPool.filter(function (c) {
        var area = c.w * c.h;
        return c.w >= 0.14 && c.w <= 0.92 && c.h >= 0.045 && c.h <= 0.66 && area >= 0.012 && area <= 0.48;
      });
      if (glassCands.length < 3) glassCands = glassPool.slice(0, 5);
      // 按视觉阅读顺序去重并限 6 块
      var glassPieces = [];
      for (var gi = 0; gi < glassCands.length && glassPieces.length < 6; gi++) {
        var g = glassCands[gi];
        var overlap = glassPieces.some(function (p) {
          var ix = Math.max(0, Math.min(p.x + p.w, g.x + g.w) - Math.max(p.x, g.x));
          var iy = Math.max(0, Math.min(p.y + p.h, g.y + g.h) - Math.max(p.y, g.y));
          return (ix * iy) / Math.max(0.0001, Math.min(p.w * p.h, g.w * g.h)) > 0.45;
        });
        if (!overlap) glassPieces.push(g);
      }
      var glassHtml = glassPieces.map(function (c, i) {
        var gx = c.x * FW, gy = c.y * FH, gw = c.w * FW, gh = c.h * FH;
        var extraLift = c.y < 0.42 ? 14 : 0; // 上排远端组件略高 14px，还原 §6 阶梯悬浮感
        return ''
          + '<div class="w21-gsh" data-gi="' + i + '" style="left:' + gx.toFixed(1) + 'px;top:' + gy.toFixed(1) + 'px;width:' + gw.toFixed(1) + 'px;height:' + gh.toFixed(1) + 'px"></div>'
          + '<div class="w21-gp" data-gi="' + i + '" data-lift="' + extraLift + '" style="left:' + gx.toFixed(1) + 'px;top:' + gy.toFixed(1) + 'px;width:' + gw.toFixed(1) + 'px;height:' + gh.toFixed(1) + 'px">'
          + '  <div class="w21-gw w21-gw3"></div><div class="w21-gw w21-gw2"></div><div class="w21-gw w21-gw1"></div>'
          + '  <div class="w21-gface"><img src="' + page.images.desktopHero + '" style="position:absolute;left:' + (-gx).toFixed(1) + 'px;top:' + (-gy).toFixed(1) + 'px;width:' + FW + 'px;height:' + FH + 'px;max-width:none;display:block" alt="">'
          + '    <div class="w21-gsheen"></div>'
          + '  </div>'
          + '</div>';
      }).join('');

      // 4) 18 枚空气浮尘光点
      var dustHtml = '';
      for (var di = 0; di < 18; di++) {
        var dx = 60 + hash01(di * 7 + 1) * 840;
        var dy = 40 + hash01(di * 7 + 2) * 510;
        var ds = 1.6 + hash01(di * 7 + 3) * 2.4;
        dustHtml += '<i class="w21-dust" data-di="' + di + '" style="left:' + dx.toFixed(0) + 'px;top:' + dy.toFixed(0) + 'px;width:' + ds.toFixed(1) + 'px;height:' + ds.toFixed(1) + 'px"></i>';
      }

      var outerPerim = Math.round(2 * (FW + FH) + 40);
      return ''
        + '<style>'
        + '.w21-shaft{position:absolute;left:140px;top:-120px;width:680px;height:680px;pointer-events:none;'
        + 'background:radial-gradient(ellipse 64% 58% at 50% 18%,rgba(255,255,255,.16),rgba(255,255,255,.04) 48%,transparent 74%);filter:blur(26px);}'
        + '.w21-dusts{position:absolute;inset:0;pointer-events:none;z-index:18;}'
        + '.w21-dust{position:absolute;border-radius:50%;background:rgba(255,255,255,.85);box-shadow:0 0 6px rgba(255,255,255,.7);opacity:0;}'
        + '.w21-scene{position:absolute;inset:0;perspective:1260px;perspective-origin:50% 50%;}'
        + '.w21-stage{position:absolute;left:150px;top:93.75px;width:' + FW + 'px;height:' + FH + 'px;transform-style:preserve-3d;}'
        /* 地面虚线投影网格 + 镜面虚化倒影 */
        + '.w21-floorgrid{position:absolute;inset:-140px -210px;transform:translateZ(-16px);pointer-events:none;opacity:0;}'
        + '.w21-fline-h{position:absolute;left:0;right:0;height:1px;border-top:1px dashed ' + (isDark ? 'rgba(255,255,255,.24)' : 'rgba(15,23,42,.18)') + ';}'
        + '.w21-fline-v{position:absolute;top:0;bottom:0;width:1px;border-left:1px dashed ' + (isDark ? 'rgba(255,255,255,.24)' : 'rgba(15,23,42,.18)') + ';}'
        + '.w21-mirror{position:absolute;inset:0;transform:translateZ(-14px);filter:blur(4.5px);opacity:0;pointer-events:none;}'
        /* 工程尺寸标注与引线 */
        + '.w21-marks{position:absolute;inset:0;transform:translateZ(-8px);pointer-events:none;opacity:0;'
        + 'font:600 9.5px/1.25 ui-monospace,SFMono-Regular,Consolas,monospace;letter-spacing:.12em;color:' + (isDark ? 'rgba(244,240,232,.74)' : 'var(--wr-ink-sub)') + ';}'
        + '.w21-m-top{position:absolute;left:0;right:0;top:-22px;display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid ' + (isDark ? 'rgba(255,255,255,.32)' : 'var(--wr-chrome-bd)') + ';padding-bottom:4px;}'
        + '.w21-m-left{position:absolute;left:-98px;top:14px;width:82px;text-align:right;display:flex;flex-direction:column;gap:48px;}'
        + '.w21-m-right{position:absolute;right:-106px;top:18px;width:90px;display:flex;flex-direction:column;gap:56px;}'
        + '.w21-m-right span{position:relative;padding-left:10px;}'
        + '.w21-m-right span::before{content:"";position:absolute;left:-14px;top:5px;width:18px;height:1px;background:' + (isDark ? 'rgba(255,255,255,.38)' : 'var(--wr-chrome-bd)') + ';}'
        /* 线框主层（深色用 screen、浅色正常正片清晰锐利，彻底适配多风格背景） */
        + '.w21-wf{position:absolute;inset:0;transform:translateZ(2px);pointer-events:none;z-index:8;' + (isDark ? 'mix-blend-mode:screen;filter:drop-shadow(0 0 6px rgba(255,255,255,.26));' : 'filter:drop-shadow(0 2px 6px rgba(15,23,42,.12));') + '}'
        /* 腾空的厚壁 3D 磨砂玻璃块 */
        + '.w21-gsh{position:absolute;border-radius:8px;background:rgba(0,0,0,.55);filter:blur(12px);transform:translateZ(-13px);opacity:0;pointer-events:none;}'
        + '.w21-gp{position:absolute;transform-style:preserve-3d;opacity:0;pointer-events:none;z-index:10;}'
        + '.w21-gw{position:absolute;inset:0;border-radius:7px;background:' + wallCol + ';border:1px solid ' + wallSide + ';box-sizing:border-box;}'
        + '.w21-gw1{transform:translateZ(-4px);opacity:.94;}'
        + '.w21-gw2{transform:translateZ(-9px);opacity:.82;}'
        + '.w21-gw3{transform:translateZ(-14px);opacity:.66;box-shadow:0 8px 18px rgba(0,0,0,.45);}'
        + '.w21-gface{position:absolute;inset:0;border-radius:7px;overflow:hidden;border:1px solid rgba(255,255,255,.36);'
        + 'box-shadow:inset 0 1px 0 rgba(255,255,255,.45);background:var(--wr-page-bg);}'
        + '.w21-gsheen{position:absolute;inset:0;background:linear-gradient(155deg,rgba(255,255,255,.20),transparent 42%,rgba(255,255,255,.06));pointer-events:none;}'
        /* 最终实屏：带机械加工金属倒角与厚度壁的实体平板 */
        + '.w21-landsh{position:absolute;left:-18px;right:-18px;top:12px;bottom:-22px;border-radius:22px;'
        + 'background:radial-gradient(ellipse 85% 75% at 50% 56%,rgba(0,0,0,.58),rgba(0,0,0,.18) 62%,transparent 82%);'
        + 'filter:blur(22px);transform:translateZ(-14px);opacity:0;pointer-events:none;}'
        + '.w21-slab{position:absolute;inset:-4px;border-radius:16px;padding:4px;box-sizing:border-box;background:' + bezelCol + ';'
        + 'box-shadow:inset 0 1px 0 rgba(255,255,255,.45), inset 0 -1px 0 rgba(0,0,0,.45);opacity:0;transform:translateZ(0px);z-index:4;}'
        + '.w21-lip{position:absolute;left:2px;right:2px;bottom:-10px;height:12px;border-radius:0 0 14px 14px;background:' + lipCol + ';'
        + 'transform:rotateX(-86deg);transform-origin:top center;pointer-events:none;}'
        + '.w21-scr{position:relative;width:100%;height:100%;border-radius:12px;overflow:hidden;background:var(--wr-page-bg);}'
        + '.w21-scr-in{position:relative;width:100%;height:100%;opacity:0;transform-origin:50% 50%;}'
        + '.w21-scroll{width:' + FW + 'px;position:relative;}'
        + '.w21-veil{position:absolute;inset:0;pointer-events:none;z-index:6;opacity:0;'
        + 'background:radial-gradient(ellipse 80% 70% at 50% 45%,rgba(255,255,255,.16),rgba(14,22,34,.36) 72%);backdrop-filter:blur(8px);}'
        + '</style>'
        + '<div class="wr-bg" style="background:' + groundBg + '"><div class="w21-shaft"></div></div>'
        + '<div class="w21-scene">'
        + '  <div class="w21-stage">'
        + '    <div class="w21-floorgrid">'
        + '      <div class="w21-fline-h" style="top:140px"></div>'
        + '      <div class="w21-fline-h" style="bottom:140px"></div>'
        + '      <div class="w21-fline-v" style="left:210px"></div>'
        + '      <div class="w21-fline-v" style="left:50%"></div>'
        + '      <div class="w21-fline-v" style="right:210px"></div>'
        + '    </div>'
        + '    <div class="w21-mirror"><svg width="' + FW + '" height="' + FH + '" viewBox="0 0 ' + FW + ' ' + FH + '">'
        + '      <rect x="1" y="1" width="' + (FW - 2) + '" height="' + (FH - 2) + '" rx="13" fill="none" stroke="' + strokeMain + '" stroke-width="2.2"/>'
        + '    </svg></div>'
        + '    <div class="w21-marks">'
        + '      <div class="w21-m-top"><span>PANEL 1440PX · ' + esc(page.displayTitle).slice(0, 18) + '</span><span>RADIUS 14</span></div>'
        + '      <div class="w21-m-left"><span>PARTS × ' + comps.length + '</span><span>HEIGHT 900</span><span>GLASS × ' + glassPieces.length + '</span></div>'
        + '      <div class="w21-m-right"><span>HEADER</span><span>CORE UI</span><span>SIDEBAR</span><span>2× PNG</span></div>'
        + '    </div>'
        + '    <div class="w21-wf"><svg width="' + FW + '" height="' + FH + '" viewBox="0 0 ' + FW + ' ' + FH + '">'
        + '      <rect class="w21-outer" data-p="' + outerPerim + '" x="1" y="1" width="' + (FW - 2) + '" height="' + (FH - 2) + '" rx="13" fill="none" stroke="' + strokeMain + '" stroke-width="1.35" stroke-dasharray="' + outerPerim + '" stroke-dashoffset="' + outerPerim + '"/>'
        + svgComps + svgText
        + '    </svg></div>'
        + '    <div class="w21-landsh"></div>'
        + '    <div class="w21-slab">'
        + '      <div class="w21-scr">'
        + '        <div class="w21-scr-in"><div class="w21-scroll"><img class="wr-img-cover" src="' + page.images.desktopFull + '" alt="">' + highlightPinHtml(page, FW) + '</div></div>'
        + '        <div class="w21-veil"></div>'
        + '        ' + opticalSweepHtml('w21-opt')
        + '      </div>'
        + '      <div class="w21-lip"></div>'
        + '    </div>'
        + '    <div class="w21-glasses">' + glassHtml + '</div>'
        + '  </div>'
        + '</div>'
        + '<div class="w21-dusts">' + dustHtml + '</div>'
        + '<div class="wr-vignette"></div>';
    },
    setup: function (r) {
      r._stage = r.querySelector('.w21-stage');
      r._floor = r.querySelector('.w21-floorgrid');
      r._mirror = r.querySelector('.w21-mirror');
      r._marks = r.querySelector('.w21-marks');
      r._wf = r.querySelector('.w21-wf');
      r._outer = r.querySelector('.w21-outer');
      r._crects = [].slice.call(r.querySelectorAll('.w21-crect'));
      r._tlines = [].slice.call(r.querySelectorAll('.w21-tline'));
      r._gps = [].slice.call(r.querySelectorAll('.w21-gp'));
      r._gshs = [].slice.call(r.querySelectorAll('.w21-gsh'));
      r._slab = r.querySelector('.w21-slab');
      r._lip = r.querySelector('.w21-lip');
      r._scrIn = r.querySelector('.w21-scr-in');
      r._veil = r.querySelector('.w21-veil');
      r._landsh = r.querySelector('.w21-landsh');
      r._scroll = r.querySelector('.w21-scroll');
      r._dusts = [].slice.call(r.querySelectorAll('.w21-dust'));
      r._opt = queryOpticalSweep(r, '.w21-opt');
    },
    tick: function (r, t, ctx) {
      var page = ctx.page;
      var FW = 660, FH = 412.5;

      // 1. 俯仰机位平稳滑推 (0.0-5.15s) → 丝滑抬升回正至 0° 居中全幅正视 (5.15-6.75s)！
      var pGlide = seg(t, 0.0, 5.15, E.linear);
      var pFlat = seg(t, 5.15, 6.75, E.inOutCubic);
      var rx = lerp(40, 36.5, pGlide) * (1 - pFlat);
      var ty = lerp(-10, 4, pGlide) * (1 - pFlat);
      var sc = lerp(1.01, 1.05, pGlide) * (1 - pFlat) + 1.24 * pFlat;
      r._stage.style.transform = 'translate3d(0,' + ty.toFixed(1) + 'px,0) rotateX(' + rx.toFixed(2) + 'deg) scale(' + sc.toFixed(4) + ')';

      // 2. Beat 1 (0.00 - 3.00s): 地面虚线网格、倒影、标尺逐笔自绘；线框延长叠化至 5.60s 柔和消融
      var envFadeOut = 1 - seg(t, 4.35, 5.35, E.inOutCubic);
      var wfFadeOut = 1 - seg(t, 4.65, 5.65, E.inOutCubic);
      r._floor.style.opacity = (seg(t, 0.05, 0.85, E.outCubic) * envFadeOut).toFixed(3);
      r._mirror.style.opacity = (seg(t, 0.35, 1.45, E.outCubic) * 0.42 * envFadeOut).toFixed(3);
      r._marks.style.opacity = (seg(t, 1.15, 2.15, E.outCubic) * envFadeOut).toFixed(3);
      r._wf.style.opacity = wfFadeOut.toFixed(3);

      var op = parseFloat(r._outer.getAttribute('data-p')) || 2200;
      r._outer.style.strokeDashoffset = (op * (1 - seg(t, 0.02, 1.35, E.inOutCubic))).toFixed(1);

      var cn = Math.max(1, r._crects.length);
      for (var i = 0; i < r._crects.length; i++) {
        var cp = parseFloat(r._crects[i].getAttribute('data-p')) || 400;
        var st = 0.28 + (i / cn) * 1.35;
        var pr = seg(t, st, st + 0.95, E.inOutCubic);
        r._crects[i].style.strokeDashoffset = (cp * (1 - pr)).toFixed(1);
      }

      var tn = Math.max(1, r._tlines.length);
      for (var j = 0; j < r._tlines.length; j++) {
        var tst = 0.65 + (j / tn) * 1.65;
        var tp = seg(t, tst, tst + 0.55, E.outCubic);
        r._tlines[j].style.opacity = tp.toFixed(3);
      }

      // 3. Beat 2 (2.88 - 5.25s): 真实组件化作厚壁 3D 磨砂玻璃块腾空悬停 → 轻柔落板并把厚壁融进实屏！
      for (var k = 0; k < r._gps.length; k++) {
        var gp = r._gps[k];
        var gsh = r._gshs[k];
        var extraLift = parseFloat(gp.getAttribute('data-lift')) || 0;
        var gStart = 2.86 + k * 0.08;
        var gIn = seg(t, gStart, gStart + (page.isDark ? 0.26 : 0.42), E.outCubic);
        var gRise = seg(t, gStart, gStart + 0.50, E.outBack);
        var gLandStart = 4.10 + k * 0.07;
        var gLand = seg(t, gLandStart, gLandStart + 0.58, E.inOutCubic);
        var gMelt = 1 - seg(t, gLandStart + 0.42, gLandStart + 0.88, E.inOutCubic);

        var hoverBob = Math.sin((t - gStart) * 3.0 + k) * 2.4 * clamp(gRise) * (1 - gLand);
        var z = (46 + extraLift) * clamp(gRise) * (1 - gLand) + hoverBob;
        gp.style.opacity = (gIn * gMelt).toFixed(3);
        gp.style.transform = 'translateZ(' + z.toFixed(1) + 'px)';
        // 玻璃块贴近地面时，侧面厚壁随高度平滑隐去，避免突然“跳灭”
        var wallAlpha = clamp(z / 18, 0, 1);
        var w1 = gp.querySelector('.w21-gw1'), w2 = gp.querySelector('.w21-gw2'), w3 = gp.querySelector('.w21-gw3');
        if (w1) w1.style.opacity = (0.94 * wallAlpha).toFixed(3);
        if (w2) w2.style.opacity = (0.82 * wallAlpha).toFixed(3);
        if (w3) w3.style.opacity = (0.66 * wallAlpha).toFixed(3);

        gsh.style.opacity = (gIn * gMelt * lerp(0.06, 0.52, clamp(z / 48))).toFixed(3);
        gsh.style.transform = 'translateZ(-13px) translateY(' + (z * 0.18).toFixed(1) + 'px) scale(' + (1 + z * 0.0022).toFixed(3) + ')';
      }

      // 4. Beat 3 (4.05 - 8.00s): 金属底板先行柔入 → 磨砂雾幕由柔焦渐清显影出 2× 完整实屏 → 随画面回正扫光定格
      var pFrameIn = seg(t, 4.05, 4.95, E.inOutCubic);
      var pPageIn = seg(t, 4.25, 5.45, E.inOutCubic);
      var veilBell = Math.sin(clamp(inv(t, 4.10, 5.45)) * Math.PI);
      r._slab.style.opacity = pFrameIn.toFixed(3);
      r._landsh.style.opacity = (pFrameIn * (1 - 0.35 * pFlat)).toFixed(3);
      r._lip.style.opacity = (pFrameIn * (1 - pFlat)).toFixed(3);

      // 实屏以柔焦渐清 + 中心自然展放的方式融出，彻底告别生硬淡入
      r._scrIn.style.opacity = pPageIn.toFixed(3);
      var blurPx = (1 - pPageIn) * 6.5;
      r._scrIn.style.filter = blurPx > 0.12 ? ('blur(' + blurPx.toFixed(2) + 'px)') : 'none';
      r._scrIn.style.transform = pPageIn < 0.998 ? ('scale(' + lerp(0.985, 1.0, pPageIn).toFixed(4) + ')') : 'none';
      r._veil.style.opacity = (veilBell * 0.55).toFixed(3);

      // 融屏过半 + 回正期间掠过真实 4 层棚拍玻璃扫光
      var sw1 = seg(t, 4.55, 5.65, E.inOutCubic);
      var sw2 = seg(t, 5.85, 7.15, E.inOutCubic);
      if (t < 5.75) {
        updateOpticalSweep(r._opt, sw1, { intensity: 0.72, widthPx: FW, skewDeg: -20, darkPage: page.isDark });
      } else {
        updateOpticalSweep(r._opt, sw2, { intensity: 1.05, widthPx: FW, skewDeg: -22, darkPage: page.isDark });
      }

      var hl = getHighlight(page);
      var targetScroll = hl.isCustom ? calcHighlightScroll(page, FW, FH - 8, 12) : 0;
      r._scroll.style.transform = 'translateY(' + (-targetScroll * seg(t, 6.05, 7.35, E.inOutCubic)).toFixed(2) + 'px)';
      var hlPin = r.querySelector('.wr-hl-pin');
      if (hlPin) hlPin.style.opacity = seg(t, 6.95, 7.55, E.outCubic).toFixed(3);

      // 5. 空气浮尘在灯束中缓慢上浮（回正后完全隐去，让最终正视页面极致通透）
      var dustEnv = seg(t, 0.15, 0.90, E.outCubic) * (1 - seg(t, 4.85, 6.05, E.inOutCubic));
      for (var d = 0; d < r._dusts.length; d++) {
        var driftY = -t * (6 + (d % 5) * 2.6);
        var driftX = Math.sin(t * 0.9 + d) * 8;
        var twinkle = 0.45 + 0.55 * Math.sin(t * 2.4 + d * 1.7);
        r._dusts[d].style.opacity = (dustEnv * twinkle * 0.75).toFixed(3);
        r._dusts[d].style.transform = 'translate(' + driftX.toFixed(1) + 'px,' + driftY.toFixed(1) + 'px)';
      }
    }
  };

  /* ==========================================================================
     动效 22 · 蓝图扫描 · 渐进显影 (wireframe-blueprint-wipe) [线框美学]
     建筑蓝图暗房斜置机位 → 细线框+文字短横线自绘 → 冰青纵光束自左向右扫描显影出2×实屏 → 丝滑回正全幅
     ======================================================================== */
  var effect22 = {
    id: 'wireframe-blueprint-wipe',
    index: '22',
    group: 'wireframe',
    name: '蓝图扫描 · 渐进显影',
    en: 'Architectural Blueprint Laser Wipe → Flatten',
    tag: '扫描显影',
    dur: 7.8,
    rest: 3.55,
    refs: ['Blueprint CAD', '光束渐进显影', '回正全幅'],
    summary: '建筑制图台风格蓝图显影：深靛蓝暗房内，真实 DOM 线框、文字短横线与坐标十字准星快速自绘成形；随即一道冰青垂直激光显影束由左向右掠过，光束所到之处蓝图丝滑融化为 2× 鲜活实屏，最后整页抬升回正全幅定格。',
    beats: [
      { t: 0.40, label: '蓝图网格与外框自绘' },
      { t: 1.95, label: '完整线框蓝图绘成' },
      { t: 3.55, label: '激光光束扫描显影' },
      { t: 5.55, label: '抬升回正 + 光学扫光' },
      { t: 6.90, label: '全幅正视与高光定格' }
    ],
    html: function (page, pal) {
      var FW = 660, FH = 412.5;
      var dk = !!pal.dark;
      var kit = buildWireframeKit(page, FW, FH, {
        strokeMain: dk ? 'rgba(251,191,36,.92)' : (pal.wireStroke || 'rgba(124,58,237,.78)'),
        strokeSub: dk ? 'rgba(245,238,224,.56)' : 'rgba(71,85,105,.44)',
        strokeDash: dk ? 'rgba(245,238,224,.44)' : 'rgba(100,116,139,.38)',
      });
      return ''
        + '<style>'
        + '.w22-bg{position:absolute;inset:0;background:' + pal.stageBg + ';}'
        + '.w22-gridbg{position:absolute;inset:0;background-image:linear-gradient(var(--wr-grid) 1px,transparent 1px),linear-gradient(90deg,var(--wr-grid) 1px,transparent 1px);background-size:36px 36px;opacity:.85;}'
        + '.w22-scene{position:absolute;inset:0;perspective:1260px;perspective-origin:50% 50%;}'
        + '.w22-stage{position:absolute;left:150px;top:93.75px;width:' + FW + 'px;height:' + FH + 'px;transform-style:preserve-3d;}'
        + '.w22-floor{position:absolute;inset:-120px -190px;transform:translateZ(-14px);pointer-events:none;opacity:0;}'
        + '.w22-flh{position:absolute;left:0;right:0;height:1px;border-top:1px dashed rgba(125,211,252,.28);}'
        + '.w22-flv{position:absolute;top:0;bottom:0;width:1px;border-left:1px dashed rgba(125,211,252,.28);}'
        + '.w22-marks{position:absolute;inset:0;transform:translateZ(-6px);pointer-events:none;opacity:0;'
        + 'font:600 9.5px/1 ui-monospace,monospace;letter-spacing:.14em;color:rgba(165,224,255,.76);}'
        + '.w22-mt{position:absolute;left:0;right:0;top:-22px;display:flex;justify-content:space-between;border-bottom:1px solid rgba(125,211,252,.35);padding-bottom:4px;}'
        + '.w22-mb{position:absolute;left:0;right:0;bottom:-22px;display:flex;justify-content:space-between;color:rgba(125,211,252,.62);}'
        + '.w22-slab{position:absolute;inset:-4px;border-radius:16px;padding:4px;box-sizing:border-box;background:' + kit.bezelCol + ';'
        + 'box-shadow:0 28px 66px rgba(0,0,0,.55),inset 0 1px 0 rgba(255,255,255,.42);opacity:0;}'
        + '.w22-scr{position:relative;width:100%;height:100%;border-radius:12px;overflow:hidden;background:rgba(7,16,30,.92);}'
        + '.w22-real{position:absolute;inset:0;background:var(--wr-page-bg);clip-path:inset(0 100% 0 0);}'
        + '.w22-scroll{width:' + FW + 'px;position:relative;}'
        + '.w22-wf{position:absolute;inset:0;z-index:8;pointer-events:none;mix-blend-mode:screen;filter:drop-shadow(0 0 7px rgba(125,211,252,.38));}'
        + '.w22-beam{position:absolute;top:-22px;bottom:-22px;left:0;width:3px;z-index:12;opacity:0;pointer-events:none;'
        + 'background:linear-gradient(180deg,transparent,#e0f2fe 18%,#ffffff 50%,#bae6fd 82%,transparent);'
        + 'box-shadow:0 0 20px 5px rgba(56,189,248,.75), -28px 0 46px 14px rgba(56,189,248,.22);}'
        + '.w22-beam-tag{position:absolute;left:10px;top:16px;padding:3px 7px;border-radius:5px;background:rgba(12,28,48,.88);'
        + 'border:1px solid rgba(125,211,252,.55);color:#bae6fd;font:700 9.5px/1 ui-monospace,monospace;white-space:nowrap;}'
        + '.w22-dusts{position:absolute;inset:0;pointer-events:none;z-index:18;}'
        + '.wf-dust{position:absolute;border-radius:50%;background:#bae6fd;box-shadow:0 0 6px #7dd3fc;opacity:0;}'
        + '</style>'
        + '<div class="w22-bg"><div class="w22-gridbg"></div></div>'
        + '<div class="w22-scene">'
        + '  <div class="w22-stage">'
        + '    <div class="w22-floor">'
        + '      <div class="w22-flh" style="top:120px"></div><div class="w22-flh" style="bottom:120px"></div>'
        + '      <div class="w22-flv" style="left:190px"></div><div class="w22-flv" style="right:190px"></div>'
        + '    </div>'
        + '    <div class="w22-marks">'
        + '      <div class="w22-mt"><span>BLUEPRINT CAD · 1440×900</span><span>PARTS × ' + kit.comps.length + '</span></div>'
        + '      <div class="w22-mb"><span>ORIGIN 0,0</span><span class="w22-pct">SCAN 00%</span></div>'
        + '    </div>'
        + '    <div class="w22-slab">'
        + '      <div class="w22-scr">'
        + '        <div class="w22-real"><div class="w22-scroll"><img class="wr-img-cover" src="' + page.images.desktopFull + '" alt="">' + highlightPinHtml(page, FW) + '</div></div>'
        + '        ' + opticalSweepHtml('w22-opt')
        + '      </div>'
        + '    </div>'
        + '    <div class="w22-wf">' + kit.fullSvg + '</div>'
        + '    <div class="w22-beam"><span class="w22-beam-tag">DEVELOP 0%</span></div>'
        + '  </div>'
        + '</div>'
        + '<div class="w22-dusts">' + kit.dustHtml + '</div>'
        + '<div class="wr-vignette"></div>';
    },
    setup: function (r) {
      r._stage = r.querySelector('.w22-stage');
      r._floor = r.querySelector('.w22-floor');
      r._marks = r.querySelector('.w22-marks');
      r._slab = r.querySelector('.w22-slab');
      r._real = r.querySelector('.w22-real');
      r._scroll = r.querySelector('.w22-scroll');
      r._wf = r.querySelector('.w22-wf');
      r._beam = r.querySelector('.w22-beam');
      r._btag = r.querySelector('.w22-beam-tag');
      r._pct = r.querySelector('.w22-pct');
      r._dusts = [].slice.call(r.querySelectorAll('.wf-dust'));
      r._opt = queryOpticalSweep(r, '.w22-opt');
    },
    tick: function (r, t, ctx) {
      var page = ctx.page;
      var FW = 660, FH = 412.5;
      var pGlide = seg(t, 0.0, 4.95, E.linear);
      var pFlat = seg(t, 4.95, 6.55, E.inOutCubic);
      var rx = lerp(35, 31, pGlide) * (1 - pFlat);
      var ry = lerp(-12, 5, pGlide) * (1 - pFlat);
      var ty = lerp(-6, 4, pGlide) * (1 - pFlat);
      var sc = lerp(1.00, 1.05, pGlide) * (1 - pFlat) + 1.24 * pFlat;
      r._stage.style.transform = 'translate3d(0,' + ty.toFixed(1) + 'px,0) rotateX(' + rx.toFixed(2) + 'deg) rotateY(' + ry.toFixed(2) + 'deg) scale(' + sc.toFixed(4) + ')';

      animateWireframeStrokes(r, t, 2.35);
      var envFade = 1 - seg(t, 4.55, 5.45, E.inOutCubic);
      r._floor.style.opacity = (seg(t, 0.05, 0.75, E.outCubic) * envFade).toFixed(3);
      r._marks.style.opacity = (seg(t, 0.75, 1.55, E.outCubic) * envFade).toFixed(3);

      // 垂直激光扫描显影束 (2.35 - 4.95s)：线框柔和落后 12% 才隐去，自然过渡零硬边
      var pScan = seg(t, 2.35, 4.95, E.inOutCubic);
      r._slab.style.opacity = seg(t, 2.20, 2.95, E.outCubic).toFixed(3);
      r._real.style.clipPath = 'inset(0 ' + ((1 - pScan) * 100).toFixed(2) + '% 0 0)';
      var wfTrail = clamp(pScan * 100 - 12, 0, 100);
      r._wf.style.clipPath = 'inset(0 0 0 ' + wfTrail.toFixed(2) + '%)';
      r._wf.style.opacity = (1 - seg(t, 4.80, 5.40, E.outCubic)).toFixed(3);

      var bx = pScan * FW;
      r._beam.style.transform = 'translateX(' + bx.toFixed(1) + 'px)';
      r._beam.style.opacity = (t >= 2.30 && t <= 5.02 ? Math.sin(clamp(inv(t, 2.30, 5.02)) * Math.PI) * 1.15 : 0).toFixed(3);
      var pctInt = Math.round(pScan * 100);
      r._btag.textContent = 'DEVELOP ' + pctInt + '%';
      r._pct.textContent = 'SCAN ' + (pctInt < 10 ? '0' : '') + pctInt + '%';

      updateOpticalSweep(r._opt, seg(t, 5.65, 6.95, E.inOutCubic), { intensity: 1.05, widthPx: FW, skewDeg: -22, darkPage: page.isDark });
      var hl = getHighlight(page);
      var targetScroll = hl.isCustom ? calcHighlightScroll(page, FW, FH - 8, 12) : 0;
      r._scroll.style.transform = 'translateY(' + (-targetScroll * seg(t, 5.85, 7.15, E.inOutCubic)).toFixed(2) + 'px)';
      var hlPin = r.querySelector('.wr-hl-pin');
      if (hlPin) hlPin.style.opacity = seg(t, 6.75, 7.35, E.outCubic).toFixed(3);

      animateDusts(r._dusts, t, 4.75, 5.85);
    }
  };

  /* ==========================================================================
     动效 23 · 爆炸分层 · 线框合体 (wireframe-exploded-layers) [线框美学]
     CAD 工业设计 Z 轴四层线框爆炸视图（底框/组件层/文字短横线层/磨砂实景层）磁吸合体 → 柔融显影 → 回正全幅
     ======================================================================== */
  var effect23 = {
    id: 'wireframe-exploded-layers',
    index: '23',
    group: 'wireframe',
    name: '爆炸分层 · 线框合体',
    en: 'CAD Exploded Z-Layers Wireframe Convergence',
    tag: '爆炸分层',
    dur: 8.0,
    rest: 2.35,
    refs: ['CAD Exploded View', 'Z 轴四层合体', '回正全幅'],
    summary: '工业设计 CAD 爆炸视图美学：网页在 Z 轴纵深被拆分为四层发光悬浮蓝图（底框网格 / DOM 组件线框 / 排版短横线 / 磨砂浮层）并以四角定位虚线串联；随后四层磁吸压合融为一体显影出高清实屏，并顺滑抬升回正全幅。',
    beats: [
      { t: 0.45, label: '四层纵深爆炸展开' },
      { t: 2.35, label: 'CAD 分层蓝图巡展' },
      { t: 4.10, label: 'Z 轴磁吸压合融屏' },
      { t: 5.85, label: '画面回正与光学扫光' },
      { t: 7.20, label: '全幅正视定格' }
    ],
    html: function (page, pal) {
      var FW = 660, FH = 412.5;
      var dk = !!pal.dark;
      var kit = buildWireframeKit(page, FW, FH, {
        strokeMain: dk ? 'rgba(250,245,235,.92)' : (pal.wireStroke || 'rgba(37,99,235,.78)'),
        strokeSub: dk ? 'rgba(251,191,36,.72)' : (pal.accent || '#2563EB'),
        strokeDash: dk ? 'rgba(167,243,208,.74)' : 'rgba(51,65,85,.56)',
      });
      var bg = pal.stageBg;
      return ''
        + '<style>'
        + '.w23-scene{position:absolute;inset:0;perspective:1340px;perspective-origin:50% 50%;}'
        + '.w23-stage{position:absolute;left:150px;top:93.75px;width:' + FW + 'px;height:' + FH + 'px;transform-style:preserve-3d;}'
        + '.w23-layer{position:absolute;inset:0;border-radius:14px;pointer-events:none;transform-style:preserve-3d;}'
        + '.w23-l0{background:' + (dk ? 'rgba(255,255,255,.03)' : 'rgba(255,255,255,.45)') + ';border:1px dashed ' + (dk ? 'rgba(255,255,255,.32)' : 'rgba(15,23,42,.26)') + ';'
        + 'background-image:linear-gradient(var(--wr-grid) 1px,transparent 1px),linear-gradient(90deg,var(--wr-grid) 1px,transparent 1px);background-size:32px 32px;}'
        + '.w23-l1{background:' + (dk ? 'rgba(251,191,36,.06)' : 'rgba(255,255,255,.55)') + ';border:1.2px solid ' + (pal.slabBorder || 'rgba(37,99,235,.45)') + ';box-shadow:0 12px 28px rgba(0,0,0,' + (dk ? '.28' : '.10') + ');' + (dk ? 'mix-blend-mode:screen;' : '') + '}'
        + '.w23-l2{background:' + (dk ? 'rgba(244,244,245,.045)' : 'rgba(255,255,255,.45)') + ';border:1.2px solid ' + (dk ? 'rgba(251,191,36,.48)' : 'rgba(15,23,42,.24)') + ';box-shadow:0 16px 34px rgba(0,0,0,' + (dk ? '.28' : '.08') + ');' + (dk ? 'mix-blend-mode:screen;' : '') + '}'
        + '.w23-ltag{position:absolute;right:-94px;padding:4px 8px;border-radius:6px;background:var(--wr-pill-bg);'
        + 'border:1px solid var(--wr-pill-bd);color:var(--wr-ink);font:700 9.5px/1 ui-monospace,monospace;letter-spacing:.1em;white-space:nowrap;}'
        + '.w23-l0 .w23-ltag{top:16px}.w23-l1 .w23-ltag{top:64px}.w23-l2 .w23-ltag{top:112px}'
        + '.w23-slab{position:absolute;inset:-4px;border-radius:16px;padding:4px;box-sizing:border-box;background:' + kit.bezelCol + ';'
        + 'box-shadow:0 28px 66px rgba(0,0,0,.55),inset 0 1px 0 rgba(255,255,255,.42);opacity:0;transform:translateZ(0px);}'
        + '.w23-scr{position:relative;width:100%;height:100%;border-radius:12px;overflow:hidden;background:var(--wr-page-bg);}'
        + '.w23-scr-in{width:100%;height:100%;opacity:0;}'
        + '.w23-scroll{width:' + FW + 'px;position:relative;}'
        + '.w23-pulse{position:absolute;inset:-10px;border-radius:20px;border:2px solid rgba(167,243,208,.85);'
        + 'box-shadow:0 0 36px rgba(79,191,166,.55);opacity:0;pointer-events:none;}'
        + '.w23-dusts{position:absolute;inset:0;pointer-events:none;z-index:18;}'
        + '.wf-dust{position:absolute;border-radius:50%;background:#fff;box-shadow:0 0 6px rgba(255,255,255,.7);opacity:0;}'
        + '</style>'
        + '<div class="wr-bg" style="background:' + bg + '"></div>'
        + '<div class="w23-scene">'
        + '  <div class="w23-stage">'
        + '    <div class="w23-layer w23-l0"><span class="w23-ltag">L0 · GRID</span></div>'
        + '    <div class="w23-slab">'
        + '      <div class="w23-scr"><div class="w23-scr-in"><div class="w23-scroll"><img class="wr-img-cover" src="' + page.images.desktopFull + '" alt="">' + highlightPinHtml(page, FW) + '</div></div>'
        + '      ' + opticalSweepHtml('w23-opt') + '</div>'
        + '    </div>'
        + '    <div class="w23-layer w23-l1"><svg width="' + FW + '" height="' + FH + '" viewBox="0 0 ' + FW + ' ' + FH + '">' + kit.outerRect + kit.svgComps + '</svg><span class="w23-ltag">L1 · LAYOUT</span></div>'
        + '    <div class="w23-layer w23-l2"><svg width="' + FW + '" height="' + FH + '" viewBox="0 0 ' + FW + ' ' + FH + '">' + kit.svgText + '</svg><span class="w23-ltag">L2 · TYPE</span></div>'
        + '    <div class="w23-pulse"></div>'
        + '  </div>'
        + '</div>'
        + '<div class="w23-dusts">' + kit.dustHtml + '</div>'
        + '<div class="wr-vignette"></div>';
    },
    setup: function (r) {
      r._stage = r.querySelector('.w23-stage');
      r._l0 = r.querySelector('.w23-l0');
      r._l1 = r.querySelector('.w23-l1');
      r._l2 = r.querySelector('.w23-l2');
      r._tags = [].slice.call(r.querySelectorAll('.w23-ltag'));
      r._slab = r.querySelector('.w23-slab');
      r._scrIn = r.querySelector('.w23-scr-in');
      r._scroll = r.querySelector('.w23-scroll');
      r._pulse = r.querySelector('.w23-pulse');
      r._dusts = [].slice.call(r.querySelectorAll('.wf-dust'));
      r._opt = queryOpticalSweep(r, '.w23-opt');
    },
    tick: function (r, t, ctx) {
      var page = ctx.page;
      var FW = 660, FH = 412.5;
      var pExplode = seg(t, 0.08, 1.45, E.outExpo);
      var pMerge = seg(t, 3.05, 4.75, E.inOutCubic);
      var pFlat = seg(t, 4.85, 6.55, E.inOutCubic);

      var rx = lerp(42, 38, pMerge) * (1 - pFlat);
      var ry = lerp(16, 10, pMerge) * (1 - pFlat);
      var rz = lerp(-8, -4, pMerge) * (1 - pFlat);
      var sc = lerp(0.92, 1.00, pMerge) * (1 - pFlat) + 1.24 * pFlat;
      r._stage.style.transform = 'scale(' + sc.toFixed(4) + ') rotateX(' + rx.toFixed(2) + 'deg) rotateY(' + ry.toFixed(2) + 'deg) rotateZ(' + rz.toFixed(2) + 'deg)';

      animateWireframeStrokes(r, t, 2.45);

      var spread = pExplode * (1 - pMerge);
      var wfFade = 1 - seg(t, 4.45, 5.40, E.inOutCubic);
      r._l0.style.transform = 'translate3d(0,' + (34 * spread).toFixed(1) + 'px,' + (-72 * spread).toFixed(1) + 'px)';
      r._l1.style.transform = 'translate3d(0,' + (-2 * spread).toFixed(1) + 'px,' + (24 * spread).toFixed(1) + 'px)';
      r._l2.style.transform = 'translate3d(0,' + (-38 * spread).toFixed(1) + 'px,' + (116 * spread).toFixed(1) + 'px)';
      r._l0.style.opacity = (clamp(pExplode * 1.4) * wfFade).toFixed(3);
      r._l1.style.opacity = (clamp(pExplode * 1.4) * wfFade).toFixed(3);
      r._l2.style.opacity = (clamp(pExplode * 1.4) * wfFade).toFixed(3);
      var tagOp = seg(t, 0.85, 1.55, E.outCubic) * (1 - seg(t, 3.60, 4.35, E.outCubic));
      for (var i = 0; i < r._tags.length; i++) r._tags[i].style.opacity = tagOp.toFixed(3);

      // 磁吸压合瞬间释放柔和融合光环 + 柔焦渐清显影出实屏
      var pPulse = seg(t, 4.35, 5.25, E.outExpo);
      r._pulse.style.opacity = (t >= 4.35 && t <= 5.25 ? Math.sin(pPulse * Math.PI) * 0.8 : 0).toFixed(3);
      r._pulse.style.transform = 'scale(' + lerp(0.98, 1.07, pPulse).toFixed(4) + ')';

      var pSlab = seg(t, 3.85, 4.85, E.inOutCubic);
      var pReal = seg(t, 4.10, 5.25, E.inOutCubic);
      r._slab.style.opacity = pSlab.toFixed(3);
      r._scrIn.style.opacity = pReal.toFixed(3);
      var bl = (1 - pReal) * 5.5;
      r._scrIn.style.filter = bl > 0.12 ? ('blur(' + bl.toFixed(2) + 'px)') : 'none';

      updateOpticalSweep(r._opt, seg(t, 5.55, 6.95, E.inOutCubic), { intensity: 1.05, widthPx: FW, skewDeg: -22, darkPage: page.isDark });
      var hl = getHighlight(page);
      var targetScroll = hl.isCustom ? calcHighlightScroll(page, FW, FH - 8, 12) : 0;
      r._scroll.style.transform = 'translateY(' + (-targetScroll * seg(t, 5.95, 7.25, E.inOutCubic)).toFixed(2) + 'px)';
      var hlPin = r.querySelector('.wr-hl-pin');
      if (hlPin) hlPin.style.opacity = seg(t, 6.85, 7.45, E.outCubic).toFixed(3);

      animateDusts(r._dusts, t, 4.85, 6.00);
    }
  };

  /* ==========================================================================
     动效 24 · 射线聚焦 · 局部实化 (wireframe-spotlight-materialize) [线框美学]
     全页发光线框自绘 → 环形光学显影圈游走巡检（圈内瞬变2×全彩实屏、圈外纯白线框）→ 光圈绽放铺满全屏 → 回正定格
     ======================================================================== */
  var effect24 = {
    id: 'wireframe-spotlight-materialize',
    index: '24',
    group: 'wireframe',
    name: '射线聚焦 · 局部实化',
    en: 'X-Ray Materialization Ring → Full Bloom',
    tag: '射线实化',
    dur: 8.0,
    rest: 3.15,
    refs: ['X-Ray Ring', '圈内实时实化', '全屏绽放回正'],
    summary: '极具科幻质感的“射线局部实化”表现：全页先自绘为极简建筑线框，随后一枚发光刻度圆环在蓝图上游走巡检——圆环内部瞬间显影出 2× 高清彩色实屏，环外保持纯白线框；最后光环由中心向全屏绽放并将画面平稳回正。',
    beats: [
      { t: 0.40, label: '全页建筑线框自绘' },
      { t: 2.35, label: '显影圆环落点 01' },
      { t: 3.85, label: '显影圆环游走 02' },
      { t: 5.35, label: '光环绽放全屏实化' },
      { t: 6.95, label: '画面回正高光定格' }
    ],
    html: function (page, pal) {
      var FW = 660, FH = 412.5;
      var kit = buildWireframeKit(page, FW, FH, {
        strokeMain: 'rgba(244,248,255,.92)',
        strokeSub: 'rgba(220,235,255,.58)',
        strokeDash: 'rgba(220,235,255,.46)',
      });
      var bg = page.isDark
        ? 'radial-gradient(ellipse 88% 72% at 50% 24%,#232833 0%,#10141c 56%,#06080c 100%)'
        : 'radial-gradient(ellipse 88% 72% at 50% 24%,#203044 0%,#101a28 56%,#070b12 100%)';
      return ''
        + '<style>'
        + '.w24-scene{position:absolute;inset:0;perspective:1260px;perspective-origin:50% 50%;}'
        + '.w24-stage{position:absolute;left:150px;top:93.75px;width:' + FW + 'px;height:' + FH + 'px;transform-style:preserve-3d;}'
        + '.w24-slab{position:absolute;inset:-4px;border-radius:16px;padding:4px;box-sizing:border-box;background:' + kit.bezelCol + ';'
        + 'box-shadow:0 28px 66px rgba(0,0,0,.55),inset 0 1px 0 rgba(255,255,255,.40);opacity:0;}'
        + '.w24-scr{position:relative;width:100%;height:100%;border-radius:12px;overflow:hidden;background:rgba(10,15,24,.94);}'
        + '.w24-real{position:absolute;inset:0;clip-path:circle(0px at 330px 206px);}'
        + '.w24-scroll{width:' + FW + 'px;position:relative;}'
        + '.w24-wf{position:absolute;inset:0;z-index:8;pointer-events:none;mix-blend-mode:screen;filter:drop-shadow(0 0 6px rgba(255,255,255,.28));}'
        /* 光学射线显影圆环 */
        + '.w24-ring{position:absolute;left:0;top:0;width:210px;height:210px;border-radius:50%;z-index:14;pointer-events:none;opacity:0;'
        + 'border:2px solid rgba(255,255,255,.92);box-shadow:0 0 26px rgba(125,211,252,.65),inset 0 0 18px rgba(125,211,252,.35);box-sizing:border-box;}'
        + '.w24-ring::after{content:"";position:absolute;inset:-9px;border-radius:50%;border:1px dashed rgba(186,230,253,.55);}'
        + '.w24-rtag{position:absolute;left:50%;bottom:-24px;transform:translateX(-50%);padding:3px 8px;border-radius:999px;'
        + 'background:rgba(8,14,24,.86);border:1px solid rgba(186,230,253,.45);color:#e0f2fe;font:700 9px/1 ui-monospace,monospace;white-space:nowrap;}'
        + '.w24-marks{position:absolute;left:0;right:0;top:-22px;display:flex;justify-content:space-between;pointer-events:none;opacity:0;'
        + 'font:600 9.5px/1 ui-monospace,monospace;letter-spacing:.14em;color:rgba(226,238,255,.72);border-bottom:1px solid rgba(255,255,255,.32);padding-bottom:4px;}'
        + '.w24-dusts{position:absolute;inset:0;pointer-events:none;z-index:18;}'
        + '.wf-dust{position:absolute;border-radius:50%;background:#fff;box-shadow:0 0 6px rgba(255,255,255,.7);opacity:0;}'
        + '</style>'
        + '<div class="wr-bg" style="background:' + bg + '"></div>'
        + '<div class="w24-scene">'
        + '  <div class="w24-stage">'
        + '    <div class="w24-marks"><span>X-RAY MATERIALIZE · 1440×900</span><span>LIVE LENS</span></div>'
        + '    <div class="w24-slab">'
        + '      <div class="w24-scr">'
        + '        <div class="w24-real"><div class="w24-scroll"><img class="wr-img-cover" src="' + page.images.desktopFull + '" alt="">' + highlightPinHtml(page, FW) + '</div></div>'
        + '        ' + opticalSweepHtml('w24-opt')
        + '      </div>'
        + '    </div>'
        + '    <div class="w24-wf">' + kit.fullSvg + '</div>'
        + '    <div class="w24-ring"><span class="w24-rtag">MATERIALIZE 1:1</span></div>'
        + '  </div>'
        + '</div>'
        + '<div class="w24-dusts">' + kit.dustHtml + '</div>'
        + '<div class="wr-vignette"></div>';
    },
    setup: function (r) {
      r._stage = r.querySelector('.w24-stage');
      r._marks = r.querySelector('.w24-marks');
      r._slab = r.querySelector('.w24-slab');
      r._real = r.querySelector('.w24-real');
      r._scroll = r.querySelector('.w24-scroll');
      r._wf = r.querySelector('.w24-wf');
      r._ring = r.querySelector('.w24-ring');
      r._dusts = [].slice.call(r.querySelectorAll('.wf-dust'));
      r._opt = queryOpticalSweep(r, '.w24-opt');
    },
    tick: function (r, t, ctx) {
      var page = ctx.page;
      var FW = 660, FH = 412.5;
      var pGlide = seg(t, 0.0, 5.10, E.linear);
      var pFlat = seg(t, 5.10, 6.75, E.inOutCubic);
      var rx = lerp(30, 26, pGlide) * (1 - pFlat);
      var sc = lerp(1.02, 1.06, pGlide) * (1 - pFlat) + 1.24 * pFlat;
      r._stage.style.transform = 'rotateX(' + rx.toFixed(2) + 'deg) scale(' + sc.toFixed(4) + ')';

      animateWireframeStrokes(r, t, 2.15);
      r._marks.style.opacity = (seg(t, 0.65, 1.45, E.outCubic) * (1 - seg(t, 4.95, 5.75, E.outCubic))).toFixed(3);
      r._slab.style.opacity = seg(t, 1.85, 2.45, E.outCubic).toFixed(3);

      // 显影圆环运动轨迹：落点1(左上) → 游走落点2(中右) → 居中绽放至全屏！
      var RKEYS = [
        { t: 0.00, cx: 195, cy: 155, rad: 0, rop: 0 },
        { t: 1.95, cx: 195, cy: 155, rad: 0, rop: 0 },
        { t: 2.55, cx: 195, cy: 155, rad: 105, rop: 1 },
        { t: 3.10, cx: 195, cy: 155, rad: 105, rop: 1 },
        { t: 4.10, cx: 465, cy: 255, rad: 112, rop: 1 },
        { t: 4.65, cx: 465, cy: 255, rad: 112, rop: 1 },
        { t: 5.15, cx: 330, cy: 206, rad: 120, rop: 1 },
        { t: 6.30, cx: 330, cy: 206, rad: 460, rop: 0 },
        { t: 8.00, cx: 330, cy: 206, rad: 460, rop: 0 },
      ];
      var rp = poseAt(RKEYS, t, ['cx', 'cy', 'rad', 'rop']);
      r._real.style.clipPath = 'circle(' + rp.rad.toFixed(1) + 'px at ' + rp.cx.toFixed(1) + 'px ' + rp.cy.toFixed(1) + 'px)';
      r._ring.style.opacity = rp.rop.toFixed(3);
      var d = Math.max(10, rp.rad * 2);
      r._ring.style.width = d.toFixed(1) + 'px';
      r._ring.style.height = d.toFixed(1) + 'px';
      r._ring.style.transform = 'translate(' + (rp.cx - rp.rad).toFixed(1) + 'px,' + (rp.cy - rp.rad).toFixed(1) + 'px)';

      r._wf.style.opacity = (1 - seg(t, 5.20, 6.15, E.inOutCubic)).toFixed(3);

      updateOpticalSweep(r._opt, seg(t, 5.95, 7.20, E.inOutCubic), { intensity: 1.05, widthPx: FW, skewDeg: -22, darkPage: page.isDark });
      var hl = getHighlight(page);
      var targetScroll = hl.isCustom ? calcHighlightScroll(page, FW, FH - 8, 12) : 0;
      r._scroll.style.transform = 'translateY(' + (-targetScroll * seg(t, 6.15, 7.45, E.inOutCubic)).toFixed(2) + 'px)';
      var hlPin = r.querySelector('.wr-hl-pin');
      if (hlPin) hlPin.style.opacity = seg(t, 7.05, 7.60, E.outCubic).toFixed(3);

      animateDusts(r._dusts, t, 5.25, 6.25);
    }
  };

  /* ==========================================================================
     动效 25 · 翻转显影 · 蓝图正反 (wireframe-coin-flip) [线框美学]
     双面晶玻制图板：正面逐笔自绘发光线框与文字短横线 → 180° 丝滑立体翻转（侧沿抓光）→ 背面直接呈现2×实屏并回正全幅
     ======================================================================== */
  var effect25 = {
    id: 'wireframe-coin-flip',
    index: '25',
    group: 'wireframe',
    name: '翻转显影 · 蓝图正反',
    en: 'Double-Sided Glass Drafting Plate 180° Flip',
    tag: '翻转显影',
    dur: 7.8,
    rest: 3.35,
    refs: ['Double-Sided Glass', '180° 蓝图翻转', '回正全幅'],
    summary: '双面水晶制图板创意转场：正面透明玻璃板在棚拍聚光下逐笔自绘精细建筑线框与短横线，随后整块玻璃板沿纵轴执行带阻尼的 180° 立体翻转——翻转瞬间侧面金属边闪耀高光，背面无缝显出 2× 高清实屏并稳稳回正全幅。',
    beats: [
      { t: 0.40, label: '正面玻璃蓝图自绘' },
      { t: 2.15, label: '蓝图满帧悬停' },
      { t: 3.45, label: '180° 立体翻转显影' },
      { t: 5.15, label: '正位光学玻璃扫光' },
      { t: 6.75, label: '全幅正视与高光定格' }
    ],
    html: function (page, pal) {
      var FW = 660, FH = 412.5;
      var kit = buildWireframeKit(page, FW, FH, {
        strokeMain: 'rgba(244,248,255,.94)',
        strokeSub: 'rgba(186,230,253,.62)',
        strokeDash: 'rgba(226,240,255,.50)',
      });
      var bg = page.isDark
        ? 'radial-gradient(ellipse 88% 72% at 50% 24%,#222833 0%,#0f141c 56%,#06080c 100%)'
        : 'radial-gradient(ellipse 88% 72% at 50% 24%,#203044 0%,#101a27 56%,#070b12 100%)';
      return ''
        + '<style>'
        + '.w25-scene{position:absolute;inset:0;perspective:1400px;perspective-origin:50% 50%;}'
        + '.w25-card{position:absolute;left:150px;top:93.75px;width:' + FW + 'px;height:' + FH + 'px;transform-style:preserve-3d;}'
        + '.w25-face{position:absolute;inset:-4px;border-radius:16px;padding:4px;box-sizing:border-box;backface-visibility:hidden;-webkit-backface-visibility:hidden;}'
        + '.w25-front{background:linear-gradient(155deg,rgba(255,255,255,.22),rgba(148,184,226,.08) 52%,rgba(255,255,255,.16));'
        + 'border:1.5px solid rgba(255,255,255,.38);box-shadow:0 30px 72px rgba(0,0,0,.55),inset 0 1px 0 rgba(255,255,255,.45);}'
        + '.w25-front-in{position:relative;width:100%;height:100%;border-radius:12px;overflow:hidden;'
        + 'background:linear-gradient(160deg,rgba(16,24,38,.78),rgba(8,13,22,.88));backdrop-filter:blur(10px);}'
        + '.w25-fgrid{position:absolute;inset:0;background-image:linear-gradient(rgba(255,255,255,.045) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,.045) 1px,transparent 1px);background-size:28px 28px;}'
        + '.w25-ftag{position:absolute;left:14px;bottom:12px;font:700 9.5px/1 ui-monospace,monospace;letter-spacing:.14em;color:rgba(186,230,253,.72);}'
        + '.w25-back{transform:rotateY(180deg);background:' + kit.bezelCol + ';box-shadow:0 30px 72px rgba(0,0,0,.58),inset 0 1px 0 rgba(255,255,255,.42);}'
        + '.w25-back-scr{position:relative;width:100%;height:100%;border-radius:12px;overflow:hidden;background:var(--wr-page-bg);}'
        + '.w25-scroll{width:' + FW + 'px;position:relative;}'
        + '.w25-back-wf{position:absolute;inset:0;z-index:8;pointer-events:none;mix-blend-mode:screen;opacity:0;}'
        + '.w25-dusts{position:absolute;inset:0;pointer-events:none;z-index:18;}'
        + '.wf-dust{position:absolute;border-radius:50%;background:#fff;box-shadow:0 0 6px rgba(255,255,255,.7);opacity:0;}'
        + '</style>'
        + '<div class="wr-bg" style="background:' + bg + '"></div>'
        + '<div class="w25-scene">'
        + '  <div class="w25-card">'
        + '    <div class="w25-face w25-front"><div class="w25-front-in"><div class="w25-fgrid"></div>' + kit.fullSvg + '<span class="w25-ftag">FRONT · WIREFRAME BLUEPRINT</span></div></div>'
        + '    <div class="w25-face w25-back"><div class="w25-back-scr">'
        + '      <div class="w25-scroll"><img class="wr-img-cover" src="' + page.images.desktopFull + '" alt="">' + highlightPinHtml(page, FW) + '</div>'
        + '      <div class="w25-back-wf">' + kit.fullSvg.replace(/stroke-dashoffset="[^"]*"/g, 'stroke-dashoffset="0"').replace(/opacity="0"/g, 'opacity="0.7"') + '</div>'
        + '      ' + opticalSweepHtml('w25-opt')
        + '    </div></div>'
        + '  </div>'
        + '</div>'
        + '<div class="w25-dusts">' + kit.dustHtml + '</div>'
        + '<div class="wr-vignette"></div>';
    },
    setup: function (r) {
      r._card = r.querySelector('.w25-card');
      r._bwf = r.querySelector('.w25-back-wf');
      r._scroll = r.querySelector('.w25-scroll');
      r._dusts = [].slice.call(r.querySelectorAll('.wf-dust'));
      r._opt = queryOpticalSweep(r, '.w25-opt');
    },
    tick: function (r, t, ctx) {
      var page = ctx.page;
      var FW = 660, FH = 412.5;
      var pIn = seg(t, 0.04, 0.65, E.outExpo);
      var pFlip = seg(t, 2.55, 4.65, E.inOutCubic);
      var pSettle = seg(t, 4.45, 5.65, E.outCubic);

      var ry = lerp(-20, 180, pFlip);
      var rx = lerp(18, 0, pFlip);
      var tz = -Math.sin(pFlip * Math.PI) * 90;
      var sc = lerp(0.88, 1.02, pIn) * (1 - pSettle) + 1.24 * pSettle;
      r._card.style.opacity = clamp(pIn * 1.5).toFixed(3);
      r._card.style.transform = 'translateZ(' + tz.toFixed(1) + 'px) scale(' + sc.toFixed(4) + ') rotateY(' + ry.toFixed(2) + 'deg) rotateX(' + rx.toFixed(2) + 'deg)';

      animateWireframeStrokes(r.querySelector('.w25-front'), t, 2.25);

      // 翻过 90° 刚显露背面时，留一丝极淡线框残影再 0.8s 内完全溶化，过渡丝滑高级
      r._bwf.style.opacity = (t >= 3.55 ? (1 - seg(t, 3.65, 4.85, E.outCubic)) * 0.52 : 0).toFixed(3);

      updateOpticalSweep(r._opt, seg(t, 4.75, 6.15, E.inOutCubic), { intensity: 1.08, widthPx: FW, skewDeg: -22, darkPage: page.isDark });
      var hl = getHighlight(page);
      var targetScroll = hl.isCustom ? calcHighlightScroll(page, FW, FH - 8, 12) : 0;
      r._scroll.style.transform = 'translateY(' + (-targetScroll * seg(t, 5.55, 7.00, E.inOutCubic)).toFixed(2) + 'px)';
      var hlPin = r.querySelector('.wr-hl-pin');
      if (hlPin) hlPin.style.opacity = seg(t, 6.60, 7.20, E.outCubic).toFixed(3);

      animateDusts(r._dusts, t, 4.45, 5.55);
    }
  };

  /* ==========================================================================
     动效 26 · 画廊装裱 · 艺术展墙推镜 (web-cr-editorial-frame) [艺术先锋]
     ======================================================================== */
  var effect26 = {
    id: 'web-cr-editorial-frame',
    index: '17',
    group: 'editorial',
    name: '画廊装裱 · 艺术展墙推镜',
    en: 'Gallery Mat Frame & Dolly',
    tag: '画廊装裱',
    dur: 7.4,
    rest: 4.2,
    refs: ['gallery-mat', 'exhibition-placard', 'smooth-dolly'],
    summary: '美术馆级双层卡纸装裱画框：网页被装入带暖白卡纸与细边框的展墙画框中，下方配极简展览铭牌，镜头柔光推近并平滑滚屏至高光焦点。',
    beats: [
      { t: 0.25, label: '画框升展' },
      { t: 1.35, label: '铭牌落位' },
      { t: 2.45, label: '镜面扫光' },
      { t: 4.10, label: '推镜滚屏' }
    ],
    html: function (page, pal) {
      var title = esc((page.title || page.host || 'Web Exhibition').slice(0, 34));
      var urlText = esc(formatDisplayUrl(page));
      var matBg = pal.dark ? 'linear-gradient(155deg,#1d2129,#15181f)' : 'linear-gradient(155deg,#ffffff,#f7f3eb)';
      var matBd = pal.dark ? 'rgba(255,255,255,.12)' : 'rgba(15,23,42,.10)';
      var innerBd = pal.dark ? 'rgba(255,255,255,.14)' : 'rgba(15,23,42,.12)';
      var placardBg = pal.dark ? 'rgba(22,25,33,.92)' : 'rgba(255,255,255,.94)';
      return ''
        + '<style>'
        + '.e26-cam{position:absolute;inset:0;transform-origin:50% 46%;will-change:transform;}'
        + '.e26-spot{position:absolute;left:50%;top:-120px;width:720px;height:420px;margin-left:-360px;border-radius:50%;'
        + 'background:radial-gradient(ellipse at 50% 40%,rgba(255,255,255,' + (pal.dark ? '.10' : '.55') + '),transparent 70%);pointer-events:none;opacity:0;}'
        + '.e26-mat{position:absolute;left:108px;top:36px;width:744px;height:452px;padding:24px 26px;box-sizing:border-box;'
        + 'border-radius:10px;background:' + matBg + ';border:1px solid ' + matBd + ';'
        + 'box-shadow:' + (pal.dark ? '0 34px 80px rgba(0,0,0,.62),inset 0 1px 0 rgba(255,255,255,.08)' : '0 30px 72px rgba(24,20,16,.14),0 6px 18px rgba(24,20,16,.06),inset 0 1px 0 #fff') + ';'
        + 'opacity:0;will-change:transform,opacity;}'
        + '.e26-bevel{position:relative;width:100%;height:100%;border-radius:6px;overflow:hidden;background:var(--wr-page-bg);'
        + 'border:1px solid ' + innerBd + ';box-shadow:inset 0 2px 10px rgba(0,0,0,' + (pal.dark ? '.45' : '.08') + ');}'
        + '.e26-scroll{width:690px;position:relative;will-change:transform;}'
        + '.e26-placard{position:absolute;left:50%;bottom:30px;transform:translateX(-50%);display:flex;align-items:center;gap:14px;'
        + 'padding:10px 18px;border-radius:10px;background:' + placardBg + ';border:1px solid ' + matBd + ';'
        + 'box-shadow:0 12px 30px rgba(0,0,0,' + (pal.dark ? '.40' : '.08') + ');opacity:0;will-change:transform,opacity;}'
        + '.e26-bar{width:3px;height:26px;border-radius:2px;background:var(--wr-accent);flex:0 0 auto;}'
        + '.e26-pcol{display:flex;flex-direction:column;gap:3px;}'
        + '.e26-ptitle{font:700 13px/1.15 -apple-system,BlinkMacSystemFont,"PingFang SC","Segoe UI",sans-serif;color:var(--wr-ink);max-width:440px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}'
        + '.e26-purl{font:500 10.5px/1 ui-monospace,SFMono-Regular,Consolas,monospace;color:var(--wr-ink-sub);letter-spacing:.03em;display:flex;align-items:center;gap:6px;}'
        + '.e26-num{font:700 10px/1 ui-monospace,monospace;letter-spacing:.14em;color:var(--wr-ink-quiet);padding-left:10px;border-left:1px solid ' + matBd + ';}'
        + '</style>'
        + '<div class="wr-bg" style="background:' + pal.stageBg + '"></div>'
        + '<div class="e26-cam">'
        + '  <div class="e26-spot"></div>'
        + '  <div class="e26-mat">'
        + '    <div class="e26-bevel">'
        + '      <div class="e26-scroll"><img class="wr-img-cover" src="' + page.images.desktopFull + '" alt="">' + highlightPinHtml(page, 690) + '</div>'
        + '      ' + opticalSweepHtml('e26-opt')
        + '    </div>'
        + '  </div>'
        + '  <div class="e26-placard">'
        + '    <span class="e26-bar"></span>'
        + '    ' + faviconHtml(page, 18)
        + '    <div class="e26-pcol">'
        + '      <div class="e26-ptitle">' + title + '</div>'
        + '      <div class="e26-purl">' + urlText + '</div>'
        + '    </div>'
        + '    <span class="e26-num">NO. 01</span>'
        + '  </div>'
        + '</div>'
        + '<div class="wr-vignette"></div>';
    },
    setup: function (r) {
      r._cam = r.querySelector('.e26-cam');
      r._spot = r.querySelector('.e26-spot');
      r._mat = r.querySelector('.e26-mat');
      r._scroll = r.querySelector('.e26-scroll');
      r._placard = r.querySelector('.e26-placard');
      r._opt = queryOpticalSweep(r, '.e26-opt');
      r._pin = r.querySelector('.wr-hl-pin');
    },
    tick: function (r, t, ctx) {
      var page = ctx.page;
      var pMat = seg(t, 0.05, 1.05, E.outExpo);
      var pPlac = seg(t, 0.85, 1.65, E.outCubic);
      var pDolly = seg(t, 2.30, 4.60, E.inOutCubic);
      var pRelax = seg(t, 5.10, 6.05, E.inOutCubic);
      var pScr = seg(t, 2.75, 4.75, E.inOutCubic);

      r._spot.style.opacity = clamp(pMat * 1.1).toFixed(3);
      r._mat.style.opacity = clamp(pMat * 1.4).toFixed(3);
      r._mat.style.transform = 'translateY(' + lerp(36, 0, pMat).toFixed(2) + 'px) scale(' + lerp(0.92, 1, pMat).toFixed(4) + ')';

      r._placard.style.opacity = pPlac.toFixed(3);
      r._placard.style.transform = 'translate(-50%,' + lerp(16, 0, pPlac).toFixed(2) + 'px)';

      var sc = lerp(1, 1.11, pDolly) - 0.04 * pRelax;
      var cy = lerp(0, 14, pDolly) - 6 * pRelax;
      r._cam.style.transform = 'translateY(' + cy.toFixed(2) + 'px) scale(' + sc.toFixed(4) + ')';

      var targetScroll = calcHighlightScroll(page, 690, 402, 40);
      r._scroll.style.transform = 'translateY(' + (-targetScroll * pScr).toFixed(2) + 'px)';
      if (r._pin) r._pin.style.opacity = seg(t, 4.15, 4.85, E.outCubic).toFixed(3);

      updateOpticalSweep(r._opt, seg(t, 1.85, 3.25, E.inOutCubic), { intensity: 1.0, widthPx: 690, skewDeg: -20, darkPage: page.isDark });
    }
  };

  /* ==========================================================================
     动效 27 · 杂志跨页 · 左标右屏导览 (web-cr-split-magazine) [艺术先锋]
     ======================================================================== */
  var effect27 = {
    id: 'web-cr-split-magazine',
    index: '18',
    group: 'editorial',
    name: '杂志跨页 · 左标右屏导览',
    en: 'Editorial Magazine Split Showcase',
    tag: '杂志跨页',
    dur: 7.6,
    rest: 3.8,
    refs: ['editorial-split', 'typography-hero', 'browser-expand'],
    summary: '先锋杂志跨页版式：左侧大标题排印展示网站名称、域名与高光说明，右侧圆角浏览器窗平滑滑入并巡航滚屏，尾段可顺滑展宽聚焦全貌。',
    beats: [
      { t: 0.25, label: '左栏排版' },
      { t: 1.10, label: '右窗入场' },
      { t: 2.55, label: '巡航滚屏' },
      { t: 4.65, label: '展宽全景' }
    ],
    html: function (page, pal) {
      var hl = getHighlight(page);
      var title = esc(page.title || page.host || 'Web Showcase');
      var urlText = esc(formatDisplayUrl(page));
      var noteTitle = esc((hl.title || '核心亮点导览').slice(0, 24));
      var noteSub = esc((hl.note || '实时网页高光区域平滑定位展示').slice(0, 38));
      var cardBg = pal.dark ? 'rgba(255,255,255,.06)' : 'rgba(255,255,255,.82)';
      var cardBd = pal.dark ? 'rgba(255,255,255,.12)' : 'rgba(15,23,42,.10)';
      return ''
        + '<style>'
        + '.e27-left{position:absolute;left:42px;top:64px;width:286px;height:472px;display:flex;flex-direction:column;justify-content:center;gap:16px;z-index:4;will-change:transform,opacity;}'
        + '.e27-kicker{display:inline-flex;align-items:center;gap:7px;align-self:flex-start;padding:5px 11px;border-radius:999px;'
        + 'background:' + cardBg + ';border:1px solid ' + cardBd + ';font:700 10px/1 ui-monospace,monospace;letter-spacing:.12em;color:var(--wr-accent);}'
        + '.e27-kdot{width:6px;height:6px;border-radius:50%;background:var(--wr-accent);}'
        + '.e27-h1{font:800 24px/1.25 -apple-system,BlinkMacSystemFont,"PingFang SC","Segoe UI",sans-serif;letter-spacing:-.025em;color:var(--wr-ink);margin:0;word-break:break-word;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;}'
        + '.e27-rule{width:46px;height:4px;border-radius:2px;background:var(--wr-accent);}'
        + '.e27-url{display:inline-flex;align-items:center;gap:8px;padding:8px 12px;border-radius:10px;background:' + cardBg + ';border:1px solid ' + cardBd + ';'
        + 'font:500 11px/1.2 ui-monospace,SFMono-Regular,Consolas,monospace;color:var(--wr-ink-sub);overflow:hidden;max-width:100%;box-sizing:border-box;}'
        + '.e27-url span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}'
        + '.e27-note{padding:12px 14px;border-radius:12px;background:' + cardBg + ';border:1px solid ' + cardBd + ';border-left:3px solid var(--wr-accent);}'
        + '.e27-nt{font:700 12.5px/1.3 -apple-system,BlinkMacSystemFont,"PingFang SC",sans-serif;color:var(--wr-ink);margin-bottom:4px;}'
        + '.e27-ns{font:400 11px/1.45 -apple-system,BlinkMacSystemFont,"PingFang SC",sans-serif;color:var(--wr-ink-sub);}'
        + '.e27-win{position:absolute;left:354px;top:52px;width:566px;height:496px;border-radius:16px;overflow:hidden;z-index:6;'
        + 'background:var(--wr-chrome-bg);border:1px solid var(--wr-chrome-bd);box-shadow:var(--wr-shadow);opacity:0;will-change:left,width,transform,opacity;}'
        + '.e27-bar{height:38px;padding:0 14px;display:flex;align-items:center;gap:10px;background:var(--wr-chrome-bg);border-bottom:1px solid var(--wr-chrome-bd);box-sizing:border-box;}'
        + '.e27-pill{flex:1;height:24px;border-radius:7px;padding:0 10px;display:flex;align-items:center;gap:6px;background:rgba(127,148,184,.12);'
        + 'font:500 10.5px/1 ui-monospace,monospace;color:var(--wr-chrome-muted);overflow:hidden;white-space:nowrap;}'
        + '.e27-vp{position:relative;width:100%;height:458px;overflow:hidden;background:var(--wr-page-bg);}'
        + '.e27-scroll{width:100%;position:relative;will-change:transform;}'
        + '</style>'
        + '<div class="wr-bg" style="background:' + pal.stageBg + '"></div>'
        + '<div class="e27-left">'
        + '  <div class="e27-kicker"><span class="e27-kdot"></span>WEB FEATURE</div>'
        + '  <h2 class="e27-h1">' + title + '</h2>'
        + '  <div class="e27-rule"></div>'
        + '  <div class="e27-url">' + faviconHtml(page, 15) + '<span>' + urlText + '</span></div>'
        + '  <div class="e27-note"><div class="e27-nt">' + noteTitle + '</div><div class="e27-ns">' + noteSub + '</div></div>'
        + '</div>'
        + '<div class="e27-win">'
        + '  <div class="e27-bar"><div class="wr-tl"><i></i><i></i><i></i></div><div class="e27-pill">' + LOCK_SVG + '<span>' + urlText + '</span></div></div>'
        + '  <div class="e27-vp">'
        + '    <div class="e27-scroll"><img class="wr-img-cover" src="' + page.images.desktopFull + '" alt="">' + highlightPinHtml(page, 566) + '</div>'
        + '    ' + opticalSweepHtml('e27-opt')
        + '  </div>'
        + '</div>'
        + '<div class="wr-vignette"></div>';
    },
    setup: function (r) {
      r._left = r.querySelector('.e27-left');
      r._win = r.querySelector('.e27-win');
      r._scroll = r.querySelector('.e27-scroll');
      r._opt = queryOpticalSweep(r, '.e27-opt');
      r._pin = r.querySelector('.wr-hl-pin');
    },
    tick: function (r, t, ctx) {
      var page = ctx.page;
      var pL = seg(t, 0.05, 1.05, E.outExpo);
      var pW = seg(t, 0.45, 1.50, E.outExpo);
      var pScr = seg(t, 2.20, 4.35, E.inOutCubic);
      var pExp = seg(t, 4.85, 6.15, E.inOutCubic);

      r._left.style.opacity = clamp(pL * (1 - pExp * 1.15)).toFixed(3);
      r._left.style.transform = 'translateX(' + (lerp(-34, 0, pL) - 48 * pExp).toFixed(2) + 'px)';

      var winL = lerp(354, 72, pExp);
      var winW = lerp(566, 816, pExp);
      r._win.style.left = winL.toFixed(1) + 'px';
      r._win.style.width = winW.toFixed(1) + 'px';
      r._win.style.opacity = clamp(pW * 1.4).toFixed(3);
      r._win.style.transform = 'translateX(' + lerp(54, 0, pW).toFixed(2) + 'px) scale(' + lerp(0.95, 1, pW).toFixed(4) + ')';

      var targetScroll = calcHighlightScroll(page, winW, 458, 30);
      r._scroll.style.transform = 'translateY(' + (-targetScroll * pScr).toFixed(2) + 'px)';
      if (r._pin) {
        var scaleRatio = winW / 566;
        r._pin.style.transformOrigin = '0 0';
        r._pin.style.transform = 'scale(' + scaleRatio.toFixed(4) + ')';
        r._pin.style.opacity = seg(t, 3.25, 3.95, E.outCubic).toFixed(3);
      }

      updateOpticalSweep(r._opt, seg(t, 1.55, 2.95, E.inOutCubic), { intensity: 1.0, widthPx: winW, skewDeg: -22, darkPage: page.isDark });
    }
  };

  /* ==========================================================================
     动效 28 · 多屏叠牌 · 扇形洗牌展屏 (web-cr-card-deck) [艺术先锋]
     ======================================================================== */
  var effect28 = {
    id: 'web-cr-card-deck',
    index: '19',
    group: 'editorial',
    name: '多屏叠牌 · 扇形洗牌展屏',
    en: 'Multi-Device Card Fan Deal',
    tag: '扇形叠牌',
    dur: 7.6,
    rest: 4.2,
    refs: ['card-fan', 'desktop-mobile-highlight', 'spring-deal'],
    summary: '桌面主屏、移动端预览与高光特写三卡如扑克牌般扇形弹性展开，随后副卡收拢归位，主浏览器大屏居中锁定并滚屏呈现细节。',
    beats: [
      { t: 0.35, label: '叠牌落位' },
      { t: 1.35, label: '三卡扇展' },
      { t: 3.15, label: '主屏居中' },
      { t: 4.85, label: '高光巡航' }
    ],
    html: function (page, pal) {
      var mobImg = page.images.mobileHero || page.images.desktopHero;
      var urlText = esc(formatDisplayUrl(page));
      return ''
        + '<style>'
        + '.e28-stage{position:absolute;inset:0;perspective:1300px;}'
        + '.e28-side{position:absolute;top:116px;border-radius:16px;overflow:hidden;background:var(--wr-chrome-bg);'
        + 'border:1px solid var(--wr-chrome-bd);box-shadow:var(--wr-shadow);opacity:0;will-change:transform,opacity;}'
        + '.e28-mob{left:64px;width:214px;height:386px;z-index:4;}'
        + '.e28-mob-bar{height:24px;display:flex;align-items:center;justify-content:center;background:var(--wr-chrome-bg);border-bottom:1px solid var(--wr-chrome-bd);}'
        + '.e28-mob-notch{width:46px;height:6px;border-radius:99px;background:rgba(127,148,184,.28);}'
        + '.e28-mob-vp{width:214px;height:362px;overflow:hidden;background:var(--wr-page-bg);}'
        + '.e28-det{right:58px;width:274px;height:348px;top:132px;z-index:4;}'
        + '.e28-det-hd{height:30px;padding:0 12px;display:flex;align-items:center;justify-content:space-between;background:var(--wr-chrome-bg);'
        + 'border-bottom:1px solid var(--wr-chrome-bd);font:700 10px/1 ui-monospace,monospace;letter-spacing:.08em;color:var(--wr-accent);}'
        + '.e28-det-vp{width:274px;height:318px;overflow:hidden;background:var(--wr-page-bg);}'
        + '.e28-main{position:absolute;left:94px;top:52px;width:772px;height:496px;border-radius:16px;overflow:hidden;z-index:8;'
        + 'background:var(--wr-chrome-bg);border:1px solid var(--wr-chrome-bd);box-shadow:var(--wr-shadow);opacity:0;will-change:transform,opacity;}'
        + '.e28-bar{height:38px;padding:0 14px;display:flex;align-items:center;gap:10px;background:var(--wr-chrome-bg);border-bottom:1px solid var(--wr-chrome-bd);box-sizing:border-box;}'
        + '.e28-url{flex:1;height:24px;border-radius:999px;padding:0 12px;display:flex;align-items:center;gap:6px;background:rgba(127,148,184,.12);'
        + 'font:500 11px/1 ui-monospace,monospace;color:var(--wr-chrome-muted);overflow:hidden;white-space:nowrap;}'
        + '.e28-vp{position:relative;width:772px;height:458px;overflow:hidden;background:var(--wr-page-bg);}'
        + '.e28-scroll{width:772px;position:relative;will-change:transform;}'
        + '</style>'
        + '<div class="wr-bg" style="background:' + pal.stageBg + '"></div>'
        + '<div class="e28-stage">'
        + '  <div class="e28-side e28-mob">'
        + '    <div class="e28-mob-bar"><span class="e28-mob-notch"></span></div>'
        + '    <div class="e28-mob-vp"><img class="wr-img-cover" src="' + mobImg + '" alt=""></div>'
        + '  </div>'
        + '  <div class="e28-side e28-det">'
        + '    <div class="e28-det-hd"><span>HIGHLIGHT ZOOM</span><span>2× HD</span></div>'
        + '    <div class="e28-det-vp">' + highlightCropHtml(page, 274, 318) + '</div>'
        + '  </div>'
        + '  <div class="e28-main">'
        + '    <div class="e28-bar"><div class="wr-tl"><i></i><i></i><i></i></div><div class="e28-url">' + faviconHtml(page, 13) + '<span>' + urlText + '</span></div></div>'
        + '    <div class="e28-vp">'
        + '      <div class="e28-scroll"><img class="wr-img-cover" src="' + page.images.desktopFull + '" alt="">' + highlightPinHtml(page, 772) + '</div>'
        + '      ' + opticalSweepHtml('e28-opt')
        + '    </div>'
        + '  </div>'
        + '</div>'
        + '<div class="wr-vignette"></div>';
    },
    setup: function (r) {
      r._mob = r.querySelector('.e28-mob');
      r._det = r.querySelector('.e28-det');
      r._main = r.querySelector('.e28-main');
      r._scroll = r.querySelector('.e28-scroll');
      r._opt = queryOpticalSweep(r, '.e28-opt');
      r._pin = r.querySelector('.wr-hl-pin');
    },
    tick: function (r, t, ctx) {
      var page = ctx.page;
      var pDrop = seg(t, 0.04, 1.00, E.outBack);
      var pFan = seg(t, 0.85, 2.05, E.outBack);
      var pTuck = seg(t, 3.30, 4.45, E.inOutCubic);
      var pScr = seg(t, 4.55, 6.45, E.inOutCubic);

      var fanAmt = pFan * (1 - pTuck);
      var mainSc = lerp(0.76, 1.0, pTuck) * lerp(0.84, 1.0, clamp(pDrop));
      var mainY = lerp(50, 0, clamp(pDrop)) + lerp(0, -4, pTuck);
      r._main.style.opacity = clamp(pDrop * 1.4).toFixed(3);
      r._main.style.transform = 'translateY(' + mainY.toFixed(2) + 'px) scale(' + mainSc.toFixed(4) + ')';

      r._mob.style.opacity = clamp(pDrop * (1 - pTuck * 0.92)).toFixed(3);
      r._mob.style.transform = 'translateX(' + lerp(160, -14, fanAmt).toFixed(1) + 'px) translateY(' + lerp(28, 8, fanAmt).toFixed(1) + 'px) rotate(' + lerp(0, -10, fanAmt).toFixed(2) + 'deg) scale(' + lerp(0.82, 0.96, fanAmt).toFixed(4) + ')';

      r._det.style.opacity = clamp(pDrop * (1 - pTuck * 0.92)).toFixed(3);
      r._det.style.transform = 'translateX(' + lerp(-160, 12, fanAmt).toFixed(1) + 'px) translateY(' + lerp(28, 12, fanAmt).toFixed(1) + 'px) rotate(' + lerp(0, 9.5, fanAmt).toFixed(2) + 'deg) scale(' + lerp(0.82, 0.96, fanAmt).toFixed(4) + ')';

      var targetScroll = calcHighlightScroll(page, 772, 458, 30);
      r._scroll.style.transform = 'translateY(' + (-targetScroll * pScr).toFixed(2) + 'px)';
      if (r._pin) r._pin.style.opacity = seg(t, 4.90, 5.55, E.outCubic).toFixed(3);

      updateOpticalSweep(r._opt, seg(t, 3.15, 4.55, E.inOutCubic), { intensity: 1.04, widthPx: 772, skewDeg: -22, darkPage: page.isDark });
    }
  };

  /* ==========================================================================
     动效 29 · 灵动胶囊 · 流体弹性展窗 (web-cr-dynamic-island) [艺术先锋]
     ======================================================================== */
  var effect29 = {
    id: 'web-cr-dynamic-island',
    index: '20',
    group: 'editorial',
    name: '灵动胶囊 · 流体弹性展窗',
    en: 'Dynamic Island Fluid Unfold',
    tag: '灵动胶囊',
    dur: 7.4,
    rest: 4.0,
    refs: ['dynamic-island', 'fluid-morph', 'clean-shell'],
    summary: '顶部悬浮灵动岛胶囊先横向拉伸显露域名状态，随后零残留流体垂展为完整悬浮浏览器大屏，扫光亮面并优雅滚动至高光区。',
    beats: [
      { t: 0.25, label: '胶囊浮现' },
      { t: 1.05, label: '横向延展' },
      { t: 1.95, label: '流体展屏' },
      { t: 4.15, label: '高光滚屏' }
    ],
    html: function (page, pal) {
      var host = esc(page.host || 'web.studio');
      var urlText = esc(formatDisplayUrl(page));
      return ''
        + '<style>'
        + '.e29-shell{position:absolute;left:50%;top:44px;transform:translateX(-50%);overflow:hidden;'
        + 'background:var(--wr-chrome-bg);border:1px solid var(--wr-chrome-bd);box-shadow:var(--wr-shadow);isolation:isolate;opacity:0;will-change:width,height,border-radius,transform,opacity;}'
        + '.e29-top{height:44px;padding:0 16px;display:flex;align-items:center;justify-content:space-between;gap:12px;'
        + 'background:var(--wr-chrome-bg);border-bottom:1px solid transparent;box-sizing:border-box;white-space:nowrap;}'
        + '.e29-id{display:flex;align-items:center;gap:8px;min-width:0;}'
        + '.e29-live{width:7px;height:7px;border-radius:50%;background:#10b981;box-shadow:0 0 8px rgba(16,185,129,.65);flex:0 0 auto;}'
        + '.e29-host{font:600 12px/1 ui-monospace,SFMono-Regular,Consolas,monospace;color:var(--wr-chrome-tx);overflow:hidden;text-overflow:ellipsis;}'
        + '.e29-meta{font:600 10.5px/1 ui-monospace,monospace;color:var(--wr-chrome-muted);opacity:0;display:flex;align-items:center;gap:8px;}'
        + '.e29-vp{position:relative;width:824px;height:466px;overflow:hidden;background:var(--wr-page-bg);opacity:0;will-change:opacity;}'
        + '.e29-scroll{width:824px;position:relative;will-change:transform;}'
        + '.e29-chip{position:absolute;right:68px;bottom:24px;opacity:0;}'
        + '</style>'
        + '<div class="wr-bg" style="background:' + pal.stageBg + '"></div>'
        + '<div class="e29-shell">'
        + '  <div class="e29-top">'
        + '    <div class="e29-id"><span class="e29-live"></span>' + faviconHtml(page, 16) + '<span class="e29-host">' + host + '</span></div>'
        + '    <div class="e29-meta"><span>' + urlText + '</span><div class="wr-tl"><i></i><i></i><i></i></div></div>'
        + '  </div>'
        + '  <div class="e29-vp">'
        + '    <div class="e29-scroll"><img class="wr-img-cover" src="' + page.images.desktopFull + '" alt="">' + highlightPinHtml(page, 824) + '</div>'
        + '    ' + opticalSweepHtml('e29-opt')
        + '  </div>'
        + '</div>'
        + '<div class="wr-badge e29-chip"><span class="dot"></span><span>' + host + '</span></div>'
        + '<div class="wr-vignette"></div>';
    },
    setup: function (r) {
      r._shell = r.querySelector('.e29-shell');
      r._top = r.querySelector('.e29-top');
      r._meta = r.querySelector('.e29-meta');
      r._vp = r.querySelector('.e29-vp');
      r._scroll = r.querySelector('.e29-scroll');
      r._chip = r.querySelector('.e29-chip');
      r._opt = queryOpticalSweep(r, '.e29-opt');
      r._pin = r.querySelector('.wr-hl-pin');
    },
    tick: function (r, t, ctx) {
      var page = ctx.page;
      var pIn = seg(t, 0.04, 0.68, E.outBack);
      var pWide = seg(t, 0.78, 1.75, E.inOutCubic);
      var pOpen = seg(t, 1.65, 2.85, E.outExpo);
      var pScr = seg(t, 3.70, 5.95, E.inOutCubic);

      var w = lerp(230, 824, pWide);
      var h = lerp(44, 510, pOpen);
      var rad = lerp(22, 16, pOpen);
      var topY = lerp(246, 44, pOpen);

      r._shell.style.opacity = clamp(pIn * 1.4).toFixed(3);
      r._shell.style.width = w.toFixed(1) + 'px';
      r._shell.style.height = h.toFixed(1) + 'px';
      r._shell.style.top = topY.toFixed(1) + 'px';
      r._shell.style.borderRadius = rad.toFixed(1) + 'px';
      r._shell.style.transform = 'translateX(-50%) scale(' + lerp(0.86, 1, clamp(pIn)).toFixed(4) + ')';

      r._top.style.borderBottomColor = pOpen > 0.15 ? 'var(--wr-chrome-bd)' : 'transparent';
      r._meta.style.opacity = seg(t, 1.15, 1.70, E.outCubic).toFixed(3);
      r._vp.style.opacity = seg(t, 1.50, 2.25, E.outCubic).toFixed(3);

      var targetScroll = calcHighlightScroll(page, 824, 466, 28);
      r._scroll.style.transform = 'translateY(' + (-targetScroll * pScr).toFixed(2) + 'px)';
      if (r._pin) r._pin.style.opacity = seg(t, 4.45, 5.10, E.outCubic).toFixed(3);

      var pChip = seg(t, 2.35, 2.95, E.outCubic);
      r._chip.style.opacity = pChip.toFixed(3);
      r._chip.style.transform = 'translateY(' + lerp(10, 0, pChip).toFixed(1) + 'px)';

      updateOpticalSweep(r._opt, seg(t, 2.25, 3.60, E.inOutCubic), { intensity: 1.02, widthPx: 824, skewDeg: -22, darkPage: page.isDark });
    }
  };

  /* ==========================================================================
     动效 30 · Bento 便当格 · 多视角拼盘 (web-cr-bento-showcase) [艺术先锋]
     ======================================================================== */
  var effect30 = {
    id: 'web-cr-bento-showcase',
    index: '21',
    group: 'editorial',
    name: 'Bento 便当格 · 多视角拼盘',
    en: 'Bento Grid Multi-View Showcase',
    tag: 'Bento 拼盘',
    dur: 7.6,
    rest: 4.2,
    refs: ['apple-bento', 'multi-tile', 'highlight-zoom'],
    summary: '现代苹果风 Bento 便当格四联拼盘：同时呈现桌面实时滚屏、手机端预览、站点品牌卡与高光细节放大窗，错峰弹入层次分明。',
    beats: [
      { t: 0.35, label: '主屏弹入' },
      { t: 1.15, label: '四格聚齐' },
      { t: 2.55, label: '双屏联动' },
      { t: 4.65, label: '特写点亮' }
    ],
    html: function (page, pal) {
      var hl = getHighlight(page);
      var mobImg = page.images.mobileHero || page.images.desktopHero;
      var title = esc(page.title || page.host || 'Web Studio');
      var host = esc(page.host || 'web.studio');
      var hlLabel = esc((hl.title || '局部特写').slice(0, 18));
      var tileBg = pal.dark ? 'rgba(20,23,31,.92)' : 'rgba(255,255,255,.94)';
      var tileBd = pal.dark ? 'rgba(255,255,255,.11)' : 'rgba(15,23,42,.09)';
      return ''
        + '<style>'
        + '.e30-tile{position:absolute;border-radius:16px;overflow:hidden;background:' + tileBg + ';border:1px solid ' + tileBd + ';'
        + 'box-shadow:var(--wr-shadow);opacity:0;will-change:transform,opacity;}'
        + '.e30-a{left:36px;top:36px;width:596px;height:372px;}'
        + '.e30-b{right:36px;top:36px;width:276px;height:372px;}'
        + '.e30-c{left:36px;bottom:36px;width:328px;height:140px;padding:18px 20px;box-sizing:border-box;display:flex;flex-direction:column;justify-content:space-between;}'
        + '.e30-d{right:36px;bottom:36px;width:544px;height:140px;}'
        + '.e30-hd{height:32px;padding:0 12px;display:flex;align-items:center;justify-content:space-between;background:var(--wr-chrome-bg);border-bottom:1px solid var(--wr-chrome-bd);box-sizing:border-box;}'
        + '.e30-hlabel{font:700 10px/1 ui-monospace,monospace;letter-spacing:.08em;color:var(--wr-chrome-muted);}'
        + '.e30-avp{position:relative;width:596px;height:340px;overflow:hidden;background:var(--wr-page-bg);}'
        + '.e30-ascroll{width:596px;position:relative;will-change:transform;}'
        + '.e30-bvp{position:relative;width:276px;height:340px;overflow:hidden;background:var(--wr-page-bg);}'
        + '.e30-bscroll{width:276px;position:relative;will-change:transform;}'
        + '.e30-ctop{display:flex;align-items:center;gap:10px;}'
        + '.e30-cbadge{margin-left:auto;padding:4px 9px;border-radius:999px;background:rgba(127,148,184,.14);font:700 9.5px/1 ui-monospace,monospace;color:var(--wr-accent);}'
        + '.e30-ctitle{font:800 19px/1.2 -apple-system,BlinkMacSystemFont,"PingFang SC","Segoe UI",sans-serif;color:var(--wr-ink);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}'
        + '.e30-chost{font:500 11px/1 ui-monospace,monospace;color:var(--wr-ink-sub);}'
        + '.e30-dvp{position:relative;width:544px;height:140px;overflow:hidden;background:var(--wr-page-bg);}'
        + '.e30-dtag{position:absolute;left:12px;top:10px;z-index:5;padding:5px 10px;border-radius:999px;background:var(--wr-accent);color:#fff;'
        + 'font:700 10px/1 -apple-system,BlinkMacSystemFont,"PingFang SC",ui-monospace,sans-serif;letter-spacing:.04em;box-shadow:0 6px 16px rgba(0,0,0,.22);}'
        + '</style>'
        + '<div class="wr-bg" style="background:' + pal.stageBg + '"></div>'
        + '<div class="e30-tile e30-a">'
        + '  <div class="e30-hd"><div class="wr-tl"><i></i><i></i><i></i></div><span class="e30-hlabel">DESKTOP · LIVE VIEW</span></div>'
        + '  <div class="e30-avp">'
        + '    <div class="e30-ascroll"><img class="wr-img-cover" src="' + page.images.desktopFull + '" alt="">' + highlightPinHtml(page, 596) + '</div>'
        + '    ' + opticalSweepHtml('e30-opt')
        + '  </div>'
        + '</div>'
        + '<div class="e30-tile e30-b">'
        + '  <div class="e30-hd"><span class="e30-hlabel">MOBILE</span><span class="e30-hlabel" style="color:var(--wr-accent)">● 9:16</span></div>'
        + '  <div class="e30-bvp"><div class="e30-bscroll"><img class="wr-img-cover" src="' + mobImg + '" alt=""></div></div>'
        + '</div>'
        + '<div class="e30-tile e30-c">'
        + '  <div class="e30-ctop">' + faviconHtml(page, 22) + '<span class="e30-cbadge">BENTO</span></div>'
        + '  <div><div class="e30-ctitle">' + title + '</div><div class="e30-chost">' + host + '</div></div>'
        + '</div>'
        + '<div class="e30-tile e30-d">'
        + '  <div class="e30-dvp">'
        + '    <span class="e30-dtag">✦ ' + hlLabel + '</span>'
        + '    ' + highlightCropHtml(page, 544, 140)
        + '  </div>'
        + '</div>'
        + '<div class="wr-vignette"></div>';
    },
    setup: function (r) {
      r._a = r.querySelector('.e30-a');
      r._b = r.querySelector('.e30-b');
      r._c = r.querySelector('.e30-c');
      r._d = r.querySelector('.e30-d');
      r._as = r.querySelector('.e30-ascroll');
      r._bs = r.querySelector('.e30-bscroll');
      r._opt = queryOpticalSweep(r, '.e30-opt');
      r._pin = r.querySelector('.wr-hl-pin');
    },
    tick: function (r, t, ctx) {
      var page = ctx.page;
      var pA = seg(t, 0.05, 0.85, E.outBack);
      var pB = seg(t, 0.28, 1.08, E.outBack);
      var pC = seg(t, 0.48, 1.25, E.outBack);
      var pD = seg(t, 0.68, 1.48, E.outBack);
      var pScr = seg(t, 2.05, 4.35, E.inOutCubic);
      var pPopD = Math.sin(seg(t, 4.35, 5.75, E.inOutCubic) * Math.PI);

      r._a.style.opacity = clamp(pA * 1.4).toFixed(3);
      r._a.style.transform = 'translateY(' + lerp(28, 0, clamp(pA)).toFixed(2) + 'px) scale(' + lerp(0.92, 1, pA).toFixed(4) + ')';

      r._b.style.opacity = clamp(pB * 1.4).toFixed(3);
      r._b.style.transform = 'translateX(' + lerp(26, 0, clamp(pB)).toFixed(2) + 'px) scale(' + lerp(0.92, 1, pB).toFixed(4) + ')';

      r._c.style.opacity = clamp(pC * 1.4).toFixed(3);
      r._c.style.transform = 'translateY(' + lerp(24, 0, clamp(pC)).toFixed(2) + 'px) scale(' + lerp(0.92, 1, pC).toFixed(4) + ')';

      r._d.style.opacity = clamp(pD * 1.4).toFixed(3);
      r._d.style.transform = 'translateY(' + (lerp(24, 0, clamp(pD)) - 5 * pPopD).toFixed(2) + 'px) scale(' + (lerp(0.92, 1, pD) + 0.025 * pPopD).toFixed(4) + ')';

      var targetScroll = calcHighlightScroll(page, 596, 340, 24);
      r._as.style.transform = 'translateY(' + (-targetScroll * pScr).toFixed(2) + 'px)';
      r._bs.style.transform = 'translateY(' + (-64 * pScr).toFixed(2) + 'px)';
      if (r._pin) r._pin.style.opacity = seg(t, 3.65, 4.30, E.outCubic).toFixed(3);

      updateOpticalSweep(r._opt, seg(t, 1.65, 3.10, E.inOutCubic), { intensity: 1.0, widthPx: 596, skewDeg: -20, darkPage: page.isDark });
    }
  };

  /* 精选 21 式高质感网页展示动效（每式分配专属视觉世界，新增 5 式艺术先锋创意风格） */
  var CURATED_WEB_THEMES = {
    'url-pill-unfold':          'cream',
    'oblique-rise-flatten':     'studio',
    'slice-curtain-assemble':   'sunset',
    'isometric-layer-fanout':   'aurora',
    'cam-refocus-swing':        'mint',
    'cam-macro-dolly-glide':    'cream',
    'cam-magnifier-roi-lift':   'studio',
    'decon-skeleton-then-type': 'bauhaus',
    'decon-magnetic-puzzle':    'sunset',
    'decon-layer-compose':      'mint',
    'creative-origami-unfold':  'cream',
    'creative-macbook-studio':  'studio',
    'creative-liquid-refract':  'aurora',
    'web-cr-editorial-frame':   'cream',
    'web-cr-split-magazine':    'bauhaus',
    'web-cr-card-deck':         'sunset',
    'web-cr-dynamic-island':    'studio',
    'web-cr-bento-showcase':    'aurora',
    'willphan-wireframe-reveal':'studio',
    'wireframe-blueprint-wipe': 'aurora',
    'wireframe-exploded-layers':'graphite',
  };
  var EFFECTS = [
    effect01, effect02, effect03, effect04,
    effect06, effect07, effect09,
    effect12, effect13, effect14,
    effect16, effect19, effect20,
    effect26, effect27, effect28, effect29, effect30,
    effect21, effect22, effect23
  ];
  for (var ei = 0; ei < EFFECTS.length; ei++) {
    EFFECTS[ei].index = (ei + 1 < 10 ? '0' : '') + (ei + 1);
    EFFECTS[ei].defaultTheme = CURATED_WEB_THEMES[EFFECTS[ei].id] || 'cream';
  }

  /* 挂载任意动效到目标容器（自动等比适配容器尺寸，支持 seek / rebind） */
  function mountEffect(container, effect, page, options) {
    options = options || {};
    var stageMode = options.stageMode || 'auto';
    var pal = getPalette(page, stageMode, effect);

    container.innerHTML = '';
    var root = document.createElement('div');
    root.className = 'wr-root';
    if (global.HaloStageThemes) global.HaloStageThemes.applyVars(root, pal);
    root.style.setProperty('--wr-accent', pal.accent);
    root.style.setProperty('--wr-grid', pal.gridLine);
    root.style.setProperty('--wr-dot', pal.dotColor);
    root.style.setProperty('--wr-chrome-bg', pal.chromeBg);
    root.style.setProperty('--wr-chrome-bd', pal.chromeBorder);
    root.style.setProperty('--wr-chrome-tx', pal.chromeText);
    root.style.setProperty('--wr-chrome-muted', pal.chromeMuted);
    root.style.setProperty('--wr-pill-bg', pal.pillBg);
    root.style.setProperty('--wr-pill-bd', pal.pillBorder);
    root.style.setProperty('--wr-ink', pal.ink);
    root.style.setProperty('--wr-ink-sub', pal.inkSub);
    root.style.setProperty('--wr-ink-quiet', pal.inkQuiet);
    root.style.setProperty('--wr-shadow', pal.cardShadow);
    root.style.setProperty('--wr-page-bg', pal.pageBg);

    var atmoCss = global.HaloStageThemes ? global.HaloStageThemes.getBackdropCss() : '';
    root.innerHTML = '<style>' + SHARED_CSS + '\n' + atmoCss + '</style>' + effect.html(page, pal);
    if (global.HaloStageThemes) {
      var bgEl = root.querySelector('.wr-bg, .w22-bg');
      if (bgEl) bgEl.insertAdjacentHTML('afterbegin', global.HaloStageThemes.buildBackdropHtml(pal));
    }
    if (options.transparent) root.classList.add('wr-alpha');
    container.appendChild(root);

    effect.setup(root, { page: page, palette: pal });

    var supportsZoom = typeof CSS !== 'undefined' && CSS.supports && CSS.supports('zoom', '1.25');
    function fit() {
      var rect = container.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      var k = Math.min(rect.width / W, rect.height / H);
      var ox = (rect.width - W * k) / 2;
      var oy = (rect.height - H * k) / 2;
      root.style.position = 'absolute';
      if (supportsZoom && k >= 0.85) {
        // ★ 大尺寸舞台（主画布/全屏影院）使用原生 CSS zoom：
        //   强制浏览器按真实屏幕物理分辨率重新光栅化字体与 2880px 无损截图，彻底消灭 transform:scale 拉伸发虚！
        root.style.transform = 'none';
        root.style.zoom = k.toFixed(5);
        root.style.left = (ox / k).toFixed(2) + 'px';
        root.style.top = (oy / k).toFixed(2) + 'px';
      } else {
        // 小缩略卡片（k < 0.85）走 transform 降采样，性能极顺且本身就是超采样
        root.style.zoom = '';
        root.style.left = ox.toFixed(2) + 'px';
        root.style.top = oy.toFixed(2) + 'px';
        root.style.transform = 'scale(' + k.toFixed(5) + ')';
      }
    }
    fit();

    var ro = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(fit);
      ro.observe(container);
    }

    var ctx = { page: page, palette: pal };
    function seek(t) {
      var clampedT = ((t % effect.dur) + effect.dur) % effect.dur;
      if (t >= effect.dur) clampedT = effect.dur;
      if (t <= 0) clampedT = 0;
      effect.tick(root, clampedT, ctx);
    }

    seek(options.initialTime != null ? options.initialTime : effect.rest);

    return {
      root: root,
      effect: effect,
      fit: fit,
      seek: seek,
      setTransparent: function (on) { root.classList.toggle('wr-alpha', !!on); },
      destroy: function () {
        if (ro) ro.disconnect();
        container.innerHTML = '';
      }
    };
  }

  global.WebRevealEngine = {
    W: W,
    H: H,
    EFFECTS: EFFECTS,
    getById: function (id) {
      for (var i = 0; i < EFFECTS.length; i++) if (EFFECTS[i].id === id) return EFFECTS[i];
      return EFFECTS[0];
    },
    mountEffect: mountEffect,
    getPalette: getPalette,
    getFocusBoxes: getFocusBoxes,
    getHighlight: getHighlight,
    highlightCropHtml: highlightCropHtml,
  };
})(typeof window !== 'undefined' ? window : globalThis);
