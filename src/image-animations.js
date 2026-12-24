/* ============================================================================
   ImageMotionEngine v2 · 15 式元素拆解 + 3D 镜头叙事创意动效引擎
   ----------------------------------------------------------------------------
   彻底告别“整张图当平面卡片旋转”的平庸做法！
   由 ImageElementParser 将任意图片实时拆解为：
     · 干净背景底图层 (cleanBgSrc)
     · N 个独立去底透明元素精灵层 (brand / headline / subhead / cta / badge / hero / phone)
   再通过 3D 虚拟摄影机 + 元素级独立出场编排，驱动 24 式极具创意的 60fps 确定性动效：
     · 镜头叙事 (im-choreo) : 01–05  导演分镜推轨 / Z轴真视差穿行 / 交互点击引爆大片 / 景深呼吸换焦 / 重力踩点冲击
     · 空间解构 (im-decon)  : 06–10  蓝图线框实体化 / 零件爆裂磁吸 / 暗房逐区霓虹点亮 / 双翼3D展厅 / 战术HUD准星锁定
     · 视觉风格 (im-style)  : 11–14  杂志几何掀幕 / 失重浮岛着陆 / 潮酷抽帧拼贴 / 史诗全元素合奏
     · MG 动画  (im-mg)     : 15–19  色块推幕弹入 / 果冻弹跳波纹 / 矢量轨道滑入 / 流体光圈绽放 / 扁平节奏律动
     · 玻璃线框 (im-wire)   : 20–24  线框玻璃厚壁晶板 / 蓝图玻璃激光扫描 / 玻璃分层Z轴合体 / 射线晶镜实化 / 水晶翻转显影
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
    outQuint: function (t) { t = clamp(t); return 1 - Math.pow(1 - t, 5); },
    outExpo: function (t) { t = clamp(t); return t >= 1 ? 1 : 1 - Math.pow(2, -10 * t); },
    inOutQuart: function (t) {
      t = clamp(t);
      return t < 0.5 ? 8 * t * t * t * t : 1 - Math.pow(-2 * t + 2, 4) / 2;
    },
    outBack: function (t) {
      t = clamp(t);
      var c1 = 1.65, c3 = c1 + 1;
      return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
    },
    outElasticSoft: function (t) {
      t = clamp(t);
      if (t <= 0 || t >= 1) return t;
      return Math.pow(2, -9 * t) * Math.sin((t * 10 - 0.75) * (2 * Math.PI / 3)) * 0.25 + 1;
    },
  };

  function seg(t, t0, t1, easeFn) {
    return (easeFn || E.outCubic)(inv(t, t0, t1));
  }

  /* 多关键帧平滑摄影机插值 */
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
        var ease = b.ease || E.inOutCubic;
        var p = ease(inv(t, a.t, b.t));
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

  function hexToRgba(hex, alpha) {
    var h = String(hex || '#28d2a0').replace('#', '').trim();
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    if (h.length !== 6) return 'rgba(40,210,160,' + alpha + ')';
    var r = parseInt(h.slice(0, 2), 16);
    var g = parseInt(h.slice(2, 4), 16);
    var b = parseInt(h.slice(4, 6), 16);
    return 'rgba(' + r + ',' + g + ',' + b + ',' + alpha + ')';
  }

  function getImagePalette(media, stageMode, effect) {
    var compiled = media && media._compiled;
    var fallback = (effect && effect.defaultTheme) || 'cream';
    var customAcc = (media && media.accent) || '#2563EB';
    var th = global.HaloStageThemes
      ? global.HaloStageThemes.resolve(stageMode, fallback, customAcc)
      : {
          id: 'cream', dark: false, accent: '#D97706', accentSoft: 'rgba(217,119,6,0.16)', accentGlow: 'rgba(217,119,6,0.34)',
          bg: 'linear-gradient(150deg,#FBF6ED 0%,#F4E9D8 55%,#EFE0CA 100%)',
          gridLine: 'rgba(120,86,48,0.08)', dotColor: 'rgba(138,96,52,0.20)',
          ink: '#231A12', inkSub: '#5C4A38', inkQuiet: '#8C7660',
          wireStroke: 'rgba(166,98,36,0.72)', wireGlow: 'rgba(217,119,6,0.26)',
        };
    var bgHex = (compiled && compiled.bg && compiled.bg.hex) || (th.dark ? '#141312' : '#f8f5ef');
    return Object.assign({}, th, { bgHex: bgHex });
  }

  /* 计算海报舞台尺寸（画布内留出极少量安全呼吸边距，支持 16:10 满幅与原比例） */
  function fitPoster(media) {
    var mw = Math.max(1, Number((media && media.width) || 1024));
    var mh = Math.max(1, Number((media && media.height) || 768));
    var fitMode = (media && media.fitMode) || 'smart';
    if (fitMode === 'cover') {
      return { w: W, h: H, x: 0, y: 0, aspect: mw / mh };
    }
    var maxW = 816, maxH = 576;
    var ratio = mw / mh;
    var w = maxW, h = w / ratio;
    if (h > maxH) { h = maxH; w = h * ratio; }
    return {
      w: Math.round(w),
      h: Math.round(h),
      x: Math.round((W - w) / 2),
      y: Math.round((H - h) / 2),
      aspect: ratio,
    };
  }

  /* 获取已解析的语义图层列表（若尚未编译则自动优雅降级为内置定位） */
  function getLayers(media) {
    if (media && media._compiled && Array.isArray(media._compiled.layers) && media._compiled.layers.length) {
      return media._compiled.layers;
    }
    var parser = global.ImageElementParser;
    if (parser && media && media.src) {
      var c = parser.compileMediaLayers(media);
      if (c && c.layers && c.layers.length) {
        media._compiled = c;
        return c.layers;
      }
    }
    var fallback = (parser && media && media.id === 'demo-cover')
      ? parser.getDemoCoverElements()
      : [
          { id: 'el-1', role: 'brand',    label: '顶部标志', x: 0.05, y: 0.05, w: 0.22, h: 0.09, z: 36 },
          { id: 'el-2', role: 'headline', label: '主标题',   x: 0.04, y: 0.22, w: 0.44, h: 0.14, z: 68 },
          { id: 'el-3', role: 'subhead',  label: '副标题',   x: 0.04, y: 0.36, w: 0.40, h: 0.12, z: 82 },
          { id: 'el-4', role: 'cta',      label: '交互胶囊', x: 0.04, y: 0.50, w: 0.42, h: 0.11, z: 96 },
          { id: 'el-5', role: 'badge',    label: '数据徽章', x: 0.04, y: 0.65, w: 0.35, h: 0.14, z: 54 },
          { id: 'el-6', role: 'hero',     label: '核心视觉', x: 0.47, y: 0.25, w: 0.49, h: 0.60, z: 60 },
        ];
    return fallback;
  }

  function getCleanBg(media) {
    if (media && media._compiled && media._compiled.cleanBgSrc) {
      return media._compiled.cleanBgSrc;
    }
    return (media && media.src) || '';
  }

  /* 查找指定语义角色元素（便于通用化适配任意图片） */
  function findRole(layers, roles, fallbackIdx) {
    for (var r = 0; r < roles.length; r++) {
      for (var i = 0; i < layers.length; i++) {
        if (layers[i].role === roles[r]) return { el: layers[i], idx: i };
      }
    }
    var idx = Math.min(Math.max(0, fallbackIdx || 0), layers.length - 1);
    return { el: layers[idx], idx: idx };
  }

  /* 摄影机聚焦到指定元素中心所需的 (tx, ty) 偏移（在未缩放海报坐标系下） */
  function camFocus(el, fit, zoom) {
    if (!el) return { tx: 0, ty: 0, s: 1 };
    var cx = el.x + el.w * 0.5;
    var cy = el.y + el.h * 0.5;
    return {
      tx: (0.5 - cx) * fit.w * zoom,
      ty: (0.5 - cy) * fit.h * zoom,
      s: zoom,
    };
  }

  function applyCam(el, tx, ty, tz, rx, ry, rz, sc) {
    var flat = Math.abs(rx) < 0.02 && Math.abs(ry) < 0.02 && Math.abs(rz) < 0.02 && Math.abs(tz) < 0.1;
    if (flat) {
      if (Math.abs(tx) < 0.1 && Math.abs(ty) < 0.1 && Math.abs(sc - 1) < 0.0005) {
        el.style.transform = 'none';
      } else {
        el.style.transform = 'translate(' + tx.toFixed(1) + 'px,' + ty.toFixed(1) + 'px) scale(' + sc.toFixed(4) + ')';
      }
      return;
    }
    el.style.transform = 'translate3d(' + tx.toFixed(1) + 'px,' + ty.toFixed(1) + 'px,' + tz.toFixed(1) + 'px) rotateX(' + rx.toFixed(2) + 'deg) rotateY(' + ry.toFixed(2) + 'deg) rotateZ(' + rz.toFixed(2) + 'deg) scale(' + sc.toFixed(4) + ')';
  }

  function applyEl(el, tx, ty, tz, rx, ry, rz, sc, op) {
    if (!el) return;
    applyCam(el, tx || 0, ty || 0, tz || 0, rx || 0, ry || 0, rz || 0, sc == null ? 1 : sc);
    if (op != null) el.style.opacity = clamp(op, 0, 1).toFixed(3);
  }

  /* 构建标准分层海报舞台 HTML（干净底图 + N 个独立去底精灵层 + 可选前景覆盖层） */
  function buildSceneHtml(media, pal, opts) {
    opts = opts || {};
    var fit = fitPoster(media);
    var layers = getLayers(media);
    var cleanBg = getCleanBg(media);
    var hiSrc = (media && media._compiled && media._compiled.enhancedSrc) || (media && media.src) || '';

    var layersHtml = layers.map(function (el, i) {
      var ux = el.cx != null ? el.cx : el.x;
      var uy = el.cy != null ? el.cy : el.y;
      var uw = el.cw != null ? el.cw : el.w;
      var uh = el.ch != null ? el.ch : el.h;
      var lx = (ux * fit.w).toFixed(2);
      var ly = (uy * fit.h).toFixed(2);
      var lw = (uw * fit.w).toFixed(2);
      var lh = (uh * fit.h).toFixed(2);
      var innerImg = el.spriteSrc
        ? '<img class="im-sp-img" src="' + el.spriteSrc + '" alt="">'
        : '<img class="im-sp-crop" src="' + hiSrc + '" alt="" style="left:' + (-ux * fit.w).toFixed(2) + 'px;top:' + (-uy * fit.h).toFixed(2) + 'px;width:' + fit.w + 'px;height:' + fit.h + 'px">';
      return '<div class="im-el" data-i="' + i + '" data-role="' + esc(el.role || 'el') + '" style="left:' + lx + 'px;top:' + ly + 'px;width:' + lw + 'px;height:' + lh + 'px;z-index:' + (10 + i) + '">'
        + '<div class="im-el-in">'
        + (opts.withShadow ? '<div class="im-el-sh"></div>' : '')
        + (opts.withGlow ? '<div class="im-el-glow"></div>' : '')
        + innerImg
        + (opts.withRgb ? '<img class="im-sp-r" src="' + (el.spriteSrc || hiSrc) + '" alt=""><img class="im-sp-c" src="' + (el.spriteSrc || hiSrc) + '" alt="">' : '')
        + (opts.withWire ? '<div class="im-el-wire"><span class="im-el-wtag im-mono">' + esc((el.role || 'EL').toUpperCase() + ' · 0' + (i + 1)) + '</span><i></i><i></i><i></i><i></i></div>' : '')
        + '</div></div>';
    }).join('');

    var atmoHtml = global.HaloStageThemes ? global.HaloStageThemes.buildBackdropHtml(pal) : '<div class="im-grid"></div>';
    return '<div class="im-bg">' + atmoHtml
      + '<div class="im-glow im-bg-g1" style="width:540px;height:360px;left:210px;top:120px;background:' + pal.accentSoft + ';opacity:.42"></div>'
      + '</div>'
      + (opts.withDust ? dustHtml(16) : '')
      + '<div class="im-stage">'
      + '  <div class="im-cam" style="left:' + fit.x + 'px;top:' + fit.y + 'px;width:' + fit.w + 'px;height:' + fit.h + 'px">'
      + '    <div class="im-plate">'
      + '      <img class="im-plate-img" src="' + cleanBg + '" alt="">'
      + '      <div class="im-plate-dim"></div>'
      + '    </div>'
      + '    <div class="im-layers">' + layersHtml + '</div>'
      + (opts.camExtraHtml || '')
      + sheenHtml('im-cam-sheen')
      + '    <div class="im-plate-rim"></div>'
      + '  </div>'
      + (opts.stageExtraHtml || '')
      + '</div>';
  }

  function cacheScene(r, media) {
    r._fit = fitPoster(media);
    r._layersData = getLayers(media);
    r._cam = r.querySelector('.im-cam');
    r._plate = r.querySelector('.im-plate');
    r._plateDim = r.querySelector('.im-plate-dim');
    r._els = Array.prototype.slice.call(r.querySelectorAll('.im-el'));
    r._ins = r._els.map(function (el) { return el.querySelector('.im-el-in'); });
    r._imgs = r._els.map(function (el) { return el.querySelector('.im-sp-img, .im-sp-crop'); });
    r._wires = r._els.map(function (el) { return el.querySelector('.im-el-wire'); });
    r._glows = r._els.map(function (el) { return el.querySelector('.im-el-glow'); });
    r._shs = r._els.map(function (el) { return el.querySelector('.im-el-sh'); });
    r._rs = r._els.map(function (el) { return el.querySelector('.im-sp-r'); });
    r._cs = r._els.map(function (el) { return el.querySelector('.im-sp-c'); });
    r._sheen = r.querySelector('.im-cam-sheen');
    r._dusts = r.querySelectorAll('.im-dust');
  }

  function sheenHtml(cls) {
    return '<div class="im-sheen ' + (cls || '') + '">'
      + '<div class="im-sh-wide"></div><div class="im-sh-core"></div><div class="im-sh-prism"></div>'
      + '</div>';
  }
  function tickSheen(el, pos, intensity) {
    if (!el) return;
    var op = clamp(intensity == null ? 0 : intensity, 0, 1);
    el.style.opacity = op.toFixed(3);
    if (op <= 0.002) return;
    el.style.transform = 'translateX(' + lerp(-120, 120, pos).toFixed(1) + '%) skewX(-22deg)';
  }

  function dustHtml(count) {
    var out = '<div class="im-dusts">';
    for (var i = 0; i < count; i++) {
      var x = ((i * 73 + 19) % 92) + 4;
      var y = ((i * 47 + 23) % 86) + 7;
      var sz = 2 + (i % 3) * 1.4;
      out += '<i class="im-dust" style="left:' + x + '%;top:' + y + '%;width:' + sz + 'px;height:' + sz + 'px"></i>';
    }
    return out + '</div>';
  }
  function tickDusts(r, t, intensity) {
    var nodes = r._dusts;
    if (!nodes || !nodes.length) return;
    var base = clamp(intensity == null ? 0.6 : intensity, 0, 1);
    for (var i = 0; i < nodes.length; i++) {
      var ph = i * 1.37;
      var dx = Math.sin(t * 0.85 + ph) * 16;
      var dy = -((t * 18 + i * 25) % 90) + 45;
      var op = (0.3 + 0.7 * (0.5 + 0.5 * Math.sin(t * 2.2 + ph))) * base;
      nodes[i].style.transform = 'translate3d(' + dx.toFixed(1) + 'px,' + dy.toFixed(1) + 'px,0)';
      nodes[i].style.opacity = op.toFixed(3);
    }
  }

  /* ---------- 共享样式 ---------- */
  var SHARED_CSS = [
    '.im-root{position:relative;width:960px;height:600px;overflow:hidden;user-select:none;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;color:var(--im-ink);transform-origin:0 0;background:transparent}',
    '.im-root *{box-sizing:border-box}',
    '.im-bg{position:absolute;inset:0;background:var(--im-bg);overflow:hidden}',
    '.im-grid{position:absolute;inset:0;background-image:linear-gradient(var(--im-grid) 1px,transparent 1px),linear-gradient(90deg,var(--im-grid) 1px,transparent 1px);background-size:40px 40px}',
    '.im-glow{position:absolute;border-radius:50%;filter:blur(74px);pointer-events:none}',
    '.im-stage{position:absolute;inset:0;perspective:1350px;transform-style:preserve-3d;overflow:hidden}',
    '.im-cam{position:absolute;transform-style:preserve-3d;transform-origin:50% 50%}',
    '.im-plate{position:absolute;inset:0;border-radius:14px;overflow:hidden;box-shadow:0 28px 80px rgba(0,0,0,.55);transform-style:preserve-3d}',
    '.im-plate-img{display:block;width:100%;height:100%;object-fit:fill;pointer-events:none}',
    '.im-plate-dim{position:absolute;inset:0;background:#03080b;opacity:0;pointer-events:none}',
    '.im-plate-rim{position:absolute;inset:0;border-radius:14px;border:1px solid rgba(110,242,212,.22);box-shadow:inset 0 1px 0 rgba(255,255,255,.18);pointer-events:none;z-index:60}',
    '.im-layers{position:absolute;inset:0;transform-style:preserve-3d}',
    '.im-el{position:absolute;transform-style:preserve-3d}',
    '.im-el-in{position:relative;width:100%;height:100%;transform-style:preserve-3d;overflow:visible}',
    '.im-sp-img{display:block;width:100%;height:100%;object-fit:fill;pointer-events:none}',
    '.im-sp-crop{position:absolute;max-width:none;pointer-events:none}',
    '.im-sp-r,.im-sp-c{position:absolute;inset:0;width:100%;height:100%;object-fit:fill;mix-blend-mode:screen;opacity:0;pointer-events:none}',
    '.im-sp-r{filter:sepia(1) hue-rotate(-52deg) saturate(4.2) brightness(.9)}',
    '.im-sp-c{filter:sepia(1) hue-rotate(132deg) saturate(4.2) brightness(.95)}',
    '.im-el-sh{position:absolute;inset:8% 6% -8% 6%;border-radius:18px;background:radial-gradient(ellipse,rgba(0,0,0,.52),transparent 74%);filter:blur(22px);transform:translateZ(-24px);opacity:0;pointer-events:none}',
    '.im-el-glow{position:absolute;inset:-14px;border-radius:18px;background:radial-gradient(ellipse,var(--im-accent-glow),transparent 72%);filter:blur(18px);opacity:0;pointer-events:none;mix-blend-mode:screen}',
    '.im-el-wire{position:absolute;inset:-3px;border:1.5px dashed rgba(68,242,206,.82);border-radius:8px;background:rgba(12,48,54,.22);box-shadow:0 0 18px rgba(48,228,188,.22),inset 0 0 18px rgba(48,228,188,.12);opacity:0;pointer-events:none;z-index:5}',
    '.im-el-wire i{position:absolute;width:10px;height:10px;border-color:#72ffdf;border-style:solid;border-width:0}',
    '.im-el-wire i:nth-child(2){left:-2px;top:-2px;border-left-width:2px;border-top-width:2px}',
    '.im-el-wire i:nth-child(3){right:-2px;top:-2px;border-right-width:2px;border-top-width:2px}',
    '.im-el-wire i:nth-child(4){left:-2px;bottom:-2px;border-left-width:2px;border-bottom-width:2px}',
    '.im-el-wire i:nth-child(5){right:-2px;bottom:-2px;border-right-width:2px;border-bottom-width:2px}',
    '.im-el-wtag{position:absolute;left:4px;top:-19px;font-size:9.5px;letter-spacing:.1em;color:#72ffdf;background:rgba(5,18,22,.88);padding:2px 6px;border-radius:4px;border:1px solid rgba(72,240,202,.42);white-space:nowrap}',
    '.im-sheen{position:absolute;inset:-25% -40%;pointer-events:none;z-index:55;opacity:0;mix-blend-mode:screen;will-change:transform,opacity}',
    '.im-sh-wide{position:absolute;top:0;bottom:0;left:34%;width:32%;background:linear-gradient(90deg,transparent,rgba(255,255,255,.15),rgba(110,255,226,.22),rgba(255,255,255,.12),transparent);filter:blur(14px)}',
    '.im-sh-core{position:absolute;top:0;bottom:0;left:47%;width:7%;background:linear-gradient(90deg,transparent,rgba(255,255,255,.65),transparent);filter:blur(2px)}',
    '.im-sh-prism{position:absolute;top:0;bottom:0;left:53%;width:4%;background:linear-gradient(90deg,rgba(70,245,212,.45),rgba(120,180,255,.28),transparent);filter:blur(4px)}',
    '.im-dusts{position:absolute;inset:0;pointer-events:none;overflow:hidden}',
    '.im-dust{position:absolute;border-radius:50%;background:radial-gradient(circle,#fff 0%,var(--im-accent) 55%,transparent 100%);box-shadow:0 0 10px var(--im-accent-glow);opacity:0}',
    '.im-mono{font-family:ui-monospace,SFMono-Regular,"JetBrains Mono",Consolas,monospace}',
    /* Alpha 透明底导出模式 */
    '.im-root.wr-alpha,.im-root.wr-alpha .im-bg{background:transparent !important}',
    '.im-root.wr-alpha .im-bg{opacity:0 !important;visibility:hidden !important}',
  ].join('\n');

  /* =========================================================================
     GROUP A · 镜头叙事 (im-choreo) · 01–05
     ========================================================================= */

  /* 01 · 导演分镜 · 逐元素推轨 */
  var img01 = {
    id: 'img-director-dolly',
    index: '01',
    group: 'im-choreo',
    name: '导演分镜 · 逐元素推轨',
    en: 'Director Storyboard Dolly',
    tag: '分镜推轨',
    dur: 7.6,
    rest: 3.85,
    summary: '真正按画面内容做导演分镜：微距推轨逐一跟拍品牌标志、主副标题、URL 输入胶囊与 25 徽章依次弹入，再甩镜右推引出 3D 多屏与悬浮手机，最后拉远全景定格。',
    refs: ['元素逐一出场', '微距推轨跟拍', '甩镜转场', '全景拉远'],
    beats: [
      { t: 0.0, label: '微距锁定标志与标题' },
      { t: 1.9, label: '下移跟拍按钮与徽章' },
      { t: 3.7, label: '甩镜右推多屏与手机' },
      { t: 5.7, label: '拉远全景扫光定格' },
    ],
    html: function (media, pal) {
      return buildSceneHtml(media, pal, { withGlow: true, withDust: true });
    },
    setup: function (r, ctx) {
      cacheScene(r, ctx.media);
      var ls = r._layersData, fit = r._fit;
      var fTitle = camFocus(findRole(ls, ['headline', 'brand'], 1).el, fit, 1.72);
      var fCta   = camFocus(findRole(ls, ['cta', 'badge'], 3).el, fit, 1.66);
      var fHero  = camFocus(findRole(ls, ['hero', 'phone'], ls.length - 1).el, fit, 1.48);
      r._camKeys = [
        { t: 0.0, tx: fTitle.tx, ty: fTitle.ty, tz: 0, rx: 6,  ry: -10, rz: -1.5, s: 1.85 },
        { t: 1.75,tx: fTitle.tx, ty: fTitle.ty, tz: 0, rx: 3,  ry: -6,  rz: -0.6, s: 1.68 },
        { t: 2.75,tx: fCta.tx,   ty: fCta.ty,   tz: 0, rx: 2,  ry: -5,  rz: 0.4,  s: 1.62 },
        { t: 3.55,tx: fCta.tx,   ty: fCta.ty,   tz: 0, rx: 2,  ry: -3,  rz: 0.2,  s: 1.58 },
        { t: 4.55,tx: fHero.tx,  ty: fHero.ty,  tz: 0, rx: 5,  ry: 9,   rz: 1.1,  s: 1.46 },
        { t: 5.45,tx: fHero.tx,  ty: fHero.ty,  tz: 0, rx: 4,  ry: 7,   rz: 0.6,  s: 1.42 },
        { t: 6.75,tx: 0,         ty: 0,         tz: 0, rx: 0,  ry: 0,   rz: 0,    s: 1.0  },
      ];
    },
    tick: function (r, t) {
      var cam = poseAt(r._camKeys, t, ['tx', 'ty', 'tz', 'rx', 'ry', 'rz', 's']);
      applyCam(r._cam, cam.tx, cam.ty, cam.tz, cam.rx, cam.ry, cam.rz, cam.s);
      r._plate.style.opacity = seg(t, 0.0, 0.55, E.outCubic).toFixed(3);

      var N = r._els.length;
      for (var i = 0; i < N; i++) {
        var el = r._layersData[i];
        var role = el.role;
        var st = role === 'brand' ? 0.15
          : role === 'headline' ? 0.55
          : role === 'subhead' ? 0.95
          : role === 'cta' ? 2.15
          : role === 'badge' ? 2.65
          : role === 'meta' ? 3.75
          : role === 'hero' ? 3.95
          : role === 'phone' ? 4.45
          : (0.4 + i * 0.48);
        var p = seg(t, st, st + 0.85, E.outBack);
        var op = seg(t, st, st + 0.35, E.outCubic);
        var dy = role === 'hero' || role === 'phone' ? lerp(90, 0, clamp(p, 0, 1.08)) : lerp(46, 0, clamp(p, 0, 1.08));
        var dx = role === 'headline' || role === 'subhead' ? lerp(-54, 0, clamp(p, 0, 1.08)) : 0;
        var tz = role === 'phone' ? lerp(180, 16, seg(t, st, st + 1.1, E.outQuint)) : lerp(40, 0, clamp(p, 0, 1));
        var sc = lerp(0.84, 1.0, clamp(p, 0, 1.06));
        r._els[i].style.opacity = op.toFixed(3);
        r._els[i].style.transform = 'translate3d(' + dx.toFixed(1) + 'px,' + dy.toFixed(1) + 'px,' + tz.toFixed(1) + 'px) scale(' + sc.toFixed(4) + ')';
        if (r._glows[i]) {
          r._glows[i].style.opacity = (Math.sin(inv(t, st, st + 0.9) * Math.PI) * 0.72).toFixed(3);
        }
      }

      var sp = inv(t, 6.0, 7.3);
      tickSheen(r._sheen, sp, Math.sin(sp * Math.PI) * 0.78);
      tickDusts(r, t, 0.65);
    },
  };

  /* 02 · 空间视差 · Z 轴分层穿行 */
  var img02 = {
    id: 'img-zdepth-flythrough',
    index: '02',
    group: 'im-choreo',
    name: '空间视差 · Z 轴分层穿行',
    en: '3D Z-Depth Parallax Flythrough',
    tag: 'Z 轴真视差',
    dur: 7.4,
    rest: 3.1,
    summary: '将解析出的文字、按钮、多屏窗口与前景手机按不同 Z 轴海拔真正悬浮在 3D 空间中（附带投影），摄影机大角度侧飞穿行，立体层次感拉满后落位回正。',
    refs: ['真 Z 轴分层海拔', '独立空间投影', '3D 侧飞视差', '丝滑归位'],
    beats: [
      { t: 0.0, label: '侧角切入空间分层' },
      { t: 1.8, label: '元素升空拉开 Z 距' },
      { t: 3.8, label: '弧轨横越立体穿行' },
      { t: 5.8, label: '降落归位全景回正' },
    ],
    html: function (media, pal) {
      return buildSceneHtml(media, pal, { withShadow: true, withDust: true });
    },
    setup: function (r, ctx) { cacheScene(r, ctx.media); },
    tick: function (r, t) {
      var enter = seg(t, 0.0, 1.3, E.outQuint);
      var fly = seg(t, 0.9, 5.4, E.inOutCubic);
      var dock = seg(t, 5.1, 6.8, E.outQuart);

      var ry = lerp(-34, 24, fly) * (1 - dock);
      var rx = lerp(18, 9, fly) * (1 - dock);
      var rz = lerp(-3.5, 2.2, fly) * (1 - dock);
      var sc = lerp(0.88, 1.12, Math.sin(fly * Math.PI)) * (1 - dock) + dock * 1.0;
      var tx = lerp(38, -32, fly) * (1 - dock);
      applyCam(r._cam, tx, 0, lerp(-80, 20, enter) * (1 - dock), rx, ry, rz, sc);

      var lift = seg(t, 0.35, 1.85, E.outQuint) * (1 - dock);
      for (var i = 0; i < r._els.length; i++) {
        var el = r._layersData[i];
        var baseZ = (el.z || (45 + i * 18)) * 1.15;
        var curZ = baseZ * lift;
        var st = 0.1 + i * 0.12;
        var op = seg(t, st, st + 0.55, E.outCubic);
        var bob = Math.sin(t * 2.1 + i * 0.9) * 3.5 * lift;
        r._els[i].style.opacity = op.toFixed(3);
        r._els[i].style.transform = 'translate3d(0,' + bob.toFixed(1) + 'px,' + curZ.toFixed(1) + 'px)';
        if (r._shs[i]) {
          r._shs[i].style.opacity = (lift * 0.72 * op).toFixed(3);
          r._shs[i].style.transform = 'translate3d(' + (-ry * 0.6).toFixed(1) + 'px,' + (12 + curZ * 0.12).toFixed(1) + 'px,' + (-curZ * 0.85).toFixed(1) + 'px)';
        }
      }

      var sp = inv(t, 5.6, 7.0);
      tickSheen(r._sheen, sp, Math.sin(sp * Math.PI) * 0.75);
      tickDusts(r, t, 0.72);
    },
  };

  /* 03 · 交互激活 · 点击引爆大片 */
  var img03 = {
    id: 'img-ui-trigger',
    index: '03',
    group: 'im-choreo',
    name: '交互激活 · 点击引爆大片',
    en: 'Interactive UI Trigger Chain',
    tag: '交互引爆',
    dur: 7.6,
    rest: 3.7,
    summary: '紧扣画面语义讲故事：特写光标滑入 URL 输入条点击「生成动效」按钮，瞬间爆发青光冲击波并从按钮后方弹射出右侧 3D 多屏与手机，再拉出主副标题全幅收尾！',
    refs: ['光标交互点击', '冲击波弹射', '因果联动出场', '大片拉远'],
    beats: [
      { t: 0.0, label: '特写聚焦输入按钮' },
      { t: 1.5, label: '光标点击触发脉冲' },
      { t: 2.3, label: '右侧视觉群弹射爆发' },
      { t: 4.8, label: '标题落位全景定格' },
    ],
    html: function (media, pal) {
      var layers = getLayers(media);
      var fit = fitPoster(media);
      var cta = findRole(layers, ['cta', 'badge'], 3).el;
      var btnX = Math.round((cta.x + cta.w * 0.84) * fit.w);
      var btnY = Math.round((cta.y + cta.h * 0.5) * fit.h);
      var extra = '<div class="im03-ripple" style="position:absolute;left:' + btnX + 'px;top:' + btnY + 'px;width:520px;height:520px;margin:-260px 0 0 -260px;border-radius:50%;border:3px solid ' + pal.accent + ';box-shadow:0 0 36px ' + pal.accentGlow + ',inset 0 0 24px ' + pal.accentSoft + ';opacity:0;pointer-events:none;z-index:52"></div>'
        + '<div class="im03-ripple2" style="position:absolute;left:' + btnX + 'px;top:' + btnY + 'px;width:360px;height:360px;margin:-180px 0 0 -180px;border-radius:50%;border:2px solid rgba(255,255,255,.88);opacity:0;pointer-events:none;z-index:52"></div>'
        + '<svg class="im03-cursor" viewBox="0 0 32 32" style="position:absolute;left:' + btnX + 'px;top:' + btnY + 'px;width:30px;height:30px;filter:drop-shadow(0 6px 12px rgba(0,0,0,.65));z-index:56;pointer-events:none;opacity:0">'
        + '<path d="M6 3 L24 15 L15 17 L19 26 L15 28 L11 19 L6 24 Z" fill="#ffffff" stroke="#083830" stroke-width="1.8" stroke-linejoin="round"/></svg>';
      return buildSceneHtml(media, pal, { withGlow: true, withDust: true, camExtraHtml: extra });
    },
    setup: function (r, ctx) {
      cacheScene(r, ctx.media);
      r._rip1 = r.querySelector('.im03-ripple');
      r._rip2 = r.querySelector('.im03-ripple2');
      r._cur = r.querySelector('.im03-cursor');
      var ls = r._layersData, fit = r._fit;
      r._ctaInfo = findRole(ls, ['cta', 'badge'], 3);
      r._fCta = camFocus(r._ctaInfo.el, fit, 1.95);
      r._fHero = camFocus(findRole(ls, ['hero', 'phone'], ls.length - 1).el, fit, 1.38);
      r._ctaCx = (r._ctaInfo.el.x + r._ctaInfo.el.w * 0.84) * fit.w;
      r._ctaCy = (r._ctaInfo.el.y + r._ctaInfo.el.h * 0.5) * fit.h;
    },
    tick: function (r, t) {
      var camKeys = [
        { t: 0.0, tx: r._fCta.tx,  ty: r._fCta.ty,  tz: 0, rx: 4, ry: -8, rz: 0, s: 2.02 },
        { t: 1.9, tx: r._fCta.tx,  ty: r._fCta.ty,  tz: 0, rx: 3, ry: -5, rz: 0, s: 1.92 },
        { t: 3.1, tx: r._fHero.tx, ty: r._fHero.ty, tz: 0, rx: 5, ry: 8,  rz: 0.8, s: 1.36 },
        { t: 4.5, tx: r._fHero.tx * 0.4, ty: 0,     tz: 0, rx: 2, ry: 4,  rz: 0, s: 1.15 },
        { t: 6.2, tx: 0,           ty: 0,           tz: 0, rx: 0, ry: 0,  rz: 0, s: 1.0  },
      ];
      var cam = poseAt(camKeys, t, ['tx', 'ty', 'tz', 'rx', 'ry', 'rz', 's']);
      // 点击瞬间微小冲击震动
      var shake = Math.sin(inv(t, 1.72, 2.05) * Math.PI * 5) * Math.sin(inv(t, 1.72, 2.05) * Math.PI) * 5;
      applyCam(r._cam, cam.tx + shake, cam.ty - shake * 0.5, cam.tz, cam.rx, cam.ry, cam.rz, cam.s);

      // 光标移动与按压动画
      var curIn = seg(t, 0.35, 1.42, E.outQuart);
      var clickPress = Math.sin(inv(t, 1.48, 1.82) * Math.PI);
      var curOut = seg(t, 2.15, 2.65, E.inCubic);
      var cdx = lerp(-130, 0, curIn) + curOut * 40;
      var cdy = lerp(55, 0, curIn) + curOut * 40;
      var csc = 1 - clickPress * 0.22;
      r._cur.style.opacity = (seg(t, 0.25, 0.65, E.outCubic) * (1 - curOut)).toFixed(3);
      r._cur.style.transform = 'translate3d(' + cdx.toFixed(1) + 'px,' + cdy.toFixed(1) + 'px,90px) scale(' + csc.toFixed(3) + ')';

      // 点击冲击波双环（原生 520px/360px 高清圆环缩放，彻底消除拉伸锯齿）
      var rp1 = inv(t, 1.68, 2.75);
      r._rip1.style.opacity = (Math.sin(rp1 * Math.PI) * 0.95).toFixed(3);
      r._rip1.style.transform = 'scale(' + lerp(0.05, 1.12, E.outQuart(rp1)).toFixed(3) + ')';
      var rp2 = inv(t, 1.78, 2.65);
      r._rip2.style.opacity = (Math.sin(rp2 * Math.PI) * 0.72).toFixed(3);
      r._rip2.style.transform = 'scale(' + lerp(0.05, 1.05, E.outCubic(rp2)).toFixed(3) + ')';

      var fit = r._fit;
      for (var i = 0; i < r._els.length; i++) {
        var el = r._layersData[i];
        var role = el.role;
        var elCx = (el.x + el.w * 0.5) * fit.w;
        var elCy = (el.y + el.h * 0.5) * fit.h;

        if (i === r._ctaInfo.idx) {
          var p0 = seg(t, 0.0, 0.72, E.outBack);
          var pressSc = 1 - clickPress * 0.055;
          r._els[i].style.opacity = seg(t, 0.0, 0.35, E.outCubic).toFixed(3);
          r._els[i].style.transform = 'translate3d(0,' + lerp(28, 0, clamp(p0, 0, 1.06)).toFixed(1) + 'px,24px) scale(' + (lerp(0.86, 1, clamp(p0, 0, 1.05)) * pressSc).toFixed(4) + ')';
        } else if (role === 'hero' || role === 'phone' || role === 'meta') {
          // 从按钮点击处弹射飞向右侧目标位！
          var st = role === 'meta' ? 1.88 : (role === 'hero' ? 1.82 : 2.25);
          var p = seg(t, st, st + 1.15, E.outBack);
          var op = seg(t, st, st + 0.35, E.outCubic);
          var dx = lerp(r._ctaCx - elCx, 0, clamp(p, 0, 1.06));
          var dy = lerp(r._ctaCy - elCy, 0, clamp(p, 0, 1.06));
          var sc = lerp(0.28, 1.0, clamp(p, 0, 1.05));
          var rot = lerp(-14, 0, seg(t, st, st + 1.0, E.outQuart));
          r._els[i].style.opacity = op.toFixed(3);
          r._els[i].style.transform = 'translate3d(' + dx.toFixed(1) + 'px,' + dy.toFixed(1) + 'px,' + (role === 'phone' ? lerp(120, 0, seg(t, 4.6, 6.2, E.outCubic)) : 0).toFixed(1) + 'px) rotateZ(' + rot.toFixed(2) + 'deg) scale(' + sc.toFixed(4) + ')';
        } else {
          // 标题、标志与 25 徽章在爆发后上下绽放展开
          var st2 = role === 'title1' || role === 'headline' ? 3.55 : (role === 'subhead' ? 3.85 : (role === 'brand' ? 4.15 : 4.35));
          var p2 = seg(t, st2, st2 + 0.9, E.outQuint);
          var dirY = el.y < r._ctaInfo.el.y ? 36 : -36;
          r._els[i].style.opacity = seg(t, st2, st2 + 0.4, E.outCubic).toFixed(3);
          r._els[i].style.transform = 'translate3d(0,' + lerp(dirY, 0, p2).toFixed(1) + 'px,0) scale(' + lerp(0.9, 1, p2).toFixed(4) + ')';
        }
        if (r._glows[i]) {
          var gT = (i === r._ctaInfo.idx) ? inv(t, 1.55, 2.35) : inv(t, 1.9, 3.0);
          r._glows[i].style.opacity = (Math.sin(gT * Math.PI) * 0.65).toFixed(3);
        }
      }

      var sp = inv(t, 5.8, 7.2);
      tickSheen(r._sheen, sp, Math.sin(sp * Math.PI) * 0.8);
      tickDusts(r, t, 0.7);
    },
  };

  /* 04 · 景深跟拍 · 呼吸换焦 */
  var img04 = {
    id: 'img-focus-relay',
    index: '04',
    group: 'im-choreo',
    name: '景深跟拍 · 呼吸换焦',
    en: 'Macro DoF Focus Relay',
    tag: '景深换焦',
    dur: 7.4,
    rest: 3.9,
    summary: '真电影大光圈浅景深抽焦：非焦点元素自动虚化压暗，当前焦点元素逐一锐利跃前浮起（主副标题 → 交互按钮/徽章 → 右侧多屏与手机），终段全员清锐合焦。',
    refs: ['元素级真虚化', '焦点 Z 轴跃前', '大光圈抽焦', '全幅合焦'],
    beats: [
      { t: 0.0, label: '焦点 01 · 主副标题' },
      { t: 2.0, label: '焦点 02 · 按钮与徽章' },
      { t: 3.8, label: '焦点 03 · 多屏与手机' },
      { t: 5.6, label: '全幅锐利合焦定格' },
    ],
    html: function (media, pal) {
      return buildSceneHtml(media, pal, { withShadow: true, withGlow: true });
    },
    setup: function (r, ctx) {
      cacheScene(r, ctx.media);
      var ls = r._layersData, fit = r._fit;
      r._g1 = camFocus(findRole(ls, ['headline', 'subhead'], 1).el, fit, 1.62);
      r._g2 = camFocus(findRole(ls, ['cta', 'badge'], 3).el, fit, 1.65);
      r._g3 = camFocus(findRole(ls, ['hero', 'phone'], ls.length - 1).el, fit, 1.48);
    },
    tick: function (r, t) {
      var camKeys = [
        { t: 0.0, tx: r._g1.tx, ty: r._g1.ty, tz: 0, rx: 4, ry: -7, rz: 0, s: 1.66 },
        { t: 1.7, tx: r._g1.tx, ty: r._g1.ty, tz: 0, rx: 3, ry: -5, rz: 0, s: 1.58 },
        { t: 2.4, tx: r._g2.tx, ty: r._g2.ty, tz: 0, rx: 2, ry: -4, rz: 0, s: 1.64 },
        { t: 3.5, tx: r._g2.tx, ty: r._g2.ty, tz: 0, rx: 2, ry: -2, rz: 0, s: 1.56 },
        { t: 4.3, tx: r._g3.tx, ty: r._g3.ty, tz: 0, rx: 5, ry: 8,  rz: 0, s: 1.46 },
        { t: 5.4, tx: r._g3.tx, ty: r._g3.ty, tz: 0, rx: 3, ry: 5,  rz: 0, s: 1.42 },
        { t: 6.7, tx: 0,        ty: 0,        tz: 0, rx: 0, ry: 0,  rz: 0, s: 1.0  },
      ];
      var cam = poseAt(camKeys, t, ['tx', 'ty', 'tz', 'rx', 'ry', 'rz', 's']);
      applyCam(r._cam, cam.tx, cam.ty, cam.tz, cam.rx, cam.ry, cam.rz, cam.s);

      var allSharp = seg(t, 5.5, 6.6, E.outCubic);
      var f1 = Math.sin(inv(t, 0.0, 2.25) * Math.PI);
      var f2 = Math.sin(inv(t, 1.95, 4.0) * Math.PI);
      var f3 = Math.sin(inv(t, 3.7, 5.8) * Math.PI);

      r._plateDim.style.opacity = ((1 - allSharp) * 0.42).toFixed(3);

      for (var i = 0; i < r._els.length; i++) {
        var role = r._layersData[i].role;
        var grp = (role === 'brand' || role === 'headline' || role === 'subhead') ? 1
          : (role === 'cta' || role === 'badge') ? 2 : 3;
        var act = grp === 1 ? f1 : (grp === 2 ? f2 : f3);
        var focusVal = clamp(Math.max(act, allSharp), 0, 1);
        var blur = (1 - focusVal) * 4.8;
        var bright = lerp(0.42, 1.04, focusVal);
        var liftZ = act * (1 - allSharp) * 58;
        var popSc = 1 + act * (1 - allSharp) * 0.055;

        r._els[i].style.opacity = seg(t, 0.0, 0.45, E.outCubic).toFixed(3);
        r._els[i].style.transform = 'translate3d(0,0,' + liftZ.toFixed(1) + 'px) scale(' + popSc.toFixed(4) + ')';
        r._els[i].style.filter = (blur > 0.08 || Math.abs(bright - 1) > 0.02)
          ? ('blur(' + blur.toFixed(2) + 'px) brightness(' + bright.toFixed(2) + ')')
          : 'none';
        if (r._glows[i]) r._glows[i].style.opacity = (act * (1 - allSharp) * 0.55).toFixed(3);
      }

      var sp = inv(t, 6.0, 7.2);
      tickSheen(r._sheen, sp, Math.sin(sp * Math.PI) * 0.72);
    },
  };

  /* 05 · 重力踩点 · 节拍冲击 */
  var img05 = {
    id: 'img-beat-cascade',
    index: '05',
    group: 'im-choreo',
    name: '重力踩点 · 节拍冲击',
    en: 'Kinetic Beat-Drop Cascade',
    tag: '节拍踩点',
    dur: 6.8,
    rest: 3.1,
    summary: '高燃商业快剪节奏：所有解析元素踩准鼓点从高空重锤砸落，每次重击触发微幅镜头震动与冲击光环，干脆利落绝不拖泥带水。',
    refs: ['高空重锤落点', '镜头震动反馈', '冲击波光环', '商业快剪节奏'],
    beats: [
      { t: 0.0, label: '网格亮灯预备' },
      { t: 0.9, label: '主副标题双连重击' },
      { t: 2.2, label: '按钮徽章快节奏落锁' },
      { t: 3.3, label: '多屏与手机终极重锤' },
    ],
    html: function (media, pal) {
      return buildSceneHtml(media, pal, { withGlow: true, withShadow: true });
    },
    setup: function (r, ctx) { cacheScene(r, ctx.media); },
    tick: function (r, t) {
      var beatTimes = [0.25, 0.85, 1.35, 1.95, 2.45, 2.95, 3.35, 3.95];
      var shakeX = 0, shakeY = 0, bumpSc = 0;

      for (var i = 0; i < r._els.length; i++) {
        var st = beatTimes[i % beatTimes.length];
        var p = seg(t, st, st + 0.42, E.outExpo);
        var impact = inv(t, st + 0.16, st + 0.52);
        var impEnv = Math.sin(impact * Math.PI);
        if (impact > 0 && impact < 1) {
          var amp = (r._layersData[i].role === 'hero' || r._layersData[i].role === 'headline') ? 6.5 : 3.2;
          shakeX += Math.sin(impact * Math.PI * 6) * impEnv * amp;
          shakeY += Math.cos(impact * Math.PI * 5) * impEnv * amp * 0.7;
          bumpSc += impEnv * 0.018;
        }
        var sc = lerp(1.72, 1.0, p);
        var tz = lerp(240, 0, p);
        var rot = lerp((i % 2 === 0 ? -7 : 7), 0, p);
        r._els[i].style.opacity = seg(t, st, st + 0.16, E.outCubic).toFixed(3);
        r._els[i].style.transform = 'translate3d(0,0,' + tz.toFixed(1) + 'px) rotateZ(' + rot.toFixed(2) + 'deg) scale(' + sc.toFixed(4) + ')';
        if (r._glows[i]) r._glows[i].style.opacity = (impEnv * 0.85).toFixed(3);
      }

      var breathe = 1 + bumpSc + Math.sin(inv(t, 4.4, 6.4) * Math.PI) * 0.028;
      applyCam(r._cam, shakeX, shakeY, 0, 0, 0, shakeX * 0.08, breathe);

      var sp = inv(t, 4.7, 6.1);
      tickSheen(r._sheen, sp, Math.sin(sp * Math.PI) * 0.88);
    },
  };

  /* =========================================================================
     GROUP B · 空间解构 (im-decon) · 06–10
     ========================================================================= */

  /* 06 · 蓝图建构 · 线框逐件实体化 */
  var img06 = {
    id: 'img-wireframe-build',
    index: '06',
    group: 'im-decon',
    name: '蓝图建构 · 线框逐件实体化',
    en: 'Element Wireframe Construct',
    tag: '线框建构',
    dur: 7.8,
    rest: 3.55,
    summary: '每个拆解元素先以发光青色 CAD 线框与角色标签（BRAND/HEADLINE/CTA/HERO）立于 3D 俯仰空间，全息激光横扫逐件转化为高清实体，尾段回正全幅！',
    refs: ['逐元素 CAD 线框', '角色标签测绘', '全息激光扫描', '3D 回正'],
    beats: [
      { t: 0.0, label: '元素线框阵列浮现' },
      { t: 1.8, label: '全息激光自左扫描' },
      { t: 4.5, label: '逐件线框化为实体' },
      { t: 6.0, label: '线框消隐回正定格' },
    ],
    html: function (media, pal) {
      var extra = '<div class="im06-laser" style="position:absolute;top:-24px;bottom:-24px;width:5px;background:linear-gradient(180deg,transparent,' + pal.accent + ',#fff,' + pal.accent + ',transparent);box-shadow:0 0 28px 8px ' + pal.accentGlow + ';opacity:0;z-index:54;pointer-events:none"></div>';
      return buildSceneHtml(media, pal, { withWire: true, withDust: true, camExtraHtml: extra });
    },
    setup: function (r, ctx) {
      cacheScene(r, ctx.media);
      r._laser = r.querySelector('.im06-laser');
    },
    tick: function (r, t) {
      var wireIn = seg(t, 0.0, 1.35, E.outQuint);
      var scan = seg(t, 1.65, 5.25, E.inOutCubic);
      var level = seg(t, 5.1, 6.9, E.outQuart);

      var rx = lerp(24, 15, wireIn) * (1 - level);
      var ry = lerp(-20, -12, wireIn) * (1 - level);
      var sc = lerp(0.84, 0.94, wireIn) + lerp(0, 0.06, level);
      applyCam(r._cam, 0, lerp(28, 0, wireIn) * (1 - level), 0, rx, ry, 0, sc);

      r._laser.style.left = (lerp(-18, r._fit.w + 18, scan)).toFixed(1) + 'px';
      r._laser.style.opacity = (Math.sin(scan * Math.PI) * 0.98).toFixed(3);
      r._plateDim.style.opacity = ((1 - scan) * 0.55).toFixed(3);

      for (var i = 0; i < r._els.length; i++) {
        var el = r._layersData[i];
        var wAppear = seg(t, 0.1 + i * 0.12, 0.8 + i * 0.12, E.outCubic);
        // 激光扫过当前元素范围 [el.x, el.x + el.w] 时，实时从蓝图线框揭幕成清晰实体！
        var localScan = inv(scan, Math.max(0, el.x - 0.04), Math.min(1, el.x + el.w + 0.04));
        var rightInset = (1 - localScan) * 100;
        var liftZ = (1 - level) * (el.z || 40) * 0.48 * wAppear;

        r._els[i].style.opacity = wAppear.toFixed(3);
        r._els[i].style.transform = 'translate3d(0,0,' + liftZ.toFixed(1) + 'px)';
        if (r._imgs[i]) {
          r._imgs[i].style.clipPath = 'inset(0 ' + rightInset.toFixed(1) + '% 0 0)';
        }
        if (r._wires[i]) {
          var wireFade = 1 - seg(t, 4.9 + i * 0.08, 5.8 + i * 0.08, E.outCubic);
          r._wires[i].style.opacity = (wAppear * wireFade * 0.92).toFixed(3);
        }
      }

      var sp = inv(t, 5.9, 7.2);
      tickSheen(r._sheen, sp, Math.sin(sp * Math.PI) * 0.78);
      tickDusts(r, t, 0.68);
    },
  };

  /* 07 · 爆裂磁吸 · 零件空间合体 */
  var img07 = {
    id: 'img-exploded-magnet',
    index: '07',
    group: 'im-decon',
    name: '爆裂磁吸 · 零件空间合体',
    en: 'Exploded Parts Magnetic Snap',
    tag: '爆裂磁吸',
    dur: 7.2,
    rest: 2.35,
    summary: '开场将画内全部元素按 3D 爆炸视图向四周散开悬浮，青色装配引导虚线标注归位轨迹，随后强磁力瞬间将所有零件吸合锁定为完整海报。',
    refs: ['3D 零件爆炸视图', '青色装配虚线', '强磁力弧线合体', '锁合闪光'],
    beats: [
      { t: 0.0, label: '零件爆炸悬浮展开' },
      { t: 1.8, label: '装配轨迹引导浮现' },
      { t: 3.1, label: '强磁力同步吸合' },
      { t: 5.0, label: '像素级锁合定格' },
    ],
    html: function (media, pal) {
      var fit = fitPoster(media);
      var layers = getLayers(media);
      var lines = layers.map(function (el, i) {
        var cx = Math.round((el.x + el.w * 0.5) * fit.w);
        var cy = Math.round((el.y + el.h * 0.5) * fit.h);
        var dirX = (el.x + el.w * 0.5 - 0.5) * 260;
        var dirY = (el.y + el.h * 0.5 - 0.5) * 220;
        return '<line class="im07-ln" x1="' + cx + '" y1="' + cy + '" x2="' + Math.round(cx + dirX) + '" y2="' + Math.round(cy + dirY) + '" stroke="' + pal.accent + '" stroke-width="1.3" stroke-dasharray="5 5" opacity="0.7"/>'
          + '<circle class="im07-dot" cx="' + cx + '" cy="' + cy + '" r="3.5" fill="' + pal.accent + '"/>';
      }).join('');
      var svg = '<svg class="im07-svg" viewBox="0 0 ' + fit.w + ' ' + fit.h + '" style="position:absolute;inset:0;width:100%;height:100%;overflow:visible;pointer-events:none;z-index:6">' + lines + '</svg>';
      return buildSceneHtml(media, pal, { withShadow: true, withGlow: true, camExtraHtml: svg });
    },
    setup: function (r, ctx) {
      cacheScene(r, ctx.media);
      r._svg = r.querySelector('.im07-svg');
    },
    tick: function (r, t) {
      var spread = seg(t, 0.0, 1.35, E.outQuint) * (1 - seg(t, 2.85, 4.65, E.inOutQuart));
      var lock = seg(t, 2.85, 4.65, E.inOutQuart);

      var rx = lerp(14, 0, lock);
      var ry = lerp(-12, 0, lock);
      var sc = lerp(0.84, 1.0, lock);
      applyCam(r._cam, 0, 0, 0, rx, ry, 0, sc);

      r._svg.style.opacity = (spread * 0.85).toFixed(3);
      var lockFlash = Math.sin(inv(t, 4.35, 5.15) * Math.PI);

      for (var i = 0; i < r._els.length; i++) {
        var el = r._layersData[i];
        var ox = (el.x + el.w * 0.5 - 0.5) * 260;
        var oy = (el.y + el.h * 0.5 - 0.5) * 210;
        var oz = (el.z || 60) * 1.45;
        var rotZ = ((i % 2 === 0) ? -1 : 1) * (5 + (i % 3) * 3.5);
        r._els[i].style.opacity = seg(t, 0.0, 0.55, E.outCubic).toFixed(3);
        r._els[i].style.transform = 'translate3d(' + (ox * spread).toFixed(1) + 'px,' + (oy * spread).toFixed(1) + 'px,' + (oz * spread).toFixed(1) + 'px) rotateZ(' + (rotZ * spread).toFixed(2) + 'deg)';
        if (r._shs[i]) r._shs[i].style.opacity = (spread * 0.65).toFixed(3);
        if (r._glows[i]) r._glows[i].style.opacity = (lockFlash * 0.68).toFixed(3);
      }

      var sp = inv(t, 4.85, 6.35);
      tickSheen(r._sheen, sp, Math.sin(sp * Math.PI) * 0.86);
    },
  };

  /* 08 · 暗房点亮 · 逐区霓虹苏醒 */
  var img08 = {
    id: 'img-neon-ignite',
    index: '08',
    group: 'im-decon',
    name: '暗房点亮 · 逐区霓虹苏醒',
    en: 'Darkroom Neon Element Ignite',
    tag: '逐区点亮',
    dur: 7.2,
    rest: 3.7,
    summary: '沉浸式暗房展厅体验：各视觉元素宛如美术馆霓虹灯箱依次通电闪烁点亮（标志闪烁 → 标题绽放 → 按钮通亮 → 多屏与手机压轴点亮），镜头优雅弧轨跟拍。',
    refs: ['霓虹灯箱通电', '元素依次苏醒', '暗房对比度', '弧轨慢摇'],
    beats: [
      { t: 0.0, label: '暗房底图静置' },
      { t: 0.8, label: '标志与标题通电闪烁' },
      { t: 2.6, label: '按钮与徽章点亮' },
      { t: 4.1, label: '多屏与手机压轴亮灯' },
    ],
    html: function (media, pal) {
      return buildSceneHtml(media, pal, { withGlow: true, withDust: true });
    },
    setup: function (r, ctx) { cacheScene(r, ctx.media); },
    tick: function (r, t) {
      var orbit = seg(t, 0.0, 6.2, E.inOutCubic);
      var ry = lerp(-12, 8, orbit) * (1 - seg(t, 5.2, 6.7, E.outQuart));
      var rx = lerp(6, 0, seg(t, 4.8, 6.6, E.outQuart));
      var sc = lerp(1.08, 1.0, seg(t, 0.0, 6.4, E.outCubic));
      applyCam(r._cam, lerp(28, 0, orbit), 0, 0, rx, ry, 0, sc);

      var fullLit = seg(t, 4.9, 6.1, E.outCubic);
      r._plateDim.style.opacity = lerp(0.78, 0.0, fullLit).toFixed(3);

      for (var i = 0; i < r._els.length; i++) {
        var st = 0.35 + i * 0.56;
        var p = inv(t, st, st + 0.65);
        // 真实霓虹灯管通电双闪曲线
        var flicker = p <= 0 ? 0
          : p < 0.14 ? 0.9
          : p < 0.24 ? 0.15
          : p < 0.36 ? 1.0
          : p < 0.44 ? 0.38
          : 1.0;
        var bright = lerp(0.12, 1.15, flicker) - seg(t, st + 0.7, st + 1.4, E.outCubic) * 0.15;
        var zPop = flicker > 0 ? lerp(24, 0, seg(t, st, st + 0.8, E.outQuint)) : 0;

        r._els[i].style.opacity = (0.14 + flicker * 0.86).toFixed(3);
        r._els[i].style.filter = 'brightness(' + Math.max(0.12, bright).toFixed(2) + ')';
        r._els[i].style.transform = 'translate3d(0,0,' + zPop.toFixed(1) + 'px)';
        if (r._glows[i]) {
          r._glows[i].style.opacity = (flicker * (1 - seg(t, st + 0.65, st + 1.5, E.outCubic)) * 0.92).toFixed(3);
        }
      }

      var sp = inv(t, 5.4, 6.8);
      tickSheen(r._sheen, sp, Math.sin(sp * Math.PI) * 0.72);
      tickDusts(r, t, 0.62);
    },
  };

  /* 09 · 双翼展厅 · 左右元素破壁 */
  var img09 = {
    id: 'img-split-stage',
    index: '09',
    group: 'im-decon',
    name: '双翼展厅 · 左右元素破壁',
    en: 'Dual-Wing 3D Stage Reveal',
    tag: '双翼破壁',
    dur: 7.4,
    rest: 3.05,
    summary: '中轴垂直青光柱将画面一分为二：左翼文案区与右翼多屏视觉区如科幻光门般向内合拢展开，同时内部各元素错峰弹出立体景深！',
    refs: ['中轴光柱分区', '左右 3D 光门', '内部错峰弹出', '无缝融合'],
    beats: [
      { t: 0.0, label: '中轴光柱切开空间' },
      { t: 1.2, label: '左右双翼 3D 展门' },
      { t: 3.4, label: '内部元素 Z 轴弹出' },
      { t: 5.2, label: '光柱消散合为一体' },
    ],
    html: function (media, pal) {
      var spine = '<div class="im09-spine" style="position:absolute;left:46%;top:-10%;bottom:-10%;width:3px;background:linear-gradient(180deg,transparent,' + pal.accent + ',#fff,' + pal.accent + ',transparent);box-shadow:0 0 26px 6px ' + pal.accentGlow + ';z-index:52;pointer-events:none;opacity:0"></div>';
      return buildSceneHtml(media, pal, { withShadow: true, camExtraHtml: spine });
    },
    setup: function (r, ctx) {
      cacheScene(r, ctx.media);
      r._spine = r.querySelector('.im09-spine');
    },
    tick: function (r, t) {
      var spineP = Math.sin(inv(t, 0.0, 5.1) * Math.PI);
      r._spine.style.opacity = (spineP * 0.95).toFixed(3);
      r._spine.style.transform = 'scaleY(' + seg(t, 0.0, 0.9, E.outExpo).toFixed(3) + ')';

      var open = seg(t, 0.45, 3.65, E.outQuint);
      var fuse = seg(t, 3.8, 5.5, E.outQuart);
      applyCam(r._cam, 0, 0, 0, lerp(10, 0, fuse), 0, 0, lerp(0.9, 1.0, fuse));

      for (var i = 0; i < r._els.length; i++) {
        var el = r._layersData[i];
        var isRight = (el.x + el.w * 0.5) >= 0.46;
        var st = 0.55 + (i % 4) * 0.28;
        var ep = seg(t, st, st + 1.35, E.outQuart);
        var swingY = (isRight ? -46 : 46) * (1 - ep);
        var slideX = (isRight ? 110 : -110) * (1 - ep);
        var popZ = Math.sin(inv(t, st + 0.6, 5.2) * Math.PI) * (el.z || 50) * 0.65;

        r._els[i].style.opacity = seg(t, st, st + 0.45, E.outCubic).toFixed(3);
        r._els[i].style.transform = 'translate3d(' + slideX.toFixed(1) + 'px,0,' + popZ.toFixed(1) + 'px) rotateY(' + swingY.toFixed(2) + 'deg)';
        if (r._shs[i]) r._shs[i].style.opacity = (Math.sin(inv(t, st + 0.4, 5.2) * Math.PI) * 0.6).toFixed(3);
      }

      var sp = inv(t, 5.2, 6.7);
      tickSheen(r._sheen, sp, Math.sin(sp * Math.PI) * 0.8);
    },
  };

  /* 10 · 战术锁定 · 准星逐件扫描 */
  var img10 = {
    id: 'img-tactical-hud',
    index: '10',
    group: 'im-decon',
    name: '战术锁定 · 准星逐件扫描',
    en: 'Tactical HUD Target Lock',
    tag: 'HUD 锁定',
    dur: 7.6,
    rest: 3.3,
    summary: '科幻战术 HUD 视角：旋转发光青色瞄准准星与坐标读数在画布上高速跳跃锁定每个解析元素，锁中瞬间该元素闪现实体并扩散雷达波，镜头紧贴准星动态追踪！',
    refs: ['动态瞄准准星', '实时坐标读数', '雷达锁点闪现', '镜头追焦'],
    beats: [
      { t: 0.0, label: '雷达启动扫描左区' },
      { t: 1.9, label: '准星跳锁按钮与徽章' },
      { t: 3.7, label: '高速锁定右侧主视觉' },
      { t: 5.7, label: 'HUD 退场全幅定格' },
    ],
    html: function (media, pal) {
      var hud = '<div class="im10-ret" style="position:absolute;width:120px;height:120px;margin:-60px 0 0 -60px;pointer-events:none;z-index:55;opacity:0">'
        + '<svg viewBox="0 0 120 120" style="width:100%;height:100%;overflow:visible">'
        + '<circle class="im10-ring" cx="60" cy="60" r="44" fill="none" stroke="' + pal.accent + '" stroke-width="1.6" stroke-dasharray="14 8"/>'
        + '<path d="M60 4 V20 M60 100 V116 M4 60 H20 M100 60 H116" stroke="#78ffdf" stroke-width="2"/>'
        + '<circle cx="60" cy="60" r="3" fill="#fff"/>'
        + '</svg>'
        + '<div class="im10-tag im-mono" style="position:absolute;left:64px;top:-8px;font-size:10px;letter-spacing:.1em;color:#78ffdf;background:rgba(4,16,20,.9);border:1px solid rgba(72,240,202,.5);padding:2px 7px;border-radius:4px;white-space:nowrap">LOCK // 01</div>'
        + '</div>';
      return buildSceneHtml(media, pal, { withWire: true, withGlow: true, camExtraHtml: hud });
    },
    setup: function (r, ctx) {
      cacheScene(r, ctx.media);
      r._ret = r.querySelector('.im10-ret');
      r._ring = r.querySelector('.im10-ring');
      r._rtag = r.querySelector('.im10-tag');
      var ls = r._layersData, fit = r._fit;
      // 挑选 4 个代表性锁点串联镜头与准星轨迹
      var picks = [
        findRole(ls, ['headline', 'brand'], 1).el,
        findRole(ls, ['cta', 'badge'], 3).el,
        findRole(ls, ['hero'], Math.max(0, ls.length - 2)).el,
        findRole(ls, ['phone', 'hero'], ls.length - 1).el,
      ];
      r._retKeys = [
        { t: 0.0,  x: (picks[0].x + picks[0].w * 0.5) * fit.w, y: (picks[0].y + picks[0].h * 0.5) * fit.h },
        { t: 1.5,  x: (picks[0].x + picks[0].w * 0.5) * fit.w, y: (picks[0].y + picks[0].h * 0.5) * fit.h },
        { t: 2.35, x: (picks[1].x + picks[1].w * 0.5) * fit.w, y: (picks[1].y + picks[1].h * 0.5) * fit.h },
        { t: 3.3,  x: (picks[1].x + picks[1].w * 0.5) * fit.w, y: (picks[1].y + picks[1].h * 0.5) * fit.h },
        { t: 4.15, x: (picks[2].x + picks[2].w * 0.5) * fit.w, y: (picks[2].y + picks[2].h * 0.5) * fit.h },
        { t: 4.95, x: (picks[3].x + picks[3].w * 0.5) * fit.w, y: (picks[3].y + picks[3].h * 0.5) * fit.h },
        { t: 5.8,  x: fit.w * 0.5, y: fit.h * 0.5 },
      ];
    },
    tick: function (r, t) {
      var rp = poseAt(r._retKeys, t, ['x', 'y']);
      var hudOut = seg(t, 5.45, 6.25, E.outCubic);
      var camZoom = lerp(1.48, 1.0, seg(t, 5.2, 6.8, E.outQuart));
      var cTx = (r._fit.w * 0.5 - rp.x) * (camZoom - 0.72) * (1 - hudOut);
      var cTy = (r._fit.h * 0.5 - rp.y) * (camZoom - 0.72) * (1 - hudOut);
      applyCam(r._cam, cTx, cTy, 0, lerp(5, 0, hudOut), 0, 0, camZoom);

      r._ret.style.left = rp.x.toFixed(1) + 'px';
      r._ret.style.top = rp.y.toFixed(1) + 'px';
      r._ret.style.opacity = (seg(t, 0.0, 0.4, E.outCubic) * (1 - hudOut)).toFixed(3);
      r._ring.style.transformOrigin = '60px 60px';
      r._ring.style.transform = 'rotate(' + (t * 95).toFixed(1) + 'deg)';
      r._rtag.textContent = 'LOCK X:' + Math.round(rp.x) + ' Y:' + Math.round(rp.y);

      for (var i = 0; i < r._els.length; i++) {
        var st = 0.25 + i * 0.62;
        var p = seg(t, st, st + 0.55, E.outQuint);
        var flash = Math.sin(inv(t, st, st + 0.65) * Math.PI);
        r._els[i].style.opacity = seg(t, st, st + 0.25, E.outCubic).toFixed(3);
        r._els[i].style.transform = 'scale(' + lerp(1.12, 1.0, p).toFixed(4) + ')';
        if (r._wires[i]) r._wires[i].style.opacity = (flash * 0.92).toFixed(3);
        if (r._glows[i]) r._glows[i].style.opacity = (flash * 0.65).toFixed(3);
      }

      var sp = inv(t, 5.9, 7.2);
      tickSheen(r._sheen, sp, Math.sin(sp * Math.PI) * 0.76);
    },
  };

  /* =========================================================================
     GROUP C · 视觉风格 (im-style) · 11–15
     ========================================================================= */

  /* 11 · 杂志掀幕 · 几何遮罩出场 */
  var img11 = {
    id: 'img-editorial-peel',
    index: '11',
    group: 'im-style',
    name: '杂志掀幕 · 几何遮罩出场',
    en: 'Editorial Mask Slit Reveal',
    tag: '杂志掀幕',
    dur: 7.2,
    rest: 3.15,
    summary: '苹果发布会与高级杂志动效质感：每个文字块与视觉主体沿不同方向的隐形锋利裁切缝优雅滑出（左滑、上掀、斜切），搭配丝滑斜向推镜。',
    refs: ['隐形裁切遮罩', '多向对位滑出', '高级排版节奏', '斜向推镜'],
    beats: [
      { t: 0.0, label: '标志与标题横向掀幕' },
      { t: 1.8, label: '按钮与徽章纵向上浮' },
      { t: 3.1, label: '右侧视觉斜切揭幕' },
      { t: 5.2, label: '全幅柔光掠过定格' },
    ],
    html: function (media, pal) {
      return buildSceneHtml(media, pal, { withDust: true });
    },
    setup: function (r, ctx) { cacheScene(r, ctx.media); },
    tick: function (r, t) {
      var glide = seg(t, 0.0, 6.2, E.outQuart);
      applyCam(r._cam, lerp(-24, 0, glide), lerp(16, 0, glide), 0, lerp(4, 0, glide), lerp(-5, 0, glide), 0, lerp(1.09, 1.0, glide));

      for (var i = 0; i < r._els.length; i++) {
        var role = r._layersData[i].role;
        var st = 0.25 + i * 0.42;
        var p = seg(t, st, st + 1.05, E.outQuint);
        var el = r._els[i];
        el.style.opacity = seg(t, st, st + 0.2, E.outCubic).toFixed(3);

        if (role === 'headline' || role === 'subhead' || role === 'brand') {
          // 水平左→右无缝遮罩推出
          el.style.clipPath = 'inset(0 ' + ((1 - p) * 100).toFixed(1) + '% 0 0)';
          el.style.transform = 'translate3d(' + lerp(-42, 0, p).toFixed(1) + 'px,0,0)';
        } else if (role === 'cta' || role === 'badge') {
          // 垂直下→上优雅上浮揭幕
          el.style.clipPath = 'inset(' + ((1 - p) * 100).toFixed(1) + '% 0 0 0)';
          el.style.transform = 'translate3d(0,' + lerp(36, 0, p).toFixed(1) + 'px,0)';
        } else {
          // 右侧视觉斜向 45° 光幕揭开
          var c1 = clamp(p * 140, 0, 100);
          var c2 = clamp(p * 140 - 40, 0, 100);
          el.style.clipPath = 'polygon(0 0,' + c1.toFixed(1) + '% 0,' + c2.toFixed(1) + '% 100%,0 100%)';
          el.style.transform = 'translate3d(' + lerp(28, 0, p).toFixed(1) + 'px,' + lerp(18, 0, p).toFixed(1) + 'px,0) scale(' + lerp(1.06, 1.0, p).toFixed(4) + ')';
        }
      }

      var sp = inv(t, 5.1, 6.6);
      tickSheen(r._sheen, sp, Math.sin(sp * Math.PI) * 0.78);
      tickDusts(r, t, 0.55);
    },
  };

  /* 12 · 失重浮岛 · 3D 悬浮引力着陆 */
  var img12 = {
    id: 'img-zero-gravity',
    index: '12',
    group: 'im-style',
    name: '失重浮岛 · 3D 悬浮引力着陆',
    en: 'Zero-G Floating Islands',
    tag: '失重浮岛',
    dur: 7.6,
    rest: 3.4,
    summary: '所有画内元素化作失重全息浮岛，各具独立呼吸相位在 3D 空间轻盈起伏摇曳，粒子星尘穿梭其间，终段引力轻柔开启令群岛同步着陆成画。',
    refs: ['独立失重呼吸', '星尘空间穿梭', '柔光底部投影', '引力优雅着陆'],
    beats: [
      { t: 0.0, label: '失重浮岛升空' },
      { t: 2.0, label: '独立相位自由漂浮' },
      { t: 4.2, label: '空间弧轨环视' },
      { t: 5.8, label: '引力启动平稳着陆' },
    ],
    html: function (media, pal) {
      return buildSceneHtml(media, pal, { withShadow: true, withDust: true });
    },
    setup: function (r, ctx) { cacheScene(r, ctx.media); },
    tick: function (r, t) {
      var floatOn = seg(t, 0.0, 1.4, E.outQuint);
      var land = seg(t, 5.3, 7.0, E.inOutQuart);
      var zeroG = floatOn * (1 - land);

      var camRy = Math.sin(inv(t, 0.4, 5.6) * Math.PI * 1.4) * 16 * (1 - land);
      var camRx = lerp(12, 6, inv(t, 0.0, 5.3)) * (1 - land);
      applyCam(r._cam, 0, 0, 0, camRx, camRy, 0, lerp(0.9, 1.0, land));

      for (var i = 0; i < r._els.length; i++) {
        var ph = i * 1.15;
        var dy = Math.sin(t * 2.0 + ph) * 14 * zeroG;
        var dx = Math.cos(t * 1.35 + ph) * 7 * zeroG;
        var dz = ((r._layersData[i].z || 50) * 0.9 + Math.sin(t * 1.7 + ph) * 26) * zeroG;
        var erx = Math.sin(t * 1.6 + ph) * 6 * zeroG;
        var ery = Math.cos(t * 1.4 + ph) * 8 * zeroG;

        r._els[i].style.opacity = seg(t, 0.08 * i, 0.55 + 0.08 * i, E.outCubic).toFixed(3);
        r._els[i].style.transform = 'translate3d(' + dx.toFixed(1) + 'px,' + dy.toFixed(1) + 'px,' + dz.toFixed(1) + 'px) rotateX(' + erx.toFixed(2) + 'deg) rotateY(' + ery.toFixed(2) + 'deg)';
        if (r._shs[i]) {
          r._shs[i].style.opacity = (zeroG * 0.65).toFixed(3);
          r._shs[i].style.transform = 'translate3d(0,' + (18 + Math.max(0, dz * 0.14)).toFixed(1) + 'px,' + (-dz * 0.8).toFixed(1) + 'px)';
        }
      }

      var sp = inv(t, 5.8, 7.2);
      tickSheen(r._sheen, sp, Math.sin(sp * Math.PI) * 0.72);
      tickDusts(r, t, 0.85);
    },
  };

  /* 13 · 潮酷抽帧 · 涂鸦节拍拼贴 */
  var img13 = {
    id: 'img-stopmotion-pop',
    index: '13',
    group: 'im-style',
    name: '潮酷抽帧 · 涂鸦节拍拼贴',
    en: 'Kinetic Stop-Motion Collage',
    tag: '抽帧拼贴',
    dur: 7.0,
    rest: 3.1,
    summary: 'B 站/潮流短片最爱的定格抽帧拼贴风！元素以 12fps 步进质感带微倾角弹性贴上画板，并伴随手绘感星芒爆发线与脉冲高亮框，尾段切回 60fps 丝滑拉远。',
    refs: ['12fps 定格抽帧感', '交替倾角贴纸', '星芒爆发涂鸦', '60fps 丝滑收尾'],
    beats: [
      { t: 0.0, label: '画板底图铺开' },
      { t: 0.9, label: '左区标题抽帧贴入' },
      { t: 2.5, label: '星芒闪烁主视觉登场' },
      { t: 4.8, label: '切换 60fps 丝滑定格' },
    ],
    html: function (media, pal) {
      var fit = fitPoster(media);
      var layers = getLayers(media);
      var sparks = layers.map(function (el, i) {
        var cx = Math.round((el.x + el.w * 0.5) * fit.w);
        var cy = Math.round((el.y + el.h * 0.5) * fit.h);
        return '<svg class="im14-spk" data-si="' + i + '" viewBox="-50 -50 100 100" style="position:absolute;left:' + (cx - 50) + 'px;top:' + (cy - 50) + 'px;width:100px;height:100px;overflow:visible;pointer-events:none;z-index:54;opacity:0">'
          + '<g stroke="' + pal.accent + '" stroke-width="2.6" stroke-linecap="round">'
          + '<line x1="0" y1="-26" x2="0" y2="-44"/><line x1="0" y1="26" x2="0" y2="44"/>'
          + '<line x1="-26" y1="0" x2="-44" y2="0"/><line x1="26" y1="0" x2="44" y2="0"/>'
          + '<line x1="-20" y1="-20" x2="-33" y2="-33"/><line x1="20" y1="20" x2="33" y2="33"/>'
          + '<line x1="20" y1="-20" x2="33" y2="-33"/><line x1="-20" y1="20" x2="-33" y2="33"/>'
          + '</g></svg>';
      }).join('');
      return buildSceneHtml(media, pal, { camExtraHtml: sparks });
    },
    setup: function (r, ctx) {
      cacheScene(r, ctx.media);
      r._spks = r.querySelectorAll('.im14-spk');
    },
    tick: function (r, t) {
      var qt = t < 4.8 ? (Math.floor(t * 12) / 12) : t;
      var smoothEnd = seg(t, 4.8, 6.2, E.outQuart);

      var wobble = Math.sin(qt * 8) * 1.4 * (1 - smoothEnd);
      var camSc = lerp(1.06, 1.0, smoothEnd);
      applyCam(r._cam, 0, 0, 0, 0, 0, wobble, camSc);

      for (var i = 0; i < r._els.length; i++) {
        var st = 0.28 + i * 0.48;
        var p = seg(qt, st, st + 0.42, E.outBack);
        var tiltRest = ((i % 2 === 0) ? -2.8 : 2.8) * (1 - smoothEnd);
        var tilt = lerp(((i % 2 === 0) ? -14 : 14), tiltRest, clamp(p, 0, 1.06));
        var sc = lerp(0.35, 1.0, clamp(p, 0, 1.08));

        r._els[i].style.opacity = qt >= st ? '1' : '0';
        r._els[i].style.transform = 'rotateZ(' + tilt.toFixed(2) + 'deg) scale(' + sc.toFixed(4) + ')';

        var spkP = inv(qt, st, st + 0.48);
        if (r._spks[i]) {
          r._spks[i].style.opacity = (spkP > 0 && spkP < 1 ? Math.sin(spkP * Math.PI) : 0).toFixed(3);
          r._spks[i].style.transform = 'scale(' + lerp(0.4, 1.75, spkP).toFixed(2) + ') rotate(' + (spkP * 28).toFixed(1) + 'deg)';
        }
      }

      var sp = inv(t, 5.2, 6.6);
      tickSheen(r._sheen, sp, Math.sin(sp * Math.PI) * 0.8);
    },
  };

  /* 14 · 史诗片头 · 全元素镜头合奏 */
  var img14 = {
    id: 'img-epic-opener',
    index: '14',
    group: 'im-style',
    name: '史诗片头 · 全元素镜头合奏',
    en: 'Epic Full-Element Opener',
    tag: '旗舰片头',
    dur: 8.2,
    rest: 4.9,
    summary: '集大成旗舰宣传片头：深空 3D 标志启幕 → 镜头狂甩扫过流光主副标题 → 俯冲聚焦 URL 按钮冲击激活 → 右侧多屏与前景手机 3D 腾空分层 → 宏大拉远扫光落幅！',
    refs: ['四幕完整分镜', '点击冲击联动', '真 3D 景深腾空', '物理棚拍扫光'],
    beats: [
      { t: 0.0, label: '第一幕 · 3D 标志深空启幕' },
      { t: 1.7, label: '第二幕 · 主副标题流光划入' },
      { t: 3.6, label: '第三幕 · 按钮冲击引爆多屏' },
      { t: 5.8, label: '第四幕 · 宏大全景扫光定格' },
    ],
    html: function (media, pal) {
      var layers = getLayers(media);
      var fit = fitPoster(media);
      var cta = findRole(layers, ['cta', 'badge'], 3).el;
      var bx = Math.round((cta.x + cta.w * 0.82) * fit.w);
      var by = Math.round((cta.y + cta.h * 0.5) * fit.h);
      var extra = '<div class="im15-ring" style="position:absolute;left:' + bx + 'px;top:' + by + 'px;width:540px;height:540px;margin:-270px 0 0 -270px;border-radius:50%;border:3px solid ' + pal.accent + ';box-shadow:0 0 38px ' + pal.accentGlow + ';opacity:0;pointer-events:none;z-index:52"></div>';
      return buildSceneHtml(media, pal, { withShadow: true, withGlow: true, withDust: true, camExtraHtml: extra });
    },
    setup: function (r, ctx) {
      cacheScene(r, ctx.media);
      r._ring = r.querySelector('.im15-ring');
      var ls = r._layersData, fit = r._fit;
      r._fBrand = camFocus(findRole(ls, ['brand'], 0).el, fit, 2.05);
      r._fTitle = camFocus(findRole(ls, ['headline', 'subhead'], 1).el, fit, 1.68);
      r._fCta   = camFocus(findRole(ls, ['cta', 'badge'], 3).el, fit, 1.72);
      r._fHero  = camFocus(findRole(ls, ['hero', 'phone'], ls.length - 1).el, fit, 1.42);
    },
    tick: function (r, t) {
      var keys = [
        { t: 0.0,  tx: r._fBrand.tx, ty: r._fBrand.ty, tz: 0, rx: 14, ry: -18, rz: -2,  s: 2.15 },
        { t: 1.35, tx: r._fBrand.tx, ty: r._fBrand.ty, tz: 0, rx: 8,  ry: -10, rz: -1,  s: 1.92 },
        { t: 2.25, tx: r._fTitle.tx, ty: r._fTitle.ty, tz: 0, rx: 4,  ry: -8,  rz: 0,   s: 1.66 },
        { t: 3.35, tx: r._fCta.tx,   ty: r._fCta.ty,   tz: 0, rx: 3,  ry: -5,  rz: 0.5, s: 1.70 },
        { t: 4.35, tx: r._fHero.tx,  ty: r._fHero.ty,  tz: 0, rx: 8,  ry: 14,  rz: 1.2, s: 1.44 },
        { t: 5.55, tx: r._fHero.tx * 0.5, ty: 0,       tz: 0, rx: 5,  ry: 8,   rz: 0.5, s: 1.22 },
        { t: 7.0,  tx: 0,            ty: 0,            tz: 0, rx: 0,  ry: 0,   rz: 0,   s: 1.0  },
      ];
      var cam = poseAt(keys, t, ['tx', 'ty', 'tz', 'rx', 'ry', 'rz', 's']);
      applyCam(r._cam, cam.tx, cam.ty, cam.tz, cam.rx, cam.ry, cam.rz, cam.s);

      var rp = inv(t, 3.55, 4.75);
      r._ring.style.opacity = (Math.sin(rp * Math.PI) * 0.95).toFixed(3);
      r._ring.style.transform = 'scale(' + lerp(0.05, 1.18, E.outQuart(rp)).toFixed(3) + ')';

      var land = seg(t, 5.7, 7.1, E.outQuart);
      for (var i = 0; i < r._els.length; i++) {
        var el = r._layersData[i];
        var role = el.role;
        var st = role === 'brand' ? 0.18
          : role === 'headline' ? 1.55
          : role === 'subhead' ? 1.95
          : role === 'cta' ? 2.95
          : role === 'badge' ? 3.25
          : role === 'meta' ? 3.85
          : role === 'hero' ? 3.75
          : role === 'phone' ? 4.25
          : (0.4 + i * 0.45);
        var p = seg(t, st, st + 0.95, E.outBack);
        var op = seg(t, st, st + 0.32, E.outCubic);
        var hoverZ = (el.z || 50) * 0.85 * (1 - land) * clamp(p, 0, 1);
        var dx = (role === 'headline' || role === 'subhead') ? lerp(-65, 0, clamp(p, 0, 1.06)) : 0;
        var dy = (role === 'hero' || role === 'phone') ? lerp(110, 0, clamp(p, 0, 1.06)) : lerp(34, 0, clamp(p, 0, 1.06));
        var sc = lerp(0.82, 1.0, clamp(p, 0, 1.05));

        r._els[i].style.opacity = op.toFixed(3);
        r._els[i].style.transform = 'translate3d(' + dx.toFixed(1) + 'px,' + dy.toFixed(1) + 'px,' + hoverZ.toFixed(1) + 'px) scale(' + sc.toFixed(4) + ')';
        if (r._shs[i]) r._shs[i].style.opacity = ((1 - land) * op * 0.62).toFixed(3);
        if (r._glows[i]) r._glows[i].style.opacity = (Math.sin(inv(t, st, st + 0.85) * Math.PI) * 0.72).toFixed(3);
      }

      var sp = inv(t, 6.4, 7.85);
      tickSheen(r._sheen, sp, Math.sin(sp * Math.PI) * 0.88);
      tickDusts(r, t, 0.78);
    },
  };

  /* =========================================================================
     GROUP D · MG 动画 (im-mg) · 15–19  干净几何 · 弹性节奏 · 矢量图形律动
     ========================================================================= */

  /* MG 共用灵动几何装饰（十字、圆环、三角、圆点随时间轻盈律动） */
  function mgDecoHtml(pal) {
    var col1 = pal.accent;
    var col2 = pal.dark ? '#f4fffb' : '#0f766e';
    var col3 = '#38bdf8';
    return '<svg class="mg-deco" viewBox="0 0 960 600" style="position:absolute;inset:0;width:960px;height:600px;pointer-events:none;z-index:48">'
      + '<g class="mg-d" data-di="0" transform="translate(88,108)"><circle r="7" fill="none" stroke="' + col1 + '" stroke-width="2.5"/></g>'
      + '<g class="mg-d" data-di="1" transform="translate(462,92)"><path d="M-7 0 H7 M0 -7 V7" stroke="' + col2 + '" stroke-width="2.4" stroke-linecap="round"/></g>'
      + '<g class="mg-d" data-di="2" transform="translate(876,94)"><polygon points="0,-8 8,6 -8,6" fill="none" stroke="' + col3 + '" stroke-width="2.2" stroke-linejoin="round"/></g>'
      + '<g class="mg-d" data-di="3" transform="translate(894,510)"><circle r="5" fill="' + col1 + '"/></g>'
      + '<g class="mg-d" data-di="4" transform="translate(76,522)"><path d="M-6 0 H6 M0 -6 V6" stroke="' + col1 + '" stroke-width="2.4" stroke-linecap="round"/></g>'
      + '<g class="mg-d" data-di="5" transform="translate(454,536)"><rect x="-6" y="-6" width="12" height="12" rx="3" fill="none" stroke="' + col3 + '" stroke-width="2.2"/></g>'
      + '</svg>';
  }
  function tickMgDeco(r, t, intensity) {
    var ds = r._mgDecos;
    if (!ds) return;
    var base = clamp(intensity == null ? 0.85 : intensity, 0, 1);
    var pos = [[88,108],[462,92],[876,94],[894,510],[76,522],[454,536]];
    for (var i = 0; i < ds.length; i++) {
      var p = pos[i];
      var dy = Math.sin(t * 2.4 + i * 1.1) * 9;
      var rot = t * (i % 2 === 0 ? 48 : -42) + i * 30;
      var sc = 0.72 + 0.34 * (0.5 + 0.5 * Math.sin(t * 3.1 + i * 1.4));
      ds[i].setAttribute('transform', 'translate(' + p[0] + ',' + (p[1] + dy).toFixed(1) + ') rotate(' + rot.toFixed(1) + ') scale(' + sc.toFixed(3) + ')');
      ds[i].style.opacity = (base * (0.55 + 0.45 * Math.sin(t * 2.2 + i))).toFixed(3);
    }
  }

  /* 15 · 色块推幕 · 经典 MG 弹入 */
  var img15 = {
    id: 'img-mg-block-wipe',
    index: '15',
    group: 'im-mg',
    name: '色块推幕 · 经典 MG 弹入',
    en: 'MG Color-Block Wipe',
    tag: 'MG 色块推幕',
    dur: 7.6,
    rest: 2.8,
    summary: '最经典的商业 MG 展示手法：为画内每个文字块与主体自动生成鲜明青白几何色块幕布，色块左进右退瞬间揭开清晰内容，搭配轻快弹性位移与矢量几何符号点缀。',
    refs: ['经典色块推幕', '弹性滑入', '扁平几何点缀', '轻快 MG 节奏'],
    beats: [
      { t: 0.0, label: '背景铺开几何唤醒' },
      { t: 0.6, label: '标志与标题色块推幕' },
      { t: 1.9, label: '按钮与徽章阶梯揭幕' },
      { t: 3.1, label: '右侧视觉与手机色块弹出' },
    ],
    html: function (media, pal) {
      var fit = fitPoster(media);
      var layers = getLayers(media);
      var blockColors = [pal.accent, '#f1fffb', pal.accent, '#38bdf8', '#22c55e', '#a7f3d0', pal.accent, '#f8fafc'];
      var blocks = layers.map(function (el, i) {
        var col = blockColors[i % blockColors.length];
        return '<div class="mg15-blk" data-bi="' + i + '" style="position:absolute;left:' + (el.x * fit.w).toFixed(1) + 'px;top:' + (el.y * fit.h).toFixed(1) + 'px;width:' + (el.w * fit.w).toFixed(1) + 'px;height:' + (el.h * fit.h).toFixed(1) + 'px;border-radius:10px;background:' + col + ';z-index:' + (30 + i) + ';transform:scaleX(0);transform-origin:0% 50%;pointer-events:none"></div>';
      }).join('');
      return buildSceneHtml(media, pal, { camExtraHtml: blocks, stageExtraHtml: mgDecoHtml(pal) });
    },
    setup: function (r, ctx) {
      cacheScene(r, ctx.media);
      r._blks = r.querySelectorAll('.mg15-blk');
      r._mgDecos = r.querySelectorAll('.mg-d');
    },
    tick: function (r, t) {
      var zoom = lerp(1.07, 1.0, seg(t, 0.0, 5.2, E.outQuart));
      applyCam(r._cam, lerp(-16, 0, seg(t, 0.0, 4.8, E.outCubic)), 0, 0, 0, 0, 0, zoom);

      for (var i = 0; i < r._els.length; i++) {
        var st = 0.25 + i * 0.38;
        var coverP = seg(t, st, st + 0.48, E.outQuart);
        var uncoverP = seg(t, st + 0.48, st + 1.02, E.inOutQuart);
        var blk = r._blks[i];
        if (t < st + 0.48) {
          blk.style.transformOrigin = '0% 50%';
          blk.style.transform = 'scaleX(' + coverP.toFixed(4) + ')';
          blk.style.opacity = coverP > 0.01 ? '1' : '0';
          r._els[i].style.opacity = '0';
        } else {
          blk.style.transformOrigin = '100% 50%';
          blk.style.transform = 'scaleX(' + Math.max(0, 1 - uncoverP).toFixed(4) + ')';
          blk.style.opacity = uncoverP < 0.99 ? '1' : '0';
          var elP = seg(t, st + 0.48, st + 1.10, E.outBack);
          r._els[i].style.opacity = '1';
          r._els[i].style.transform = 'translate3d(' + lerp(-22, 0, clamp(elP, 0, 1.06)).toFixed(1) + 'px,0,0) scale(' + lerp(0.94, 1.0, clamp(elP, 0, 1.05)).toFixed(4) + ')';
        }
      }
      tickMgDeco(r, t, seg(t, 0.2, 0.9, E.outCubic) * (1 - seg(t, 5.8, 6.7, E.outCubic) * 0.5));
      var sp = inv(t, 4.9, 6.3);
      tickSheen(r._sheen, sp, Math.sin(sp * Math.PI) * 0.58);
    },
  };

  /* 16 · 果冻弹跳 · 几何波纹入场 */
  var img16 = {
    id: 'img-mg-elastic-pop',
    index: '16',
    group: 'im-mg',
    name: '果冻弹跳 · 几何波纹入场',
    en: 'MG Squash & Bounce Pop',
    tag: 'MG 果冻弹跳',
    dur: 6.8,
    rest: 2.6,
    summary: '充满生命力的二维 MG 挤压拉伸弹性物理！每个元素从青色圆点种子弹爆展开，呈现果冻般压扁→拉高→回弹的 Q 弹入场，伴随双圈矢量空心波纹扩散。',
    refs: ['挤压拉伸 Q 弹', '双圈矢量波纹', '种子弹爆入场', '轻盈 MG 呼吸'],
    beats: [
      { t: 0.0, label: '几何种子波纹唤醒' },
      { t: 0.7, label: '标题与标志 Q 弹入场' },
      { t: 2.0, label: '按钮徽章波纹扩散' },
      { t: 3.2, label: '多屏与手机压轴弹跳' },
    ],
    html: function (media, pal) {
      var fit = fitPoster(media);
      var layers = getLayers(media);
      var rings = layers.map(function (el, i) {
        var cx = Math.round((el.x + el.w * 0.5) * fit.w);
        var cy = Math.round((el.y + el.h * 0.5) * fit.h);
        var col = i % 2 === 0 ? pal.accent : '#38bdf8';
        return '<svg class="mg16-rg" data-ri="' + i + '" viewBox="-90 -90 180 180" style="position:absolute;left:' + (cx - 90) + 'px;top:' + (cy - 90) + 'px;width:180px;height:180px;overflow:visible;pointer-events:none;z-index:45;opacity:0">'
          + '<circle class="mg16-c1" cx="0" cy="0" r="64" fill="none" stroke="' + col + '" stroke-width="3.2"/>'
          + '<circle class="mg16-c2" cx="0" cy="0" r="46" fill="none" stroke="#ffffff" stroke-width="1.8" stroke-dasharray="10 8"/>'
          + '</svg>';
      }).join('');
      return buildSceneHtml(media, pal, { camExtraHtml: rings, stageExtraHtml: mgDecoHtml(pal) });
    },
    setup: function (r, ctx) {
      cacheScene(r, ctx.media);
      r._rgs = r.querySelectorAll('.mg16-rg');
      r._mgDecos = r.querySelectorAll('.mg-d');
    },
    tick: function (r, t) {
      var camSc = lerp(0.95, 1.0, seg(t, 0.0, 4.8, E.outQuart));
      applyCam(r._cam, 0, 0, 0, 0, 0, 0, camSc);

      for (var i = 0; i < r._els.length; i++) {
        var st = 0.25 + i * 0.38;
        var p = inv(t, st, st + 0.92);
        if (p <= 0) {
          r._els[i].style.opacity = '0';
        } else {
          // 经典 MG 挤压拉伸阻尼弹性曲线
          var damp = Math.exp(-5.2 * p);
          var osc = Math.sin(p * Math.PI * 3.2);
          var sx = lerp(0.15, 1.0, E.outExpo(p)) + damp * osc * 0.24;
          var sy = lerp(0.15, 1.0, E.outExpo(p)) - damp * osc * 0.20;
          var dy = lerp(42, 0, E.outQuart(p)) - Math.max(0, osc) * damp * 14;
          r._els[i].style.opacity = clamp(p * 4.5, 0, 1).toFixed(3);
          r._els[i].style.transform = 'translate3d(0,' + dy.toFixed(1) + 'px,0) scale(' + Math.max(0.05, sx).toFixed(4) + ',' + Math.max(0.05, sy).toFixed(4) + ')';
        }
        var rp = inv(t, st, st + 0.72);
        if (r._rgs[i]) {
          r._rgs[i].style.opacity = (rp > 0 && rp < 1 ? Math.sin(rp * Math.PI) * 0.9 : 0).toFixed(3);
          r._rgs[i].style.transform = 'scale(' + lerp(0.18, 1.25, E.outQuart(rp)).toFixed(3) + ') rotate(' + (rp * 55).toFixed(1) + 'deg)';
        }
      }
      tickMgDeco(r, t, 0.9);
      var sp = inv(t, 5.0, 6.3);
      tickSheen(r._sheen, sp, Math.sin(sp * Math.PI) * 0.55);
    },
  };

  /* 17 · 矢量轨道 · 路径滑入编排 */
  var img17 = {
    id: 'img-mg-track-slide',
    index: '17',
    group: 'im-mg',
    name: '矢量轨道 · 路径滑入编排',
    en: 'MG Vector Path Slide',
    tag: 'MG 矢量轨道',
    dur: 7.2,
    rest: 2.75,
    summary: '极简信息图表级 MG 动画：圆头青白矢量引导轨线自画布边缘流畅绘制至每个元素坐标，元素顺着轨道带动态速度倾角丝滑滑入并精准停靠，轨线随后优雅收隐。',
    refs: ['圆头矢量轨线', '动态速度倾角', '多向对位滑入', '干净扁平美感'],
    beats: [
      { t: 0.0, label: '矢量轨道线绘制展开' },
      { t: 0.9, label: '左区文字顺轨疾驰落位' },
      { t: 2.5, label: '右侧视觉群上行停靠' },
      { t: 4.8, label: '轨道收隐全景定格' },
    ],
    html: function (media, pal) {
      var fit = fitPoster(media);
      var layers = getLayers(media);
      var paths = layers.map(function (el, i) {
        var cx = Math.round((el.x + el.w * 0.5) * fit.w);
        var cy = Math.round((el.y + el.h * 0.5) * fit.h);
        var isRight = (el.x + el.w * 0.5) >= 0.46;
        var sx = isRight ? (fit.w + 40) : -40;
        var sy = cy;
        var len = Math.round(Math.abs(cx - sx) + 20);
        return '<g class="mg17-tr" data-ti="' + i + '">'
          + '<line class="mg17-ln" data-len="' + len + '" x1="' + sx + '" y1="' + sy + '" x2="' + cx + '" y2="' + cy + '" stroke="' + (i % 2 === 0 ? pal.accent : '#7dd3fc') + '" stroke-width="2.6" stroke-linecap="round" stroke-dasharray="' + len + '" stroke-dashoffset="' + len + '"/>'
          + '<circle class="mg17-pt" cx="' + cx + '" cy="' + cy + '" r="5" fill="#ffffff" stroke="' + pal.accent + '" stroke-width="2.5" opacity="0"/>'
          + '</g>';
      }).join('');
      var svg = '<svg viewBox="0 0 ' + fit.w + ' ' + fit.h + '" style="position:absolute;inset:0;width:100%;height:100%;overflow:visible;pointer-events:none;z-index:8">' + paths + '</svg>';
      return buildSceneHtml(media, pal, { camExtraHtml: svg, stageExtraHtml: mgDecoHtml(pal) });
    },
    setup: function (r, ctx) {
      cacheScene(r, ctx.media);
      r._lns = r.querySelectorAll('.mg17-ln');
      r._pts = r.querySelectorAll('.mg17-pt');
      r._mgDecos = r.querySelectorAll('.mg-d');
    },
    tick: function (r, t) {
      applyCam(r._cam, 0, 0, 0, 0, 0, 0, lerp(1.04, 1.0, seg(t, 0.0, 5.2, E.outCubic)));

      for (var i = 0; i < r._els.length; i++) {
        var el = r._layersData[i];
        var isRight = (el.x + el.w * 0.5) >= 0.46;
        var st = 0.2 + i * 0.36;
        var draw = seg(t, st, st + 0.55, E.outQuart);
        var fadeTrack = 1 - seg(t, st + 0.95, st + 1.55, E.outCubic);
        var slide = seg(t, st + 0.16, st + 1.05, E.outQuint);
        var vel = Math.sin(inv(t, st + 0.16, st + 0.85) * Math.PI);

        var dx = (isRight ? 260 : -260) * (1 - slide);
        var skew = (isRight ? 10 : -10) * vel;
        r._els[i].style.opacity = seg(t, st + 0.16, st + 0.42, E.outCubic).toFixed(3);
        r._els[i].style.transform = 'translate3d(' + dx.toFixed(1) + 'px,0,0) skewX(' + skew.toFixed(2) + 'deg)';

        var ln = r._lns[i];
        if (ln) {
          var len = Number(ln.getAttribute('data-len')) || 300;
          ln.setAttribute('stroke-dashoffset', (len * (1 - draw)).toFixed(1));
          ln.style.opacity = (draw * fadeTrack * 0.88).toFixed(3);
        }
        if (r._pts[i]) {
          r._pts[i].style.opacity = (seg(t, st + 0.4, st + 0.65, E.outCubic) * fadeTrack).toFixed(3);
        }
      }
      tickMgDeco(r, t, 0.82);
      var sp = inv(t, 5.2, 6.6);
      tickSheen(r._sheen, sp, Math.sin(sp * Math.PI) * 0.6);
    },
  };

  /* 18 · 流体光圈 · 几何遮罩绽放 */
  var img18 = {
    id: 'img-mg-circle-iris',
    index: '18',
    group: 'im-mg',
    name: '流体光圈 · 几何遮罩绽放',
    en: 'MG Circular Iris Morph',
    tag: 'MG 光圈绽放',
    dur: 7.0,
    rest: 2.8,
    summary: '灵动清新的 MG 圆形形变揭幕：底图先随同心青白光圈涟漪舒展，随后每个文字与视觉元素都在各自的圆形遮罩中绽放显现，外圈旋转虚线环同步收放。',
    refs: ['圆形遮罩绽放', '同心几何涟漪', '旋转虚线光环', '清爽扁平动效'],
    beats: [
      { t: 0.0, label: '同心几何涟漪铺底' },
      { t: 0.9, label: '标志与标题光圈绽放' },
      { t: 2.3, label: '按钮徽章涟漪显现' },
      { t: 3.5, label: '多屏与手机大光圈盛放' },
    ],
    html: function (media, pal) {
      var fit = fitPoster(media);
      var layers = getLayers(media);
      var halos = layers.map(function (el, i) {
        var cx = Math.round((el.x + el.w * 0.5) * fit.w);
        var cy = Math.round((el.y + el.h * 0.5) * fit.h);
        var rad = Math.round(Math.max(el.w * fit.w, el.h * fit.h) * 0.56);
        return '<svg class="mg18-h" viewBox="' + (-rad) + ' ' + (-rad) + ' ' + (rad * 2) + ' ' + (rad * 2) + '" style="position:absolute;left:' + (cx - rad) + 'px;top:' + (cy - rad) + 'px;width:' + (rad * 2) + 'px;height:' + (rad * 2) + 'px;overflow:visible;pointer-events:none;z-index:46;opacity:0">'
          + '<circle cx="0" cy="0" r="' + Math.round(rad * 0.85) + '" fill="none" stroke="' + (i % 2 === 0 ? pal.accent : '#67e8f9') + '" stroke-width="2.4" stroke-dasharray="16 10"/>'
          + '</svg>';
      }).join('');
      return buildSceneHtml(media, pal, { camExtraHtml: halos, stageExtraHtml: mgDecoHtml(pal) });
    },
    setup: function (r, ctx) {
      cacheScene(r, ctx.media);
      r._halos = r.querySelectorAll('.mg18-h');
      r._mgDecos = r.querySelectorAll('.mg-d');
    },
    tick: function (r, t) {
      var plateP = seg(t, 0.0, 1.15, E.outQuart);
      r._plate.style.clipPath = 'circle(' + (plateP * 110).toFixed(1) + '% at 50% 50%)';
      applyCam(r._cam, 0, 0, 0, 0, 0, 0, lerp(0.94, 1.0, seg(t, 0.0, 5.0, E.outQuart)));

      for (var i = 0; i < r._els.length; i++) {
        var st = 0.48 + i * 0.38;
        var p = seg(t, st, st + 0.95, E.outQuart);
        var sc = lerp(0.86, 1.0, seg(t, st, st + 0.85, E.outBack));
        r._els[i].style.opacity = p > 0.01 ? '1' : '0';
        r._els[i].style.clipPath = 'circle(' + (p * 115).toFixed(1) + '% at 50% 50%)';
        r._els[i].style.transform = 'scale(' + clamp(sc, 0.5, 1.06).toFixed(4) + ')';

        var hp = inv(t, st, st + 0.95);
        if (r._halos[i]) {
          r._halos[i].style.opacity = (hp > 0 && hp < 1 ? Math.sin(hp * Math.PI) * 0.85 : 0).toFixed(3);
          r._halos[i].style.transform = 'scale(' + lerp(0.3, 1.12, E.outCubic(hp)).toFixed(3) + ') rotate(' + (hp * 90).toFixed(1) + 'deg)';
        }
      }
      tickMgDeco(r, t, 0.88);
      var sp = inv(t, 5.0, 6.4);
      tickSheen(r._sheen, sp, Math.sin(sp * Math.PI) * 0.58);
    },
  };

  /* 19 · 扁平节奏 · 矢量律动连播 */
  var img19 = {
    id: 'img-mg-kinetic-cards',
    index: '19',
    group: 'im-mg',
    name: '扁平节奏 · 矢量律动连播',
    en: 'MG Kinetic Rhythm Stagger',
    tag: 'MG 矢量律动',
    dur: 7.2,
    rest: 3.15,
    summary: '互联网发布会级扁平 MG 演示：标题下方自动划出动感高亮下划线，各元素自带偏移色块底影轻快错峰入场，随后底影回缩收拢为极简成片，镜头轻推呼应节拍。',
    refs: ['动感高亮下划线', '扁平偏移底影', '节拍轻推运镜', '干净清爽收拢'],
    beats: [
      { t: 0.0, label: '标志与标题划线出场' },
      { t: 1.5, label: '按钮徽章底影错峰入场' },
      { t: 3.0, label: '右侧多屏与手机轻弹就位' },
      { t: 5.0, label: '底影回缩全景定格' },
    ],
    html: function (media, pal) {
      var fit = fitPoster(media);
      var layers = getLayers(media);
      var accents = layers.map(function (el, i) {
        var isTxt = el.role === 'headline' || el.role === 'subhead';
        if (isTxt) {
          return '<div class="mg19-bar" data-ai="' + i + '" style="position:absolute;left:' + (el.x * fit.w + 4).toFixed(1) + 'px;top:' + ((el.y + el.h) * fit.h - 2).toFixed(1) + 'px;width:' + (el.w * fit.w * 0.72).toFixed(1) + 'px;height:5px;border-radius:999px;background:' + (el.role === 'headline' ? pal.accent : '#38bdf8') + ';transform:scaleX(0);transform-origin:0% 50%;z-index:44;pointer-events:none"></div>';
        }
        return '<div class="mg19-off" data-ai="' + i + '" style="position:absolute;left:' + (el.x * fit.w + 8).toFixed(1) + 'px;top:' + (el.y * fit.h + 8).toFixed(1) + 'px;width:' + (el.w * fit.w).toFixed(1) + 'px;height:' + (el.h * fit.h).toFixed(1) + 'px;border-radius:12px;background:' + hexToRgba(pal.accent, 0.22) + ';border:1.5px solid ' + hexToRgba(pal.accent, 0.55) + ';z-index:6;opacity:0;pointer-events:none"></div>';
      }).join('');
      return buildSceneHtml(media, pal, { camExtraHtml: accents, stageExtraHtml: mgDecoHtml(pal) });
    },
    setup: function (r, ctx) {
      cacheScene(r, ctx.media);
      r._accs = r.querySelectorAll('.mg19-bar, .mg19-off');
      r._mgDecos = r.querySelectorAll('.mg-d');
    },
    tick: function (r, t) {
      var tuck = seg(t, 4.75, 5.95, E.inOutQuart);
      var camTx = lerp(22, -16, seg(t, 0.0, 4.4, E.inOutCubic)) * (1 - tuck);
      var camSc = lerp(1.12, 1.0, seg(t, 0.0, 5.8, E.outQuart));
      applyCam(r._cam, camTx, 0, 0, 0, 0, 0, camSc);

      for (var i = 0; i < r._els.length; i++) {
        var st = 0.2 + i * 0.4;
        var p = seg(t, st, st + 0.78, E.outBack);
        var op = seg(t, st, st + 0.26, E.outCubic);
        var dy = lerp(38, 0, clamp(p, 0, 1.06));
        r._els[i].style.opacity = op.toFixed(3);
        r._els[i].style.transform = 'translate3d(0,' + dy.toFixed(1) + 'px,0) scale(' + lerp(0.9, 1.0, clamp(p, 0, 1.05)).toFixed(4) + ')';

        var ac = r._accs[i];
        if (ac) {
          if (ac.classList.contains('mg19-bar')) {
            var bp = seg(t, st + 0.15, st + 0.75, E.outExpo);
            ac.style.transform = 'scaleX(' + (bp * (1 - tuck)).toFixed(4) + ')';
            ac.style.opacity = (1 - tuck).toFixed(3);
          } else {
            var opA = seg(t, st + 0.12, st + 0.55, E.outCubic) * (1 - tuck);
            ac.style.opacity = opA.toFixed(3);
            ac.style.transform = 'translate3d(' + lerp(12, 0, tuck).toFixed(1) + 'px,' + lerp(12, 0, tuck).toFixed(1) + 'px,0)';
          }
        }
      }
      tickMgDeco(r, t, 0.85 * (1 - tuck * 0.45));
      var sp = inv(t, 5.4, 6.7);
      tickSheen(r._sheen, sp, Math.sin(sp * Math.PI) * 0.68);
    },
  };

  /* =========================================================================
     GROUP E · 玻璃线框 (im-wire) · 20–24  致敬网页端 willphan-skills 玻璃线框体系
     全系支持：SVG 精细元素线框自绘 → 厚壁磨砂玻璃显影过渡 → 尾段丝滑回正全幅！
     ========================================================================= */

  /* 生成图片全部解析元素的建筑级 SVG 线框路径（外框 + 每个元素矩形 + 文字虚线蓝图） */
  function buildWireframeSvgHtml(layers, fit, pal) {
    var fw = fit.w, fh = fit.h;
    var outerP = Math.round(2 * (fw + fh) + 24);
    var dk = pal && pal.dark;
    var strokeMain = dk ? 'rgba(250,245,235,.92)' : ((pal && pal.wireStroke) || 'rgba(37,99,235,.78)');
    var strokeSub = dk ? 'rgba(251,191,36,.72)' : ((pal && pal.accent) || '#2563EB');
    var strokeDash = dk ? 'rgba(244,238,228,.50)' : 'rgba(51,65,85,.45)';
    var rectFill = dk ? 'rgba(251,191,36,0.045)' : 'rgba(255,255,255,0.22)';

    var elRects = layers.map(function (el, i) {
      var rx = el.x * fw, ry = el.y * fh, rw = el.w * fw, rh = el.h * fh;
      var per = Math.round(2 * (rw + rh) + 12);
      var innerLines = '';
      if (el.role === 'headline' || el.role === 'subhead' || el.role === 'cta' || el.role === 'badge') {
        var yMid = (ry + rh * 0.5).toFixed(1);
        innerLines = '<line class="iw-dash" data-i="' + i + '" x1="' + (rx + 10).toFixed(1) + '" y1="' + yMid + '" x2="' + (rx + rw - 10).toFixed(1) + '" y2="' + yMid + '" stroke="' + strokeDash + '" stroke-width="' + (el.role === 'headline' ? '2.4' : '1.4') + '" stroke-linecap="round" stroke-dasharray="18 7" opacity="0"/>';
      } else if (el.role === 'hero' || el.role === 'phone') {
        innerLines = '<line class="iw-dash" data-i="' + i + '" x1="' + (rx + 8).toFixed(1) + '" y1="' + (ry + 22).toFixed(1) + '" x2="' + (rx + rw - 8).toFixed(1) + '" y2="' + (ry + 22).toFixed(1) + '" stroke="' + strokeDash + '" stroke-width="1.1" opacity="0"/>'
          + '<line class="iw-dash" data-i="' + i + '" x1="' + (rx + 12).toFixed(1) + '" y1="' + (ry + 44).toFixed(1) + '" x2="' + (rx + rw * 0.65).toFixed(1) + '" y2="' + (ry + 44).toFixed(1) + '" stroke="' + strokeDash + '" stroke-width="1.1" stroke-dasharray="14 6" opacity="0"/>';
      }
      return '<rect class="iw-rect" data-i="' + i + '" data-p="' + per + '" x="' + rx.toFixed(1) + '" y="' + ry.toFixed(1) + '" width="' + rw.toFixed(1) + '" height="' + rh.toFixed(1) + '" rx="8" fill="' + rectFill + '" stroke="' + strokeSub + '" stroke-width="1.25" stroke-dasharray="' + per + '" stroke-dashoffset="' + per + '"/>' + innerLines;
    }).join('');

    return '<svg class="iw-svg" viewBox="0 0 ' + fw + ' ' + fh + '" style="position:absolute;inset:0;width:100%;height:100%;overflow:visible;pointer-events:none;z-index:48">'
      + '<rect class="iw-outer" data-p="' + outerP + '" x="1" y="1" width="' + (fw - 2) + '" height="' + (fh - 2) + '" rx="14" fill="none" stroke="' + strokeMain + '" stroke-width="1.5" stroke-dasharray="' + outerP + '" stroke-dashoffset="' + outerP + '"/>'
      + elRects
      + '</svg>';
  }

  function tickWireSvg(r, drawP, fadeOutP) {
    var outer = r.querySelector('.iw-outer');
    var rects = r.querySelectorAll('.iw-rect');
    var dashes = r.querySelectorAll('.iw-dash');
    var svg = r.querySelector('.iw-svg');
    if (svg) svg.style.opacity = clamp(1 - fadeOutP, 0, 1).toFixed(3);
    if (outer) {
      var op = Number(outer.getAttribute('data-p')) || 2800;
      outer.setAttribute('stroke-dashoffset', (op * (1 - clamp(drawP * 1.15, 0, 1))).toFixed(1));
    }
    for (var i = 0; i < rects.length; i++) {
      var p = Number(rects[i].getAttribute('data-p')) || 600;
      var lp = clamp((drawP - i * 0.06) / 0.55, 0, 1);
      rects[i].setAttribute('stroke-dashoffset', (p * (1 - E.outCubic(lp))).toFixed(1));
    }
    for (var j = 0; j < dashes.length; j++) {
      dashes[j].style.opacity = clamp((drawP - 0.35) / 0.45, 0, 1).toFixed(3);
    }
  }

  /* 20 · 线框玻璃 · 厚壁晶板落位（致敬 willphan-skills 21 式） */
  var img20 = {
    id: 'img-wf-glass-slab',
    index: '20',
    group: 'im-wire',
    name: '线框玻璃 · 厚壁晶板落位',
    en: 'Wireframe Glass Slab Reveal',
    tag: '线框玻璃',
    dur: 8.0,
    rest: 4.15,
    summary: '引入网页端人气最高的 willphan-skills 线框玻璃美学：暗场俯仰透视中先用发光 SVG 线框自绘全部图片元素，随后 3D 厚壁磨砂玻璃晶块逐件腾空并丝滑融显高清实像，尾段优雅回正全幅！',
    refs: ['SVG 线框自绘', '3D 厚壁磨砂玻璃', '丝滑融屏显影', '尾段回正全幅'],
    beats: [
      { t: 0.0, label: '建筑俯仰线框自绘' },
      { t: 1.9, label: '厚壁磨砂晶块腾空' },
      { t: 4.2, label: '丝滑显影融为全彩' },
      { t: 6.1, label: '玻璃扫光回正全幅' },
    ],
    html: function (media, pal) {
      var fit = fitPoster(media);
      var layers = getLayers(media);
      var wfSvg = buildWireframeSvgHtml(layers, fit, pal);
      var glassBlocks = layers.map(function (el, i) {
        var gx = (el.x * fit.w).toFixed(1), gy = (el.y * fit.h).toFixed(1);
        var gw = (el.w * fit.w).toFixed(1), gh = (el.h * fit.h).toFixed(1);
        return '<div class="iw20-gb" data-gi="' + i + '" style="position:absolute;left:' + gx + 'px;top:' + gy + 'px;width:' + gw + 'px;height:' + gh + 'px;border-radius:10px;background:linear-gradient(145deg,rgba(255,255,255,.16),rgba(90,238,208,.07) 55%,rgba(12,32,38,.36));border:1px solid rgba(215,252,245,.42);box-shadow:0 16px 36px rgba(0,0,0,.46),inset 0 1px 0 rgba(255,255,255,.5),inset 0 -3px 0 rgba(70,220,192,.22);opacity:0;pointer-events:none;z-index:' + (22 + i) + '"></div>';
      }).join('');
      var marks = '<div class="iw20-marks im-mono" style="position:absolute;left:0;right:0;top:-24px;display:flex;justify-content:space-between;font-size:10px;letter-spacing:.12em;color:rgba(190,246,236,.72);border-bottom:1px solid rgba(150,240,224,.3);padding-bottom:4px;opacity:0;pointer-events:none"><span>WIREFRAME GLASS // ' + (media.width || 1024) + '×' + (media.height || 768) + '</span><span>' + layers.length + ' PARSED ELEMENTS</span></div>';
      var slabRim = '<div class="iw20-slab" style="position:absolute;inset:-4px;border-radius:16px;border:2px solid rgba(190,248,238,.32);box-shadow:0 26px 70px rgba(0,0,0,.62),0 6px 0 rgba(48,118,112,.45),inset 0 1px 0 rgba(255,255,255,.42);pointer-events:none;z-index:46;opacity:0"></div>';
      var shaft = '<div style="position:absolute;left:140px;top:-120px;width:680px;height:640px;background:radial-gradient(ellipse 62% 54% at 50% 20%,rgba(220,255,248,.16),rgba(60,220,190,.05) 50%,transparent 74%);filter:blur(28px);pointer-events:none;z-index:2"></div>';
      return buildSceneHtml(media, pal, { withShadow: true, withDust: true, camExtraHtml: wfSvg + glassBlocks + marks + slabRim, stageExtraHtml: shaft });
    },
    setup: function (r, ctx) {
      cacheScene(r, ctx.media);
      r._gbs = r.querySelectorAll('.iw20-gb');
      r._marks = r.querySelector('.iw20-marks');
      r._slab = r.querySelector('.iw20-slab');
    },
    tick: function (r, t) {
      var drawP = seg(t, 0.0, 2.05, E.inOutCubic);
      var liftGlass = seg(t, 1.75, 3.35, E.outQuint);
      var meltReal = seg(t, 3.25, 5.15, E.inOutCubic);
      var level = seg(t, 5.35, 7.15, E.outQuart);

      var rx = lerp(34, 24, liftGlass) * (1 - level);
      var ry = lerp(-24, -14, liftGlass) * (1 - level);
      var rz = lerp(4, 2, liftGlass) * (1 - level);
      var sc = lerp(0.84, 0.92, liftGlass) + lerp(0, 0.08, level);
      applyCam(r._cam, 0, lerp(24, 0, level), 0, rx, ry, rz, sc);

      tickWireSvg(r, drawP, seg(t, 4.1, 5.6, E.outCubic));
      r._plate.style.opacity = seg(t, 3.1, 4.7, E.outCubic).toFixed(3);
      r._marks.style.opacity = (seg(t, 0.35, 1.1, E.outCubic) * (1 - level)).toFixed(3);
      r._slab.style.opacity = (seg(t, 1.8, 2.9, E.outCubic) * (1 - level * 0.65)).toFixed(3);

      for (var i = 0; i < r._els.length; i++) {
        var el = r._layersData[i];
        var stG = 1.65 + i * 0.14;
        var gP = seg(t, stG, stG + 0.95, E.outQuint);
        var zLift = (26 + (el.z || 40) * 0.45) * gP * (1 - seg(t, 4.8, 6.4, E.inOutCubic));

        var gb = r._gbs[i];
        if (gb) {
          var gbFade = 1 - seg(t, 4.35 + i * 0.08, 5.45 + i * 0.08, E.outCubic);
          gb.style.opacity = (gP * gbFade * 0.92).toFixed(3);
          gb.style.transform = 'translate3d(0,0,' + zLift.toFixed(1) + 'px)';
        }
        var realOp = seg(t, 3.2 + i * 0.14, 4.45 + i * 0.14, E.inOutCubic);
        r._els[i].style.opacity = realOp.toFixed(3);
        r._els[i].style.transform = 'translate3d(0,0,' + (zLift + 1).toFixed(1) + 'px)';
        if (r._shs[i]) r._shs[i].style.opacity = (gP * (1 - level) * 0.55).toFixed(3);
      }

      var sp = inv(t, 5.7, 7.35);
      tickSheen(r._sheen, sp, Math.sin(sp * Math.PI) * 0.9);
      tickDusts(r, t, 0.72);
    },
  };

  /* 21 · 蓝图扫描 · 玻璃激光显影（致敬网页端 22 式） */
  var img21 = {
    id: 'img-wf-laser-sweep',
    index: '21',
    group: 'im-wire',
    name: '蓝图扫描 · 玻璃激光显影',
    en: 'Blueprint Glass Laser Sweep',
    tag: '玻璃蓝图扫描',
    dur: 7.8,
    rest: 3.7,
    summary: '深靛青玻璃暗房中呈现发光元素线框与单色冰青玻璃幽灵底稿，垂直冰青激光幕自左向右平滑掠过，逐像素结晶为全彩实像并平滑回正！',
    refs: ['冰青玻璃蓝图', '垂直激光幕扫', '逐像素全彩结晶', '平滑回正'],
    beats: [
      { t: 0.0, label: '俯仰玻璃蓝图自绘' },
      { t: 1.7, label: '冰青激光自左启动' },
      { t: 4.5, label: '全幅元素激光结晶' },
      { t: 5.9, label: '抬升回正棚拍扫光' },
    ],
    html: function (media, pal) {
      var fit = fitPoster(media);
      var layers = getLayers(media);
      var wfSvg = buildWireframeSvgHtml(layers, fit, pal);
      var bpGhost = '<img class="iw21-ghost" src="' + ((media._compiled && media._compiled.enhancedSrc) || media.src) + '" alt="" style="position:absolute;inset:0;width:100%;height:100%;object-fit:fill;border-radius:14px;filter:grayscale(1) sepia(1) hue-rotate(130deg) saturate(3) contrast(1.2) brightness(.65);opacity:0;pointer-events:none;z-index:4">';
      var laser = '<div class="iw21-laser" style="position:absolute;top:-22px;bottom:-22px;width:6px;background:linear-gradient(180deg,transparent,' + pal.accent + ',#ffffff,' + pal.accent + ',transparent);box-shadow:0 0 32px 10px ' + pal.accentGlow + ';opacity:0;z-index:54;pointer-events:none"></div>';
      var glassPane = '<div class="iw21-pane" style="position:absolute;inset:-3px;border-radius:15px;border:1.5px solid rgba(130,248,225,.42);background:linear-gradient(135deg,rgba(255,255,255,.09),transparent 42%,rgba(40,210,160,.08));pointer-events:none;z-index:50"></div>';
      return buildSceneHtml(media, pal, { withDust: true, camExtraHtml: bpGhost + wfSvg + glassPane + laser });
    },
    setup: function (r, ctx) {
      cacheScene(r, ctx.media);
      r._ghost = r.querySelector('.iw21-ghost');
      r._laser = r.querySelector('.iw21-laser');
      r._pane = r.querySelector('.iw21-pane');
    },
    tick: function (r, t) {
      var drawP = seg(t, 0.0, 1.55, E.inOutCubic);
      var scan = seg(t, 1.65, 5.15, E.inOutCubic);
      var level = seg(t, 5.2, 6.95, E.outQuart);

      var rx = lerp(26, 16, drawP) * (1 - level);
      var ry = lerp(-20, -10, drawP) * (1 - level);
      var sc = lerp(0.86, 0.94, drawP) + lerp(0, 0.06, level);
      applyCam(r._cam, 0, lerp(18, 0, level), 0, rx, ry, 0, sc);

      tickWireSvg(r, drawP, seg(t, 4.8, 6.0, E.outCubic));
      r._ghost.style.opacity = (seg(t, 0.65, 1.45, E.outCubic) * (1 - seg(t, 4.9, 5.6, E.outCubic)) * 0.72).toFixed(3);
      r._plate.style.clipPath = 'inset(0 ' + ((1 - scan) * 100).toFixed(2) + '% 0 0)';
      r._laser.style.left = lerp(-14, r._fit.w + 14, scan).toFixed(1) + 'px';
      r._laser.style.opacity = (Math.sin(scan * Math.PI) * 0.98).toFixed(3);
      r._pane.style.opacity = (1 - level * 0.72).toFixed(3);

      for (var i = 0; i < r._els.length; i++) {
        var el = r._layersData[i];
        var lp = inv(scan, Math.max(0, el.x - 0.02), Math.min(1, el.x + el.w + 0.02));
        var zPop = Math.sin(lp * Math.PI) * 28 * (1 - level);
        r._els[i].style.opacity = lp > 0.005 ? '1' : '0';
        r._els[i].style.clipPath = 'inset(0 ' + ((1 - lp) * 100).toFixed(1) + '% 0 0)';
        r._els[i].style.transform = 'translate3d(0,0,' + zPop.toFixed(1) + 'px)';
      }

      var sp = inv(t, 5.8, 7.2);
      tickSheen(r._sheen, sp, Math.sin(sp * Math.PI) * 0.85);
      tickDusts(r, t, 0.65);
    },
  };

  /* 22 · 玻璃分层 · 线框 Z 轴合体（致敬网页端 23 式） */
  var img22 = {
    id: 'img-wf-z-explode',
    index: '22',
    group: 'im-wire',
    name: '玻璃分层 · 线框 Z 轴合体',
    en: 'Glass Wireframe Z-Explode',
    tag: '三层玻璃合体',
    dur: 8.0,
    rest: 3.1,
    summary: '建筑 CAD 级三层磨砂玻璃爆炸分层：底层深色底板、中层发光 SVG 元素线框晶板、顶层去底透明实像在 Z 轴拉开距离并由四角激光定位针相连，随后磁吸压合融屏并回正！',
    refs: ['三层 CAD 玻璃板', 'Z 轴爆炸分离', '磁吸压合融屏', '优雅回正'],
    beats: [
      { t: 0.0, label: '三层玻璃 Z 轴展开' },
      { t: 1.8, label: '等距视角纵深巡览' },
      { t: 4.1, label: '三层玻璃磁吸压合' },
      { t: 5.9, label: '融合闪光回正定格' },
    ],
    html: function (media, pal) {
      var fit = fitPoster(media);
      var layers = getLayers(media);
      var wfSvg = buildWireframeSvgHtml(layers, fit, pal);
      var midGlass = '<div class="iw22-mid" style="position:absolute;inset:0;border-radius:14px;background:linear-gradient(135deg,rgba(160,255,236,.12),rgba(14,42,48,.34));border:1.5px solid rgba(120,248,220,.52);box-shadow:0 24px 64px rgba(0,0,0,.45),inset 0 1px 0 rgba(255,255,255,.45);transform-style:preserve-3d;pointer-events:none;z-index:20">' + wfSvg + '</div>';
      var pins = '<div class="iw22-pins" style="position:absolute;inset:0;pointer-events:none;z-index:18">'
        + '<i style="position:absolute;left:10px;top:10px;width:6px;height:6px;border-radius:50%;background:' + pal.accent + ';box-shadow:0 0 12px ' + pal.accent + '"></i>'
        + '<i style="position:absolute;right:10px;top:10px;width:6px;height:6px;border-radius:50%;background:' + pal.accent + ';box-shadow:0 0 12px ' + pal.accent + '"></i>'
        + '<i style="position:absolute;left:10px;bottom:10px;width:6px;height:6px;border-radius:50%;background:' + pal.accent + ';box-shadow:0 0 12px ' + pal.accent + '"></i>'
        + '<i style="position:absolute;right:10px;bottom:10px;width:6px;height:6px;border-radius:50%;background:' + pal.accent + ';box-shadow:0 0 12px ' + pal.accent + '"></i>'
        + '</div>';
      return buildSceneHtml(media, pal, { withShadow: true, withDust: true, camExtraHtml: midGlass + pins });
    },
    setup: function (r, ctx) {
      cacheScene(r, ctx.media);
      r._mid = r.querySelector('.iw22-mid');
      r._pins = r.querySelector('.iw22-pins');
      r._layersBox = r.querySelector('.im-layers');
    },
    tick: function (r, t) {
      var open = seg(t, 0.0, 1.65, E.outQuint);
      var compress = seg(t, 3.85, 5.55, E.inOutQuart);
      var sep = open * (1 - compress);
      var level = seg(t, 5.2, 7.1, E.outQuart);

      var rx = lerp(34, 24, inv(t, 0.0, 4.2)) * (1 - level);
      var ry = lerp(-26, 16, seg(t, 0.6, 5.2, E.inOutCubic)) * (1 - level);
      var sc = lerp(0.82, 0.88, open) + lerp(0, 0.12, level);
      applyCam(r._cam, 0, lerp(18, 0, level), 0, rx, ry, 0, sc);

      tickWireSvg(r, seg(t, 0.15, 1.9, E.outCubic), seg(t, 4.8, 5.8, E.outCubic));
      r._plate.style.transform = 'translateZ(' + (-86 * sep).toFixed(1) + 'px)';
      r._mid.style.transform = 'translateZ(' + (8 * sep).toFixed(1) + 'px)';
      r._mid.style.opacity = (open * (1 - seg(t, 5.0, 5.9, E.outCubic))).toFixed(3);
      r._pins.style.opacity = (sep * 0.9).toFixed(3);
      r._layersBox.style.transform = 'translateZ(' + (92 * sep).toFixed(1) + 'px)';

      for (var i = 0; i < r._els.length; i++) {
        var extraZ = ((r._layersData[i].z || 40) * 0.42) * sep;
        r._els[i].style.opacity = seg(t, 0.7 + i * 0.1, 1.5 + i * 0.1, E.outCubic).toFixed(3);
        r._els[i].style.transform = 'translate3d(0,0,' + extraZ.toFixed(1) + 'px)';
        if (r._shs[i]) r._shs[i].style.opacity = (sep * 0.48).toFixed(3);
      }

      var sp = inv(t, 5.7, 7.3);
      tickSheen(r._sheen, sp, Math.sin(sp * Math.PI) * 0.88);
      tickDusts(r, t, 0.7);
    },
  };

  /* 23 · 射线晶镜 · 线框局部实化（致敬网页端 24 式） */
  var img23 = {
    id: 'img-wf-xray-lens',
    index: '23',
    group: 'im-wire',
    name: '射线晶镜 · 线框局部实化',
    en: 'X-Ray Glass Lens Reveal',
    tag: '射线晶镜',
    dur: 8.0,
    rest: 3.15,
    summary: '倾斜发光蓝图画板上悬停一枚高精度刻度水晶放大环，晶环自标题区游走至多屏主视觉，环内即刻透视出高清全彩实像，终段晶环全屏绽放并回正！',
    refs: ['刻度水晶 X-Ray 环', '蓝图局部实化', '圆环全屏绽放', '3D 优雅回正'],
    beats: [
      { t: 0.0, label: '元素线框蓝图铺开' },
      { t: 1.4, label: '水晶环扫过标题区' },
      { t: 3.2, label: '水晶环游走多屏与手机' },
      { t: 5.0, label: '光环绽放全幅回正' },
    ],
    html: function (media, pal) {
      var fit = fitPoster(media);
      var layers = getLayers(media);
      var wfSvg = buildWireframeSvgHtml(layers, fit, pal);
      var bpLayer = '<div class="iw23-bp" style="position:absolute;inset:0;border-radius:14px;overflow:hidden;z-index:4;pointer-events:none">'
        + '<img src="' + media.src + '" alt="" style="width:100%;height:100%;object-fit:fill;filter:grayscale(1) sepia(1) hue-rotate(132deg) saturate(3) brightness(.52);opacity:.72">'
        + '</div>';
      var lens = '<div class="iw23-lens" style="position:absolute;width:210px;height:210px;margin:-105px 0 0 -105px;border-radius:50%;pointer-events:none;z-index:56;opacity:0;box-shadow:0 0 36px ' + pal.accentGlow + ',inset 0 0 24px rgba(255,255,255,.32);border:2px solid rgba(180,255,242,.88)">'
        + '<svg viewBox="0 0 210 210" style="width:100%;height:100%"><circle class="iw23-tick" cx="105" cy="105" r="95" fill="none" stroke="' + pal.accent + '" stroke-width="2" stroke-dasharray="4 10"/></svg>'
        + '</div>';
      return buildSceneHtml(media, pal, { withDust: true, camExtraHtml: bpLayer + wfSvg + lens });
    },
    setup: function (r, ctx) {
      cacheScene(r, ctx.media);
      r._bp = r.querySelector('.iw23-bp');
      r._lens = r.querySelector('.iw23-lens');
      r._tick = r.querySelector('.iw23-tick');
      r._layersBox = r.querySelector('.im-layers');
    },
    tick: function (r, t) {
      var drawP = seg(t, 0.0, 1.35, E.outCubic);
      var tour = seg(t, 1.25, 4.65, E.inOutCubic);
      var bloom = seg(t, 4.75, 6.25, E.inOutQuart);
      var level = seg(t, 5.35, 7.2, E.outQuart);

      var rx = lerp(24, 16, drawP) * (1 - level);
      var ry = lerp(-18, 10, tour) * (1 - level);
      var sc = lerp(0.88, 0.94, drawP) + lerp(0, 0.06, level);
      applyCam(r._cam, 0, 0, 0, rx, ry, 0, sc);

      // 晶镜游走轨迹：左上标题 → 中下按钮 → 右侧多屏与手机 → 中心绽放
      var lxPct = lerp(24, 72, tour);
      var lyPct = 36 + Math.sin(tour * Math.PI * 1.35) * 20;
      var radPct = lerp(16, 128, bloom);
      var clipStr = 'circle(' + radPct.toFixed(1) + '% at ' + lxPct.toFixed(1) + '% ' + lyPct.toFixed(1) + '%)';

      tickWireSvg(r, drawP, seg(t, 5.0, 6.1, E.outCubic));
      r._bp.style.opacity = (seg(t, 0.35, 1.1, E.outCubic) * (1 - bloom)).toFixed(3);
      r._plate.style.clipPath = clipStr;
      r._layersBox.style.clipPath = clipStr;

      r._lens.style.left = (lxPct / 100 * r._fit.w).toFixed(1) + 'px';
      r._lens.style.top = (lyPct / 100 * r._fit.h).toFixed(1) + 'px';
      r._lens.style.opacity = (seg(t, 1.0, 1.5, E.outCubic) * (1 - seg(t, 4.85, 5.7, E.outCubic))).toFixed(3);
      r._lens.style.transform = 'scale(' + lerp(1.0, 3.6, bloom).toFixed(2) + ')';
      r._tick.style.transformOrigin = '105px 105px';
      r._tick.style.transform = 'rotate(' + (t * 52).toFixed(1) + 'deg)';

      for (var i = 0; i < r._els.length; i++) {
        r._els[i].style.opacity = '1';
        r._els[i].style.transform = 'translate3d(0,0,0)';
      }

      var sp = inv(t, 5.9, 7.35);
      tickSheen(r._sheen, sp, Math.sin(sp * Math.PI) * 0.86);
      tickDusts(r, t, 0.68);
    },
  };

  /* 24 · 晶框描边 · 逐件充盈显影（正面线框自绘 → 原地逐件充盈实像 → 二段 3D 分层推镜与扫光） */
  var img24 = {
    id: 'img-wf-crystal-bloom',
    index: '24',
    group: 'im-wire',
    name: '晶框描边 · 逐件充盈显影',
    en: 'Wireframe Stroke to Element Bloom',
    tag: '描边充盈显影',
    dur: 7.8,
    rest: 2.95,
    summary: '更自然连贯的正面玻璃线框显影：先在微倾正面视角勾勒全部画内元素的发光晶框描边，落笔即在线框原地逐件充盈出高清实像，紧接开启二段 3D 阶梯浮升与推镜扫光！',
    refs: ['正面晶框描边', '原地逐件充盈', '二段 3D 阶梯浮升', '回正棚拍扫光'],
    beats: [
      { t: 0.0, label: '正面发光晶框自绘' },
      { t: 1.7, label: '原地逐件充盈实像' },
      { t: 4.0, label: '二段 3D 阶梯浮升推镜' },
      { t: 6.1, label: '平稳落位回正扫光' },
    ],
    html: function (media, pal) {
      var fit = fitPoster(media);
      var layers = getLayers(media);
      var wfSvg = buildWireframeSvgHtml(layers, fit, pal);
      var fills = layers.map(function (el, i) {
        return '<div class="iw24-fill" data-fi="' + i + '" style="position:absolute;left:' + (el.x * fit.w).toFixed(1) + 'px;top:' + (el.y * fit.h).toFixed(1) + 'px;width:' + (el.w * fit.w).toFixed(1) + 'px;height:' + (el.h * fit.h).toFixed(1) + 'px;border-radius:10px;background:linear-gradient(135deg,rgba(140,255,232,.26),rgba(40,210,160,.08));border:1px solid rgba(160,255,238,.55);box-shadow:0 0 24px ' + pal.accentSoft + ';opacity:0;pointer-events:none;z-index:' + (26 + i) + '"></div>';
      }).join('');
      var glassRim = '<div class="iw24-rim" style="position:absolute;inset:-3px;border-radius:15px;border:1.5px solid rgba(150,248,230,.46);box-shadow:0 24px 66px rgba(0,0,0,.52),inset 0 1px 0 rgba(255,255,255,.42);pointer-events:none;z-index:49;opacity:0"></div>';
      return buildSceneHtml(media, pal, { withShadow: true, withGlow: true, withDust: true, camExtraHtml: wfSvg + fills + glassRim });
    },
    setup: function (r, ctx) {
      cacheScene(r, ctx.media);
      r._fills = r.querySelectorAll('.iw24-fill');
      r._grim = r.querySelector('.iw24-rim');
    },
    tick: function (r, t) {
      // 第一幕 (0~1.8s)：自然正面微倾描边；第二幕 (1.7~4.0s)：原地逐件充盈实像；
      // 第三幕 (4.0~6.2s)：二段 3D 阶梯浮升 + 柔和推镜巡航；第四幕 (6.2~7.8s)：平稳落位回正 + 玻璃扫光
      var drawP = seg(t, 0.0, 1.85, E.inOutCubic);
      var plateIn = seg(t, 1.55, 2.75, E.outCubic);
      var act3 = Math.sin(inv(t, 3.85, 6.55) * Math.PI);
      var level = seg(t, 5.85, 7.25, E.outQuart);

      var rx = lerp(10, 4, seg(t, 0.0, 3.8, E.outCubic)) * (1 - level) + act3 * 12;
      var ry = lerp(-6, -2, seg(t, 0.0, 3.8, E.outCubic)) * (1 - level) + Math.sin(inv(t, 3.85, 6.55) * Math.PI * 1.4) * 14 * (1 - level);
      var sc = lerp(0.94, 0.98, drawP) + act3 * 0.08 + lerp(0, 0.02, level);
      var camTx = Math.sin(inv(t, 3.85, 6.55) * Math.PI) * -18 * (1 - level);
      applyCam(r._cam, camTx, 0, 0, rx, ry, 0, sc);

      tickWireSvg(r, drawP, seg(t, 3.35, 4.35, E.outCubic));
      r._plate.style.opacity = plateIn.toFixed(3);
      r._grim.style.opacity = (seg(t, 0.25, 1.1, E.outCubic) * (1 - level * 0.55)).toFixed(3);

      for (var i = 0; i < r._els.length; i++) {
        var el = r._layersData[i];
        var st = 1.65 + i * 0.24;
        var bloomP = seg(t, st, st + 0.78, E.outQuart);
        var fillFlash = Math.sin(inv(t, st - 0.12, st + 0.68) * Math.PI);
        var liftZ = (el.z || 45) * 0.92 * act3 * (1 - level);
        var popSc = lerp(0.94, 1.0, bloomP) + act3 * (el.role === 'phone' || el.role === 'cta' ? 0.04 : 0.015);
        var dy = lerp(12, 0, bloomP) - act3 * (el.role === 'phone' ? 8 : 3);

        r._els[i].style.opacity = seg(t, st, st + 0.42, E.outCubic).toFixed(3);
        r._els[i].style.transform = 'translate3d(0,' + dy.toFixed(1) + 'px,' + liftZ.toFixed(1) + 'px) scale(' + popSc.toFixed(4) + ')';
        if (r._fills[i]) {
          r._fills[i].style.opacity = (fillFlash * 0.85).toFixed(3);
          r._fills[i].style.transform = 'scale(' + lerp(0.96, 1.02, fillFlash).toFixed(3) + ')';
        }
        if (r._shs[i]) {
          r._shs[i].style.opacity = (act3 * (1 - level) * 0.58).toFixed(3);
          r._shs[i].style.transform = 'translate3d(' + (-ry * 0.5).toFixed(1) + 'px,' + (14 + liftZ * 0.12).toFixed(1) + 'px,' + (-liftZ * 0.8).toFixed(1) + 'px)';
        }
        if (r._glows[i]) r._glows[i].style.opacity = (fillFlash * 0.55).toFixed(3);
      }

      var sp = inv(t, 6.0, 7.45);
      tickSheen(r._sheen, sp, Math.sin(sp * Math.PI) * 0.9);
      tickDusts(r, t, 0.72);
    },
  };

  /* =========================================================================
     GROUP F · 创意精选 (im-creative) · 16–20  全新 5 式高质感艺术/光学/实体创意动画
     ========================================================================= */

  /* 16 · 拍立得相册 · 逐层贴纸显影 */
  var img25 = {
    id: 'img-cr-polaroid-stack',
    index: '16',
    group: 'im-creative',
    name: '拍立得相册 · 逐层贴纸显影',
    en: 'Polaroid Sticker Develop',
    tag: '拍立得贴纸',
    dur: 6.8,
    rest: 5.2,
    summary: '实体拍立得白边相框配半透明和纸胶带落于桌面，底图如相纸曝光般由暖白渐显，随后拆解出的文字与视觉主体如立体贴纸逐一啪嗒贴合，质感温润讨喜！',
    refs: ['拍立得白边画框', '和纸胶带装饰', '相纸曝光显影', '立体贴纸啪嗒贴合'],
    beats: [
      { t: 0.0, label: '拍立得相纸轻落桌面' },
      { t: 0.9, label: '相纸暖白显影底图' },
      { t: 2.0, label: '拆解元素贴纸逐层落位' },
      { t: 4.9, label: '回正全幅定格展示' },
    ],
    html: function (media, pal) {
      var fit = fitPoster(media);
      var frame = '<div class="ic25-mat" style="position:absolute;left:-16px;right:-16px;top:-16px;bottom:-48px;background:#fffdf8;border-radius:8px;box-shadow:0 28px 64px rgba(45,32,16,.22),0 3px 10px rgba(0,0,0,.08);z-index:-1;pointer-events:none">'
        + '<div style="position:absolute;left:50%;top:-12px;width:92px;height:24px;margin-left:-46px;background:rgba(245,158,11,.36);border:1px solid rgba(217,119,6,.22);transform:rotate(-2.2deg)"></div>'
        + '<div style="position:absolute;left:18px;right:18px;bottom:14px;display:flex;justify-content:space-between;align-items:center;font-size:12px;font-weight:750;color:#4a3b2c"><span>' + esc((media.title || media.name || 'INSTANT PRINT').slice(0, 26)) + '</span><span class="im-mono" style="font-size:10px;opacity:.55">POLAROID · 2×</span></div>'
        + '</div>'
        + '<div class="ic25-dev" style="position:absolute;inset:0;background:#fff9ef;z-index:45;pointer-events:none"></div>';
      return buildSceneHtml(media, pal, { withShadow: true, camExtraHtml: frame });
    },
    setup: function (r, ctx) {
      cacheScene(r, ctx.media);
      r._dev = r.querySelector('.ic25-dev');
    },
    tick: function (r, t) {
      var drop = seg(t, 0.0, 0.95, E.outBack);
      var flat = seg(t, 4.6, 5.8, E.inOutQuart);
      var rotZ = lerp(-7.5, -2.2, clamp(drop, 0, 1)) * (1 - flat);
      var ty = lerp(-90, -10, clamp(drop, 0, 1.05)) + lerp(0, 10, flat);
      var sc = lerp(0.84, 0.88, clamp(drop, 0, 1)) + lerp(0, 0.04, flat);
      applyCam(r._cam, 0, ty, 0, 0, 0, rotZ, sc);

      r._plate.style.opacity = seg(t, 0.2, 0.9, E.outCubic).toFixed(3);
      r._dev.style.opacity = (1 - seg(t, 0.55, 1.85, E.outCubic)).toFixed(3);

      for (var i = 0; i < r._els.length; i++) {
        var st = 1.65 + i * 0.24;
        var p = seg(t, st, st + 0.58, E.outBack);
        var op = seg(t, st, st + 0.24, E.outCubic);
        var zLift = lerp(46, 0, clamp(p, 0, 1));
        var s = lerp(1.16, 1.0, clamp(p, 0, 1.04));
        var rz = lerp((i % 2 === 0 ? -4 : 4), 0, clamp(p, 0, 1));
        applyEl(r._ins[i], 0, lerp(-14, 0, clamp(p, 0, 1)), zLift, 0, 0, rz, s, op);
        if (r._shs[i]) r._shs[i].style.opacity = (op * 0.42 * (1 - flat * 0.4)).toFixed(3);
      }
      var sp = seg(t, 4.9, 6.2, E.inOutCubic);
      tickSheen(r._sheen, sp, Math.sin(sp * Math.PI) * 0.72);
    },
  };

  /* 17 · 瑞士海报 · 坐标标尺排版 */
  var img26 = {
    id: 'img-cr-swiss-grid',
    index: '17',
    group: 'im-creative',
    name: '瑞士海报 · 坐标标尺排版',
    en: 'Swiss International Grid',
    tag: '瑞士海报',
    dur: 6.8,
    rest: 5.0,
    summary: '瑞士国际主义平面海报美学：精准细网格标尺与四角定位十字先展开铺底，各拆解图文块沿坐标网格精准错位滑入咬合，伴随极简编号角标呈现杂志级视觉秩序。',
    refs: ['瑞士平面网格', '四角套准十字', '坐标轨道精准咬合', '杂志秩序美感'],
    beats: [
      { t: 0.0, label: '标尺网格与十字展开' },
      { t: 0.8, label: '底板干脆滑入定锚' },
      { t: 1.5, label: '图文模块按网格咬合' },
      { t: 4.8, label: '标尺退隐全画幅定格' },
    ],
    html: function (media, pal) {
      var dk = !!pal.dark;
      var lc = dk ? 'rgba(255,255,255,.22)' : 'rgba(24,24,27,.22)';
      var tx = pal.ink || '#18181b';
      var chrome = '<div class="ic26-grid" style="position:absolute;inset:-24px;pointer-events:none;z-index:42;opacity:0">'
        + '<div style="position:absolute;left:0;right:0;top:0;height:1px;background:' + lc + '"></div>'
        + '<div style="position:absolute;left:0;right:0;bottom:0;height:1px;background:' + lc + '"></div>'
        + '<div style="position:absolute;top:0;bottom:0;left:0;width:1px;background:' + lc + '"></div>'
        + '<div style="position:absolute;top:0;bottom:0;right:0;width:1px;background:' + lc + '"></div>'
        + '<div style="position:absolute;left:33.3%;top:0;bottom:0;width:1px;border-left:1px dashed ' + lc + '"></div>'
        + '<div style="position:absolute;left:66.6%;top:0;bottom:0;width:1px;border-left:1px dashed ' + lc + '"></div>'
        + '<span class="im-mono" style="position:absolute;left:0;top:-16px;font-size:9.5px;font-weight:800;letter-spacing:.12em;color:' + tx + ';opacity:.68">SWISS GRID // ' + (media.width || 1024) + '×' + (media.height || 768) + '</span>'
        + '<span class="im-mono" style="position:absolute;right:0;top:-16px;font-size:9.5px;font-weight:800;letter-spacing:.12em;color:' + pal.accent + '">MODULAR LAYOUT</span>'
        + '<span style="position:absolute;left:-10px;top:-10px;font-size:14px;font-weight:800;color:' + pal.accent + '">+</span>'
        + '<span style="position:absolute;right:-10px;bottom:-10px;font-size:14px;font-weight:800;color:' + pal.accent + '">+</span>'
        + '</div>';
      return buildSceneHtml(media, pal, { withShadow: true, camExtraHtml: chrome });
    },
    setup: function (r, ctx) {
      cacheScene(r, ctx.media);
      r._grid = r.querySelector('.ic26-grid');
    },
    tick: function (r, t) {
      var intro = seg(t, 0.0, 0.72, E.outQuint);
      var settle = seg(t, 4.6, 5.8, E.inOutQuart);
      applyCam(r._cam, 0, 0, 0, 0, 0, 0, lerp(0.90, 0.94, intro) + lerp(0, 0.04, settle));
      r._grid.style.opacity = (seg(t, 0.05, 0.55, E.outCubic) * (1 - seg(t, 4.8, 5.7, E.outCubic) * 0.78)).toFixed(3);
      r._plate.style.opacity = seg(t, 0.35, 1.05, E.outQuart).toFixed(3);

      for (var i = 0; i < r._els.length; i++) {
        var st = 0.95 + i * 0.22;
        var p = seg(t, st, st + 0.65, E.outQuint);
        var dir = i % 4;
        var dx = dir === 0 ? -72 : (dir === 1 ? 72 : 0);
        var dy = dir === 2 ? -54 : (dir === 3 ? 54 : 0);
        applyEl(r._ins[i], lerp(dx, 0, p), lerp(dy, 0, p), 0, 0, 0, 0, lerp(0.94, 1.0, p), seg(t, st, st + 0.28, E.outCubic));
      }
      var sp = seg(t, 4.7, 6.0, E.inOutCubic);
      tickSheen(r._sheen, sp, Math.sin(sp * Math.PI) * 0.75);
    },
  };

  /* 18 · 折纸展屏 · 三折立体翻开 */
  var img27 = {
    id: 'img-cr-origami-fold',
    index: '18',
    group: 'im-creative',
    name: '折纸展屏 · 三折立体翻开',
    en: 'Tri-Fold Brochure Unfold',
    tag: '折纸三折',
    dur: 7.0,
    rest: 5.2,
    summary: '物理三折宣传册展开动效：画面如精装三折页般从左右向中心折叠合拢，随即在 3D 透视中优雅翻开展平，随后拆解出的文字与前景元素轻盈浮起呈现立体浮雕感！',
    refs: ['三折页物理展开', '3D 铰链折痕光影', '立体浮雕层级', '暖阳棚拍质感'],
    beats: [
      { t: 0.0, label: '三折画册立体入场' },
      { t: 0.8, label: '左右折页 3D 翻开展平' },
      { t: 2.6, label: '核心图文元素立体浮现' },
      { t: 5.0, label: '扫光掠过全幅定格' },
    ],
    html: function (media, pal) {
      var fit = fitPoster(media);
      var compiled = media && media._compiled;
      var cleanBg = (compiled && compiled.cleanBgSrc) || media.src;
      var sw = fit.w / 3;
      var folds = '<div class="ic27-folds" style="position:absolute;inset:0;perspective:1200px;transform-style:preserve-3d;z-index:8;pointer-events:none">'
        + '<div class="ic27-fl" style="position:absolute;left:0;top:0;width:' + (sw + 1).toFixed(1) + 'px;height:100%;overflow:hidden;transform-origin:100% 50%;backface-visibility:hidden;border-radius:14px 0 0 14px">'
        + '  <img src="' + cleanBg + '" alt="" style="position:absolute;left:0;top:0;width:' + fit.w + 'px;height:' + fit.h + 'px;object-fit:fill">'
        + '  <div class="ic27-shl" style="position:absolute;inset:0;background:linear-gradient(90deg,rgba(0,0,0,.38),transparent);opacity:1"></div>'
        + '</div>'
        + '<div class="ic27-fc" style="position:absolute;left:' + sw.toFixed(1) + 'px;top:0;width:' + (sw + 1).toFixed(1) + 'px;height:100%;overflow:hidden">'
        + '  <img src="' + cleanBg + '" alt="" style="position:absolute;left:' + (-sw).toFixed(1) + 'px;top:0;width:' + fit.w + 'px;height:' + fit.h + 'px;object-fit:fill">'
        + '</div>'
        + '<div class="ic27-fr" style="position:absolute;left:' + (sw * 2).toFixed(1) + 'px;top:0;width:' + (sw + 1).toFixed(1) + 'px;height:100%;overflow:hidden;transform-origin:0% 50%;backface-visibility:hidden;border-radius:0 14px 14px 0">'
        + '  <img src="' + cleanBg + '" alt="" style="position:absolute;left:' + (-sw * 2).toFixed(1) + 'px;top:0;width:' + fit.w + 'px;height:' + fit.h + 'px;object-fit:fill">'
        + '  <div class="ic27-shr" style="position:absolute;inset:0;background:linear-gradient(-90deg,rgba(0,0,0,.38),transparent);opacity:1"></div>'
        + '</div>'
        + '</div>';
      return buildSceneHtml(media, pal, { withShadow: true, camExtraHtml: folds });
    },
    setup: function (r, ctx) {
      cacheScene(r, ctx.media);
      r._folds = r.querySelector('.ic27-folds');
      r._fl = r.querySelector('.ic27-fl');
      r._fr = r.querySelector('.ic27-fr');
      r._shl = r.querySelector('.ic27-shl');
      r._shr = r.querySelector('.ic27-shr');
    },
    tick: function (r, t) {
      var enter = seg(t, 0.0, 0.85, E.outQuint);
      var unfold = seg(t, 0.72, 2.38, E.inOutQuart);
      var level = seg(t, 4.5, 5.8, E.inOutCubic);

      var rx = lerp(16, 6, unfold) * (1 - level);
      var ry = lerp(-12, 0, unfold);
      applyCam(r._cam, 0, lerp(36, 0, enter), 0, rx, ry, 0, lerp(0.86, 0.96, unfold) + lerp(0, 0.03, level));

      r._fl.style.transform = 'rotateY(' + lerp(84, 0, unfold).toFixed(2) + 'deg)';
      r._fr.style.transform = 'rotateY(' + lerp(-84, 0, unfold).toFixed(2) + 'deg)';
      r._shl.style.opacity = (1 - unfold).toFixed(3);
      r._shr.style.opacity = (1 - unfold).toFixed(3);

      var swapFlat = seg(t, 2.32, 2.52, E.linear);
      r._plate.style.opacity = swapFlat.toFixed(3);
      r._folds.style.opacity = (1 - swapFlat).toFixed(3);

      for (var i = 0; i < r._els.length; i++) {
        var st = 2.25 + i * 0.18;
        var p = seg(t, st, st + 0.68, E.outBack);
        var op = seg(t, st, st + 0.30, E.outCubic);
        var zL = lerp(0, 22, clamp(p, 0, 1)) * (1 - level);
        applyEl(r._ins[i], 0, lerp(18, 0, clamp(p, 0, 1)), zL, 0, 0, 0, lerp(0.88, 1.0, clamp(p, 0, 1.04)), op);
        if (r._shs[i]) r._shs[i].style.opacity = (op * 0.45 * (1 - level * 0.6)).toFixed(3);
      }
      var sp = seg(t, 4.9, 6.2, E.inOutCubic);
      tickSheen(r._sheen, sp, Math.sin(sp * Math.PI) * 0.8);
    },
  };

  /* 19 · 棱镜漫游 · 光学放大巡展 */
  var img28 = {
    id: 'img-cr-prism-loupe',
    index: '19',
    group: 'im-creative',
    name: '棱镜漫游 · 光学放大巡展',
    en: 'Optical Glass Loupe Tour',
    tag: '棱镜巡展',
    dur: 7.4,
    rest: 3.4,
    summary: '高级光学放大镜巡展：高清海报优雅落位后，一枚带折射光环的圆形光学晶镜丝滑游走于画面 3 个核心拆解元素之上，逐一精准标注并柔焦提亮，尾段收镜呈现极致清晰全图！',
    refs: ['光学玻璃放大镜', '核心元素自动巡航', '折射边缘光环', '优雅极简标注'],
    beats: [
      { t: 0.0, label: '高清画面舒展入场' },
      { t: 1.3, label: '光学晶镜聚焦核心 01' },
      { t: 3.1, label: '平滑游走巡检核心 02' },
      { t: 5.5, label: '晶镜淡出全幅定格' },
    ],
    html: function (media, pal) {
      var fit = fitPoster(media);
      var compiled = media && media._compiled;
      var hiSrc = (compiled && compiled.enhancedSrc) || media.src;
      var loupe = '<div class="ic28-loupe" style="position:absolute;left:0;top:0;width:196px;height:196px;margin:-98px 0 0 -98px;border-radius:50%;overflow:hidden;border:3px solid rgba(255,255,255,.92);box-shadow:0 22px 54px rgba(15,23,42,.36),0 0 0 2px ' + pal.accent + '66,inset 0 2px 12px rgba(255,255,255,.65);z-index:50;opacity:0;pointer-events:none;background:#111">'
        + '<img class="ic28-limg" src="' + hiSrc + '" alt="" style="position:absolute;width:' + Math.round(fit.w * 1.48) + 'px;height:' + Math.round(fit.h * 1.48) + 'px;max-width:none;object-fit:fill;pointer-events:none">'
        + '<div style="position:absolute;inset:0;background:radial-gradient(circle at 30% 24%,rgba(255,255,255,.32),transparent 52%);pointer-events:none"></div>'
        + '</div>'
        + '<div class="ic28-tag im-mono" style="position:absolute;left:0;top:0;padding:5px 12px;border-radius:999px;background:' + pal.accent + ';color:#fff;font-size:11px;font-weight:800;box-shadow:0 8px 20px rgba(0,0,0,.22);z-index:52;opacity:0;pointer-events:none;white-space:nowrap">FOCUS 01</div>';
      return buildSceneHtml(media, pal, { withShadow: false, camExtraHtml: loupe });
    },
    setup: function (r, ctx) {
      cacheScene(r, ctx.media);
      r._loupe = r.querySelector('.ic28-loupe');
      r._limg = r.querySelector('.ic28-limg');
      r._tag = r.querySelector('.ic28-tag');
      var ls = r._layersData;
      var picks = ls.slice(0, 3);
      while (picks.length < 3) picks.push({ x: 0.25 + picks.length * 0.2, y: 0.35, w: 0.25, h: 0.2, label: '细节亮点' });
      r._stops = picks.map(function (el) {
        return {
          x: (el.x + el.w * 0.5) * r._fit.w,
          y: (el.y + el.h * 0.5) * r._fit.h,
          lbl: el.label || el.role || '核心细节',
        };
      });
    },
    tick: function (r, t) {
      var enter = seg(t, 0.0, 0.92, E.outQuint);
      applyCam(r._cam, 0, lerp(28, 0, enter), 0, lerp(8, 0, enter), 0, 0, lerp(0.92, 0.96, enter));
      r._plate.style.opacity = seg(t, 0.05, 0.65, E.outCubic).toFixed(3);
      for (var i = 0; i < r._els.length; i++) {
        applyEl(r._ins[i], 0, 0, 0, 0, 0, 0, 1, seg(t, 0.2 + i * 0.06, 0.72 + i * 0.06, E.outCubic));
      }

      var s0 = r._stops[0], s1 = r._stops[1], s2 = r._stops[2];
      var m01 = seg(t, 2.35, 3.35, E.inOutQuart);
      var m12 = seg(t, 4.15, 5.10, E.inOutQuart);
      var lx = lerp(lerp(s0.x, s1.x, m01), s2.x, m12);
      var ly = lerp(lerp(s0.y, s1.y, m01), s2.y, m12);
      var lOp = seg(t, 1.05, 1.48, E.outBack) * (1 - seg(t, 5.75, 6.35, E.inCubic));
      var lSc = lerp(0.65, 1.0, seg(t, 1.05, 1.52, E.outBack));

      r._loupe.style.opacity = clamp(lOp, 0, 1).toFixed(3);
      r._loupe.style.transform = 'translate3d(' + lx.toFixed(1) + 'px,' + ly.toFixed(1) + 'px,0) scale(' + clamp(lSc, 0.5, 1.06).toFixed(3) + ')';
      r._limg.style.left = (98 - lx * 1.48).toFixed(1) + 'px';
      r._limg.style.top = (98 - ly * 1.48).toFixed(1) + 'px';

      var curStop = t < 2.85 ? s0 : (t < 4.6 ? s1 : s2);
      var curNum = t < 2.85 ? '01' : (t < 4.6 ? '02' : '03');
      r._tag.textContent = curNum + ' · ' + curStop.lbl;
      r._tag.style.opacity = clamp(lOp, 0, 1).toFixed(3);
      r._tag.style.transform = 'translate3d(' + (lx - 42).toFixed(1) + 'px,' + (ly + 108).toFixed(1) + 'px,0)';

      var sp = seg(t, 6.1, 7.2, E.inOutCubic);
      tickSheen(r._sheen, sp, Math.sin(sp * Math.PI) * 0.72);
    },
  };

  /* 20 · 胶片印样 · 逐帧定格展映 */
  var img29 = {
    id: 'img-cr-film-contact',
    index: '20',
    group: 'im-creative',
    name: '胶片印样 · 逐帧定格展映',
    en: 'Cinema Film Contact Sheet',
    tag: '胶片印样',
    dur: 7.0,
    rest: 5.1,
    summary: '高定暗房胶片印样风格：上下微光胶片齿孔带随时间缓缓滑动，快门微光闪过显影出细腻底图，各拆解元素由柔焦景深逐一拉焦锐化定格，电影感十足！',
    refs: ['胶片齿孔边框', '快门显影闪光', '拉焦景深锐化', '香槟暖光质感'],
    beats: [
      { t: 0.0, label: '胶片齿孔滑入构图' },
      { t: 0.9, label: '快门闪光底图定影' },
      { t: 1.7, label: '各视觉元素拉焦锐化' },
      { t: 5.0, label: '全片锐利高光收尾' },
    ],
    html: function (media, pal) {
      var holes = '';
      for (var h = 0; h < 22; h++) {
        holes += '<i style="width:20px;height:12px;border-radius:3px;background:rgba(255,255,255,.16);flex:none"></i>';
      }
      var strip = '<div class="ic29-top" style="position:absolute;left:0;right:0;top:0;height:36px;background:rgba(12,11,10,.92);border-bottom:1px solid rgba(251,191,36,.26);display:flex;align-items:center;gap:22px;padding:0 16px;overflow:hidden;z-index:44;pointer-events:none"><div class="ic29-ht" style="display:flex;gap:24px">' + holes + holes + '</div></div>'
        + '<div class="ic29-bot" style="position:absolute;left:0;right:0;bottom:0;height:36px;background:rgba(12,11,10,.92);border-top:1px solid rgba(251,191,36,.26);display:flex;align-items:center;justify-content:space-between;padding:0 28px;font:700 10.5px/1 ui-monospace,monospace;letter-spacing:.16em;color:rgba(251,191,36,.82);z-index:44;pointer-events:none"><span>KODAK 500T // FRAME 24A</span><span>' + esc((media.title || media.name || 'CONTACT SHEET').slice(0, 24)) + '</span><span>60FPS · 2× HD</span></div>'
        + '<div class="ic29-flash" style="position:absolute;inset:0;background:#fff8eb;opacity:0;z-index:48;pointer-events:none"></div>';
      return buildSceneHtml(media, pal, { withShadow: true, withDust: true, stageExtraHtml: strip });
    },
    setup: function (r, ctx) {
      cacheScene(r, ctx.media);
      r._ht = r.querySelector('.ic29-ht');
      r._flash = r.querySelector('.ic29-flash');
    },
    tick: function (r, t) {
      r._ht.style.transform = 'translateX(' + (-(t * 48) % 440).toFixed(1) + 'px)';
      var enter = seg(t, 0.0, 0.95, E.outQuint);
      var push = seg(t, 0.85, 6.2, E.linear);
      applyCam(r._cam, 0, lerp(24, 0, enter), 0, 0, 0, 0, lerp(0.84, 0.87, enter) + push * 0.025);

      var fl = Math.sin(inv(t, 0.72, 1.38) * Math.PI);
      r._flash.style.opacity = (fl * 0.32).toFixed(3);
      r._plate.style.opacity = seg(t, 0.65, 1.35, E.outCubic).toFixed(3);

      for (var i = 0; i < r._els.length; i++) {
        var st = 1.35 + i * 0.24;
        var p = seg(t, st, st + 0.72, E.outQuart);
        var op = seg(t, st, st + 0.35, E.outCubic);
        var blur = (1 - p) * 7;
        applyEl(r._ins[i], 0, lerp(16, 0, p), 0, 0, 0, 0, lerp(1.06, 1.0, p), op);
        r._ins[i].style.filter = blur > 0.15 ? ('blur(' + blur.toFixed(1) + 'px)') : 'none';
      }
      var sp = seg(t, 4.9, 6.2, E.inOutCubic);
      tickSheen(r._sheen, sp, Math.sin(sp * Math.PI) * 0.78);
      tickDusts(r, t, 0.55);
    },
  };

  /* 精选 20 式图片转动画（MG 05 + 玻璃线框 05 + 叙事质感 05 + 创意精选 05） */
  var CURATED_IMG_THEMES = {
    'img-mg-block-wipe':      'bauhaus',
    'img-mg-elastic-pop':     'sunset',
    'img-mg-track-slide':     'cream',
    'img-mg-circle-iris':     'aurora',
    'img-mg-kinetic-cards':   'mint',
    'img-wf-glass-slab':      'studio',
    'img-wf-laser-sweep':     'aurora',
    'img-wf-z-explode':       'graphite',
    'img-wf-xray-lens':       'mint',
    'img-wf-crystal-bloom':   'cream',
    'img-director-dolly':     'cream',
    'img-zdepth-flythrough':  'aurora',
    'img-editorial-peel':     'bauhaus',
    'img-zero-gravity':       'studio',
    'img-stopmotion-pop':     'sunset',
    'img-cr-polaroid-stack':  'cream',
    'img-cr-swiss-grid':      'bauhaus',
    'img-cr-origami-fold':    'sunset',
    'img-cr-prism-loupe':     'aurora',
    'img-cr-film-contact':    'graphite',
  };
  img11.group = 'im-choreo';
  img12.group = 'im-choreo';
  img13.group = 'im-choreo';
  var IMAGE_EFFECTS = [
    img15, img16, img17, img18, img19,
    img20, img21, img22, img23, img24,
    img01, img02, img11, img12, img13,
    img25, img26, img27, img28, img29,
  ];
  for (var ii = 0; ii < IMAGE_EFFECTS.length; ii++) {
    IMAGE_EFFECTS[ii].index = (ii + 1 < 10 ? '0' : '') + (ii + 1);
    IMAGE_EFFECTS[ii].defaultTheme = CURATED_IMG_THEMES[IMAGE_EFFECTS[ii].id] || 'cream';
  }

  function mountEffect(container, effect, media, options) {
    options = options || {};
    var stageMode = options.stageMode || 'auto';
    var parser = global.ImageElementParser;
    if (parser && media && !media._compiled) {
      var c = parser.compileMediaLayers(media);
      if (c) media._compiled = c;
    }

    var pal = getImagePalette(media, stageMode, effect);
    var lastTime = options.initialTime != null ? options.initialTime : effect.rest;
    var destroyed = false;

    container.innerHTML = '';
    var root = document.createElement('div');
    root.className = 'im-root';
    if (global.HaloStageThemes) global.HaloStageThemes.applyVars(root, pal);
    root.style.setProperty('--im-accent', pal.accent);
    root.style.setProperty('--im-accent-soft', pal.accentSoft);
    root.style.setProperty('--im-accent-glow', pal.accentGlow);
    root.style.setProperty('--im-bg', pal.bg);
    root.style.setProperty('--im-grid', pal.gridLine);
    root.style.setProperty('--im-ink', pal.ink);
    root.style.setProperty('--im-ink-sub', pal.inkSub);
    root.style.setProperty('--im-ink-quiet', pal.inkQuiet);

    var atmoCss = global.HaloStageThemes ? global.HaloStageThemes.getBackdropCss() : '';
    function renderDom() {
      pal = getImagePalette(media, stageMode, effect);
      if (global.HaloStageThemes) global.HaloStageThemes.applyVars(root, pal);
      root.style.setProperty('--im-bg', pal.bg);
      root.innerHTML = '<style>' + SHARED_CSS + '\n' + atmoCss + '</style>' + effect.html(media, pal);
      effect.setup(root, { media: media, palette: pal });
      seek(lastTime);
    }

    renderDom();
    if (options.transparent) root.classList.add('wr-alpha');
    container.appendChild(root);

    // 若图片尚未异步解码完成，解码完毕后自动无缝升级为干净底图+去底精灵层
    if (parser && media && !media._compiled) {
      parser.prepareMediaAsync(media).then(function (compiled) {
        if (destroyed || !compiled) return;
        media._compiled = compiled;
        renderDom();
      });
    }

    var supportsZoom = typeof CSS !== 'undefined' && CSS.supports && CSS.supports('zoom', '1.25');
    function fit() {
      var rect = container.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      var k = Math.min(rect.width / W, rect.height / H);
      var ox = (rect.width - W * k) / 2;
      var oy = (rect.height - H * k) / 2;
      root.style.position = 'absolute';
      if (supportsZoom && k >= 0.25) {
        root.style.transform = 'none';
        root.style.zoom = k.toFixed(5);
        root.style.left = (ox / k).toFixed(2) + 'px';
        root.style.top = (oy / k).toFixed(2) + 'px';
      } else {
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

    var ctx = { media: media, palette: pal };
    function seek(t) {
      lastTime = t;
      var clampedT = ((t % effect.dur) + effect.dur) % effect.dur;
      if (t >= effect.dur) clampedT = effect.dur;
      if (t <= 0) clampedT = 0;
      effect.tick(root, clampedT, ctx);
    }

    seek(lastTime);

    return {
      root: root,
      effect: effect,
      fit: fit,
      seek: seek,
      setTransparent: function (on) { root.classList.toggle('wr-alpha', !!on); },
      destroy: function () {
        destroyed = true;
        if (ro) ro.disconnect();
        container.innerHTML = '';
      },
    };
  }

  global.ImageMotionEngine = {
    W: W,
    H: H,
    EFFECTS: IMAGE_EFFECTS,
    getById: function (id) {
      for (var i = 0; i < IMAGE_EFFECTS.length; i++) {
        if (IMAGE_EFFECTS[i].id === id) return IMAGE_EFFECTS[i];
      }
      return IMAGE_EFFECTS[0];
    },
    mountEffect: mountEffect,
    getPalette: getImagePalette,
    fitPoster: fitPoster,
  };
})(typeof window !== 'undefined' ? window : globalThis);
