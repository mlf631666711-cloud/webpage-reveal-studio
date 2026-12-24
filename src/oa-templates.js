/* ============================================================================
   OAMotionEngine · 5 式「公众号私信 / 关键词留言回复」可复用交互模板引擎
   ----------------------------------------------------------------------------
   设计画布：960 × 600（与 WebRevealEngine / ImageMotionEngine 完全同构，原生支持
   1080P / 4K / Alpha 透明底 MOV 与 8 路并发极速视频导出）。

   可自由替换的模板数据 (oaData)：
     - img1 / img1W / img1H : 图 1（公众号主页截图）
     - img2 / img2W / img2H : 图 2（私信聊天与自动回复截图）
     - accountName          : 公众号名称（如 "星辰动效实验室"）
     - keyword              : 输入框内逐字键入的关键词（如 "Halo2026"）
     - hideAvatar           : 是否隐藏图 2 右侧个人头像（默认 true）
     - chatBg               : 图 2 聊天窗口底色（默认 "#1e1e1f"）
     - dmBox                : 图 1 私信按键归一化坐标 { x, y, w, h }
     - avatarBox            : 图 2 右侧个人头像遮罩坐标 { x, y, w, h }
     - sentBox / replyBox / inputPos / sendBtnBox : 图 2 气泡与输入区坐标

   10 式不同风格模板（均为 8.0s · 60fps 纯函数 tick(root, t, ctx)）：
     经典 / 电影 (oa-tpl)：
       01 · 玻璃线框 · 经典私信全流程   (oa-wireframe-dm)
       03 · 双屏同框 · 联动同步演示     (oa-dual-split)
       04 · 电影微距 · 景深呼吸运镜     (oa-cinema-dolly)
       05 · 悬浮气泡 · 关键词高光直出   (oa-pill-spotlight)
     MG 展示模板 (oa-mg)：
       02 · 清爽 MG  · 三步引导卡片     (oa-mg-guide)
       06 · MG 圆形虹膜 · 波普几何切镜  (oa-mg-circle-wipe)
       07 · MG 杂志拼贴 · 左文右图教学  (oa-mg-editorial-split)
       08 · MG 卡牌聚拢 · 扇形洗牌切镜  (oa-mg-kinetic-tape)
       09 · MG 扁平手机 · 弹性气泡导览  (oa-mg-phone-frame)
       10 · MG 阶梯波浪 · 四色色块节奏  (oa-mg-grid-pop)
   ========================================================================== */
(function (global) {
  'use strict';

  var W = 960;
  var H = 600;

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
    inOutQuart: function (t) {
      t = clamp(t);
      return t < 0.5 ? 8 * t * t * t * t : 1 - Math.pow(-2 * t + 2, 4) / 2;
    },
    outBack: function (t) {
      t = clamp(t);
      var c1 = 1.48, c3 = c1 + 1;
      return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
    },
  };
  function seg(t, t0, t1, fn) { return (fn || E.outCubic)(inv(t, t0, t1)); }

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  /* 补齐默认坐标与自定义多区域标识配置，确保任意截图都有合理初始值 */
  function normBox(b, fb) {
    b = b || fb || { x: 0.1, y: 0.1, w: 0.2, h: 0.1 };
    var x = clamp(Number(b.x) || 0, 0, 0.96);
    var y = clamp(Number(b.y) || 0, 0, 0.96);
    var w = clamp(Number(b.w) || 0.1, 0.02, 1 - x);
    var h = clamp(Number(b.h) || 0.06, 0.02, 1 - y);
    return { x: x, y: y, w: w, h: h };
  }
  function normMarkerList(arr, fallbackArr) {
    var src = Array.isArray(arr) ? arr : (fallbackArr || []);
    return src.filter(function (m) { return m && typeof m.x === 'number' && typeof m.y === 'number'; }).map(function (m, i) {
      var nb = normBox(m);
      return {
        id: String(m.id || ('mk-' + i)),
        type: String(m.type || 'mask'),
        label: m.label != null ? String(m.label) : '',
        color: m.color ? String(m.color) : '',
        x: nb.x, y: nb.y, w: nb.w, h: nb.h,
      };
    });
  }
  function normCfg(oa) {
    oa = oa || {};
    var defAv = normBox(oa.avatarBox, { x: 0.8955, y: 0.5160, w: 0.0910, h: 0.0720 });
    var defSent = normBox(oa.sentBox, { x: 0.6250, y: 0.5120, w: 0.2750, h: 0.0820 });
    var defReply = normBox(oa.replyBox, { x: 0.0120, y: 0.6020, w: 0.7350, h: 0.1960 });
    var defaultMarkers2 = [
      { id: 'm2-av1',    type: 'avatar', label: '隐藏头像 #1', x: defAv.x,    y: defAv.y,    w: defAv.w,    h: defAv.h },
      { id: 'm2-sent1',  type: 'sent',   label: '发送气泡 #1', x: defSent.x,  y: defSent.y,  w: defSent.w,  h: defSent.h },
      { id: 'm2-reply1', type: 'reply',  label: '回复高光 #1', x: defReply.x, y: defReply.y, w: defReply.w, h: defReply.h },
    ];
    return {
      img1: oa.img1 || '',
      img1W: Number(oa.img1W) || 532,
      img1H: Number(oa.img1H) || 768,
      img2: oa.img2 || '',
      img2W: Number(oa.img2W) || 593,
      img2H: Number(oa.img2H) || 628,
      accountName: oa.accountName === undefined ? '星辰动效实验室' : String(oa.accountName).trim(),
      keyword: oa.keyword === undefined ? 'Halo2026' : String(oa.keyword).trim(),
      replyHint: String((oa.replyNote !== undefined ? oa.replyNote : oa.replyHint) || '自动回复开源资料'),
      replyNote: String((oa.replyNote !== undefined ? oa.replyNote : oa.replyHint) || '自动回复开源资料'),
      hideAvatar: oa.hideAvatar !== false,
      chatBg: oa.chatBg || '#1e1e1f',
      accent: oa.accent || '#28d2a0',
      dmBox: normBox(oa.dmBox, { x: 0.2575, y: 0.2930, w: 0.1767, h: 0.0443 }),
      avatarBox: defAv,
      sentBox: defSent,
      replyBox: defReply,
      inputBox: normBox(oa.inputBox, { x: 0.0340, y: 0.8240, w: 0.8000, h: 0.0920 }),
      sendBtnBox: normBox(oa.sendBtnBox, { x: 0.8820, y: 0.9380, w: 0.0865, h: 0.0450 }),
      markers1: normMarkerList(oa.markers1, []),
      markers2: normMarkerList(oa.markers2, defaultMarkers2),
    };
  }

  function accStepText(cfg) { return cfg.accountName ? ('搜「' + cfg.accountName + '」') : '关注公众号'; }
  function accHeadline(cfg) { return cfg.accountName || '关注私信即领'; }
  function accTagText(cfg) { return cfg.accountName || '公众号主页'; }

  function fitBox(imgW, imgH, maxW, maxH) {
    var r = Math.max(0.2, imgW / Math.max(1, imgH));
    var w = maxW, h = w / r;
    if (h > maxH) { h = maxH; w = h * r; }
    return { w: Math.round(w), h: Math.round(h) };
  }

  function getPalette(oa, stageMode, effect) {
    var fallback = (effect && effect.defaultTheme) || 'cream';
    var customAcc = (oa && oa.accent) || '#0D9488';
    var th = global.HaloStageThemes
      ? global.HaloStageThemes.resolve(stageMode, fallback, customAcc)
      : {
          id: 'cream', dark: false, accent: '#D97706',
          bg: 'linear-gradient(150deg,#FBF6ED 0%,#F4E9D8 55%,#EFE0CA 100%)',
          gridLine: 'rgba(120,86,48,.08)', dotColor: 'rgba(138,96,52,.20)',
          ink: '#231A12', inkSub: '#5C4A38',
          pillBg: 'rgba(255,252,246,.92)', pillBorder: 'rgba(148,106,62,.20)',
        };
    return Object.assign({}, th, { pillBd: th.pillBorder || 'rgba(15,23,42,.14)' });
  }

  function boxStyle(b) {
    return 'left:' + (b.x * 100).toFixed(2) + '%;top:' + (b.y * 100).toFixed(2)
      + '%;width:' + (b.w * 100).toFixed(2) + '%;height:' + (b.h * 100).toFixed(2) + '%';
  }

  function cursorSvg(cls) {
    return '<svg class="oa-cur ' + (cls || '') + '" viewBox="0 0 32 32">'
      + '<path d="M5 3 L24 15.5 L15 17.5 L19.2 26.5 L15.2 28.4 L11 19.2 L5.5 24.5 Z" fill="#ffffff" stroke="#0d1b1e" stroke-width="1.8" stroke-linejoin="round"/></svg>';
  }

  function sheenHtml(cls) {
    return '<div class="oa-sheen ' + (cls || '') + '"><div class="oa-sh-w"></div><div class="oa-sh-c"></div></div>';
  }
  function tickSheen(el, pos, op) {
    if (!el) return;
    op = clamp(op, 0, 1);
    el.style.opacity = op.toFixed(3);
    if (op > 0.002) el.style.transform = 'translateX(' + lerp(-120, 120, pos).toFixed(1) + '%) skewX(-22deg)';
  }

  function dustHtml(n) {
    var out = '<div class="oa-dusts">';
    for (var i = 0; i < n; i++) {
      var x = ((i * 83 + 23) % 92) + 4;
      var y = ((i * 49 + 17) % 86) + 7;
      var s = 1.8 + (i % 3) * 1.1;
      out += '<i class="oa-dust" style="left:' + x + '%;top:' + y + '%;width:' + s + 'px;height:' + s + 'px"></i>';
    }
    return out + '</div>';
  }
  function tickDusts(r, t, inten) {
    var ns = r._dusts;
    if (!ns) return;
    var base = clamp(inten == null ? 0.58 : inten, 0, 1);
    for (var i = 0; i < ns.length; i++) {
      var ph = i * 1.37;
      var dx = Math.sin(t * 0.8 + ph) * 12;
      var dy = -((t * 14 + i * 21) % 72) + 36;
      var op = (0.3 + 0.65 * (0.5 + 0.5 * Math.sin(t * 2.1 + ph))) * base;
      ns[i].style.transform = 'translate3d(' + dx.toFixed(1) + 'px,' + dy.toFixed(1) + 'px,0)';
      ns[i].style.opacity = op.toFixed(3);
    }
  }

  /* 计算输入区聚焦框与摄像机中心（动态适配用户自定义 inputBox / sendBtnBox） */
  function inputFocusBox(cfg) {
    var ib = cfg.inputBox, sb = cfg.sendBtnBox;
    var x1 = Math.max(0.005, Math.min(ib.x, sb.x) - 0.015);
    var y1 = Math.max(0.005, Math.min(ib.y, sb.y) - 0.014);
    var x2 = Math.min(0.995, Math.max(ib.x + ib.w, sb.x + sb.w) + 0.015);
    var y2 = Math.min(0.995, Math.max(ib.y + ib.h, sb.y + sb.h) + 0.014);
    return { x: x1, y: y1, w: Math.max(0.1, x2 - x1), h: Math.max(0.05, y2 - y1) };
  }
  function inputFocusPt(cfg) {
    var fb = inputFocusBox(cfg);
    return {
      nx: clamp(fb.x + fb.w * 0.5, 0.12, 0.88),
      ny: clamp(fb.y + fb.h * 0.5, 0.12, 0.92),
    };
  }
  function isLightHex(hex) {
    var h = String(hex || '#1e1e1f').replace('#', '').trim();
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    if (h.length !== 6) return false;
    var r = parseInt(h.slice(0, 2), 16), g = parseInt(h.slice(2, 4), 16), b = parseInt(h.slice(4, 6), 16);
    return (0.299 * r + 0.587 * g + 0.114 * b) > 148;
  }

  /* 共用图 1 自定义区域标识层（隐私遮罩 / 模糊打码 / 额外重点高光，同步全部 10 套模板） */
  function img1OverlaysHtml(cfg) {
    if (!cfg.markers1 || !cfg.markers1.length) return '';
    return cfg.markers1.map(function (m) {
      if (m.type === 'blur') {
        return '<div class="oa-hide-av oa-blur-mask" style="' + boxStyle(m) + '"></div>';
      }
      if (m.type === 'highlight') {
        var hc = m.color || '#38bdf8';
        var lbl = (m.label && m.label.indexOf('重点标注') !== 0) ? '<span class="oa-hl-cap" style="background:' + hc + '">' + esc(m.label) + '</span>' : '';
        return '<div class="oa-extra-hl" style="' + boxStyle(m) + ';border-color:' + hc + ';box-shadow:0 0 18px ' + hc + '66">' + lbl + '</div>';
      }
      return '<div class="oa-hide-av oa-static-mask" style="' + boxStyle(m) + ';background:' + (m.color || cfg.chatBg || '#1e1e1f') + '"></div>';
    }).join('');
  }

  /* 共用图 2 内部交互层（支持任意数量隐藏头像/遮罩/模糊打码/多条弹显气泡/多条回复高光/常亮高光，全部动态读取自定义框坐标） */
  function chatOverlaysHtml(cfg, cardW) {
    var fontSize = Math.max(10, Math.round(cardW * 0.0275));
    var btnFont = Math.max(8.5, Math.round(cardW * 0.0205));
    var caretH = Math.round(fontSize * 1.18);
    var sendCx = (cfg.sendBtnBox.x + cfg.sendBtnBox.w * 0.5) * 100;
    var sendCy = (cfg.sendBtnBox.y + cfg.sendBtnBox.h * 0.5) * 100;
    var inFocus = inputFocusBox(cfg);
    var typeCol = isLightHex(cfg.chatBg) ? '#111827' : '#f3f4f6';

    var masksHtml = '';
    var sentsHtml = '';
    var repliesHtml = '';
    var extrasHtml = '';
    (cfg.markers2 || []).forEach(function (m) {
      var bg = m.color || cfg.chatBg;
      if (m.type === 'avatar') {
        if (cfg.hideAvatar) {
          masksHtml += '<div class="oa-hide-av" style="' + boxStyle(m) + ';background:' + bg + '"></div>';
        }
      } else if (m.type === 'mask') {
        masksHtml += '<div class="oa-hide-av oa-static-mask" style="' + boxStyle(m) + ';background:' + bg + '"></div>';
      } else if (m.type === 'blur') {
        masksHtml += '<div class="oa-hide-av oa-blur-mask" style="' + boxStyle(m) + '"></div>';
      } else if (m.type === 'sent') {
        sentsHtml += '<div class="oa-mask-sent" style="' + boxStyle(m) + ';background:' + bg + '"></div>';
      } else if (m.type === 'reply') {
        var glowBox = (m.x < 0.025 && m.w > 0.65)
          ? { x: m.x + 0.092, y: m.y + 0.008, w: Math.max(0.08, m.w - 0.125), h: Math.max(0.04, m.h - 0.016) }
          : { x: m.x + 0.004, y: m.y + 0.004, w: Math.max(0.06, m.w - 0.008), h: Math.max(0.04, m.h - 0.008) };
        repliesHtml += '<div class="oa-mask-reply" style="' + boxStyle(m) + ';background:' + bg + '"></div>'
          + '<div class="oa-reply-glow" style="' + boxStyle(glowBox) + '"></div>';
      } else if (m.type === 'highlight') {
        var hc = m.color || '#38bdf8';
        var lbl = (m.label && m.label.indexOf('重点标注') !== 0) ? '<span class="oa-hl-cap" style="background:' + hc + '">' + esc(m.label) + '</span>' : '';
        extrasHtml += '<div class="oa-extra-hl" style="' + boxStyle(m) + ';border-color:' + hc + ';box-shadow:0 0 18px ' + hc + '66">' + lbl + '</div>';
      }
    });

    return ''
      + masksHtml
      + sentsHtml
      + repliesHtml
      + extrasHtml
      + '<div class="oa-in-focus" style="' + boxStyle(inFocus) + '"></div>'
      + '<div class="oa-typing" style="' + boxStyle(cfg.inputBox) + ';font-size:' + fontSize + 'px;color:' + typeCol + '"><span class="oa-typed"></span><i class="oa-caret" style="height:' + caretH + 'px"></i></div>'
      + '<div class="oa-send-rip" style="left:' + sendCx.toFixed(2) + '%;top:' + sendCy.toFixed(2) + '%"></div>'
      + '<div class="oa-send-btn" style="' + boxStyle(cfg.sendBtnBox) + ';font-size:' + btnFont + 'px">发送</div>';
  }

  /* 驱动图 2 聊天打字 + 发送 + 多条气泡与多条回复同步弹出（全部 10 式共用纯函数） */
  function tickChatSequence(r, cfg, t, tTypeStart, tTypeEnd, tSend) {
    var kw = cfg.keyword || 'Halo2026';
    var typeP = inv(t, tTypeStart, tTypeEnd);
    var charCount = t >= tSend ? 0 : Math.floor(typeP * kw.length + 0.001);
    if (t >= tTypeEnd && t < tSend) charCount = kw.length;
    if (r._typed) r._typed.textContent = kw.slice(0, charCount);

    var typingOn = t >= (tTypeStart - 0.12) && t < tSend;
    var blink = (Math.floor(t * 5.5) % 2 === 0 || (typeP > 0 && typeP < 1)) ? 1 : 0.15;
    if (r._caret) r._caret.style.opacity = typingOn ? blink.toFixed(2) : '0';
    if (r._inFocus) {
      r._inFocus.style.opacity = (seg(t, tTypeStart - 0.16, tTypeStart + 0.12, E.outCubic) * (1 - seg(t, tSend, tSend + 0.42, E.outCubic)) * 0.92).toFixed(3);
    }

    var sendDip = Math.sin(inv(t, tSend - 0.18, tSend + 0.05) * Math.PI);
    if (r._sendBtn) {
      r._sendBtn.style.opacity = ((charCount > 0 ? 1 : 0) * (1 - seg(t, tSend, tSend + 0.14, E.outCubic))).toFixed(3);
      r._sendBtn.style.transform = 'scale(' + (1 - sendDip * 0.11).toFixed(4) + ')';
    }
    var srp = inv(t, tSend - 0.10, tSend + 0.48);
    if (r._sendRip) {
      r._sendRip.style.opacity = (Math.sin(srp * Math.PI) * 0.85).toFixed(3);
      r._sendRip.style.transform = 'scale(' + lerp(0.12, 1.12, E.outQuart(srp)).toFixed(3) + ')';
    }

    var sentPop = seg(t, tSend + 0.02, tSend + 0.36, E.outQuart);
    var replyPop = seg(t, tSend + 0.38, tSend + 0.86, E.outQuart);
    var sentOp = (1 - sentPop).toFixed(3);
    var repOp = (1 - replyPop).toFixed(3);
    var glowOp = (Math.sin(inv(t, tSend + 0.44, tSend + 1.32) * Math.PI) * 0.84).toFixed(3);
    var i;
    if (r._maskSents) { for (i = 0; i < r._maskSents.length; i++) r._maskSents[i].style.opacity = sentOp; }
    if (r._maskReplies) { for (i = 0; i < r._maskReplies.length; i++) r._maskReplies[i].style.opacity = repOp; }
    if (r._replyGlows) { for (i = 0; i < r._replyGlows.length; i++) r._replyGlows[i].style.opacity = glowOp; }
  }

  function cacheChat(r) {
    r._typed = r.querySelector('.oa-typed');
    r._caret = r.querySelector('.oa-caret');
    r._inFocus = r.querySelector('.oa-in-focus');
    r._sendBtn = r.querySelector('.oa-send-btn');
    r._sendRip = r.querySelector('.oa-send-rip');
    r._maskSents = r.querySelectorAll('.oa-mask-sent');
    r._maskReplies = r.querySelectorAll('.oa-mask-reply');
    r._replyGlows = r.querySelectorAll('.oa-reply-glow');
  }

  /* 共用基础样式 */
  var SHARED_CSS = [
    '.oa-root{position:relative;width:960px;height:600px;overflow:hidden;user-select:none;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;color:var(--oa-ink);transform-origin:0 0;background:transparent}',
    '.oa-root *{box-sizing:border-box}',
    '.oa-bg{position:absolute;inset:0;background:var(--oa-bg);overflow:hidden}',
    '.oa-grid{position:absolute;inset:0;background-image:linear-gradient(var(--oa-grid) 1px,transparent 1px),linear-gradient(90deg,var(--oa-grid) 1px,transparent 1px);background-size:36px 36px}',
    '.oa-shaft{position:absolute;left:180px;top:-120px;width:600px;height:580px;pointer-events:none;background:radial-gradient(ellipse 62% 54% at 50% 18%,rgba(210,248,240,.13),rgba(52,211,175,.045) 48%,transparent 74%);filter:blur(26px)}',
    '.oa-dusts{position:absolute;inset:0;pointer-events:none;z-index:25}',
    '.oa-dust{position:absolute;border-radius:50%;background:radial-gradient(circle,#fff 0%,rgba(90,240,208,.85) 55%,transparent 100%);box-shadow:0 0 8px rgba(90,240,208,.6);opacity:0}',
    '.oa-scene{position:absolute;inset:0;perspective:1350px;transform-style:preserve-3d;overflow:hidden}',
    '.oa-cam{position:absolute;inset:0;transform-style:preserve-3d;transform-origin:50% 50%}',
    '.oa-card{position:absolute;transform-style:preserve-3d}',
    '.oa-face{position:absolute;inset:0;border-radius:14px;overflow:hidden;background:#1e1e1f;box-shadow:0 24px 66px rgba(0,0,0,.62),0 0 0 1px rgba(255,255,255,.12),inset 0 1px 0 rgba(255,255,255,.22)}',
    '.oa-face>img{display:block;width:100%;height:100%;object-fit:fill;pointer-events:none}',
    '.oa-gwall{position:absolute;inset:-2.5px;border-radius:16px;pointer-events:none;border:1.5px solid rgba(190,238,230,.28);background:linear-gradient(145deg,rgba(255,255,255,.08),rgba(20,34,42,.52))}',
    '.oa-gw3{transform:translateZ(-11px);opacity:.44;box-shadow:0 28px 66px rgba(0,0,0,.72)}',
    '.oa-gw2{transform:translateZ(-7px);opacity:.66}',
    '.oa-gw1{transform:translateZ(-3px);opacity:.86;border-color:rgba(210,250,242,.38)}',
    '.oa-dm-hot{position:absolute;border-radius:6px;pointer-events:none;z-index:12;opacity:0;border:1.5px solid rgba(90,245,212,.9);background:rgba(255,255,255,.08);box-shadow:0 0 20px rgba(56,226,184,.5),inset 0 0 8px rgba(255,255,255,.18)}',
    '.oa-rip1,.oa-rip2{position:absolute;border-radius:50%;pointer-events:none;z-index:14;opacity:0}',
    '.oa-rip1{width:220px;height:220px;margin:-110px 0 0 -110px;border:2.5px solid #3ce6b8;box-shadow:0 0 24px rgba(60,230,184,.65)}',
    '.oa-rip2{width:150px;height:150px;margin:-75px 0 0 -75px;border:1.5px solid rgba(255,255,255,.9)}',
    '.oa-cur{position:absolute;width:22px;height:22px;z-index:22;pointer-events:none;opacity:0;filter:drop-shadow(0 4px 8px rgba(0,0,0,.68));transform-origin:18% 12%}',
    '.oa-hide-av{position:absolute;z-index:18;pointer-events:none;border-radius:4px}',
    '.oa-blur-mask{-webkit-backdrop-filter:blur(9px) saturate(1.1);backdrop-filter:blur(9px) saturate(1.1);background:rgba(20,24,28,.24);border-radius:6px}',
    '.oa-extra-hl{position:absolute;z-index:15;pointer-events:none;border-radius:8px;border:1.8px solid #38bdf8;background:rgba(56,189,248,.07)}',
    '.oa-hl-cap{position:absolute;left:6px;top:-17px;padding:2px 6px;border-radius:4px;color:#fff;font-size:9px;font-weight:700;line-height:1.15;white-space:nowrap;box-shadow:0 3px 10px rgba(0,0,0,.35)}',
    '.oa-mask-sent,.oa-mask-reply{position:absolute;z-index:12;pointer-events:none}',
    '.oa-reply-glow{position:absolute;border-radius:8px;border:1.5px solid rgba(56,226,184,.76);box-shadow:0 0 22px rgba(56,226,184,.38);pointer-events:none;z-index:14;opacity:0}',
    '.oa-in-focus{position:absolute;border-radius:8px;border:1.5px solid rgba(45,212,191,.58);box-shadow:0 0 20px rgba(45,212,191,.2),inset 0 0 12px rgba(45,212,191,.08);pointer-events:none;z-index:15;opacity:0}',
    '.oa-typing{position:absolute;display:flex;align-items:flex-start;padding-top:2px;font-weight:500;line-height:1.35;color:#f3f4f6;z-index:16;pointer-events:none;white-space:nowrap}',
    '.oa-caret{display:inline-block;width:1.6px;margin-left:1.5px;margin-top:1px;background:#2dd4bf;border-radius:1px;opacity:0}',
    '.oa-send-btn{position:absolute;border-radius:4px;background:#07c160;color:#fff;display:grid;place-items:center;font-weight:600;box-shadow:0 3px 12px rgba(7,193,96,.42);z-index:17;pointer-events:none;opacity:0}',
    '.oa-send-rip{position:absolute;width:140px;height:140px;margin:-70px 0 0 -70px;border-radius:50%;border:2px solid #07c160;box-shadow:0 0 18px rgba(7,193,96,.6);pointer-events:none;z-index:16;opacity:0}',
    '.oa-sheen{position:absolute;inset:-25% -40%;pointer-events:none;z-index:22;opacity:0;mix-blend-mode:screen}',
    '.oa-sh-w{position:absolute;top:0;bottom:0;left:34%;width:32%;background:linear-gradient(90deg,transparent,rgba(255,255,255,.15),rgba(120,255,226,.2),rgba(255,255,255,.12),transparent);filter:blur(14px)}',
    '.oa-sh-c{position:absolute;top:0;bottom:0;left:47%;width:7%;background:linear-gradient(90deg,transparent,rgba(255,255,255,.62),transparent);filter:blur(3px)}',
    '.oa-mono{font-family:ui-monospace,SFMono-Regular,"JetBrains Mono",Consolas,monospace}',
    /* Alpha 透明底导出模式 */
    '.oa-root.wr-alpha,.oa-root.wr-alpha .oa-bg{background:transparent !important}',
    '.oa-root.wr-alpha .oa-bg{opacity:0 !important;visibility:hidden !important}',
  ].join('\n');

  /* =========================================================================
     01 · 玻璃线框 · 经典私信全流程（8.0s）
     ========================================================================= */
  var oa01 = {
    id: 'oa-wireframe-dm',
    index: '01',
    group: 'oa-tpl',
    name: '玻璃线框 · 经典私信全流程',
    en: 'Glass Wireframe DM Flow',
    tag: '玻璃线框',
    dur: 10.0,
    rest: 9.25,
    summary: '全屏高清线框玻璃美学：开场自动绘制公众号主页矢量蓝图线框并从容显影，镜头平稳推近至「私信」按键精准点击，丝滑过渡切入对话页完整键入关键词，随后优雅拉出呈现自动回复。',
    refs: ['矢量蓝图自绘', '丝滑推镜点击', '防裁切关键词输入', '隐私头像遮罩'],
    beats: [
      { t: 0.0, label: '图1 · 玻璃线框自绘显影' },
      { t: 2.4, label: '从容推镜聚焦「私信」' },
      { t: 4.8, label: '丝滑切入图2对话页' },
      { t: 6.1, label: '完整键入回复关键词' },
      { t: 8.6, label: '拉出全览回复定格' },
    ],
    html: function (oa, pal) {
      var cfg = normCfg(oa);
      var f1 = fitBox(cfg.img1W, cfg.img1H, 360, 488);
      var f2 = fitBox(cfg.img2W, cfg.img2H, 464, 488);
      var l1 = Math.round((W - f1.w) / 2), t1 = Math.round((H - f1.h) / 2);
      var l2 = Math.round((W - f2.w) / 2), t2 = Math.round((H - f2.h) / 2);
      var dmCx = ((cfg.dmBox.x + cfg.dmBox.w * 0.5) * 100).toFixed(2);
      var dmCy = ((cfg.dmBox.y + cfg.dmBox.h * 0.5) * 100).toFixed(2);

      return '<div class="oa-bg"><div class="oa-grid"></div><div class="oa-shaft"></div></div>'
        + dustHtml(18)
        + '<div class="oa-scene">'
        + '  <div class="oa-cam oa01-cam1">'
        + '    <div class="oa-card oa01-c1" style="left:' + l1 + 'px;top:' + t1 + 'px;width:' + f1.w + 'px;height:' + f1.h + 'px">'
        + '      <div class="oa-gwall oa-gw3"></div><div class="oa-gwall oa-gw2"></div><div class="oa-gwall oa-gw1"></div>'
        + '      <div class="oa01-marks oa-mono" style="position:absolute;left:0;right:0;top:-22px;display:flex;justify-content:space-between;font-size:9px;letter-spacing:.12em;color:rgba(195,244,234,.75);border-bottom:1px solid rgba(160,235,220,.32);padding-bottom:4px;opacity:0;pointer-events:none"><span>WIREFRAME GLASS // ' + cfg.img1W + '×' + cfg.img1H + '</span><span>' + esc(accTagText(cfg)) + '</span></div>'
        + '      <div class="oa-face">'
        + '        <img class="oa01-img1" src="' + cfg.img1 + '" alt="" style="opacity:0">'
        + '        <div class="oa01-veil" style="position:absolute;inset:0;border-radius:14px;background:linear-gradient(145deg,rgba(255,255,255,.16),rgba(92,238,208,.07) 45%,rgba(16,28,36,.32));border:1.5px solid rgba(210,250,242,.42);opacity:0;pointer-events:none;z-index:6"></div>'
        + '        <svg class="oa01-wf" viewBox="0 0 532 768" style="position:absolute;inset:0;width:100%;height:100%;overflow:visible;pointer-events:none;z-index:8">'
        + '          <rect class="wf-o" x="2" y="2" width="528" height="764" rx="20" fill="none" stroke="rgba(225,252,246,.92)" stroke-width="1.8"/>'
        + '          <circle class="wf-e" cx="65" cy="52" r="32" fill="none" stroke="rgba(105,242,212,.85)" stroke-width="1.4"/>'
        + '          <rect class="wf-e" x="108" y="22" width="168" height="24" rx="5" fill="none" stroke="rgba(180,248,236,.72)" stroke-width="1.2"/>'
        + '          <rect class="wf-e" x="32" y="102" width="410" height="44" rx="6" fill="none" stroke="rgba(120,235,212,.45)" stroke-width="1.1"/>'
        + '          <rect class="wf-e" x="33" y="225" width="94" height="34" rx="6" fill="rgba(255,255,255,.04)" stroke="rgba(140,242,222,.72)" stroke-width="1.3"/>'
        + '          <rect class="wf-e" x="' + Math.round(cfg.dmBox.x * 532) + '" y="' + Math.round(cfg.dmBox.y * 768) + '" width="' + Math.round(cfg.dmBox.w * 532) + '" height="' + Math.round(cfg.dmBox.h * 768) + '" rx="6" fill="rgba(56,226,184,.08)" stroke="rgba(84,248,212,.95)" stroke-width="1.6"/>'
        + '          <rect class="wf-e" x="33" y="352" width="392" height="44" rx="8" fill="none" stroke="rgba(130,235,215,.52)" stroke-width="1.1"/>'
        + '          <rect class="wf-e" x="33" y="442" width="192" height="256" rx="10" fill="rgba(255,255,255,.03)" stroke="rgba(140,242,222,.68)" stroke-width="1.3"/>'
        + '          <rect class="wf-e" x="233" y="442" width="192" height="256" rx="10" fill="rgba(255,255,255,.03)" stroke="rgba(140,242,222,.68)" stroke-width="1.3"/>'
        + '        </svg>'
        + '        <div class="oa-dm-hot" style="' + boxStyle(cfg.dmBox) + '"></div>' + img1OverlaysHtml(cfg) + ''
        + '        <div class="oa-rip1" style="left:' + dmCx + '%;top:' + dmCy + '%"></div>'
        + '        <div class="oa-rip2" style="left:' + dmCx + '%;top:' + dmCy + '%"></div>'
        + '        ' + cursorSvg('oa01-cur')
        + '        ' + sheenHtml('oa01-sh1')
        + '      </div>'
        + '    </div>'
        + '  </div>'
        + '  <div class="oa-cam oa01-cam2" style="display:none">'
        + '    <div class="oa-card oa01-c2" style="left:' + l2 + 'px;top:' + t2 + 'px;width:' + f2.w + 'px;height:' + f2.h + 'px">'
        + '      <div class="oa-face">'
        + '        <img src="' + cfg.img2 + '" alt="">'
        + chatOverlaysHtml(cfg, f2.w)
        + sheenHtml('oa01-sh2')
        + '      </div>'
        + '    </div>'
        + '  </div>'
        + '</div>';
    },
    setup: function (r, ctx) {
      var cfg = normCfg(ctx.oa);
      r._cfg = cfg;
      r._cam1 = r.querySelector('.oa01-cam1');
      r._cam2 = r.querySelector('.oa01-cam2');
      r._c1 = r.querySelector('.oa01-c1');
      r._c2 = r.querySelector('.oa01-c2');
      r._img1 = r.querySelector('.oa01-img1');
      r._veil = r.querySelector('.oa01-veil');
      r._wf = r.querySelector('.oa01-wf');
      r._marks = r.querySelector('.oa01-marks');
      r._dmHot = r.querySelector('.oa-dm-hot');
      r._rip1 = r.querySelector('.oa-rip1');
      r._rip2 = r.querySelector('.oa-rip2');
      r._cur = r.querySelector('.oa01-cur');
      r._sh1 = r.querySelector('.oa01-sh1');
      r._sh2 = r.querySelector('.oa01-sh2');
      r._dusts = r.querySelectorAll('.oa-dust');
      cacheChat(r);

      var dmCx = ((cfg.dmBox.x + cfg.dmBox.w * 0.5) * 100).toFixed(2) + '%';
      var dmCy = ((cfg.dmBox.y + cfg.dmBox.h * 0.5) * 100).toFixed(2) + '%';
      r._cur.style.left = dmCx; r._cur.style.top = dmCy;

      r._f1 = { l: parseFloat(r._c1.style.left), t: parseFloat(r._c1.style.top), w: parseFloat(r._c1.style.width), h: parseFloat(r._c1.style.height) };
      r._f2 = { l: parseFloat(r._c2.style.left), t: parseFloat(r._c2.style.top), w: parseFloat(r._c2.style.width), h: parseFloat(r._c2.style.height) };
      r._dmX = r._f1.l + r._f1.w * (cfg.dmBox.x + cfg.dmBox.w * 0.5);
      r._dmY = r._f1.t + r._f1.h * (cfg.dmBox.y + cfg.dmBox.h * 0.5);
      var ipt = inputFocusPt(cfg);
      r._inX = r._f2.l + r._f2.w * ipt.nx;
      r._inY = r._f2.t + r._f2.h * ipt.ny;

      r._wfO = r._wf.querySelector('.wf-o');
      r._wfE = Array.prototype.slice.call(r._wf.querySelectorAll('.wf-e'));
      var initSt = function (el) {
        var len = el.getTotalLength ? Math.ceil(el.getTotalLength() + 6) : 600;
        el.dataset.len = len; el.style.strokeDasharray = len; el.style.strokeDashoffset = len;
      };
      initSt(r._wfO);
      r._wfE.forEach(initSt);
    },
    tick: function (r, t) {
      tickDusts(r, t, 0.58);
      var s1Exit = seg(t, 4.75, 5.65, E.inOutCubic);
      var s1On = t <= 5.72;
      r._cam1.style.display = s1On ? 'block' : 'none';

      if (s1On) {
        var drawP = seg(t, 0.0, 1.50, E.inOutCubic);
        var veilIn = seg(t, 0.85, 1.70, E.outCubic);
        var imgRev = seg(t, 1.15, 2.25, E.inOutCubic);
        var wfFade = 1 - seg(t, 1.70, 2.50, E.outCubic);
        var level = seg(t, 1.30, 2.60, E.outQuart);

        r._wfO.style.strokeDashoffset = (Number(r._wfO.dataset.len) * (1 - clamp(drawP * 1.12, 0, 1))).toFixed(1);
        for (var i = 0; i < r._wfE.length; i++) {
          var ep = clamp((drawP - i * 0.045) / 0.55, 0, 1);
          r._wfE[i].style.strokeDashoffset = (Number(r._wfE[i].dataset.len) * (1 - E.outCubic(ep))).toFixed(1);
        }
        r._wf.style.opacity = wfFade.toFixed(3);
        r._veil.style.opacity = (veilIn * (1 - seg(t, 1.85, 2.55, E.outCubic)) * 0.9).toFixed(3);
        r._img1.style.opacity = imgRev.toFixed(3);
        r._marks.style.opacity = (seg(t, 0.25, 0.95, E.outCubic) * (1 - seg(t, 2.15, 2.80, E.outCubic))).toFixed(3);

        r._c1.style.opacity = seg(t, 0.0, 0.55, E.outCubic).toFixed(3);
        r._c1.style.transform = 'translate3d(0,' + lerp(42, 0, seg(t, 0.0, 1.7, E.outQuint)).toFixed(1) + 'px,0) rotateX(' + lerp(28, 0, level).toFixed(2) + 'deg) rotateY(' + lerp(-22, 0, level).toFixed(2) + 'deg) rotateZ(' + lerp(3.2, 0, level).toFixed(2) + 'deg) scale(' + lerp(0.85, 1.0, seg(t, 0.0, 2.2, E.outQuart)).toFixed(4) + ')';

        var dolly = seg(t, 2.40, 3.85, E.inOutQuart);
        var z1 = lerp(1.0, 2.50, dolly) + s1Exit * 0.30;
        var tx1 = (W * 0.5 - r._dmX) * (z1 - 1) * dolly;
        var ty1 = (H * 0.5 - r._dmY) * (z1 - 1) * dolly;
        r._cam1.style.transform = 'translate3d(' + tx1.toFixed(1) + 'px,' + ty1.toFixed(1) + 'px,0) rotateY(' + (Math.sin(dolly * Math.PI) * -4.5).toFixed(2) + 'deg) scale(' + z1.toFixed(4) + ')';
        r._cam1.style.opacity = (1 - s1Exit).toFixed(3);

        var hov = seg(t, 3.95, 4.30, E.outCubic);
        var dip = Math.sin(inv(t, 4.32, 4.68) * Math.PI);
        r._dmHot.style.opacity = (seg(t, 3.15, 3.85, E.outCubic) * (1 - s1Exit) * (0.55 + hov * 0.45)).toFixed(3);
        r._dmHot.style.transform = 'scale(' + (1 - dip * 0.075).toFixed(4) + ')';

        var cm = seg(t, 3.55, 4.28, E.outQuart);
        r._cur.style.opacity = (seg(t, 3.50, 3.85, E.outCubic) * (1 - s1Exit)).toFixed(3);
        r._cur.style.transform = 'translate3d(' + lerp(80, 0, cm).toFixed(1) + 'px,' + lerp(68, 0, cm).toFixed(1) + 'px,0) scale(' + (1 - dip * 0.22).toFixed(3) + ')';

        var r1 = inv(t, 4.40, 5.12), r2 = inv(t, 4.50, 5.18);
        r._rip1.style.opacity = (Math.sin(r1 * Math.PI) * 0.95).toFixed(3);
        r._rip1.style.transform = 'scale(' + lerp(0.06, 1.08, E.outQuart(r1)).toFixed(3) + ')';
        r._rip2.style.opacity = (Math.sin(r2 * Math.PI) * 0.72).toFixed(3);
        r._rip2.style.transform = 'scale(' + lerp(0.06, 0.96, E.outCubic(r2)).toFixed(3) + ')';

        var sh1 = inv(t, 1.80, 2.95);
        tickSheen(r._sh1, sh1, Math.sin(sh1 * Math.PI) * 0.85);
      }

      var s2On = t >= 4.95;
      r._cam2.style.display = s2On ? 'block' : 'none';
      if (s2On) {
        var s2In = seg(t, 4.98, 5.78, E.outCubic);
        var pull = seg(t, 7.55, 8.75, E.inOutQuart);
        var z2 = lerp(1.66, 1.0, pull) * lerp(0.94, 1.0, s2In);
        var tx2 = (W * 0.5 - r._inX) * (z2 - 1) * (1 - pull);
        var ty2 = (H * 0.52 - r._inY) * (z2 - 1) * (1 - pull);
        r._cam2.style.transform = 'translate3d(' + tx2.toFixed(1) + 'px,' + ty2.toFixed(1) + 'px,0) rotateX(' + (Math.sin(pull * Math.PI) * 3.5).toFixed(2) + 'deg) scale(' + z2.toFixed(4) + ')';
        r._c2.style.opacity = s2In.toFixed(3);
        tickChatSequence(r, r._cfg, t, 5.90, 7.10, 7.45);
        var sh2 = inv(t, 8.40, 9.55);
        tickSheen(r._sh2, sh2, Math.sin(sh2 * Math.PI) * 0.72);
      }
    },
  };

  /* =========================================================================
     02 · 清爽 MG · 三步引导卡片（8.0s）
     ========================================================================= */
  var oa02 = {
    id: 'oa-mg-guide',
    index: '02',
    group: 'oa-mg',
    name: '清爽 MG · 三步引导卡片',
    en: 'MG 3-Step Kinetic Guide',
    tag: 'MG 三步引导',
    dur: 10.0,
    rest: 9.25,
    summary: '轻快高留存 MG 教程风！顶栏配备三步动态进度条，柔和色块推幕亮相，从容滑屏切入图 2 完整无裁切输入回复关键词，尾段弹出「资料已送达」印章全景定格。',
    refs: ['顶部三步进度条', '柔和色块推幕', '防裁切关键词输入', '资料送达印章'],
    beats: [
      { t: 0.0, label: '01 · 色块推幕弹出主页' },
      { t: 2.4, label: '02 · 从容推镜点击私信' },
      { t: 4.9, label: '柔和滑屏切入图2对话' },
      { t: 6.1, label: '03 · 完整输入回复关键词' },
      { t: 8.6, label: '拉出全图与送达印章' },
    ],
    html: function (oa, pal) {
      var cfg = normCfg(oa);
      var f1 = fitBox(cfg.img1W, cfg.img1H, 340, 444);
      var f2 = fitBox(cfg.img2W, cfg.img2H, 434, 444);
      var l1 = Math.round((W - f1.w) / 2), t1 = 104;
      var l2 = Math.round((W - f2.w) / 2), t2 = 104;
      var dmCx = ((cfg.dmBox.x + cfg.dmBox.w * 0.5) * 100).toFixed(2);
      var dmCy = ((cfg.dmBox.y + cfg.dmBox.h * 0.5) * 100).toFixed(2);

      return '<div class="oa-bg"><div class="oa-grid"></div></div>'
        /* 顶部 MG 三步引导胶囊条 */
        + '<div class="oa02-steps" style="position:absolute;left:50%;top:22px;transform:translateX(-50%);display:flex;align-items:center;gap:10px;padding:7px 14px;border-radius:999px;background:' + pal.pillBg + ';border:1px solid ' + pal.pillBd + ';box-shadow:0 10px 28px rgba(0,0,0,.28);z-index:40">'
        + '  <span class="oa02-st" data-s="0" style="padding:4px 12px;border-radius:999px;font-size:11.5px;font-weight:700;color:' + pal.inkSub + '">01 ' + esc(accStepText(cfg)) + '</span>'
        + '  <i style="color:' + pal.accent + ';font-style:normal;font-weight:800">→</i>'
        + '  <span class="oa02-st" data-s="1" style="padding:4px 12px;border-radius:999px;font-size:11.5px;font-weight:700;color:' + pal.inkSub + '">02 点击私信</span>'
        + '  <i style="color:' + pal.accent + ';font-style:normal;font-weight:800">→</i>'
        + '  <span class="oa02-st" data-s="2" style="padding:4px 12px;border-radius:999px;font-size:11.5px;font-weight:700;color:' + pal.inkSub + '">03 回复「' + esc(cfg.keyword) + '」</span>'
        + '</div>'
        /* 灵动 MG 矢量装饰 */
        + '<svg viewBox="0 0 960 600" style="position:absolute;inset:0;width:960px;height:600px;pointer-events:none;z-index:30">'
        + '  <g class="oa02-dec" data-di="0"><circle r="8" fill="none" stroke="' + pal.accent + '" stroke-width="2.5"/></g>'
        + '  <g class="oa02-dec" data-di="1"><path d="M-7 0 H7 M0 -7 V7" stroke="#38bdf8" stroke-width="2.5" stroke-linecap="round"/></g>'
        + '  <g class="oa02-dec" data-di="2"><polygon points="0,-8 8,6 -8,6" fill="none" stroke="#facc15" stroke-width="2.2"/></g>'
        + '  <g class="oa02-dec" data-di="3"><circle r="5" fill="' + pal.accent + '"/></g>'
        + '</svg>'
        + '<div class="oa-scene">'
        + '  <div class="oa-cam oa02-cam1">'
        + '    <div class="oa-card oa02-c1" style="left:' + l1 + 'px;top:' + t1 + 'px;width:' + f1.w + 'px;height:' + f1.h + 'px">'
        + '      <div class="oa02-blk" style="position:absolute;inset:0;border-radius:14px;background:' + pal.accent + ';z-index:26;pointer-events:none"></div>'
        + '      <div class="oa-face">'
        + '        <img src="' + cfg.img1 + '" alt="">'
        + '        <div class="oa-dm-hot" style="' + boxStyle(cfg.dmBox) + '"></div>' + img1OverlaysHtml(cfg) + ''
        + '        <div class="oa-rip1" style="left:' + dmCx + '%;top:' + dmCy + '%"></div>'
        + '        ' + cursorSvg('oa02-cur')
        + '      </div>'
        + '    </div>'
        + '  </div>'
        + '  <div class="oa-cam oa02-cam2" style="display:none">'
        + '    <div class="oa-card oa02-c2" style="left:' + l2 + 'px;top:' + t2 + 'px;width:' + f2.w + 'px;height:' + f2.h + 'px">'
        + '      <div class="oa-face">'
        + '        <img src="' + cfg.img2 + '" alt="">'
        + chatOverlaysHtml(cfg, f2.w)
        + '      </div>'
        + '    </div>'
        + '  </div>'
        /* MG 悬浮关键词胶囊 + 送达印章 */
        + '  <div class="oa02-kwpill" style="position:absolute;left:50%;top:116px;transform:translateX(-50%);padding:10px 22px;border-radius:999px;background:linear-gradient(135deg,#10b981,#059669);color:#fff;font-size:15px;font-weight:800;letter-spacing:.4px;box-shadow:0 14px 36px rgba(16,185,129,.42),inset 0 1px 0 rgba(255,255,255,.4);z-index:38;opacity:0;pointer-events:none;white-space:nowrap">💬 发送关键词：' + esc(cfg.keyword) + '</div>'
        + '  <div class="oa02-stamp" style="position:absolute;right:86px;top:376px;padding:8px 16px;border-radius:12px;background:linear-gradient(135deg,#07c160,#10b981);color:#fff;font-size:13px;font-weight:800;box-shadow:0 12px 28px rgba(7,193,96,.42);border:1.5px solid rgba(255,255,255,.5);z-index:38;opacity:0;pointer-events:none">✓ ' + esc(cfg.replyHint) + '</div>'
        + '</div>';
    },
    setup: function (r, ctx) {
      var cfg = normCfg(ctx.oa);
      r._cfg = cfg;
      r._pal = ctx.palette;
      r._cam1 = r.querySelector('.oa02-cam1');
      r._cam2 = r.querySelector('.oa02-cam2');
      r._c1 = r.querySelector('.oa02-c1');
      r._c2 = r.querySelector('.oa02-c2');
      r._blk = r.querySelector('.oa02-blk');
      r._dmHot = r.querySelector('.oa-dm-hot');
      r._rip1 = r.querySelector('.oa-rip1');
      r._cur = r.querySelector('.oa02-cur');
      r._sts = r.querySelectorAll('.oa02-st');
      r._decs = r.querySelectorAll('.oa02-dec');
      r._kwPill = r.querySelector('.oa02-kwpill');
      r._stamp = r.querySelector('.oa02-stamp');
      cacheChat(r);

      r._cur.style.left = ((cfg.dmBox.x + cfg.dmBox.w * 0.5) * 100).toFixed(2) + '%';
      r._cur.style.top = ((cfg.dmBox.y + cfg.dmBox.h * 0.5) * 100).toFixed(2) + '%';
      r._dmX = parseFloat(r._c1.style.left) + parseFloat(r._c1.style.width) * (cfg.dmBox.x + cfg.dmBox.w * 0.5);
      r._dmY = parseFloat(r._c1.style.top) + parseFloat(r._c1.style.height) * (cfg.dmBox.y + cfg.dmBox.h * 0.5);
      var ipt = inputFocusPt(cfg);
      r._inX = parseFloat(r._c2.style.left) + parseFloat(r._c2.style.width) * ipt.nx;
      r._inY = parseFloat(r._c2.style.top) + parseFloat(r._c2.style.height) * ipt.ny;
    },
    tick: function (r, t) {
      // 顶部 3 步胶囊高亮切换
      var activeStep = t < 2.35 ? 0 : (t < 5.20 ? 1 : 2);
      for (var s = 0; s < r._sts.length; s++) {
        var on = s === activeStep;
        r._sts[s].style.background = on ? 'linear-gradient(135deg,#12947d,#0b6a5b)' : 'transparent';
        r._sts[s].style.color = on ? '#ffffff' : r._pal.inkSub;
      }
      // MG 矢量符号轻盈弹动
      var dPos = [[116,162],[846,158],[124,492],[838,488]];
      for (var d = 0; d < r._decs.length; d++) {
        var dp = dPos[d];
        r._decs[d].setAttribute('transform', 'translate(' + dp[0] + ',' + (dp[1] + Math.sin(t * 2.2 + d) * 8).toFixed(1) + ') rotate(' + (t * (d % 2 ? -35 : 40)).toFixed(1) + ')');
      }

      // 图 1：MG 色块推幕入场 → 从容推镜至私信点击 → 0.90s 柔和左滑退场
      var slideOut = seg(t, 4.78, 5.68, E.inOutQuart);
      r._cam1.style.display = t <= 5.74 ? 'block' : 'none';
      if (t <= 5.74) {
        var blkIn = seg(t, 0.0, 0.55, E.outExpo);
        var blkOut = seg(t, 0.55, 1.15, E.inOutQuart);
        if (t < 0.55) {
          r._blk.style.transformOrigin = '0% 50%'; r._blk.style.transform = 'scaleX(' + blkIn.toFixed(4) + ')'; r._blk.style.opacity = '1';
          r._c1.querySelector('.oa-face').style.opacity = '0';
        } else {
          r._blk.style.transformOrigin = '100% 50%'; r._blk.style.transform = 'scaleX(' + Math.max(0, 1 - blkOut).toFixed(4) + ')'; r._blk.style.opacity = blkOut < 0.99 ? '1' : '0';
          r._c1.querySelector('.oa-face').style.opacity = '1';
        }
        var pop1 = seg(t, 0.55, 1.30, E.outBack);
        r._c1.style.transform = 'translate3d(0,' + lerp(28, 0, clamp(pop1, 0, 1.06)).toFixed(1) + 'px,0) scale(' + lerp(0.92, 1.0, clamp(pop1, 0, 1.05)).toFixed(4) + ')';

        var dolly = seg(t, 2.35, 3.65, E.inOutQuart);
        var z1 = lerp(1.0, 2.40, dolly);
        var tx1 = (W * 0.5 - r._dmX) * (z1 - 1) * dolly - slideOut * 520;
        var ty1 = (H * 0.52 - r._dmY) * (z1 - 1) * dolly;
        r._cam1.style.transform = 'translate3d(' + tx1.toFixed(1) + 'px,' + ty1.toFixed(1) + 'px,0) scale(' + z1.toFixed(4) + ')';
        r._cam1.style.opacity = (1 - slideOut).toFixed(3);

        var dip = Math.sin(inv(t, 4.30, 4.66) * Math.PI);
        r._dmHot.style.opacity = (seg(t, 2.95, 3.55, E.outCubic) * (1 - slideOut)).toFixed(3);
        r._dmHot.style.transform = 'scale(' + (1 - dip * 0.08).toFixed(4) + ')';
        var cm = seg(t, 3.55, 4.24, E.outQuart);
        r._cur.style.opacity = (seg(t, 3.45, 3.78, E.outCubic) * (1 - slideOut)).toFixed(3);
        r._cur.style.transform = 'translate3d(' + lerp(76, 0, clamp(cm, 0, 1.05)).toFixed(1) + 'px,' + lerp(58, 0, clamp(cm, 0, 1.05)).toFixed(1) + 'px,0) scale(' + (1 - dip * 0.22).toFixed(3) + ')';
        var rp = inv(t, 4.38, 5.05);
        r._rip1.style.opacity = (Math.sin(rp * Math.PI) * 0.95).toFixed(3);
        r._rip1.style.transform = 'scale(' + lerp(0.08, 1.12, E.outQuart(rp)).toFixed(3) + ')';
      }

      // 图 2：从右从容滑入并安全缩放聚焦输入框（z2 <= 1.66，零裁切）→ 完整输入关键词 → 平稳拉出全图
      r._cam2.style.display = t >= 4.82 ? 'block' : 'none';
      if (t >= 4.82) {
        var slideIn = seg(t, 4.86, 5.76, E.outQuart);
        var pull = seg(t, 7.55, 8.70, E.inOutQuart);
        var z2 = lerp(1.64, 1.0, clamp(pull, 0, 1));
        var tx2 = (W * 0.5 - r._inX) * (z2 - 1) * (1 - clamp(pull, 0, 1)) + lerp(440, 0, slideIn);
        var ty2 = (H * 0.50 - r._inY) * (z2 - 1) * (1 - clamp(pull, 0, 1));
        r._cam2.style.transform = 'translate3d(' + tx2.toFixed(1) + 'px,' + ty2.toFixed(1) + 'px,0) scale(' + z2.toFixed(4) + ')';
        r._c2.style.opacity = slideIn.toFixed(3);
        tickChatSequence(r, r._cfg, t, 5.90, 7.10, 7.45);

        var kpIn = seg(t, 5.65, 6.12, E.outBack);
        var kpOut = seg(t, 7.42, 7.82, E.inCubic);
        r._kwPill.style.opacity = (seg(t, 5.62, 5.92, E.outCubic) * (1 - kpOut)).toFixed(3);
        r._kwPill.style.transform = 'translateX(-50%) translateY(' + (lerp(-24, 0, clamp(kpIn, 0, 1.06)) + kpOut * 36).toFixed(1) + 'px) scale(' + lerp(0.84, 1.0, clamp(kpIn, 0, 1.06)).toFixed(3) + ')';

        var stPop = seg(t, 8.45, 9.00, E.outBack);
        r._stamp.style.opacity = seg(t, 8.42, 8.72, E.outCubic).toFixed(3);
        r._stamp.style.transform = 'rotate(-4deg) scale(' + lerp(0.45, 1.0, clamp(stPop, 0, 1.08)).toFixed(3) + ')';
      }
    },
  };

  /* =========================================================================
     03 · 双屏同框 · 联动同步演示（8.0s）
     ========================================================================= */
  var oa03 = {
    id: 'oa-dual-split',
    index: '03',
    group: 'oa-tpl',
    name: '双屏同框 · 联动同步演示',
    en: 'Dual-Screen Side-by-Side Sync',
    tag: '双屏联动',
    dur: 10.0,
    rest: 9.25,
    summary: '高转化双窗口同台展示！左侧呈现公众号主页，点击「私信」发射光弧唤醒右侧聊天窗，镜头居中平移至输入框完整键入关键词（零裁切），最后拉远双屏同框定格！',
    refs: ['左右双屏同台', '点击发射青光弧', '居中防裁切输入', '双图同框高转化'],
    beats: [
      { t: 0.0, label: '左屏主页从容登场' },
      { t: 2.3, label: '点击私信发射光弧' },
      { t: 4.4, label: '平稳平移聚焦右屏' },
      { t: 6.0, label: '居中完整键入关键词' },
      { t: 8.6, label: '双屏同框全景定格' },
    ],
    html: function (oa, pal) {
      var cfg = normCfg(oa);
      var f1 = fitBox(cfg.img1W, cfg.img1H, 326, 464);
      var f2 = fitBox(cfg.img2W, cfg.img2H, 428, 464);
      var l1 = 84, t1 = Math.round((H - f1.h) / 2);
      var l2 = 452, t2 = Math.round((H - f2.h) / 2);
      var dmCx = ((cfg.dmBox.x + cfg.dmBox.w * 0.5) * 100).toFixed(2);
      var dmCy = ((cfg.dmBox.y + cfg.dmBox.h * 0.5) * 100).toFixed(2);
      var bx1 = Math.round(l1 + f1.w * (cfg.dmBox.x + cfg.dmBox.w));
      var by1 = Math.round(t1 + f1.h * (cfg.dmBox.y + cfg.dmBox.h * 0.5));
      var bx2 = l2 + 12, by2 = Math.round(t2 + f2.h * 0.5);

      return '<div class="oa-bg"><div class="oa-grid"></div><div class="oa-shaft"></div></div>'
        + dustHtml(16)
        + '<div class="oa-scene">'
        + '  <div class="oa-cam oa03-cam">'
        + '    <svg class="oa03-beam-svg" viewBox="0 0 960 600" style="position:absolute;inset:0;width:960px;height:600px;pointer-events:none;z-index:24">'
        + '      <path class="oa03-beam" d="M ' + bx1 + ' ' + by1 + ' Q ' + Math.round((bx1 + bx2) / 2) + ' ' + (Math.min(by1, by2) - 48) + ' ' + bx2 + ' ' + by2 + '" fill="none" stroke="' + pal.accent + '" stroke-width="3" stroke-linecap="round" style="filter:drop-shadow(0 0 12px rgba(40,210,160,.85))"/>'
        + '      <circle class="oa03-bdot" cx="' + bx2 + '" cy="' + by2 + '" r="6" fill="#fff" stroke="' + pal.accent + '" stroke-width="2.5" opacity="0"/>'
        + '    </svg>'
        + '    <div class="oa-card oa03-c1" style="left:' + l1 + 'px;top:' + t1 + 'px;width:' + f1.w + 'px;height:' + f1.h + 'px">'
        + '      <div class="oa-face">'
        + '        <img src="' + cfg.img1 + '" alt="">'
        + '        <div class="oa-dm-hot" style="' + boxStyle(cfg.dmBox) + '"></div>' + img1OverlaysHtml(cfg) + ''
        + '        <div class="oa-rip1" style="left:' + dmCx + '%;top:' + dmCy + '%"></div>'
        + '        ' + cursorSvg('oa03-cur')
        + '        ' + sheenHtml('oa03-sh1')
        + '      </div>'
        + '    </div>'
        + '    <div class="oa-card oa03-c2" style="left:' + l2 + 'px;top:' + t2 + 'px;width:' + f2.w + 'px;height:' + f2.h + 'px;opacity:0">'
        + '      <div class="oa-face">'
        + '        <img src="' + cfg.img2 + '" alt="">'
        + chatOverlaysHtml(cfg, f2.w)
        + sheenHtml('oa03-sh2')
        + '      </div>'
        + '    </div>'
        + '  </div>'
        + '</div>';
    },
    setup: function (r, ctx) {
      var cfg = normCfg(ctx.oa);
      r._cfg = cfg;
      r._cam = r.querySelector('.oa03-cam');
      r._c1 = r.querySelector('.oa03-c1');
      r._c2 = r.querySelector('.oa03-c2');
      r._dmHot = r.querySelector('.oa-dm-hot');
      r._rip1 = r.querySelector('.oa-rip1');
      r._cur = r.querySelector('.oa03-cur');
      r._beam = r.querySelector('.oa03-beam');
      r._bdot = r.querySelector('.oa03-bdot');
      r._sh1 = r.querySelector('.oa03-sh1');
      r._sh2 = r.querySelector('.oa03-sh2');
      r._dusts = r.querySelectorAll('.oa-dust');
      cacheChat(r);

      r._cur.style.left = ((cfg.dmBox.x + cfg.dmBox.w * 0.5) * 100).toFixed(2) + '%';
      r._cur.style.top = ((cfg.dmBox.y + cfg.dmBox.h * 0.5) * 100).toFixed(2) + '%';

      // 修复 SVG Q 曲线字符串坐标
      var l1 = parseFloat(r._c1.style.left), t1 = parseFloat(r._c1.style.top), w1 = parseFloat(r._c1.style.width), h1 = parseFloat(r._c1.style.height);
      var l2 = parseFloat(r._c2.style.left), t2 = parseFloat(r._c2.style.top), w2 = parseFloat(r._c2.style.width), h2 = parseFloat(r._c2.style.height);
      var bx1 = Math.round(l1 + w1 * (cfg.dmBox.x + cfg.dmBox.w));
      var by1 = Math.round(t1 + h1 * (cfg.dmBox.y + cfg.dmBox.h * 0.5));
      var bx2 = Math.round(l2 + 6), by2 = Math.round(t2 + h2 * 0.45);
      r._beam.setAttribute('d', 'M ' + bx1 + ' ' + by1 + ' Q ' + Math.round((bx1 + bx2) * 0.5) + ' ' + (Math.min(by1, by2) - 44) + ' ' + bx2 + ' ' + by2);
      var blen = r._beam.getTotalLength ? Math.ceil(r._beam.getTotalLength() + 6) : 320;
      r._beam.dataset.len = blen;
      r._beam.style.strokeDasharray = blen;
      r._beam.style.strokeDashoffset = blen;

      r._dmX = l1 + w1 * (cfg.dmBox.x + cfg.dmBox.w * 0.5);
      r._dmY = t1 + h1 * (cfg.dmBox.y + cfg.dmBox.h * 0.5);
      var ipt = inputFocusPt(cfg);
      r._inX = l2 + w2 * ipt.nx;
      r._inY = t2 + h2 * ipt.ny;
    },
    tick: function (r, t) {
      tickDusts(r, t, 0.55);

      // 左屏入场 + 微微面向中心 3D 侧角（聚焦输入阶段自动回正 0°，避免 3D 透视裁切）
      var c1In = seg(t, 0.0, 1.25, E.outQuint);
      var c2In = seg(t, 3.85, 4.95, E.outBack);
      var zLeft = seg(t, 1.45, 2.75, E.inOutCubic);
      var toRight = seg(t, 4.25, 5.65, E.inOutQuart);
      var toWide = seg(t, 7.55, 8.85, E.inOutQuart);
      var flat2 = toRight * (1 - toWide);

      r._c1.style.opacity = seg(t, 0.0, 0.55, E.outCubic).toFixed(3);
      r._c1.style.transform = 'translate3d(' + lerp(-80, 0, c1In).toFixed(1) + 'px,' + lerp(36, 0, c1In).toFixed(1) + 'px,0) rotateY(' + lerp(20, 6, c1In).toFixed(2) + 'deg)';

      r._c2.style.opacity = seg(t, 3.85, 4.45, E.outCubic).toFixed(3);
      r._c2.style.transform = 'translate3d(' + lerp(80, 0, clamp(c2In, 0, 1.04)).toFixed(1) + 'px,' + lerp(28, 0, clamp(c2In, 0, 1.04)).toFixed(1) + 'px,0) rotateY(' + (lerp(-20, -6, clamp(c2In, 0, 1.04)) * (1 - flat2)).toFixed(2) + 'deg) scale(' + lerp(0.88, 1.0, clamp(c2In, 0, 1.04)).toFixed(4) + ')';

      // 摄影机三段平滑运镜（水平居中 + 温和纵移，确保图 2 输入框与关键词 100% 清晰可见）
      var z = lerp(1.0, 1.72, zLeft);
      z = lerp(z, 1.48, toRight);
      z = lerp(z, 1.0, toWide);
      var focusX = lerp(W * 0.5, r._dmX, zLeft);
      focusX = lerp(focusX, r._inX, toRight);
      focusX = lerp(focusX, W * 0.5, toWide);
      var focusY = lerp(H * 0.5, r._dmY, zLeft);
      focusY = lerp(focusY, r._inY, toRight);
      focusY = lerp(focusY, H * 0.5, toWide);

      var tx = (W * 0.5 - focusX) * z * (1 - toWide);
      var ty = (H * 0.54 - focusY) * (z - 1) * (1 - toWide);
      setMgCam(r._cam, tx, ty, z);

      // 点击私信 + 发射青光弧线唤醒右屏
      var dip = Math.sin(inv(t, 3.25, 3.62) * Math.PI);
      r._dmHot.style.opacity = (seg(t, 2.20, 2.85, E.outCubic) * (1 - seg(t, 4.35, 4.90, E.outCubic))).toFixed(3);
      r._dmHot.style.transform = 'scale(' + (1 - dip * 0.08).toFixed(4) + ')';
      var cm = seg(t, 2.55, 3.22, E.outQuart);
      r._cur.style.opacity = (seg(t, 2.45, 2.80, E.outCubic) * (1 - seg(t, 4.20, 4.65, E.outCubic))).toFixed(3);
      r._cur.style.transform = 'translate3d(' + lerp(72, 0, cm).toFixed(1) + 'px,' + lerp(55, 0, cm).toFixed(1) + 'px,0) scale(' + (1 - dip * 0.22).toFixed(3) + ')';
      var rp = inv(t, 3.35, 4.05);
      r._rip1.style.opacity = (Math.sin(rp * Math.PI) * 0.95).toFixed(3);
      r._rip1.style.transform = 'scale(' + lerp(0.08, 1.05, E.outQuart(rp)).toFixed(3) + ')';

      var bp = seg(t, 3.45, 4.25, E.outQuart);
      var bFade = 1 - seg(t, 5.05, 5.85, E.outCubic);
      var blen = Number(r._beam.dataset.len) || 320;
      r._beam.style.strokeDashoffset = (blen * (1 - bp)).toFixed(1);
      r._beam.style.opacity = (bp * bFade).toFixed(3);
      r._bdot.style.opacity = (seg(t, 4.05, 4.35, E.outCubic) * bFade).toFixed(3);

      // 右屏打字 + 停顿看清关键词 + 发送回复（5.85s – 7.45s）
      tickChatSequence(r, r._cfg, t, 5.85, 7.10, 7.45);

      var sh = inv(t, 8.4, 9.65);
      tickSheen(r._sh1, sh, Math.sin(sh * Math.PI) * 0.55);
      tickSheen(r._sh2, sh, Math.sin(sh * Math.PI) * 0.72);
    },
  };

  /* =========================================================================
     04 · 电影微距 · 景深呼吸运镜（8.0s）
     ========================================================================= */
  var oa04 = {
    id: 'oa-cinema-dolly',
    index: '04',
    group: 'oa-tpl',
    name: '电影微距 · 景深呼吸运镜',
    en: 'Cinematic Macro DoF Flow',
    tag: '电影微距',
    dur: 8.0,
    rest: 4.4,
    summary: '宽银幕纪录片质感：上下电影遮幅缓缓开合，浅景深失焦微距从公众号头像平滑摇至「私信」按键抽焦点击，变形宽银幕青光眩光转场切入图 2 打字并慢拉全景。',
    refs: ['宽银幕上下遮幅', '浅景深微距抽焦', '宽银幕光眩转场', '慢拉电影全景'],
    beats: [
      { t: 0.0, label: '浅景深微距切入主页' },
      { t: 2.2, label: '下摇抽焦锁定私信' },
      { t: 4.5, label: '宽银幕光眩切入图2' },
      { t: 6.3, label: '遮幅展开拉出全画面' },
    ],
    html: function (oa, pal) {
      var cfg = normCfg(oa);
      var f1 = fitBox(cfg.img1W, cfg.img1H, 360, 484);
      var f2 = fitBox(cfg.img2W, cfg.img2H, 464, 484);
      var l1 = Math.round((W - f1.w) / 2), t1 = Math.round((H - f1.h) / 2);
      var l2 = Math.round((W - f2.w) / 2), t2 = Math.round((H - f2.h) / 2);
      var dmCx = ((cfg.dmBox.x + cfg.dmBox.w * 0.5) * 100).toFixed(2);
      var dmCy = ((cfg.dmBox.y + cfg.dmBox.h * 0.5) * 100).toFixed(2);

      return '<div class="oa-bg"><div class="oa-grid" style="opacity:.55"></div><div class="oa-shaft"></div></div>'
        + '<div class="oa-scene">'
        + '  <div class="oa-cam oa04-cam1">'
        + '    <div class="oa-card oa04-c1" style="left:' + l1 + 'px;top:' + t1 + 'px;width:' + f1.w + 'px;height:' + f1.h + 'px">'
        + '      <div class="oa-face">'
        + '        <img src="' + cfg.img1 + '" alt="">'
        + '        <div class="oa-dm-hot" style="' + boxStyle(cfg.dmBox) + '"></div>' + img1OverlaysHtml(cfg) + ''
        + '        <div class="oa-rip1" style="left:' + dmCx + '%;top:' + dmCy + '%"></div>'
        + '        ' + cursorSvg('oa04-cur')
        + '      </div>'
        + '    </div>'
        + '  </div>'
        + '  <div class="oa-cam oa04-cam2" style="display:none">'
        + '    <div class="oa-card oa04-c2" style="left:' + l2 + 'px;top:' + t2 + 'px;width:' + f2.w + 'px;height:' + f2.h + 'px">'
        + '      <div class="oa-face">'
        + '        <img src="' + cfg.img2 + '" alt="">'
        + chatOverlaysHtml(cfg, f2.w)
        + sheenHtml('oa04-sh2')
        + '      </div>'
        + '    </div>'
        + '  </div>'
        /* 变形宽银幕光眩 + 电影上下遮幅 */
        + '  <div class="oa04-flare" style="position:absolute;left:-20%;top:49%;width:140%;height:4px;background:linear-gradient(90deg,transparent,rgba(56,226,184,.3),#ffffff,rgba(56,226,184,.3),transparent);box-shadow:0 0 34px 10px rgba(45,212,191,.55);opacity:0;z-index:36;pointer-events:none;mix-blend-mode:screen"></div>'
        + '  <div class="oa04-bt" style="position:absolute;left:0;right:0;top:0;height:54px;background:#030608;z-index:35;pointer-events:none;display:flex;align-items:flex-end;justify-content:space-between;padding:0 28px 9px;font:600 10px/1 ui-monospace,monospace;letter-spacing:.18em;color:rgba(154,230,214,.52)"><span>CINEMA 2.39:1 · MACRO DOF</span><span>' + esc(cfg.accountName) + '</span></div>'
        + '  <div class="oa04-bb" style="position:absolute;left:0;right:0;bottom:0;height:54px;background:#030608;z-index:35;pointer-events:none"></div>'
        + '</div>';
    },
    setup: function (r, ctx) {
      var cfg = normCfg(ctx.oa);
      r._cfg = cfg;
      r._cam1 = r.querySelector('.oa04-cam1');
      r._cam2 = r.querySelector('.oa04-cam2');
      r._c1 = r.querySelector('.oa04-c1');
      r._c2 = r.querySelector('.oa04-c2');
      r._dmHot = r.querySelector('.oa-dm-hot');
      r._rip1 = r.querySelector('.oa-rip1');
      r._cur = r.querySelector('.oa04-cur');
      r._flare = r.querySelector('.oa04-flare');
      r._bt = r.querySelector('.oa04-bt');
      r._bb = r.querySelector('.oa04-bb');
      r._sh2 = r.querySelector('.oa04-sh2');
      cacheChat(r);

      r._cur.style.left = ((cfg.dmBox.x + cfg.dmBox.w * 0.5) * 100).toFixed(2) + '%';
      r._cur.style.top = ((cfg.dmBox.y + cfg.dmBox.h * 0.5) * 100).toFixed(2) + '%';
      var l1 = parseFloat(r._c1.style.left), t1 = parseFloat(r._c1.style.top), w1 = parseFloat(r._c1.style.width), h1 = parseFloat(r._c1.style.height);
      r._headX = l1 + w1 * 0.34; r._headY = t1 + h1 * 0.10;
      r._dmX = l1 + w1 * (cfg.dmBox.x + cfg.dmBox.w * 0.5);
      r._dmY = t1 + h1 * (cfg.dmBox.y + cfg.dmBox.h * 0.5);
      var ipt = inputFocusPt(cfg);
      r._inX = parseFloat(r._c2.style.left) + parseFloat(r._c2.style.width) * ipt.nx;
      r._inY = parseFloat(r._c2.style.top) + parseFloat(r._c2.style.height) * ipt.ny;
    },
    tick: function (r, t) {
      var barOpen = seg(t, 6.45, 7.55, E.outCubic);
      r._bt.style.transform = 'translateY(' + (-barOpen * 26).toFixed(1) + 'px)';
      r._bb.style.transform = 'translateY(' + (barOpen * 26).toFixed(1) + 'px)';

      var flP = inv(t, 4.55, 5.22);
      var flOp = Math.sin(flP * Math.PI);
      r._flare.style.opacity = (flOp * 0.95).toFixed(3);
      r._flare.style.transform = 'scaleX(' + lerp(0.3, 1.15, flOp).toFixed(3) + ') scaleY(' + lerp(0.6, 2.2, flOp).toFixed(2) + ')';

      var s1Exit = seg(t, 4.72, 5.05, E.inOutCubic);
      r._cam1.style.display = t <= 5.12 ? 'block' : 'none';
      if (t <= 5.12) {
        var rack = seg(t, 0.0, 1.35, E.outCubic);
        var panDown = seg(t, 1.40, 3.60, E.inOutQuart);
        var z1 = lerp(2.25, 2.75, panDown) + s1Exit * 0.45;
        var fx = lerp(r._headX, r._dmX, panDown);
        var fy = lerp(r._headY, r._dmY, panDown);
        var tx1 = (W * 0.5 - fx) * (z1 - 1);
        var ty1 = (H * 0.5 - fy) * (z1 - 1);
        var blur1 = (1 - rack) * 9 + s1Exit * 5;
        r._cam1.style.transform = 'translate3d(' + tx1.toFixed(1) + 'px,' + ty1.toFixed(1) + 'px,0) rotateZ(' + lerp(-2.2, 0, panDown).toFixed(2) + 'deg) scale(' + z1.toFixed(4) + ')';
        r._cam1.style.opacity = (seg(t, 0.0, 0.5, E.outCubic) * (1 - s1Exit)).toFixed(3);
        r._c1.style.filter = blur1 > 0.1 ? ('blur(' + blur1.toFixed(2) + 'px)') : 'none';

        var dip = Math.sin(inv(t, 4.25, 4.58) * Math.PI);
        r._dmHot.style.opacity = (seg(t, 3.1, 3.7, E.outCubic) * (1 - s1Exit)).toFixed(3);
        r._dmHot.style.transform = 'scale(' + (1 - dip * 0.08).toFixed(4) + ')';
        var cm = seg(t, 3.5, 4.2, E.outQuart);
        r._cur.style.opacity = (seg(t, 3.45, 3.72, E.outCubic) * (1 - s1Exit)).toFixed(3);
        r._cur.style.transform = 'translate3d(' + lerp(76, 0, cm).toFixed(1) + 'px,' + lerp(60, 0, cm).toFixed(1) + 'px,0) scale(' + (1 - dip * 0.22).toFixed(3) + ')';
        var rp = inv(t, 4.32, 4.95);
        r._rip1.style.opacity = (Math.sin(rp * Math.PI) * 0.92).toFixed(3);
        r._rip1.style.transform = 'scale(' + lerp(0.08, 1.05, E.outQuart(rp)).toFixed(3) + ')';
      }

      r._cam2.style.display = t >= 4.78 ? 'block' : 'none';
      if (t >= 4.78) {
        var s2In = seg(t, 4.82, 5.15, E.outCubic);
        var pull = seg(t, 6.28, 7.60, E.inOutQuart);
        var z2 = lerp(2.22, 1.0, pull);
        var tx2 = (W * 0.5 - r._inX) * (z2 - 1) * (1 - pull);
        var ty2 = (H * 0.5 - r._inY) * (z2 - 1) * (1 - pull);
        var blur2 = (1 - s2In) * 6;
        r._cam2.style.transform = 'translate3d(' + tx2.toFixed(1) + 'px,' + ty2.toFixed(1) + 'px,0) scale(' + z2.toFixed(4) + ')';
        r._c2.style.opacity = s2In.toFixed(3);
        r._c2.style.filter = blur2 > 0.1 ? ('blur(' + blur2.toFixed(2) + 'px)') : 'none';
        tickChatSequence(r, r._cfg, t, 5.12, 6.02, 6.24);
        var sh2 = inv(t, 7.1, 7.9);
        tickSheen(r._sh2, sh2, Math.sin(sh2 * Math.PI) * 0.72);
      }
    },
  };

  /* =========================================================================
     05 · 悬浮气泡 · 关键词高光直出（8.0s）
     ========================================================================= */
  var oa05 = {
    id: 'oa-pill-spotlight',
    index: '05',
    group: 'oa-tpl',
    name: '悬浮气泡 · 关键词高光直出',
    en: 'Floating Keyword Spotlight',
    tag: '悬浮气泡片尾',
    dur: 8.0,
    rest: 5.55,
    summary: '短视频/B 站片尾高转化专属：图 1 悬浮展台配液态玻璃公众号名片，点击私信切入图 2 后悬浮关键词气泡从空中注入输入框，拉出全图时以聚光高光框锁定网盘回复区！',
    refs: ['液态玻璃名片浮卡', '关键词气泡注入', '短视频高转化节奏', '回复区聚光锁定'],
    beats: [
      { t: 0.0, label: '展台升起与公众号浮卡' },
      { t: 2.3, label: '快速推进点击私信' },
      { t: 4.9, label: '玻璃关键词气泡注入输入' },
      { t: 6.3, label: '全画面拉出与回复高光' },
    ],
    html: function (oa, pal) {
      var cfg = normCfg(oa);
      var f1 = fitBox(cfg.img1W, cfg.img1H, 344, 466);
      var f2 = fitBox(cfg.img2W, cfg.img2H, 456, 468);
      var l1 = Math.round((W - f1.w) / 2), t1 = Math.round((H - f1.h) / 2);
      var l2 = Math.round((W - f2.w) / 2), t2 = Math.round((H - f2.h) / 2);
      var dmCx = ((cfg.dmBox.x + cfg.dmBox.w * 0.5) * 100).toFixed(2);
      var dmCy = ((cfg.dmBox.y + cfg.dmBox.h * 0.5) * 100).toFixed(2);

      return '<div class="oa-bg"><div class="oa-grid"></div><div class="oa-shaft"></div>'
        + '<div style="position:absolute;left:220px;right:220px;bottom:44px;height:36px;border-radius:50%;background:radial-gradient(ellipse,rgba(40,210,160,.28),transparent 72%);filter:blur(16px)"></div></div>'
        + dustHtml(16)
        + '<div class="oa-scene">'
        + '  <div class="oa-cam oa05-cam1">'
        + '    <div class="oa-card oa05-c1" style="left:' + l1 + 'px;top:' + t1 + 'px;width:' + f1.w + 'px;height:' + f1.h + 'px">'
        + '      <div class="oa-face">'
        + '        <img src="' + cfg.img1 + '" alt="">'
        + '        <div class="oa-dm-hot" style="' + boxStyle(cfg.dmBox) + '"></div>' + img1OverlaysHtml(cfg) + ''
        + '        <div class="oa-rip1" style="left:' + dmCx + '%;top:' + dmCy + '%"></div>'
        + '        ' + cursorSvg('oa05-cur')
        + '      </div>'
        + '    </div>'
        /* 公众号悬浮名片卡 */
        + '    <div class="oa05-badge" style="position:absolute;left:76px;top:210px;padding:12px 16px;border-radius:16px;background:rgba(12,32,38,.82);backdrop-filter:blur(16px);border:1px solid rgba(110,242,212,.38);box-shadow:0 16px 40px rgba(0,0,0,.48);color:#f0fdfa;z-index:26;opacity:0">'
        + '      <div style="font-size:10px;letter-spacing:.14em;color:#5eead4;font-weight:700;margin-bottom:4px">WECHAT OFFICIAL</div>'
        + '      <div style="font-size:16px;font-weight:800">' + esc(cfg.accountName) + '</div>'
        + '      <div style="font-size:11px;color:rgba(210,242,235,.72);margin-top:3px">关注后点击「私信」领资料</div>'
        + '    </div>'
        + '  </div>'
        + '  <div class="oa-cam oa05-cam2" style="display:none">'
        + '    <div class="oa-card oa05-c2" style="left:' + l2 + 'px;top:' + t2 + 'px;width:' + f2.w + 'px;height:' + f2.h + 'px">'
        + '      <div class="oa-face">'
        + '        <img src="' + cfg.img2 + '" alt="">'
        + chatOverlaysHtml(cfg, f2.w)
        + sheenHtml('oa05-sh2')
        + '      </div>'
        + '    </div>'
        + '  </div>'
        /* 悬浮液态玻璃关键词注入气泡 */
        + '  <div class="oa05-pill" style="position:absolute;left:50%;top:220px;transform:translateX(-50%);padding:12px 24px;border-radius:999px;background:rgba(10,36,40,.84);backdrop-filter:blur(18px);border:1.5px solid rgba(94,242,210,.72);box-shadow:0 18px 44px rgba(0,0,0,.52),0 0 28px rgba(45,212,191,.35);color:#fff;font-size:17px;font-weight:800;letter-spacing:.4px;z-index:38;opacity:0;pointer-events:none;white-space:nowrap">'
        + '    <span style="color:#5eead4;margin-right:8px">回复</span>' + esc(cfg.keyword)
        + '  </div>'
        /* 片尾悬浮玻璃转化引导卡 */
        + '  <div class="oa05-cta" style="position:absolute;right:26px;bottom:48px;padding:12px 17px;border-radius:16px;background:rgba(10,34,38,.88);backdrop-filter:blur(16px);border:1.5px solid rgba(94,242,210,.58);box-shadow:0 16px 40px rgba(0,0,0,.52),0 0 24px rgba(40,210,160,.24);color:#f0fdfa;z-index:36;opacity:0;pointer-events:none">'
        + '    <div style="font-size:10.5px;color:#5eead4;font-weight:700;letter-spacing:.08em">公众号「' + esc(cfg.accountName) + '」</div>'
        + '    <div style="font-size:14.5px;font-weight:800;margin-top:3px">私信回复：' + esc(cfg.keyword) + '</div>'
        + '    <div style="font-size:11px;color:rgba(210,242,235,.78);margin-top:3px">✓ ' + esc(cfg.replyNote) + '</div>'
        + '  </div>'
        + '</div>';
    },
    setup: function (r, ctx) {
      var cfg = normCfg(ctx.oa);
      r._cfg = cfg;
      r._cam1 = r.querySelector('.oa05-cam1');
      r._cam2 = r.querySelector('.oa05-cam2');
      r._c1 = r.querySelector('.oa05-c1');
      r._c2 = r.querySelector('.oa05-c2');
      r._badge = r.querySelector('.oa05-badge');
      r._dmHot = r.querySelector('.oa-dm-hot');
      r._rip1 = r.querySelector('.oa-rip1');
      r._cur = r.querySelector('.oa05-cur');
      r._pill = r.querySelector('.oa05-pill');
      r._cta = r.querySelector('.oa05-cta');
      r._sh2 = r.querySelector('.oa05-sh2');
      r._dusts = r.querySelectorAll('.oa-dust');
      cacheChat(r);

      r._cur.style.left = ((cfg.dmBox.x + cfg.dmBox.w * 0.5) * 100).toFixed(2) + '%';
      r._cur.style.top = ((cfg.dmBox.y + cfg.dmBox.h * 0.5) * 100).toFixed(2) + '%';
      r._dmX = parseFloat(r._c1.style.left) + parseFloat(r._c1.style.width) * (cfg.dmBox.x + cfg.dmBox.w * 0.5);
      r._dmY = parseFloat(r._c1.style.top) + parseFloat(r._c1.style.height) * (cfg.dmBox.y + cfg.dmBox.h * 0.5);
      var ipt = inputFocusPt(cfg);
      r._inX = parseFloat(r._c2.style.left) + parseFloat(r._c2.style.width) * ipt.nx;
      r._inY = parseFloat(r._c2.style.top) + parseFloat(r._c2.style.height) * ipt.ny;
    },
    tick: function (r, t) {
      tickDusts(r, t, 0.62);

      var s1Exit = seg(t, 4.72, 5.08, E.inOutQuart);
      r._cam1.style.display = t <= 5.15 ? 'block' : 'none';
      if (t <= 5.15) {
        var rise = seg(t, 0.0, 1.35, E.outQuint);
        var dolly = seg(t, 2.30, 3.60, E.outQuart);
        r._c1.style.opacity = seg(t, 0.0, 0.45, E.outCubic).toFixed(3);
        r._c1.style.transform = 'translate3d(0,' + lerp(52, 0, rise).toFixed(1) + 'px,0) rotateY(' + lerp(-14, 0, seg(t, 0.0, 2.0, E.outQuart)).toFixed(2) + 'deg) scale(' + lerp(0.88, 1.0, rise).toFixed(4) + ')';

        var bIn = seg(t, 0.45, 1.15, E.outBack);
        var bOut = seg(t, 2.20, 2.70, E.inCubic);
        r._badge.style.opacity = (seg(t, 0.4, 0.75, E.outCubic) * (1 - bOut)).toFixed(3);
        r._badge.style.transform = 'translate3d(' + lerp(-40, 0, clamp(bIn, 0, 1.06)).toFixed(1) + 'px,0,0)';

        var z1 = lerp(1.0, 2.75, dolly);
        var tx1 = (W * 0.5 - r._dmX) * (z1 - 1) * dolly;
        var ty1 = (H * 0.5 - r._dmY) * (z1 - 1) * dolly - s1Exit * 340;
        r._cam1.style.transform = 'translate3d(' + tx1.toFixed(1) + 'px,' + ty1.toFixed(1) + 'px,0) scale(' + z1.toFixed(4) + ')';
        r._cam1.style.opacity = (1 - s1Exit).toFixed(3);

        var dip = Math.sin(inv(t, 4.28, 4.60) * Math.PI);
        r._dmHot.style.opacity = (seg(t, 2.95, 3.55, E.outCubic) * (1 - s1Exit)).toFixed(3);
        r._dmHot.style.transform = 'scale(' + (1 - dip * 0.08).toFixed(4) + ')';
        var cm = seg(t, 3.55, 4.22, E.outQuart);
        r._cur.style.opacity = (seg(t, 3.45, 3.72, E.outCubic) * (1 - s1Exit)).toFixed(3);
        r._cur.style.transform = 'translate3d(' + lerp(76, 0, cm).toFixed(1) + 'px,' + lerp(60, 0, cm).toFixed(1) + 'px,0) scale(' + (1 - dip * 0.22).toFixed(3) + ')';
        var rp = inv(t, 4.35, 4.98);
        r._rip1.style.opacity = (Math.sin(rp * Math.PI) * 0.95).toFixed(3);
        r._rip1.style.transform = 'scale(' + lerp(0.08, 1.12, E.outQuart(rp)).toFixed(3) + ')';
      }

      r._cam2.style.display = t >= 4.72 ? 'block' : 'none';
      if (t >= 4.72) {
        var s2In = seg(t, 4.76, 5.16, E.outQuint);
        var pull = seg(t, 6.28, 7.45, E.inOutQuart);
        var z2 = lerp(2.12, 1.0, pull);
        var tx2 = (W * 0.5 - r._inX) * (z2 - 1) * (1 - pull);
        var ty2 = (H * 0.5 - r._inY) * (z2 - 1) * (1 - pull) + lerp(300, 0, s2In);
        r._cam2.style.transform = 'translate3d(' + tx2.toFixed(1) + 'px,' + ty2.toFixed(1) + 'px,0) scale(' + z2.toFixed(4) + ')';
        r._c2.style.opacity = s2In.toFixed(3);
        tickChatSequence(r, r._cfg, t, 5.15, 6.02, 6.24);

        // 悬浮关键词气泡从上方浮现并注入底部输入框
        var pIn = seg(t, 4.88, 5.32, E.outBack);
        var pDive = seg(t, 5.85, 6.26, E.inCubic);
        r._pill.style.opacity = (seg(t, 4.85, 5.12, E.outCubic) * (1 - pDive)).toFixed(3);
        r._pill.style.transform = 'translateX(-50%) translateY(' + (lerp(-40, 0, clamp(pIn, 0, 1.06)) + pDive * 110).toFixed(1) + 'px) scale(' + (lerp(0.76, 1.0, clamp(pIn, 0, 1.06)) * (1 - pDive * 0.35)).toFixed(3) + ')';

        // 片尾悬浮玻璃转化引导卡
        var ctaIn = seg(t, 6.72, 7.35, E.outBack);
        r._cta.style.opacity = seg(t, 6.72, 7.05, E.outCubic).toFixed(3);
        r._cta.style.transform = 'translate3d(' + lerp(40, 0, clamp(ctaIn, 0, 1.05)).toFixed(1) + 'px,0,0) scale(' + lerp(0.84, 1.0, clamp(ctaIn, 0, 1.05)).toFixed(3) + ')';

        var sh2 = inv(t, 7.05, 7.90);
        tickSheen(r._sh2, sh2, Math.sin(sh2 * Math.PI) * 0.78);
      } else {
        r._pill.style.opacity = '0';
        r._cta.style.opacity = '0';
      }
    },
  };

  /* 清晰 2D MG 摄影机变换辅助（静止态回退 none，保持像素级锐利） */
  function setMgCam(el, tx, ty, sc) {
    if (Math.abs(tx) < 0.1 && Math.abs(ty) < 0.1 && Math.abs(sc - 1) < 0.0005) {
      el.style.transform = 'none';
    } else {
      el.style.transform = 'translate(' + tx.toFixed(1) + 'px,' + ty.toFixed(1) + 'px) scale(' + sc.toFixed(4) + ')';
    }
  }

  /* =========================================================================
     06 · MG 圆形虹膜 · 波普几何切镜（8.0s · MG 展示模板）
     ========================================================================= */
  var oa06 = {
    id: 'oa-mg-circle-wipe',
    index: '06',
    group: 'oa-mg',
    name: 'MG 圆形虹膜 · 波普几何切镜',
    en: 'Pop Circle Iris MG Wipe',
    tag: 'MG 圆形虹膜',
    dur: 10.0,
    rest: 9.25,
    summary: '明快波普几何 MG 风格：中心圆环柔和展开图 1，动态波普箭头指引点击「私信」，随后 1.0s 双层圆环虹膜优雅漫延切换至图 2 完整键入关键词，尾段回正全景定格。',
    refs: ['柔和圆形虹膜', '波普指向箭头', '1.0s 丝滑转场', '防裁切全景收尾'],
    beats: [
      { t: 0.0, label: '圆形虹膜柔和入场' },
      { t: 2.4, label: '波普箭头指引私信' },
      { t: 4.8, label: '1.0s 双环虹膜丝滑切镜' },
      { t: 6.1, label: '完整键入回复关键词' },
      { t: 8.6, label: '拉出全图与角框定格' },
    ],
    html: function (oa, pal) {
      var cfg = normCfg(oa);
      var f1 = fitBox(cfg.img1W, cfg.img1H, 344, 462);
      var f2 = fitBox(cfg.img2W, cfg.img2H, 446, 464);
      var l1 = Math.round((W - f1.w) / 2), t1 = Math.round((H - f1.h) / 2) + 8;
      var l2 = Math.round((W - f2.w) / 2), t2 = Math.round((H - f2.h) / 2) + 8;
      var dmCx = ((cfg.dmBox.x + cfg.dmBox.w * 0.5) * 100).toFixed(2);
      var dmCy = ((cfg.dmBox.y + cfg.dmBox.h * 0.5) * 100).toFixed(2);

      return '<div class="oa-bg"><div class="oa-grid" style="opacity:.52"></div>'
        /* 背景波普同心虚线圆环 */
        + '<svg viewBox="0 0 960 600" style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none">'
        + '  <circle class="oa06-ring1" cx="480" cy="300" r="210" fill="none" stroke="rgba(40,210,160,.16)" stroke-width="2" stroke-dasharray="10 10"/>'
        + '  <circle class="oa06-ring2" cx="480" cy="300" r="278" fill="none" stroke="rgba(56,189,248,.13)" stroke-width="1.5" stroke-dasharray="4 14"/>'
        + '  <circle cx="118" cy="112" r="24" fill="rgba(40,210,160,.14)"/>'
        + '  <circle cx="852" cy="482" r="34" fill="rgba(251,191,36,.12)"/>'
        + '</svg></div>'
        + '<div class="oa-scene">'
        /* 顶部左角 MG 步骤胶囊 */
        + '  <div class="oa06-step oa-mono" style="position:absolute;left:34px;top:24px;padding:7px 14px;border-radius:999px;background:#10b981;color:#042019;font-size:12px;font-weight:800;letter-spacing:.06em;z-index:34;box-shadow:0 8px 22px rgba(16,185,129,.38)">STEP 01 · ' + esc(accTagText(cfg)) + '</div>'
        /* 图 1 虹膜剪裁容器 */
        + '  <div class="oa-cam oa06-cam1">'
        + '    <div class="oa-card oa06-c1" style="left:' + l1 + 'px;top:' + t1 + 'px;width:' + f1.w + 'px;height:' + f1.h + 'px">'
        + '      <div class="oa-face" style="box-shadow:0 22px 56px rgba(0,0,0,.55),0 0 0 2px rgba(45,212,191,.32)">'
        + '        <img src="' + cfg.img1 + '" alt="">'
        + '        <div class="oa-dm-hot" style="' + boxStyle(cfg.dmBox) + '"></div>' + img1OverlaysHtml(cfg) + ''
        + '        <div class="oa-rip1" style="left:' + dmCx + '%;top:' + dmCy + '%"></div>'
        + '        ' + cursorSvg('oa06-cur')
        + '      </div>'
        + '    </div>'
        + '  </div>'
        /* 波普箭头指引气泡（推近私信时弹出） */
        + '  <div class="oa06-callout" style="position:absolute;left:565px;top:242px;padding:8px 15px;border-radius:999px;background:#fbbf24;color:#1c1404;font-size:13px;font-weight:800;box-shadow:0 10px 26px rgba(251,191,36,.42);z-index:34;opacity:0;pointer-events:none;white-space:nowrap">👈 点击「私信」</div>'
        /* 图 2 虹膜展开容器 */
        + '  <div class="oa-cam oa06-cam2" style="display:none">'
        + '    <div class="oa-card oa06-c2" style="left:' + l2 + 'px;top:' + t2 + 'px;width:' + f2.w + 'px;height:' + f2.h + 'px">'
        + '      <div class="oa-face" style="box-shadow:0 22px 56px rgba(0,0,0,.55),0 0 0 2px rgba(45,212,191,.36)">'
        + '        <img src="' + cfg.img2 + '" alt="">'
        + chatOverlaysHtml(cfg, f2.w)
        + '      </div>'
        + '    </div>'
        + '  </div>'
        /* 双环径向虹膜转场圆盘 */
        + '  <div class="oa06-iris-o" style="position:absolute;left:50%;top:50%;width:1280px;height:1280px;margin:-640px 0 0 -640px;border-radius:50%;background:radial-gradient(circle,#38bdf8 0%,#10b981 55%,#047857 100%);z-index:40;pointer-events:none;transform:scale(0);opacity:0"></div>'
        + '  <div class="oa06-iris-i" style="position:absolute;left:50%;top:50%;width:1280px;height:1280px;margin:-640px 0 0 -640px;border-radius:50%;border:26px solid #fbbf24;z-index:41;pointer-events:none;transform:scale(0);opacity:0"></div>'
        /* 尾段 MG 四角括号 + 关键词贴纸 */
        + '  <div class="oa06-brk" style="position:absolute;left:' + (l2 - 14) + 'px;top:' + (t2 - 14) + 'px;width:' + (f2.w + 28) + 'px;height:' + (f2.h + 28) + 'px;pointer-events:none;z-index:32;opacity:0">'
        + '    <i style="position:absolute;left:0;top:0;width:24px;height:24px;border-left:4px solid #34d399;border-top:4px solid #34d399;border-radius:6px 0 0 0"></i>'
        + '    <i style="position:absolute;right:0;top:0;width:24px;height:24px;border-right:4px solid #38bdf8;border-top:4px solid #38bdf8;border-radius:0 6px 0 0"></i>'
        + '    <i style="position:absolute;left:0;bottom:0;width:24px;height:24px;border-left:4px solid #fbbf24;border-bottom:4px solid #fbbf24;border-radius:0 0 0 6px"></i>'
        + '    <i style="position:absolute;right:0;bottom:0;width:24px;height:24px;border-right:4px solid #34d399;border-bottom:4px solid #34d399;border-radius:0 0 6px 0"></i>'
        + '  </div>'
        + '  <div class="oa06-done" style="position:absolute;right:34px;bottom:34px;padding:10px 18px;border-radius:999px;background:linear-gradient(135deg,#10b981,#059669);color:#fff;font-size:13.5px;font-weight:800;box-shadow:0 12px 30px rgba(16,185,129,.45);z-index:35;opacity:0;pointer-events:none">✓ 发「' + esc(cfg.keyword) + '」' + esc(cfg.replyNote) + '</div>'
        + '</div>';
    },
    setup: function (r, ctx) {
      var cfg = normCfg(ctx.oa);
      r._cfg = cfg;
      r._cam1 = r.querySelector('.oa06-cam1');
      r._cam2 = r.querySelector('.oa06-cam2');
      r._c1 = r.querySelector('.oa06-c1');
      r._c2 = r.querySelector('.oa06-c2');
      r._dmHot = r.querySelector('.oa-dm-hot');
      r._rip1 = r.querySelector('.oa-rip1');
      r._cur = r.querySelector('.oa06-cur');
      r._step = r.querySelector('.oa06-step');
      r._call = r.querySelector('.oa06-callout');
      r._irisO = r.querySelector('.oa06-iris-o');
      r._irisI = r.querySelector('.oa06-iris-i');
      r._brk = r.querySelector('.oa06-brk');
      r._done = r.querySelector('.oa06-done');
      r._ring1 = r.querySelector('.oa06-ring1');
      r._ring2 = r.querySelector('.oa06-ring2');
      cacheChat(r);

      r._cur.style.left = ((cfg.dmBox.x + cfg.dmBox.w * 0.5) * 100).toFixed(2) + '%';
      r._cur.style.top = ((cfg.dmBox.y + cfg.dmBox.h * 0.5) * 100).toFixed(2) + '%';
      r._dmX = parseFloat(r._c1.style.left) + parseFloat(r._c1.style.width) * (cfg.dmBox.x + cfg.dmBox.w * 0.5);
      r._dmY = parseFloat(r._c1.style.top) + parseFloat(r._c1.style.height) * (cfg.dmBox.y + cfg.dmBox.h * 0.5);
      var ipt = inputFocusPt(cfg);
      r._inX = parseFloat(r._c2.style.left) + parseFloat(r._c2.style.width) * ipt.nx;
      r._inY = parseFloat(r._c2.style.top) + parseFloat(r._c2.style.height) * ipt.ny;
    },
    tick: function (r, t) {
      r._ring1.setAttribute('transform', 'rotate(' + (t * 14).toFixed(1) + ' 480 300)');
      r._ring2.setAttribute('transform', 'rotate(' + (-t * 9).toFixed(1) + ' 480 300)');

      if (t < 5.20) {
        r._step.textContent = t < 2.3 ? ('STEP 01 · ' + accStepText(r._cfg)) : 'STEP 02 · 点击「私信」';
        r._step.style.background = t < 2.3 ? '#10b981' : '#fbbf24';
      } else {
        r._step.textContent = 'STEP 03 · 回复「' + r._cfg.keyword + '」';
        r._step.style.background = '#38bdf8';
      }
      var stIn = seg(t, 0.08, 0.62, E.outBack);
      r._step.style.transform = 'scale(' + clamp(stIn, 0.01, 1.06).toFixed(3) + ')';

      // 双环圆形虹膜转场（1.00s 丝滑过渡：4.75s – 5.75s，彻底告别 0.24s 快切）
      var irIn = seg(t, 4.75, 5.25, E.inOutCubic);
      var irOut = seg(t, 5.25, 5.75, E.outQuart);
      if (t >= 4.72 && t <= 5.80) {
        r._irisO.style.opacity = (1 - irOut).toFixed(3);
        r._irisO.style.transform = 'scale(' + lerp(0.01, 1.15, irIn).toFixed(4) + ')';
        r._irisI.style.opacity = (Math.sin(inv(t, 4.78, 5.72) * Math.PI) * 0.92).toFixed(3);
        r._irisI.style.transform = 'scale(' + lerp(0.02, 1.22, inv(t, 4.78, 5.72)).toFixed(4) + ')';
      } else {
        r._irisO.style.opacity = '0';
        r._irisI.style.opacity = '0';
      }

      var show1 = t < 5.26;
      r._cam1.style.display = show1 ? 'block' : 'none';
      if (show1) {
        var openR = seg(t, 0.0, 1.05, E.outQuint) * 92;
        r._cam1.style.clipPath = openR < 88 ? ('circle(' + openR.toFixed(1) + '% at 50% 50%)') : 'none';
        var pop1 = seg(t, 0.08, 0.98, E.outBack);
        r._c1.style.transform = 'scale(' + lerp(0.78, 1.0, clamp(pop1, 0, 1.06)).toFixed(4) + ')';

        var dolly = seg(t, 2.35, 3.65, E.inOutQuart);
        var z1 = lerp(1.0, 2.45, dolly);
        setMgCam(r._cam1, (W * 0.5 - r._dmX) * (z1 - 1) * dolly, (H * 0.5 - r._dmY) * (z1 - 1) * dolly, z1);

        var dip = Math.sin(inv(t, 4.25, 4.62) * Math.PI);
        r._dmHot.style.opacity = seg(t, 2.95, 3.55, E.outCubic).toFixed(3);
        r._dmHot.style.transform = 'scale(' + (1 - dip * 0.09).toFixed(4) + ')';
        var cm = seg(t, 3.50, 4.20, E.outQuart);
        r._cur.style.opacity = seg(t, 3.40, 3.75, E.outCubic).toFixed(3);
        r._cur.style.transform = 'translate3d(' + lerp(76, 0, cm).toFixed(1) + 'px,' + lerp(58, 0, cm).toFixed(1) + 'px,0) scale(' + (1 - dip * 0.24).toFixed(3) + ')';
        var rp = inv(t, 4.32, 4.98);
        r._rip1.style.opacity = (Math.sin(rp * Math.PI) * 0.95).toFixed(3);
        r._rip1.style.transform = 'scale(' + lerp(0.08, 1.15, E.outQuart(rp)).toFixed(3) + ')';

        var cPop = seg(t, 3.25, 3.78, E.outBack);
        var cOut = seg(t, 4.65, 5.05, E.inCubic);
        r._call.style.opacity = (seg(t, 3.20, 3.50, E.outCubic) * (1 - cOut)).toFixed(3);
        r._call.style.transform = 'translateX(' + (Math.sin(t * 7) * 4).toFixed(1) + 'px) scale(' + clamp(cPop, 0.01, 1.06).toFixed(3) + ')';
      } else {
        r._call.style.opacity = '0';
      }

      var show2 = t >= 5.22;
      r._cam2.style.display = show2 ? 'block' : 'none';
      if (show2) {
        var pull = seg(t, 7.55, 8.75, E.inOutQuart);
        var z2 = lerp(1.66, 1.0, pull);
        setMgCam(r._cam2, (W * 0.5 - r._inX) * (z2 - 1) * (1 - pull), (H * 0.52 - r._inY) * (z2 - 1) * (1 - pull), z2);
        tickChatSequence(r, r._cfg, t, 5.90, 7.10, 7.45);

        var brkP = seg(t, 8.45, 9.10, E.outBack);
        r._brk.style.opacity = seg(t, 8.42, 8.75, E.outCubic).toFixed(3);
        r._brk.style.transform = 'scale(' + lerp(1.09, 1.0, clamp(brkP, 0, 1.05)).toFixed(4) + ')';
        var dnP = seg(t, 8.35, 9.00, E.outBack);
        r._done.style.opacity = seg(t, 8.32, 8.68, E.outCubic).toFixed(3);
        r._done.style.transform = 'translateY(' + lerp(28, 0, clamp(dnP, 0, 1.06)).toFixed(1) + 'px) scale(' + lerp(0.84, 1.0, clamp(dnP, 0, 1.06)).toFixed(3) + ')';
      } else {
        r._brk.style.opacity = '0';
        r._done.style.opacity = '0';
      }
    },
  };

  /* =========================================================================
     07 · MG 杂志拼贴 · 左文右图教学卡（8.0s · MG 展示模板）
     ========================================================================= */
  var oa07 = {
    id: 'oa-mg-editorial-split',
    index: '07',
    group: 'oa-mg',
    name: 'MG 杂志拼贴 · 左文右图教学卡',
    en: 'MG Editorial Split Guide',
    tag: 'MG 左文右图',
    dur: 10.0,
    rest: 9.25,
    summary: '知识科普/B 站高留存 MG 排版：左侧大字标题 + 三步实时打钩清单，右侧高清视窗完整无裁切演练点击私信与键入关键词，从容柔滑切换零遮挡！',
    refs: ['左文右图 MG 排版', '三步实时打钩清单', '零裁切完整对话窗', '柔和滑窗转场'],
    beats: [
      { t: 0.0, label: '左侧大字与清单弹入' },
      { t: 2.4, label: '右侧聚焦点击「私信」' },
      { t: 4.8, label: '0.95s 柔滑切入图2' },
      { t: 6.1, label: '完整无裁切键入关键词' },
      { t: 8.6, label: '三步打钩全景定格' },
    ],
    html: function (oa, pal) {
      var cfg = normCfg(oa);
      var f1 = fitBox(cfg.img1W, cfg.img1H, 340, 476);
      var f2 = fitBox(cfg.img2W, cfg.img2H, 420, 468);
      var dmCx = ((cfg.dmBox.x + cfg.dmBox.w * 0.5) * 100).toFixed(2);
      var dmCy = ((cfg.dmBox.y + cfg.dmBox.h * 0.5) * 100).toFixed(2);

      // 右侧视窗尺寸 468 × 512，居右放置 (left: 454, top: 44)
      var vw = 468, vh = 512;
      var l1 = Math.round((vw - f1.w) / 2), t1 = Math.round((vh - f1.h) / 2);
      var l2 = Math.round((vw - f2.w) / 2), t2 = Math.round((vh - f2.h) / 2);

      var dk = !!pal.dark;
      var cardBg = dk ? 'rgba(255,255,255,.06)' : 'rgba(255,255,255,.78)';
      var cardBd = dk ? 'rgba(255,255,255,.12)' : 'rgba(15,23,42,.10)';
      var chkBg = dk ? 'rgba(255,255,255,.10)' : 'rgba(15,23,42,.08)';
      var vpBg = dk ? 'rgba(20,19,18,.78)' : 'rgba(255,255,255,.68)';
      var vpBd = dk ? 'rgba(255,255,255,.16)' : 'rgba(15,23,42,.12)';
      var kickerBg = dk ? 'rgba(245,158,11,.18)' : (pal.accentSoft || 'rgba(217,119,6,.15)');
      return '<div class="oa-bg"><div class="oa-grid" style="opacity:.48"></div></div>'
        + '<div class="oa-scene">'
        /* 左侧 MG 教学排版列 (left: 38, width: 386) */
        + '  <div class="oa07-left" style="position:absolute;left:38px;top:52px;width:386px;z-index:20">'
        + '    <div class="oa07-kicker oa-mono" style="display:inline-flex;align-items:center;gap:6px;padding:5px 12px;border-radius:999px;background:' + kickerBg + ';border:1px solid ' + pal.pillBd + ';color:' + pal.accent + ';font-size:11px;font-weight:750;letter-spacing:.1em;opacity:0">HOW TO GET · 3 STEPS</div>'
        + '    <div class="oa07-title" style="margin-top:14px;font-size:32px;font-weight:850;line-height:1.22;color:' + pal.ink + ';letter-spacing:-.5px;opacity:0">三步领取资料<br><span style="color:' + pal.accent + '">' + esc(accHeadline(cfg)) + '</span></div>'
        + '    <div style="margin-top:26px;display:flex;flex-direction:column;gap:12px">'
        + '      <div class="oa07-row" data-si="0" style="display:flex;align-items:center;gap:12px;padding:12px 15px;border-radius:14px;background:' + cardBg + ';border:1.5px solid ' + cardBd + ';opacity:0">'
        + '        <span class="oa07-chk" style="width:26px;height:26px;border-radius:50%;display:grid;place-items:center;font-size:12px;font-weight:800;background:' + chkBg + ';color:' + pal.inkSub + ';flex:none">1</span>'
        + '        <div><div style="font-size:14px;font-weight:750;color:' + pal.ink + '">搜索关注公众号</div><div style="font-size:11.5px;color:' + pal.inkSub + ';margin-top:1px">' + esc(cfg.accountName || '进入公众号主页') + '</div></div>'
        + '      </div>'
        + '      <div class="oa07-row" data-si="1" style="display:flex;align-items:center;gap:12px;padding:12px 15px;border-radius:14px;background:' + cardBg + ';border:1.5px solid ' + cardBd + ';opacity:0">'
        + '        <span class="oa07-chk" style="width:26px;height:26px;border-radius:50%;display:grid;place-items:center;font-size:12px;font-weight:800;background:' + chkBg + ';color:' + pal.inkSub + ';flex:none">2</span>'
        + '        <div><div style="font-size:14px;font-weight:750;color:' + pal.ink + '">点击主页「私信」按键</div><div style="font-size:11.5px;color:' + pal.inkSub + ';margin-top:1px">进入公众号对话窗口</div></div>'
        + '      </div>'
        + '      <div class="oa07-row" data-si="2" style="display:flex;align-items:center;gap:12px;padding:12px 15px;border-radius:14px;background:' + cardBg + ';border:1.5px solid ' + cardBd + ';opacity:0">'
        + '        <span class="oa07-chk" style="width:26px;height:26px;border-radius:50%;display:grid;place-items:center;font-size:12px;font-weight:800;background:' + chkBg + ';color:' + pal.inkSub + ';flex:none">3</span>'
        + '        <div><div style="font-size:14px;font-weight:750;color:' + pal.ink + '">回复关键词：' + esc(cfg.keyword) + '</div><div style="font-size:11.5px;color:' + pal.inkSub + ';margin-top:1px">' + esc(cfg.replyNote) + '</div></div>'
        + '      </div>'
        + '    </div>'
        + '    <div class="oa07-kwbox" style="margin-top:18px;padding:12px 16px;border-radius:14px;background:linear-gradient(135deg,' + pal.accent + ',' + (pal.accent2 || '#059669') + ');color:#fff;display:flex;align-items:center;justify-content:space-between;box-shadow:0 12px 30px ' + (pal.accentGlow || 'rgba(16,185,129,.35)') + ';opacity:0">'
        + '      <div><div style="font-size:10.5px;opacity:.88;letter-spacing:.08em">回复口令</div><div style="font-size:18px;font-weight:850;letter-spacing:.3px">' + esc(cfg.keyword) + '</div></div>'
        + '      <span style="padding:5px 10px;border-radius:999px;background:rgba(255,255,255,.22);font-size:11.5px;font-weight:700">✓ 秒回</span>'
        + '    </div>'
        + '  </div>'
        /* 右侧高清 MG 视窗容器 */
        + '  <div class="oa07-vp" style="position:absolute;left:454px;top:44px;width:' + vw + 'px;height:' + vh + 'px;border-radius:22px;overflow:hidden;background:' + vpBg + ';border:1.5px solid ' + vpBd + ';box-shadow:' + (pal.cardShadow || '0 26px 68px rgba(0,0,0,.22)') + '">'
        + '    <div class="oa-cam oa07-cam1" style="width:' + vw + 'px;height:' + vh + 'px">'
        + '      <div class="oa-card oa07-c1" style="left:' + l1 + 'px;top:' + t1 + 'px;width:' + f1.w + 'px;height:' + f1.h + 'px">'
        + '        <div class="oa-face">'
        + '          <img src="' + cfg.img1 + '" alt="">'
        + '          <div class="oa-dm-hot" style="' + boxStyle(cfg.dmBox) + '"></div>' + img1OverlaysHtml(cfg) + ''
        + '          <div class="oa-rip1" style="left:' + dmCx + '%;top:' + dmCy + '%"></div>'
        + '          ' + cursorSvg('oa07-cur')
        + '        </div>'
        + '      </div>'
        + '    </div>'
        + '    <div class="oa-cam oa07-cam2" style="width:' + vw + 'px;height:' + vh + 'px;display:none">'
        + '      <div class="oa-card oa07-c2" style="left:' + l2 + 'px;top:' + t2 + 'px;width:' + f2.w + 'px;height:' + f2.h + 'px">'
        + '        <div class="oa-face">'
        + '          <img src="' + cfg.img2 + '" alt="">'
        + chatOverlaysHtml(cfg, f2.w)
        + '        </div>'
        + '      </div>'
        + '    </div>'
        + '  </div>'
        + '</div>';
    },
    setup: function (r, ctx) {
      var cfg = normCfg(ctx.oa);
      r._cfg = cfg;
      r._vw = 468; r._vh = 512;
      r._kicker = r.querySelector('.oa07-kicker');
      r._title = r.querySelector('.oa07-title');
      r._rows = r.querySelectorAll('.oa07-row');
      r._chks = r.querySelectorAll('.oa07-chk');
      r._kwbox = r.querySelector('.oa07-kwbox');
      r._vp = r.querySelector('.oa07-vp');
      r._cam1 = r.querySelector('.oa07-cam1');
      r._cam2 = r.querySelector('.oa07-cam2');
      r._c1 = r.querySelector('.oa07-c1');
      r._c2 = r.querySelector('.oa07-c2');
      r._dmHot = r.querySelector('.oa-dm-hot');
      r._rip1 = r.querySelector('.oa-rip1');
      r._cur = r.querySelector('.oa07-cur');
      cacheChat(r);

      r._cur.style.left = ((cfg.dmBox.x + cfg.dmBox.w * 0.5) * 100).toFixed(2) + '%';
      r._cur.style.top = ((cfg.dmBox.y + cfg.dmBox.h * 0.5) * 100).toFixed(2) + '%';
      r._dmX = parseFloat(r._c1.style.left) + parseFloat(r._c1.style.width) * (cfg.dmBox.x + cfg.dmBox.w * 0.5);
      r._dmY = parseFloat(r._c1.style.top) + parseFloat(r._c1.style.height) * (cfg.dmBox.y + cfg.dmBox.h * 0.5);
      var ipt = inputFocusPt(cfg);
      r._inX = parseFloat(r._c2.style.left) + parseFloat(r._c2.style.width) * ipt.nx;
      r._inY = parseFloat(r._c2.style.top) + parseFloat(r._c2.style.height) * ipt.ny;
    },
    tick: function (r, t, ctx) {
      var dk7 = !!(ctx && ctx.palette && ctx.palette.dark);
      var acc7 = (ctx && ctx.palette && ctx.palette.accent) || '#D97706';
      // 左侧大字 + 3 步清单交错弹入
      var kIn = seg(t, 0.0, 0.48, E.outQuart);
      r._kicker.style.opacity = kIn.toFixed(3);
      r._kicker.style.transform = 'translateY(' + lerp(16, 0, kIn).toFixed(1) + 'px)';
      var tIn = seg(t, 0.12, 0.65, E.outQuint);
      r._title.style.opacity = tIn.toFixed(3);
      r._title.style.transform = 'translateY(' + lerp(24, 0, tIn).toFixed(1) + 'px)';

      var vpIn = seg(t, 0.15, 0.85, E.outBack);
      r._vp.style.opacity = seg(t, 0.12, 0.45, E.outCubic).toFixed(3);
      r._vp.style.transform = 'translateY(' + lerp(40, 0, clamp(vpIn, 0, 1.05)).toFixed(1) + 'px) scale(' + lerp(0.92, 1.0, clamp(vpIn, 0, 1.04)).toFixed(4) + ')';

      // 三步状态机（实时打钩，自适应深浅多风格主题）
      var activeStep = t < 2.25 ? 0 : (t < 5.20 ? 1 : (t < 7.80 ? 2 : 3));
      for (var i = 0; i < r._rows.length; i++) {
        var rp = seg(t, 0.30 + i * 0.18, 0.85 + i * 0.18, E.outBack);
        r._rows[i].style.opacity = seg(t, 0.28 + i * 0.18, 0.60 + i * 0.18, E.outCubic).toFixed(3);
        var done = i < activeStep;
        var cur = i === activeStep;
        r._rows[i].style.transform = 'translateX(' + (lerp(-28, 0, clamp(rp, 0, 1.05)) + (cur ? 6 : 0)).toFixed(1) + 'px)';
        r._rows[i].style.borderColor = cur ? acc7 : (done ? (dk7 ? 'rgba(245,158,11,.42)' : 'rgba(15,23,42,.18)') : (dk7 ? 'rgba(255,255,255,.10)' : 'rgba(15,23,42,.08)'));
        r._rows[i].style.background = cur ? (dk7 ? 'rgba(245,158,11,.16)' : '#ffffff') : (done ? (dk7 ? 'rgba(255,255,255,.07)' : 'rgba(255,255,255,.82)') : (dk7 ? 'rgba(255,255,255,.04)' : 'rgba(255,255,255,.54)'));
        r._rows[i].style.boxShadow = cur && !dk7 ? '0 10px 24px rgba(15,23,42,.08)' : 'none';
        r._chks[i].textContent = done ? '✓' : String(i + 1);
        r._chks[i].style.background = (done || cur) ? acc7 : (dk7 ? 'rgba(255,255,255,.10)' : 'rgba(15,23,42,.08)');
        r._chks[i].style.color = (done || cur) ? '#ffffff' : (dk7 ? '#94a3b8' : '#64748b');
      }

      // 关键词高光底卡（随图 2 柔滑弹入）
      var kwIn = seg(t, 5.25, 5.95, E.outBack);
      r._kwbox.style.opacity = seg(t, 5.20, 5.55, E.outCubic).toFixed(3);
      r._kwbox.style.transform = 'translateY(' + lerp(24, 0, clamp(kwIn, 0, 1.06)).toFixed(1) + 'px) scale(' + lerp(0.88, 1.0, clamp(kwIn, 0, 1.06)).toFixed(3) + ')';

      // 右侧视窗：图 1 推近点击 → 0.95s 柔滑上切图 2 → 安全防裁切完整展示打字（z2 <= 1.05）→ 平稳定格
      var swap = seg(t, 4.75, 5.70, E.inOutQuart);
      r._cam1.style.display = t <= 5.74 ? 'block' : 'none';
      if (t <= 5.74) {
        var dolly = seg(t, 2.25, 3.55, E.inOutQuart);
        var z1 = lerp(1.0, 2.05, dolly);
        var tx1 = (r._vw * 0.5 - r._dmX) * (z1 - 1) * dolly;
        var ty1 = (r._vh * 0.5 - r._dmY) * (z1 - 1) * dolly - swap * r._vh;
        setMgCam(r._cam1, tx1, ty1, z1);

        var dip = Math.sin(inv(t, 4.22, 4.58) * Math.PI);
        r._dmHot.style.opacity = (seg(t, 2.85, 3.45, E.outCubic) * (1 - swap)).toFixed(3);
        r._dmHot.style.transform = 'scale(' + (1 - dip * 0.08).toFixed(4) + ')';
        var cm = seg(t, 3.45, 4.18, E.outQuart);
        r._cur.style.opacity = (seg(t, 3.35, 3.70, E.outCubic) * (1 - swap)).toFixed(3);
        r._cur.style.transform = 'translate3d(' + lerp(68, 0, cm).toFixed(1) + 'px,' + lerp(52, 0, cm).toFixed(1) + 'px,0) scale(' + (1 - dip * 0.22).toFixed(3) + ')';
        var rp1 = inv(t, 4.30, 4.96);
        r._rip1.style.opacity = (Math.sin(rp1 * Math.PI) * 0.95).toFixed(3);
        r._rip1.style.transform = 'scale(' + lerp(0.08, 1.05, E.outQuart(rp1)).toFixed(3) + ')';
      }

      r._cam2.style.display = t >= 4.72 ? 'block' : 'none';
      if (t >= 4.72) {
        var pull = seg(t, 7.55, 8.60, E.inOutQuart);
        var z2 = lerp(1.05, 1.0, pull);
        var tx2 = (r._vw * 0.5 - r._inX) * (z2 - 1) * (1 - pull);
        var ty2 = (r._vh * 0.58 - r._inY) * (z2 - 1) * (1 - pull) + (1 - swap) * r._vh;
        setMgCam(r._cam2, tx2, ty2, z2);
        tickChatSequence(r, r._cfg, t, 5.90, 7.10, 7.45);
      }
    },
  };

  /* =========================================================================
     08 · MG 卡牌聚拢 · 扇形洗牌切镜（8.0s · MG 展示模板）
     ========================================================================= */
  var oa08 = {
    id: 'oa-mg-kinetic-tape',
    index: '08',
    group: 'oa-mg',
    name: 'MG 卡牌聚拢 · 扇形洗牌切镜',
    en: 'Card Fan Gather & Deal MG',
    tag: 'MG 卡牌聚拢',
    dur: 10.0,
    rest: 9.25,
    summary: '生动好玩的卡牌桌游感 MG：开场五张撞色卡牌从容飞散聚拢亮出图 1，点击「私信」后图 1 优雅抽牌离场、图 2 反手落牌完整键入关键词，尾段收牌聚拢全景定格！',
    refs: ['五卡飞散聚拢', '扇形微晃牌堆', '1.0s 抽牌切镜', '收牌贴纸定格'],
    beats: [
      { t: 0.0, label: '五张卡牌从容聚拢合牌' },
      { t: 2.4, label: '弹性推近点击「私信」' },
      { t: 4.8, label: '图1抽离 · 图2柔和落牌' },
      { t: 6.1, label: '完整无裁切输入关键词' },
      { t: 8.6, label: '拉远收牌贴纸全景定格' },
    ],
    html: function (oa, pal) {
      var cfg = normCfg(oa);
      var f1 = fitBox(cfg.img1W, cfg.img1H, 336, 458);
      var f2 = fitBox(cfg.img2W, cfg.img2H, 438, 458);
      var l1 = Math.round((W - f1.w) / 2), t1 = Math.round((H - f1.h) / 2) + 4;
      var l2 = Math.round((W - f2.w) / 2), t2 = Math.round((H - f2.h) / 2) + 4;
      var dmCx = ((cfg.dmBox.x + cfg.dmBox.w * 0.5) * 100).toFixed(2);
      var dmCy = ((cfg.dmBox.y + cfg.dmBox.h * 0.5) * 100).toFixed(2);

      // 3 张装饰性牌堆背卡（暖米白 / 薄荷绿 / 珊瑚橘 — 充满手工印刷质感，无廉价霓虹）
      var deckSpecs = [
        { cls: 'oa08-dk0', bg: '#f5efe6', bd: '#e7dcc8', tag: '01 · 关注', tc: '#78350f', w: f1.w, h: f1.h, l: l1, t: t1 },
        { cls: 'oa08-dk1', bg: '#10b981', bd: '#34d399', tag: '02 · 私信', tc: '#042f2e', w: f1.w, h: f1.h, l: l1, t: t1 },
        { cls: 'oa08-dk2', bg: '#f97316', bd: '#fdba74', tag: '03 · ' + esc(cfg.keyword), tc: '#431407', w: f1.w, h: f1.h, l: l1, t: t1 },
      ];
      var deckHtml = deckSpecs.map(function (dk, i) {
        return '<div class="' + dk.cls + '" style="position:absolute;left:' + dk.l + 'px;top:' + dk.t + 'px;width:' + dk.w + 'px;height:' + dk.h + 'px;border-radius:16px;background:' + dk.bg + ';border:2px solid ' + dk.bd + ';box-shadow:0 20px 44px rgba(0,0,0,.38);transform-origin:50% 82%;z-index:' + (6 + i) + ';pointer-events:none;padding:16px 18px;display:flex;flex-direction:column;justify-content:space-between">'
          + '<div style="display:flex;justify-content:space-between;align-items:center;font-size:12px;font-weight:800;color:' + dk.tc + ';letter-spacing:.05em"><span>' + dk.tag + '</span><span>✦</span></div>'
          + '<div style="font-size:11px;font-weight:700;color:' + dk.tc + ';opacity:.65;text-align:right">' + esc(accTagText(cfg)) + '</div>'
          + '</div>';
      }).join('');

      return '<div class="oa-bg"><div class="oa-grid" style="opacity:.38"></div></div>'
        + '<div class="oa-scene">'
        /* 整个牌桌摄像机容器 */
        + '  <div class="oa-cam oa08-cam">'
        + deckHtml
        /* 图 2（前期藏在牌堆后方，4.5s 时从右翼抽牌切入主位！） */
        + '    <div class="oa-card oa08-c2" style="left:' + l2 + 'px;top:' + t2 + 'px;width:' + f2.w + 'px;height:' + f2.h + 'px;transform-origin:50% 78%;z-index:10;opacity:0">'
        + '      <div class="oa-face" style="border:2.5px solid #f8fafc;box-shadow:0 24px 56px rgba(0,0,0,.52)">'
        + '        <img src="' + cfg.img2 + '" alt="">'
        + chatOverlaysHtml(cfg, f2.w)
        + '      </div>'
        + '    </div>'
        /* 图 1（开场从正上方聚拢落位主卡，4.5s 抽牌飞离！） */
        + '    <div class="oa-card oa08-c1" style="left:' + l1 + 'px;top:' + t1 + 'px;width:' + f1.w + 'px;height:' + f1.h + 'px;transform-origin:50% 82%;z-index:16">'
        + '      <div class="oa-face" style="border:2.5px solid #f8fafc;box-shadow:0 24px 56px rgba(0,0,0,.55)">'
        + '        <img src="' + cfg.img1 + '" alt="">'
        + '        <div class="oa-dm-hot" style="' + boxStyle(cfg.dmBox) + '"></div>' + img1OverlaysHtml(cfg) + ''
        + '        <div class="oa-rip1" style="left:' + dmCx + '%;top:' + dmCy + '%"></div>'
        + '        ' + cursorSvg('oa08-cur')
        + '      </div>'
        + '    </div>'
        + '  </div>'
        /* 俏皮手绘风贴纸（尾段收牌后弹出） */
        + '  <div class="oa08-stk" style="position:absolute;left:54px;top:46px;padding:10px 18px;border-radius:14px;background:#f5efe6;color:#111827;border:2px solid #fff;box-shadow:5px 5px 0 #10b981;font-size:14.5px;font-weight:850;z-index:35;opacity:0;pointer-events:none">🃏 回复「' + esc(cfg.keyword) + '」</div>'
        + '  <div class="oa08-stk2" style="position:absolute;right:52px;bottom:44px;padding:9px 16px;border-radius:999px;background:#10b981;color:#042019;font-size:13px;font-weight:850;box-shadow:0 12px 26px rgba(16,185,129,.38);z-index:35;opacity:0;pointer-events:none">✓ ' + esc(cfg.replyNote) + '</div>'
        + '</div>';
    },
    setup: function (r, ctx) {
      var cfg = normCfg(ctx.oa);
      r._cfg = cfg;
      r._cam = r.querySelector('.oa08-cam');
      r._dks = [r.querySelector('.oa08-dk0'), r.querySelector('.oa08-dk1'), r.querySelector('.oa08-dk2')];
      r._c1 = r.querySelector('.oa08-c1');
      r._c2 = r.querySelector('.oa08-c2');
      r._dmHot = r.querySelector('.oa-dm-hot');
      r._rip1 = r.querySelector('.oa-rip1');
      r._cur = r.querySelector('.oa08-cur');
      r._stk = r.querySelector('.oa08-stk');
      r._stk2 = r.querySelector('.oa08-stk2');
      cacheChat(r);

      r._cur.style.left = ((cfg.dmBox.x + cfg.dmBox.w * 0.5) * 100).toFixed(2) + '%';
      r._cur.style.top = ((cfg.dmBox.y + cfg.dmBox.h * 0.5) * 100).toFixed(2) + '%';
      r._dmX = parseFloat(r._c1.style.left) + parseFloat(r._c1.style.width) * (cfg.dmBox.x + cfg.dmBox.w * 0.5);
      r._dmY = parseFloat(r._c1.style.top) + parseFloat(r._c1.style.height) * (cfg.dmBox.y + cfg.dmBox.h * 0.5);
      var ipt = inputFocusPt(cfg);
      r._inX = parseFloat(r._c2.style.left) + parseFloat(r._c2.style.width) * ipt.nx;
      r._inY = parseFloat(r._c2.style.top) + parseFloat(r._c2.style.height) * ipt.ny;
    },
    tick: function (r, t) {
      // 阶段 1 (0.0–1.5s)：五张卡牌从四周飞散聚拢 → 扇形微展开呼吸
      // 阶段 2 (2.2–4.3s)：推镜聚焦私信，牌堆微收集中注意力
      // 阶段 3 (4.42–5.15s)：图 1 向左上甩牌飞离，图 2 从右侧抽牌划弧落回牌顶
      // 阶段 4 (7.5–10.0s)：镜头平稳拉远，背景 3 张卡牌轻盈扇出再聚拢托住图 2
      var gather = seg(t, 0.0, 1.15, E.outBack);
      var focusTuck = seg(t, 2.30, 3.35, E.inOutCubic) * (1 - seg(t, 7.65, 8.75, E.outBack));
      var dealOut = seg(t, 4.72, 5.62, E.inOutQuart);
      var dealIn = seg(t, 4.86, 5.76, E.outBack);
      var breath = Math.sin(t * 2.0) * 1.3;

      // 3 张装饰牌堆（飞散起点 -> 扇形聚拢位置）
      var startPos = [
        { x: -340, y: 180, rot: -42 },
        { x: 360,  y: 150, rot: 38 },
        { x: -240, y: -260, rot: -26 },
      ];
      var fanPos = [
        { x: -34, y: 8,  rot: -9.5 },
        { x: 34,  y: 10, rot: 9.2 },
        { x: -16, y: 14, rot: -4.2 },
      ];
      for (var i = 0; i < 3; i++) {
        var gp = seg(t, i * 0.09, 1.05 + i * 0.11, E.outBack);
        var gCl = clamp(gp, 0, 1.08);
        var dx = lerp(startPos[i].x, fanPos[i].x * (1 - focusTuck * 0.72), gCl);
        var dy = lerp(startPos[i].y, fanPos[i].y * (1 - focusTuck * 0.72), gCl);
        var dr = lerp(startPos[i].rot, (fanPos[i].rot + (i === 1 ? breath : -breath * 0.7)) * (1 - focusTuck * 0.78), gCl);
        // 换牌瞬间牌堆轻微抖动呼应洗牌手感
        var shuf = Math.sin(inv(t, 4.75, 5.65) * Math.PI) * (i === 1 ? 16 : -14);
        r._dks[i].style.opacity = seg(t, i * 0.08, 0.42 + i * 0.08, E.outCubic).toFixed(3);
        r._dks[i].style.transform = 'translate(' + (dx + shuf).toFixed(1) + 'px,' + dy.toFixed(1) + 'px) rotate(' + (dr + shuf * 0.22).toFixed(2) + 'deg) scale(' + lerp(0.72, 0.94, clamp(gp, 0, 1)).toFixed(4) + ')';
      }

      // 主卡 1：从右下飞入聚拢 → 4.72s 柔和抽牌向左上飞离
      var c1In = seg(t, 0.22, 1.25, E.outBack);
      var c1x = lerp(260, 0, clamp(c1In, 0, 1.06)) - dealOut * 460;
      var c1y = lerp(-210, 0, clamp(c1In, 0, 1.06)) - dealOut * 160;
      var c1r = lerp(22, 0, clamp(c1In, 0, 1.04)) - dealOut * 26;
      var c1Op = seg(t, 0.18, 0.50, E.outCubic) * (1 - seg(t, 5.20, 5.62, E.inCubic));
      r._c1.style.display = t <= 5.68 ? 'block' : 'none';
      r._c1.style.opacity = c1Op.toFixed(3);
      r._c1.style.transform = 'translate(' + c1x.toFixed(1) + 'px,' + c1y.toFixed(1) + 'px) rotate(' + c1r.toFixed(2) + 'deg) scale(' + lerp(0.78, 1.0, clamp(c1In, 0, 1.04)).toFixed(4) + ')';

      // 主卡 2：前期藏于牌后，4.86s 划弧抽牌落到牌顶
      var show2 = t >= 4.78;
      r._c2.style.display = show2 ? 'block' : 'none';
      if (show2) {
        var dCl = clamp(dealIn, 0, 1.05);
        var arcX = Math.sin(inv(t, 4.86, 5.72) * Math.PI) * 180;
        var c2x = lerp(110, 0, dCl) + arcX;
        var c2y = lerp(55, 0, dCl) - Math.sin(inv(t, 4.86, 5.72) * Math.PI) * 30;
        var c2r = lerp(14, 0, dCl);
        r._c2.style.zIndex = t >= 5.18 ? '20' : '10';
        r._c2.style.opacity = seg(t, 4.80, 5.15, E.outCubic).toFixed(3);
        r._c2.style.transform = 'translate(' + c2x.toFixed(1) + 'px,' + c2y.toFixed(1) + 'px) rotate(' + c2r.toFixed(2) + 'deg) scale(' + lerp(0.84, 1.0, dCl).toFixed(4) + ')';
        tickChatSequence(r, r._cfg, t, 5.90, 7.10, 7.45);
      }

      // 摄像机运镜：聚拢全景 → 推近私信 → 安全缩放图2输入框 → 平稳拉远收牌
      var zDm = seg(t, 2.35, 3.60, E.inOutQuart);
      var backMid = seg(t, 4.60, 5.30, E.inOutCubic);
      var toIn = seg(t, 5.40, 6.05, E.inOutQuart);
      var toWide = seg(t, 7.55, 8.75, E.inOutQuart);

      var z = lerp(1.0, 2.40, zDm);
      z = lerp(z, 1.0, backMid);
      z = lerp(z, 1.66, toIn);
      z = lerp(z, 1.0, toWide);

      var fx = lerp(W * 0.5, r._dmX, zDm * (1 - backMid));
      fx = lerp(fx, r._inX, toIn * (1 - toWide));
      var fy = lerp(H * 0.5, r._dmY, zDm * (1 - backMid));
      fy = lerp(fy, r._inY, toIn * (1 - toWide));
      setMgCam(r._cam, (W * 0.5 - fx) * (z - 1), (H * 0.5 - fy) * (z - 1), z);

      // 图 1 私信点击交互
      if (t <= 5.5) {
        var dip = Math.sin(inv(t, 4.18, 4.54) * Math.PI);
        r._dmHot.style.opacity = (seg(t, 2.95, 3.50, E.outCubic) * (1 - dealOut)).toFixed(3);
        r._dmHot.style.transform = 'scale(' + (1 - dip * 0.09).toFixed(4) + ')';
        var cm = seg(t, 3.45, 4.12, E.outQuart);
        r._cur.style.opacity = (seg(t, 3.35, 3.68, E.outCubic) * (1 - dealOut)).toFixed(3);
        r._cur.style.transform = 'translate3d(' + lerp(74, 0, cm).toFixed(1) + 'px,' + lerp(56, 0, cm).toFixed(1) + 'px,0) scale(' + (1 - dip * 0.24).toFixed(3) + ')';
        var rp = inv(t, 4.26, 4.92);
        r._rip1.style.opacity = (Math.sin(rp * Math.PI) * 0.95).toFixed(3);
        r._rip1.style.transform = 'scale(' + lerp(0.08, 1.10, E.outQuart(rp)).toFixed(3) + ')';
      }

      // 尾段双贴纸俏皮弹出
      var stk1 = seg(t, 8.25, 8.90, E.outBack);
      r._stk.style.opacity = seg(t, 8.22, 8.58, E.outCubic).toFixed(3);
      r._stk.style.transform = 'rotate(' + lerp(-14, -4, clamp(stk1, 0, 1.06)).toFixed(1) + 'deg) scale(' + lerp(0.55, 1.0, clamp(stk1, 0, 1.08)).toFixed(3) + ')';
      var stk2 = seg(t, 8.45, 9.05, E.outBack);
      r._stk2.style.opacity = seg(t, 8.42, 8.75, E.outCubic).toFixed(3);
      r._stk2.style.transform = 'translateY(' + lerp(24, 0, clamp(stk2, 0, 1.06)).toFixed(1) + 'px) scale(' + lerp(0.75, 1.0, clamp(stk2, 0, 1.06)).toFixed(3) + ')';
    },
  };

  /* =========================================================================
     09 · MG 扁平手机 · 弹性气泡导览（8.0s · MG 展示模板）
     ========================================================================= */
  var oa09 = {
    id: 'oa-mg-phone-frame',
    index: '09',
    group: 'oa-mg',
    name: 'MG 扁平手机 · 弹性气泡导览',
    en: 'Flat MG Phone & Bubble Guide',
    tag: 'MG 扁平手机',
    dur: 10.0,
    rest: 9.25,
    summary: '极简矢量扁平手机 MG 演示：顶部灵动岛实时切换状态，点击「私信」后机内画面以 0.95s 微信原生推屏动效优雅滑入图 2，完整键入关键词并弹出双侧导览气泡！',
    refs: ['矢量扁平手机框', '灵动岛状态胶囊', '0.95s 原生推屏', '左右导览气泡'],
    beats: [
      { t: 0.0, label: '扁平手机弹性升起' },
      { t: 2.4, label: '左侧气泡指引点私信' },
      { t: 4.8, label: '机内柔和原生推屏切图2' },
      { t: 6.1, label: '完整输入关键词并回复' },
      { t: 8.6, label: '双侧气泡汇总全景定格' },
    ],
    html: function (oa, pal) {
      var cfg = normCfg(oa);
      // 扁平手机内屏尺寸：328 × 486（居中展示，完美容纳竖屏主页与回复页）
      var sw = 328, sh = 486;
      var px = Math.round((W - (sw + 20)) / 2), py = Math.round((H - (sh + 24)) / 2) + 4;
      var dmCx = ((cfg.dmBox.x + cfg.dmBox.w * 0.5) * 100).toFixed(2);
      var dmCy = ((cfg.dmBox.y + cfg.dmBox.h * 0.5) * 100).toFixed(2);
      var f1 = fitBox(cfg.img1W, cfg.img1H, sw, sh);
      var f1Left = Math.round((sw - f1.w) / 2), f1Top = Math.round((sh - f1.h) / 2);
      var f2 = fitBox(cfg.img2W, cfg.img2H, sw, sh);
      var f2Left = Math.round((sw - f2.w) / 2), f2Top = Math.round((sh - f2.h) / 2);

      return '<div class="oa-bg"><div class="oa-grid" style="opacity:.45"></div>'
        + '<div style="position:absolute;left:280px;right:280px;bottom:22px;height:28px;border-radius:50%;background:radial-gradient(ellipse,rgba(0,0,0,.55),transparent 74%);filter:blur(8px)"></div></div>'
        + '<div class="oa-scene">'
        /* 左侧 MG 引导气泡 */
        + '  <div class="oa09-bl" style="position:absolute;left:42px;top:174px;width:222px;padding:13px 16px;border-radius:18px 18px 4px 18px;background:#10b981;color:#042019;box-shadow:0 16px 36px rgba(16,185,129,.35);z-index:26;opacity:0">'
        + '    <div style="font-size:10.5px;font-weight:800;opacity:.78;letter-spacing:.08em">STEP 01 · 进入私信</div>'
        + '    <div style="font-size:15px;font-weight:850;margin-top:3px">点击「私信」按键 👉</div>'
        + '  </div>'
        /* 右侧 MG 引导气泡 */
        + '  <div class="oa09-br" style="position:absolute;right:42px;top:314px;width:226px;padding:13px 16px;border-radius:18px 18px 18px 4px;background:#f8fafc;color:#0f172a;box-shadow:0 16px 38px rgba(0,0,0,.42);z-index:26;opacity:0">'
        + '    <div style="font-size:10.5px;font-weight:800;color:#0b6a5b;letter-spacing:.08em">STEP 02 · 回复关键词</div>'
        + '    <div style="font-size:15.5px;font-weight:850;margin-top:3px">发送「' + esc(cfg.keyword) + '」</div>'
        + '    <div style="font-size:11.5px;color:#475569;margin-top:3px">✓ ' + esc(cfg.replyNote) + '</div>'
        + '  </div>'
        /* 矢量扁平手机机身 */
        + '  <div class="oa-cam oa09-cam">'
        + '    <div class="oa09-phone" style="position:absolute;left:' + px + 'px;top:' + py + 'px;width:' + (sw + 20) + 'px;height:' + (sh + 24) + 'px;border-radius:36px;padding:12px 10px;background:linear-gradient(160deg,#2a343b,#12181d);border:2.5px solid rgba(148,242,222,.34);box-shadow:0 28px 72px rgba(0,0,0,.62),inset 0 1px 0 rgba(255,255,255,.28)">'
        /* 灵动岛状态胶囊 */
        + '      <div class="oa09-island" style="position:absolute;left:50%;top:19px;transform:translateX(-50%);height:22px;padding:0 12px;border-radius:999px;background:#05080a;border:1px solid rgba(255,255,255,.12);display:flex;align-items:center;gap:6px;font-size:10px;font-weight:700;color:#5eead4;z-index:30;white-space:nowrap"><i style="width:6px;height:6px;border-radius:50%;background:#10b981;display:block"></i><span class="oa09-itxt">' + esc(accTagText(cfg)) + '</span></div>'
        /* 手机内屏剪裁框 */
        + '      <div class="oa09-scr" style="position:relative;width:' + sw + 'px;height:' + sh + 'px;border-radius:26px;overflow:hidden;background:#1e1e1f">'
        + '        <div class="oa09-p1" style="position:absolute;inset:0;background:' + cfg.chatBg + '">'
        + '          <div style="position:absolute;left:' + f1Left + 'px;top:' + f1Top + 'px;width:' + f1.w + 'px;height:' + f1.h + 'px">'
        + '            <img src="' + cfg.img1 + '" alt="" style="display:block;width:100%;height:100%;object-fit:fill">'
        + '            <div class="oa-dm-hot" style="' + boxStyle(cfg.dmBox) + '"></div>' + img1OverlaysHtml(cfg) + ''
        + '            <div class="oa-rip1" style="left:' + dmCx + '%;top:' + dmCy + '%"></div>'
        + '            ' + cursorSvg('oa09-cur')
        + '          </div>'
        + '        </div>'
        + '        <div class="oa09-p2" style="position:absolute;left:0;top:0;width:' + sw + 'px;height:' + sh + 'px;background:' + cfg.chatBg + ';transform:translateX(' + sw + 'px)">'
        + '          <div style="position:absolute;left:' + f2Left + 'px;top:' + f2Top + 'px;width:' + f2.w + 'px;height:' + f2.h + 'px">'
        + '            <img src="' + cfg.img2 + '" alt="" style="display:block;width:100%;height:100%;object-fit:fill">'
        + chatOverlaysHtml(cfg, f2.w)
        + '          </div>'
        + '        </div>'
        + '      </div>'
        + '    </div>'
        + '  </div>'
        + '</div>';
    },
    setup: function (r, ctx) {
      var cfg = normCfg(ctx.oa);
      r._cfg = cfg;
      r._sw = 328; r._sh = 486;
      r._cam = r.querySelector('.oa09-cam');
      r._phone = r.querySelector('.oa09-phone');
      r._p1 = r.querySelector('.oa09-p1');
      r._p2 = r.querySelector('.oa09-p2');
      r._itxt = r.querySelector('.oa09-itxt');
      r._bl = r.querySelector('.oa09-bl');
      r._br = r.querySelector('.oa09-br');
      r._dmHot = r.querySelector('.oa-dm-hot');
      r._rip1 = r.querySelector('.oa-rip1');
      r._cur = r.querySelector('.oa09-cur');
      cacheChat(r);

      var pl = parseFloat(r._phone.style.left) + 10;
      var pt = parseFloat(r._phone.style.top) + 12;
      var f1 = fitBox(cfg.img1W, cfg.img1H, r._sw, r._sh);
      var f1Left = Math.round((r._sw - f1.w) / 2), f1Top = Math.round((r._sh - f1.h) / 2);
      var f2 = fitBox(cfg.img2W, cfg.img2H, r._sw, r._sh);
      var f2Left = Math.round((r._sw - f2.w) / 2), f2Top = Math.round((r._sh - f2.h) / 2);
      var ipt = inputFocusPt(cfg);

      r._cur.style.left = ((cfg.dmBox.x + cfg.dmBox.w * 0.5) * 100).toFixed(2) + '%';
      r._cur.style.top = ((cfg.dmBox.y + cfg.dmBox.h * 0.5) * 100).toFixed(2) + '%';
      r._dmX = pl + f1Left + f1.w * (cfg.dmBox.x + cfg.dmBox.w * 0.5);
      r._dmY = pt + f1Top + f1.h * (cfg.dmBox.y + cfg.dmBox.h * 0.5);
      r._inX = pl + f2Left + f2.w * ipt.nx;
      r._inY = pt + f2Top + f2.h * ipt.ny;
    },
    tick: function (r, t) {
      // 手机弹性升起
      var rise = seg(t, 0.0, 1.05, E.outBack);
      r._phone.style.transform = 'translateY(' + lerp(110, 0, clamp(rise, 0, 1.05)).toFixed(1) + 'px) scale(' + lerp(0.86, 1.0, clamp(rise, 0, 1.04)).toFixed(4) + ')';
      r._phone.style.opacity = seg(t, 0.0, 0.42, E.outCubic).toFixed(3);

      // 灵动岛文案随流程动态切换
      if (t < 5.20) r._itxt.textContent = accTagText(r._cfg);
      else if (t < 7.60) r._itxt.textContent = '正在输入：' + r._cfg.keyword;
      else r._itxt.textContent = '✓ 已自动回复';

      // 机内原生 App 左右推屏切换（0.95s 柔和推进：4.75s – 5.70s）
      var pushP = seg(t, 4.75, 5.70, E.inOutQuart);
      r._p1.style.transform = 'translateX(' + (-pushP * r._sw * 0.38).toFixed(1) + 'px)';
      r._p1.style.opacity = (1 - pushP * 0.6).toFixed(3);
      r._p2.style.transform = 'translateX(' + ((1 - pushP) * r._sw).toFixed(1) + 'px)';

      // 摄影机三段平滑运镜：推近私信 → 安全缩放至底部输入框 → 拉远居中
      var zDm = seg(t, 2.35, 3.60, E.inOutQuart);
      var toIn = seg(t, 4.85, 5.85, E.inOutQuart);
      var toWide = seg(t, 7.55, 8.75, E.inOutQuart);
      var z = lerp(1.0, 2.05, zDm);
      z = lerp(z, 1.85, toIn);
      z = lerp(z, 1.0, toWide);
      var fx = lerp(W * 0.5, r._dmX, zDm);
      fx = lerp(fx, r._inX, toIn);
      fx = lerp(fx, W * 0.5, toWide);
      var fy = lerp(H * 0.5, r._dmY, zDm);
      fy = lerp(fy, r._inY, toIn);
      fy = lerp(fy, H * 0.5, toWide);
      setMgCam(r._cam, (W * 0.5 - fx) * (z - 1) * (1 - toWide), (H * 0.5 - fy) * (z - 1) * (1 - toWide), z);

      // 点击私信
      var dip = Math.sin(inv(t, 4.20, 4.56) * Math.PI);
      r._dmHot.style.opacity = (seg(t, 2.95, 3.55, E.outCubic) * (1 - pushP)).toFixed(3);
      r._dmHot.style.transform = 'scale(' + (1 - dip * 0.08).toFixed(4) + ')';
      var cm = seg(t, 3.45, 4.14, E.outQuart);
      r._cur.style.opacity = (seg(t, 3.35, 3.68, E.outCubic) * (1 - pushP)).toFixed(3);
      r._cur.style.transform = 'translate3d(' + lerp(64, 0, cm).toFixed(1) + 'px,' + lerp(48, 0, cm).toFixed(1) + 'px,0) scale(' + (1 - dip * 0.22).toFixed(3) + ')';
      var rp = inv(t, 4.28, 4.92);
      r._rip1.style.opacity = (Math.sin(rp * Math.PI) * 0.95).toFixed(3);
      r._rip1.style.transform = 'scale(' + lerp(0.08, 1.0, E.outQuart(rp)).toFixed(3) + ')';

      // 打字与回复
      tickChatSequence(r, r._cfg, t, 5.90, 7.10, 7.45);

      // 左右两侧 MG 导览气泡（在全景段弹出，推近时优雅让位避免遮挡）
      var blIn = seg(t, 0.95, 1.60, E.outBack);
      var blHide = seg(t, 2.40, 2.95, E.inCubic) * (1 - seg(t, 8.15, 8.75, E.outCubic));
      r._bl.style.opacity = (seg(t, 0.90, 1.25, E.outCubic) * (1 - blHide)).toFixed(3);
      r._bl.style.transform = 'translateX(' + lerp(-36, 0, clamp(blIn, 0, 1.06)).toFixed(1) + 'px) scale(' + lerp(0.84, 1.0, clamp(blIn, 0, 1.06)).toFixed(3) + ')';

      var brIn = seg(t, 8.15, 8.85, E.outBack);
      r._br.style.opacity = seg(t, 8.12, 8.48, E.outCubic).toFixed(3);
      r._br.style.transform = 'translateX(' + lerp(36, 0, clamp(brIn, 0, 1.06)).toFixed(1) + 'px) scale(' + lerp(0.84, 1.0, clamp(brIn, 0, 1.06)).toFixed(3) + ')';
    },
  };

  /* =========================================================================
     10 · MG 阶梯波浪 · 四色色块节奏（8.0s · MG 展示模板）
     ========================================================================= */
  var oa10 = {
    id: 'oa-mg-grid-pop',
    index: '10',
    group: 'oa-mg',
    name: 'MG 阶梯波浪 · 极简步骤卡',
    en: 'Staggered 4-Bar Editorial MG',
    tag: 'MG 阶梯波浪',
    dur: 10.0,
    rest: 9.25,
    summary: '清爽去噪扁平 MG：杂志暖色调四柱阶梯波浪 1.1s 柔和开合转场，底部配备极简白底步骤胶囊与细线导轨，完整无裁切输入回复关键词后轻盈刻度绽放定格！',
    refs: ['杂志四柱柔和波浪', '极简白底步骤胶囊', '防裁切关键词输入', '轻盈刻度定格'],
    beats: [
      { t: 0.0, label: '四色阶梯波浪揭幕主页' },
      { t: 2.4, label: '聚焦私信按键弹性点击' },
      { t: 4.8, label: '1.1s 四柱波浪丝滑切图2' },
      { t: 6.1, label: '完整输入关键词并回复' },
      { t: 8.6, label: '拉出全图与步骤定格' },
    ],
    html: function (oa, pal) {
      var cfg = normCfg(oa);
      var f1 = fitBox(cfg.img1W, cfg.img1H, 336, 444);
      var f2 = fitBox(cfg.img2W, cfg.img2H, 434, 444);
      var l1 = Math.round((W - f1.w) / 2), t1 = 44;
      var l2 = Math.round((W - f2.w) / 2), t2 = 44;
      var dmCx = ((cfg.dmBox.x + cfg.dmBox.w * 0.5) * 100).toFixed(2);
      var dmCy = ((cfg.dmBox.y + cfg.dmBox.h * 0.5) * 100).toFixed(2);

      // 更克制耐看的杂志暖色调四柱波浪
      var barCols = ['#1e293b', '#f4f1ea', '#10b981', '#f97316'];
      var barsHtml = barCols.map(function (c, i) {
        return '<div class="oa10-bar" data-bi="' + i + '" style="position:absolute;left:' + (i * 240) + 'px;top:0;width:242px;height:600px;background:' + c + ';z-index:' + (42 + i) + ';pointer-events:none;transform:translateY(0px)"></div>';
      }).join('');

      var sparksHtml = '';
      for (var s = 0; s < 8; s++) {
        var ang = s * 45;
        sparksHtml += '<i class="oa10-spk" style="position:absolute;left:50%;top:50%;width:4px;height:16px;margin:-8px 0 0 -2px;border-radius:99px;background:' + (s % 2 === 0 ? '#f4f1ea' : '#10b981') + ';transform:rotate(' + ang + 'deg) translateY(-250px);opacity:0"></i>';
      }

      var dk10 = !!pal.dark;
      var xCol = dk10 ? 'rgba(244,241,234,.42)' : 'rgba(24,24,27,.26)';
      var lineTrack = dk10 ? 'rgba(255,255,255,.18)' : 'rgba(24,24,27,.14)';
      var lineFill = dk10 ? '#f4f1ea' : (pal.ink || '#18181b');
      return '<div class="oa-bg"><div class="oa-grid" style="opacity:.38"></div></div>'
        + '<div class="oa-scene">'
        /* 四角极简细十字装饰 */
        + '  <div class="oa10-x1" style="position:absolute;left:76px;top:70px;font-size:22px;font-weight:700;color:' + xCol + ';pointer-events:none">+</div>'
        + '  <div class="oa10-x2" style="position:absolute;right:76px;top:70px;font-size:22px;font-weight:700;color:' + xCol + ';pointer-events:none">+</div>'
        + '  <div class="oa10-x3" style="position:absolute;left:76px;bottom:100px;font-size:22px;font-weight:700;color:' + xCol + ';pointer-events:none">+</div>'
        + '  <div class="oa10-x4" style="position:absolute;right:76px;bottom:100px;font-size:22px;font-weight:700;color:' + xCol + ';pointer-events:none">+</div>'
        /* 尾段放射刻度层 */
        + '  <div style="position:absolute;inset:0;pointer-events:none;z-index:26">' + sparksHtml + '</div>'
        /* 图 1 */
        + '  <div class="oa-cam oa10-cam1">'
        + '    <div class="oa-card oa10-c1" style="left:' + l1 + 'px;top:' + t1 + 'px;width:' + f1.w + 'px;height:' + f1.h + 'px">'
        + '      <div class="oa-face" style="box-shadow:0 22px 54px rgba(0,0,0,.32),0 0 0 1px rgba(255,255,255,.18)">'
        + '        <img src="' + cfg.img1 + '" alt="">'
        + '        <div class="oa-dm-hot" style="' + boxStyle(cfg.dmBox) + '"></div>' + img1OverlaysHtml(cfg) + ''
        + '        <div class="oa-rip1" style="left:' + dmCx + '%;top:' + dmCy + '%"></div>'
        + '        ' + cursorSvg('oa10-cur')
        + '      </div>'
        + '    </div>'
        + '  </div>'
        /* 图 2 */
        + '  <div class="oa-cam oa10-cam2" style="display:none">'
        + '    <div class="oa-card oa10-c2" style="left:' + l2 + 'px;top:' + t2 + 'px;width:' + f2.w + 'px;height:' + f2.h + 'px">'
        + '      <div class="oa-face" style="box-shadow:0 22px 54px rgba(0,0,0,.32),0 0 0 1px rgba(255,255,255,.18)">'
        + '        <img src="' + cfg.img2 + '" alt="">'
        + chatOverlaysHtml(cfg, f2.w)
        + '      </div>'
        + '    </div>'
        + '  </div>'
        /* 底部去 AI 味极简步骤指示器（自适应深浅主题，无发光边框、无彩虹渐变） */
        + '  <div style="position:absolute;left:0;right:0;bottom:28px;display:flex;align-items:center;justify-content:center;gap:12px;z-index:34;pointer-events:none">'
        + '    <div class="oa10-st" data-s="0" style="display:inline-flex;align-items:center;gap:7px;padding:6px 14px;border-radius:999px;font-size:12.5px;font-weight:700;transition:none"><i class="oa10-dot" style="width:17px;height:17px;border-radius:50%;display:grid;place-items:center;font-style:normal;font-size:10.5px;font-weight:800">1</i><span>' + esc(accStepText(cfg)) + '</span></div>'
        + '    <div style="width:28px;height:1.5px;background:' + lineTrack + ';border-radius:2px;overflow:hidden"><i class="oa10-l1" style="display:block;height:100%;width:0%;background:' + lineFill + '"></i></div>'
        + '    <div class="oa10-st" data-s="1" style="display:inline-flex;align-items:center;gap:7px;padding:6px 14px;border-radius:999px;font-size:12.5px;font-weight:700;transition:none"><i class="oa10-dot" style="width:17px;height:17px;border-radius:50%;display:grid;place-items:center;font-style:normal;font-size:10.5px;font-weight:800">2</i><span>点击私信</span></div>'
        + '    <div style="width:28px;height:1.5px;background:' + lineTrack + ';border-radius:2px;overflow:hidden"><i class="oa10-l2" style="display:block;height:100%;width:0%;background:' + lineFill + '"></i></div>'
        + '    <div class="oa10-st" data-s="2" style="display:inline-flex;align-items:center;gap:7px;padding:6px 14px;border-radius:999px;font-size:12.5px;font-weight:700;transition:none"><i class="oa10-dot" style="width:17px;height:17px;border-radius:50%;display:grid;place-items:center;font-style:normal;font-size:10.5px;font-weight:800">3</i><span>发「' + esc(cfg.keyword) + '」</span></div>'
        + '  </div>'
        /* 四柱阶梯波浪色块幕布 */
        + barsHtml
        + '</div>';
    },
    setup: function (r, ctx) {
      var cfg = normCfg(ctx.oa);
      r._cfg = cfg;
      r._cam1 = r.querySelector('.oa10-cam1');
      r._cam2 = r.querySelector('.oa10-cam2');
      r._c1 = r.querySelector('.oa10-c1');
      r._c2 = r.querySelector('.oa10-c2');
      r._dmHot = r.querySelector('.oa-dm-hot');
      r._rip1 = r.querySelector('.oa-rip1');
      r._cur = r.querySelector('.oa10-cur');
      r._bars = r.querySelectorAll('.oa10-bar');
      r._xs = [r.querySelector('.oa10-x1'), r.querySelector('.oa10-x2'), r.querySelector('.oa10-x3'), r.querySelector('.oa10-x4')];
      r._spks = r.querySelectorAll('.oa10-spk');
      r._sts = r.querySelectorAll('.oa10-st');
      r._dots = r.querySelectorAll('.oa10-dot');
      r._l1 = r.querySelector('.oa10-l1');
      r._l2 = r.querySelector('.oa10-l2');
      cacheChat(r);

      r._cur.style.left = ((cfg.dmBox.x + cfg.dmBox.w * 0.5) * 100).toFixed(2) + '%';
      r._cur.style.top = ((cfg.dmBox.y + cfg.dmBox.h * 0.5) * 100).toFixed(2) + '%';
      r._dmX = parseFloat(r._c1.style.left) + parseFloat(r._c1.style.width) * (cfg.dmBox.x + cfg.dmBox.w * 0.5);
      r._dmY = parseFloat(r._c1.style.top) + parseFloat(r._c1.style.height) * (cfg.dmBox.y + cfg.dmBox.h * 0.5);
      var ipt = inputFocusPt(cfg);
      r._inX = parseFloat(r._c2.style.left) + parseFloat(r._c2.style.width) * ipt.nx;
      r._inY = parseFloat(r._c2.style.top) + parseFloat(r._c2.style.height) * ipt.ny;
    },
    tick: function (r, t, ctx) {
      for (var xi = 0; xi < 4; xi++) {
        r._xs[xi].style.transform = 'rotate(' + ((xi % 2 === 0 ? 1 : -1) * t * 38).toFixed(1) + 'deg)';
      }

      // 极简实体白底胶囊步骤条（当前步纯白高亮，已完成显示清爽小勾，未开始低饱和灰）
      var curStep = t < 2.35 ? 0 : (t < 5.20 ? 1 : 2);
      var allDone = t >= 7.80;
      r._l1.style.width = (seg(t, 2.0, 2.65, E.outCubic) * 100).toFixed(0) + '%';
      r._l2.style.width = (seg(t, 4.80, 5.55, E.outCubic) * 100).toFixed(0) + '%';
      var isDkStep = !!(ctx && ctx.palette && ctx.palette.dark);
      for (var si = 0; si < 3; si++) {
        var st = r._sts[si], dt = r._dots[si];
        var isDone = allDone ? (si < 2) : (si < curStep);
        var isCur = allDone ? (si === 2) : (si === curStep);
        if (isCur) {
          st.style.background = isDkStep ? '#f8f7f3' : '#18181b';
          st.style.color = isDkStep ? '#111827' : '#ffffff';
          st.style.boxShadow = isDkStep ? '0 8px 20px rgba(0,0,0,.32)' : '0 10px 22px rgba(24,24,27,.18)';
          st.style.transform = 'scale(1.04)';
          dt.style.background = allDone ? '#10b981' : (isDkStep ? '#111827' : '#ffffff');
          dt.style.color = allDone ? '#ffffff' : (isDkStep ? '#ffffff' : '#18181b');
          dt.textContent = allDone ? '✓' : String(si + 1);
        } else if (isDone) {
          st.style.background = isDkStep ? 'rgba(255,255,255,.08)' : 'rgba(255,255,255,.72)';
          st.style.color = isDkStep ? 'rgba(241,245,249,.82)' : '#18181b';
          st.style.boxShadow = 'none';
          st.style.transform = 'scale(1)';
          dt.style.background = '#10b981';
          dt.style.color = '#ffffff';
          dt.textContent = '✓';
        } else {
          st.style.background = isDkStep ? 'transparent' : 'rgba(255,255,255,.42)';
          st.style.color = isDkStep ? 'rgba(226,232,240,.38)' : 'rgba(24,24,27,.46)';
          st.style.boxShadow = 'none';
          st.style.transform = 'scale(1)';
          dt.style.background = isDkStep ? 'rgba(255,255,255,.12)' : 'rgba(24,24,27,.10)';
          dt.style.color = isDkStep ? 'rgba(226,232,240,.55)' : 'rgba(24,24,27,.55)';
          dt.textContent = String(si + 1);
        }
      }

      // 四柱色块波浪：0.0–1.05s 揭幕向上退场；4.70–5.80s 柔和波浪落下再向上切入图 2
      for (var i = 0; i < 4; i++) {
        var barY = -640;
        if (t < 1.25) {
          var introP = seg(t, 0.05 + i * 0.09, 0.72 + i * 0.09, E.inOutQuart);
          barY = lerp(0, -640, introP);
        } else if (t >= 4.68 && t <= 5.95) {
          var dropP = seg(t, 4.70 + i * 0.06, 5.18 + i * 0.06, E.inOutQuart);
          var liftP = seg(t, 5.26 + i * 0.06, 5.74 + i * 0.06, E.inOutQuart);
          barY = t < 5.22 + i * 0.06 ? lerp(640, 0, dropP) : lerp(0, -640, liftP);
        }
        r._bars[i].style.transform = 'translateY(' + barY.toFixed(1) + 'px)';
      }

      var show1 = t < 5.26;
      r._cam1.style.display = show1 ? 'block' : 'none';
      if (show1) {
        var pop1 = seg(t, 0.30, 1.08, E.outBack);
        r._c1.style.transform = 'scale(' + lerp(0.84, 1.0, clamp(pop1, 0, 1.05)).toFixed(4) + ')';
        var dolly = seg(t, 2.35, 3.65, E.inOutQuart);
        var z1 = lerp(1.0, 2.45, dolly);
        setMgCam(r._cam1, (W * 0.5 - r._dmX) * (z1 - 1) * dolly, (H * 0.5 - r._dmY) * (z1 - 1) * dolly, z1);

        var dip = Math.sin(inv(t, 4.22, 4.58) * Math.PI);
        r._dmHot.style.opacity = seg(t, 2.95, 3.55, E.outCubic).toFixed(3);
        r._dmHot.style.transform = 'scale(' + (1 - dip * 0.09).toFixed(4) + ')';
        var cm = seg(t, 3.48, 4.18, E.outQuart);
        r._cur.style.opacity = seg(t, 3.38, 3.72, E.outCubic).toFixed(3);
        r._cur.style.transform = 'translate3d(' + lerp(72, 0, cm).toFixed(1) + 'px,' + lerp(56, 0, cm).toFixed(1) + 'px,0) scale(' + (1 - dip * 0.24).toFixed(3) + ')';
        var rp = inv(t, 4.30, 4.96);
        r._rip1.style.opacity = (Math.sin(rp * Math.PI) * 0.95).toFixed(3);
        r._rip1.style.transform = 'scale(' + lerp(0.08, 1.08, E.outQuart(rp)).toFixed(3) + ')';
      }

      var show2 = t >= 5.22;
      r._cam2.style.display = show2 ? 'block' : 'none';
      if (show2) {
        var pull = seg(t, 7.55, 8.75, E.inOutQuart);
        var z2 = lerp(1.66, 1.0, pull);
        setMgCam(r._cam2, (W * 0.5 - r._inX) * (z2 - 1) * (1 - pull), (H * 0.52 - r._inY) * (z2 - 1) * (1 - pull), z2);
        tickChatSequence(r, r._cfg, t, 5.90, 7.10, 7.45);

        // 尾段 MG 礼花放射刻度（8.45s – 9.55s）
        var sp = inv(t, 8.45, 9.55);
        var spOp = Math.sin(sp * Math.PI);
        for (var s = 0; s < r._spks.length; s++) {
          var ang = s * 45;
          var dist = lerp(215, 290, E.outQuart(sp));
          r._spks[s].style.opacity = (spOp * 0.92).toFixed(3);
          r._spks[s].style.transform = 'rotate(' + ang + 'deg) translateY(' + (-dist).toFixed(1) + 'px) scaleY(' + lerp(1.3, 0.45, sp).toFixed(2) + ')';
        }
      } else {
        for (var s2 = 0; s2 < r._spks.length; s2++) r._spks[s2].style.opacity = '0';
      }
    },
  };

  /* =========================================================================
     11 · 拍立得相纸 · 撕拉翻拍导览 (oa-creative-polaroid) [创意风格 · 8.0s]
     ========================================================================= */
  var oa11 = {
    id: 'oa-creative-polaroid',
    index: '09',
    group: 'oa-creative',
    name: '拍立得相纸 · 撕拉翻拍导览',
    en: 'Polaroid Print Desk Guide',
    tag: '拍立得相纸',
    dur: 10.0,
    rest: 9.25,
    summary: '实体拍立得相纸美学：图 1 贴着半透明和纸胶带从容落桌并推镜点击「私信」，随后 1.0s 优雅滑至左侧，相纸 2 平稳滑入完整输入关键词，尾段盖下「✓ 秒回」实体印章。',
    refs: ['拍立得白边相纸', '和纸胶带贴纸', '1.0s 柔和翻拍切换', '实体印章定格'],
    beats: [
      { t: 0.0, label: '相纸 1 贴纸落桌' },
      { t: 2.4, label: '推镜点击「私信」' },
      { t: 4.8, label: '1.0s 柔和翻拍切图2' },
      { t: 6.1, label: '完整输入回复关键词' },
      { t: 8.6, label: '盖章定格与自动回复' },
    ],
    html: function (oa, pal) {
      var cfg = normCfg(oa);
      var f1 = fitBox(cfg.img1W, cfg.img1H, 300, 396);
      var f2 = fitBox(cfg.img2W, cfg.img2H, 390, 404);
      var p1W = f1.w + 26, p1H = f1.h + 62;
      var p2W = f2.w + 26, p2H = f2.h + 62;
      var l1 = Math.round((W - p1W) / 2), t1 = Math.round((H - p1H) / 2);
      var l2 = Math.round((W - p2W) / 2), t2 = Math.round((H - p2H) / 2);
      var dmCx = ((cfg.dmBox.x + cfg.dmBox.w * 0.5) * 100).toFixed(2);
      var dmCy = ((cfg.dmBox.y + cfg.dmBox.h * 0.5) * 100).toFixed(2);
      var cap1 = cfg.accountName ? ('01 · ' + cfg.accountName) : '01 · 关注公众号主页';
      var cap2 = '02 · 回复「' + (cfg.keyword || '关键词') + '」';

      return '<div class="oa-bg"><div class="oa-grid" style="opacity:.42"></div></div>'
        + '<div class="oa-scene">'
        + '  <div class="oa-cam oa11-cam">'
        + '    <div class="oa11-p1" style="position:absolute;left:' + l1 + 'px;top:' + t1 + 'px;width:' + p1W + 'px;height:' + p1H + 'px;padding:13px 13px 49px;background:#fffdf9;border-radius:6px;box-shadow:0 24px 56px rgba(45,32,16,.22),0 2px 6px rgba(0,0,0,.08);z-index:12;transform-origin:50% 50%">'
        + '      <div style="position:absolute;left:50%;top:-12px;width:78px;height:22px;margin-left:-39px;background:rgba(245,158,11,.36);border:1px solid rgba(217,119,6,.22);transform:rotate(-2.5deg);pointer-events:none;z-index:20"></div>'
        + '      <div style="position:relative;width:' + f1.w + 'px;height:' + f1.h + 'px;border-radius:3px;overflow:hidden;background:#1e1e1f">'
        + '        <img src="' + cfg.img1 + '" alt="" style="display:block;width:100%;height:100%;object-fit:fill">'
        + '        <div class="oa-dm-hot" style="' + boxStyle(cfg.dmBox) + '"></div>' + img1OverlaysHtml(cfg)
        + '        <div class="oa-rip1" style="left:' + dmCx + '%;top:' + dmCy + '%"></div>'
        + '        ' + cursorSvg('oa11-cur')
        + '      </div>'
        + '      <div style="position:absolute;left:15px;right:15px;bottom:14px;display:flex;justify-content:space-between;align-items:center;font-size:12px;font-weight:750;color:#3f342b"><span>' + esc(cap1) + '</span><span class="oa-mono" style="font-size:10px;opacity:.55">STEP 01</span></div>'
        + '    </div>'
        + '    <div class="oa11-p2" style="position:absolute;left:' + l2 + 'px;top:' + t2 + 'px;width:' + p2W + 'px;height:' + p2H + 'px;padding:13px 13px 49px;background:#fffdf9;border-radius:6px;box-shadow:0 28px 66px rgba(45,32,16,.26),0 2px 8px rgba(0,0,0,.10);z-index:16;opacity:0;transform-origin:50% 50%">'
        + '      <div style="position:absolute;left:50%;top:-12px;width:84px;height:22px;margin-left:-42px;background:rgba(16,185,129,.32);border:1px solid rgba(16,185,129,.22);transform:rotate(2deg);pointer-events:none;z-index:20"></div>'
        + '      <div style="position:relative;width:' + f2.w + 'px;height:' + f2.h + 'px;border-radius:3px;overflow:hidden;background:#1e1e1f">'
        + '        <img src="' + cfg.img2 + '" alt="" style="display:block;width:100%;height:100%;object-fit:fill">'
        + chatOverlaysHtml(cfg, f2.w)
        + '      </div>'
        + '      <div style="position:absolute;left:15px;right:15px;bottom:14px;display:flex;justify-content:space-between;align-items:center;font-size:12px;font-weight:750;color:#27201b"><span>' + esc(cap2) + '</span><span class="oa-mono" style="font-size:10px;color:#059669">' + esc(cfg.replyNote) + '</span></div>'
        + '      <div class="oa11-stamp" style="position:absolute;right:16px;top:18px;padding:6px 12px;border-radius:8px;border:2.5px solid #e11d48;color:#e11d48;background:rgba(255,255,255,.92);font-size:12.5px;font-weight:900;letter-spacing:.08em;transform:rotate(-10deg) scale(1.8);opacity:0;pointer-events:none;z-index:30">✓ 秒回已发送</div>'
        + '    </div>'
        + '  </div>'
        + '</div>';
    },
    setup: function (r, ctx) {
      var cfg = normCfg(ctx.oa);
      r._cfg = cfg;
      r._cam = r.querySelector('.oa11-cam');
      r._p1 = r.querySelector('.oa11-p1');
      r._p2 = r.querySelector('.oa11-p2');
      r._stamp = r.querySelector('.oa11-stamp');
      r._dmHot = r.querySelector('.oa-dm-hot');
      r._rip1 = r.querySelector('.oa-rip1');
      r._cur = r.querySelector('.oa11-cur');
      cacheChat(r);

      r._cur.style.left = ((cfg.dmBox.x + cfg.dmBox.w * 0.5) * 100).toFixed(2) + '%';
      r._cur.style.top = ((cfg.dmBox.y + cfg.dmBox.h * 0.5) * 100).toFixed(2) + '%';
      var p1Left = parseFloat(r._p1.style.left) + 13;
      var p1Top = parseFloat(r._p1.style.top) + 13;
      var img1W = parseFloat(r._p1.style.width) - 26;
      var img1H = parseFloat(r._p1.style.height) - 62;
      r._dmX = p1Left + img1W * (cfg.dmBox.x + cfg.dmBox.w * 0.5);
      r._dmY = p1Top + img1H * (cfg.dmBox.y + cfg.dmBox.h * 0.5);
      var ipt = inputFocusPt(cfg);
      var p2Left = parseFloat(r._p2.style.left) + 13;
      var p2Top = parseFloat(r._p2.style.top) + 13;
      var img2W = parseFloat(r._p2.style.width) - 26;
      var img2H = parseFloat(r._p2.style.height) - 62;
      r._inX = p2Left + img2W * ipt.nx;
      r._inY = p2Top + img2H * ipt.ny;
    },
    tick: function (r, t) {
      var drop1 = seg(t, 0.0, 1.05, E.outBack);
      var swap = seg(t, 4.72, 5.72, E.inOutQuart);
      var pull = seg(t, 7.55, 8.75, E.inOutQuart);

      var p1X = lerp(0, -255, swap);
      var p1Y = lerp(-120, 0, clamp(drop1, 0, 1.05)) + lerp(0, 18, swap);
      var p1Rot = lerp(-10, -3.2, clamp(drop1, 0, 1)) + lerp(0, -7.5, swap);
      var p1Sc = lerp(1.12, 1.0, clamp(drop1, 0, 1)) * lerp(1.0, 0.80, swap);
      r._p1.style.opacity = (seg(t, 0.0, 0.42, E.outCubic) * lerp(1, 0.72, swap)).toFixed(3);
      r._p1.style.transform = 'translate3d(' + p1X.toFixed(1) + 'px,' + p1Y.toFixed(1) + 'px,0) rotate(' + p1Rot.toFixed(2) + 'deg) scale(' + p1Sc.toFixed(4) + ')';

      var p2In = seg(t, 4.82, 5.82, E.outQuart);
      var p2X = lerp(340, 0, clamp(p2In, 0, 1.04)) + lerp(0, 82, pull);
      var p2Y = lerp(42, 0, clamp(p2In, 0, 1.04));
      var p2Rot = lerp(9, 1.8, clamp(p2In, 0, 1)) * (1 - pull * 0.45);
      r._p2.style.opacity = seg(t, 4.80, 5.20, E.outCubic).toFixed(3);
      r._p2.style.transform = 'translate3d(' + p2X.toFixed(1) + 'px,' + p2Y.toFixed(1) + 'px,0) rotate(' + p2Rot.toFixed(2) + 'deg)';

      if (t < 4.95) {
        var dolly1 = seg(t, 2.30, 3.55, E.inOutQuart) * (1 - seg(t, 4.50, 4.95, E.inOutCubic));
        var z1 = lerp(1.0, 2.30, dolly1);
        setMgCam(r._cam, (W * 0.5 - r._dmX) * (z1 - 1) * dolly1, (H * 0.5 - r._dmY) * (z1 - 1) * dolly1, z1);
      } else {
        var zIn2 = seg(t, 5.35, 5.95, E.inOutCubic) * (1 - pull);
        var z2 = lerp(1.0, 1.68, zIn2);
        setMgCam(r._cam, (W * 0.5 - r._inX) * (z2 - 1) * zIn2, (H * 0.52 - r._inY) * (z2 - 1) * zIn2, z2);
      }

      var dip = Math.sin(inv(t, 4.18, 4.54) * Math.PI);
      r._dmHot.style.opacity = (seg(t, 2.90, 3.45, E.outCubic) * (1 - swap)).toFixed(3);
      r._dmHot.style.transform = 'scale(' + (1 - dip * 0.08).toFixed(4) + ')';
      var cm = seg(t, 3.42, 4.12, E.outQuart);
      r._cur.style.opacity = (seg(t, 3.32, 3.68, E.outCubic) * (1 - swap)).toFixed(3);
      r._cur.style.transform = 'translate3d(' + lerp(66, 0, cm).toFixed(1) + 'px,' + lerp(48, 0, cm).toFixed(1) + 'px,0) scale(' + (1 - dip * 0.24).toFixed(3) + ')';
      var rp = inv(t, 4.26, 4.86);
      r._rip1.style.opacity = (Math.sin(rp * Math.PI) * 0.92).toFixed(3);
      r._rip1.style.transform = 'scale(' + lerp(0.08, 1.08, E.outQuart(rp)).toFixed(3) + ')';

      tickChatSequence(r, r._cfg, t, 5.90, 7.10, 7.45);

      var stP = seg(t, 8.45, 8.95, E.outBack);
      r._stamp.style.opacity = seg(t, 8.42, 8.70, E.outCubic).toFixed(3);
      r._stamp.style.transform = 'rotate(-10deg) scale(' + lerp(1.9, 1.0, clamp(stP, 0, 1.05)).toFixed(3) + ')';
    },
  };

  /* =========================================================================
     12 · 灵动抽屉 · 上下联动滑窗 (oa-creative-spotlight-drawer) [创意风格 · 8.0s]
     ========================================================================= */
  var oa12 = {
    id: 'oa-creative-spotlight-drawer',
    index: '10',
    group: 'oa-creative',
    name: '灵动抽屉 · 上下联动滑窗',
    en: 'Apple Sheet Drawer Flow',
    tag: '灵动抽屉',
    dur: 10.0,
    rest: 9.25,
    summary: 'Apple 极简交互风：顶部灵动胶囊展开图 1 主页，点击「私信」后底部 iOS 抽屉 0.95s 丝滑上拉切入图 2 完整无裁切键入关键词并自动回复，右侧竖排圆点实时指示进度。',
    refs: ['Apple 灵动胶囊', '0.95s 抽屉上拉转场', '防裁切完整输入', '丝滑弹性缓动'],
    beats: [
      { t: 0.0, label: '顶栏胶囊向下展开' },
      { t: 2.4, label: '聚焦「私信」点击' },
      { t: 4.8, label: '底部抽屉柔滑上拉切图2' },
      { t: 6.1, label: '完整无裁切输入关键词' },
      { t: 8.6, label: '自动回复全景定格' },
    ],
    html: function (oa, pal) {
      var cfg = normCfg(oa);
      var f1 = fitBox(cfg.img1W, cfg.img1H, 344, 444);
      var f2 = fitBox(cfg.img2W, cfg.img2H, 422, 442);
      var vw = Math.max(f1.w, f2.w) + 44, vh = 486;
      var vl = Math.round((W - vw) / 2), vt = 66;
      var l1 = Math.round((vw - f1.w) / 2), t1 = Math.round((vh - f1.h) / 2);
      var l2 = Math.round((vw - f2.w) / 2), t2 = Math.round((vh - f2.h) / 2);
      var dmCx = ((cfg.dmBox.x + cfg.dmBox.w * 0.5) * 100).toFixed(2);
      var dmCy = ((cfg.dmBox.y + cfg.dmBox.h * 0.5) * 100).toFixed(2);
      var dk = !!pal.dark;
      var shellBg = dk ? 'rgba(28,27,27,.86)' : 'rgba(255,255,255,.88)';
      var shellBd = dk ? 'rgba(255,255,255,.14)' : 'rgba(15,23,42,.10)';

      return '<div class="oa-bg"><div class="oa-grid" style="opacity:.45"></div></div>'
        + '<div class="oa-scene">'
        + '  <div class="oa12-pill" style="position:absolute;left:50%;top:18px;transform:translateX(-50%);height:34px;padding:0 16px;border-radius:999px;background:' + (dk ? '#27272a' : '#18181b') + ';color:#fff;display:inline-flex;align-items:center;gap:9px;font-size:12px;font-weight:700;box-shadow:0 10px 26px rgba(0,0,0,.22);z-index:32;white-space:nowrap">'
        + '    <i style="width:7px;height:7px;border-radius:50%;background:#10b981;display:block"></i>'
        + '    <span class="oa12-ptxt">' + esc(accTagText(cfg)) + '</span>'
        + '    <span style="opacity:.45">·</span>'
        + '    <span style="color:#6ee7b7">' + esc(cfg.keyword || '自动回复') + '</span>'
        + '  </div>'
        + '  <div class="oa12-frame" style="position:absolute;left:' + vl + 'px;top:' + vt + 'px;width:' + vw + 'px;height:' + vh + 'px;border-radius:24px;overflow:hidden;background:' + shellBg + ';border:1.5px solid ' + shellBd + ';box-shadow:' + (pal.cardShadow || '0 28px 70px rgba(15,23,42,.16)') + ';z-index:12">'
        + '    <div class="oa-cam oa12-cam1" style="width:' + vw + 'px;height:' + vh + 'px">'
        + '      <div class="oa-card oa12-c1" style="left:' + l1 + 'px;top:' + t1 + 'px;width:' + f1.w + 'px;height:' + f1.h + 'px">'
        + '        <div class="oa-face"><img src="' + cfg.img1 + '" alt=""><div class="oa-dm-hot" style="' + boxStyle(cfg.dmBox) + '"></div>' + img1OverlaysHtml(cfg) + '<div class="oa-rip1" style="left:' + dmCx + '%;top:' + dmCy + '%"></div>' + cursorSvg('oa12-cur') + '</div>'
        + '      </div>'
        + '    </div>'
        + '    <div class="oa12-sheet" style="position:absolute;inset:0;border-radius:24px;overflow:hidden;background:' + shellBg + ';transform:translateY(104%);z-index:20;box-shadow:0 -18px 46px rgba(0,0,0,.22)">'
        + '      <div style="position:absolute;left:50%;top:8px;width:44px;height:4px;margin-left:-22px;border-radius:99px;background:rgba(148,163,184,.48);z-index:26"></div>'
        + '      <div class="oa-cam oa12-cam2" style="width:' + vw + 'px;height:' + vh + 'px">'
        + '        <div class="oa-card oa12-c2" style="left:' + l2 + 'px;top:' + t2 + 'px;width:' + f2.w + 'px;height:' + f2.h + 'px">'
        + '          <div class="oa-face"><img src="' + cfg.img2 + '" alt="">' + chatOverlaysHtml(cfg, f2.w) + '</div>'
        + '        </div>'
        + '      </div>'
        + '    </div>'
        + '  </div>'
        + '  <div style="position:absolute;right:38px;top:50%;transform:translateY(-50%);display:flex;flex-direction:column;gap:10px;z-index:28">'
        + '    <i class="oa12-dot" style="width:9px;height:26px;border-radius:99px;background:' + pal.accent + ';display:block"></i>'
        + '    <i class="oa12-dot" style="width:9px;height:9px;border-radius:99px;background:rgba(148,163,184,.42);display:block"></i>'
        + '    <i class="oa12-dot" style="width:9px;height:9px;border-radius:99px;background:rgba(148,163,184,.42);display:block"></i>'
        + '  </div>'
        + '</div>';
    },
    setup: function (r, ctx) {
      var cfg = normCfg(ctx.oa);
      r._cfg = cfg;
      r._frame = r.querySelector('.oa12-frame');
      r._cam1 = r.querySelector('.oa12-cam1');
      r._cam2 = r.querySelector('.oa12-cam2');
      r._c1 = r.querySelector('.oa12-c1');
      r._c2 = r.querySelector('.oa12-c2');
      r._sheet = r.querySelector('.oa12-sheet');
      r._dots = r.querySelectorAll('.oa12-dot');
      r._dmHot = r.querySelector('.oa-dm-hot');
      r._rip1 = r.querySelector('.oa-rip1');
      r._cur = r.querySelector('.oa12-cur');
      cacheChat(r);

      r._vw = parseFloat(r._frame.style.width);
      r._vh = parseFloat(r._frame.style.height);
      r._cur.style.left = ((cfg.dmBox.x + cfg.dmBox.w * 0.5) * 100).toFixed(2) + '%';
      r._cur.style.top = ((cfg.dmBox.y + cfg.dmBox.h * 0.5) * 100).toFixed(2) + '%';
      r._dmX = parseFloat(r._c1.style.left) + parseFloat(r._c1.style.width) * (cfg.dmBox.x + cfg.dmBox.w * 0.5);
      r._dmY = parseFloat(r._c1.style.top) + parseFloat(r._c1.style.height) * (cfg.dmBox.y + cfg.dmBox.h * 0.5);
      var ipt = inputFocusPt(cfg);
      r._inX = parseFloat(r._c2.style.left) + parseFloat(r._c2.style.width) * ipt.nx;
      r._inY = parseFloat(r._c2.style.top) + parseFloat(r._c2.style.height) * ipt.ny;
    },
    tick: function (r, t, ctx) {
      var acc = (ctx && ctx.palette && ctx.palette.accent) || '#2563EB';
      var openP = seg(t, 0.05, 1.00, E.outQuint);
      r._frame.style.opacity = seg(t, 0.02, 0.42, E.outCubic).toFixed(3);
      r._frame.style.transform = 'translateY(' + lerp(-24, 0, openP).toFixed(1) + 'px) scale(' + lerp(0.92, 1.0, openP).toFixed(4) + ')';

      var dolly1 = seg(t, 2.30, 3.60, E.inOutQuart);
      var z1 = lerp(1.0, 2.20, dolly1);
      setMgCam(r._cam1, (r._vw * 0.5 - r._dmX) * (z1 - 1) * dolly1, (r._vh * 0.5 - r._dmY) * (z1 - 1) * dolly1, z1);

      var dip = Math.sin(inv(t, 4.20, 4.56) * Math.PI);
      r._dmHot.style.opacity = seg(t, 2.90, 3.45, E.outCubic).toFixed(3);
      r._dmHot.style.transform = 'scale(' + (1 - dip * 0.09).toFixed(4) + ')';
      var cm = seg(t, 3.45, 4.14, E.outQuart);
      r._cur.style.opacity = seg(t, 3.35, 3.70, E.outCubic).toFixed(3);
      r._cur.style.transform = 'translate3d(' + lerp(68, 0, cm).toFixed(1) + 'px,' + lerp(50, 0, cm).toFixed(1) + 'px,0) scale(' + (1 - dip * 0.24).toFixed(3) + ')';
      var rp = inv(t, 4.28, 4.92);
      r._rip1.style.opacity = (Math.sin(rp * Math.PI) * 0.94).toFixed(3);
      r._rip1.style.transform = 'scale(' + lerp(0.08, 1.08, E.outQuart(rp)).toFixed(3) + ')';

      var shP = seg(t, 4.75, 5.70, E.inOutQuart);
      r._sheet.style.transform = 'translateY(' + lerp(104, 0, shP).toFixed(2) + '%)';

      var pull = seg(t, 7.55, 8.65, E.inOutQuart);
      var zIn2 = seg(t, 5.45, 5.95, E.inOutCubic) * (1 - pull);
      var z2 = lerp(1.0, 1.05, zIn2);
      setMgCam(r._cam2, (r._vw * 0.5 - r._inX) * (z2 - 1) * zIn2, (r._vh * 0.58 - r._inY) * (z2 - 1) * zIn2, z2);
      tickChatSequence(r, r._cfg, t, 5.90, 7.10, 7.45);

      var step = t < 2.3 ? 0 : (t < 5.2 ? 1 : 2);
      for (var i = 0; i < 3; i++) {
        r._dots[i].style.height = (i === step ? 28 : 9) + 'px';
        r._dots[i].style.background = i <= step ? acc : 'rgba(148,163,184,.36)';
      }
    },
  };

  /* =========================================================================
     13 · 阶梯叠窗 · 3D 卡片穿行 (oa-creative-browser-stack) [创意风格 · 8.0s]
     ========================================================================= */
  var oa13 = {
    id: 'oa-creative-browser-stack',
    index: '11',
    group: 'oa-creative',
    name: '阶梯叠窗 · 3D 卡片穿行',
    en: '3D Depth Deck Switch',
    tag: '3D 叠窗穿行',
    dur: 10.0,
    rest: 9.25,
    summary: '纵深阶梯双卡构图：图 1 居前清晰呈现、图 2 透视叠于后方，点击「私信」后前卡 1.05s 优雅退入后景、后卡平稳前移对焦完整键入关键词，收尾双卡对角定格。',
    refs: ['3D 纵深叠卡', '1.05s 优雅换位穿行', '防裁切关键词输入', '对角双卡收尾'],
    beats: [
      { t: 0.0, label: '双卡纵深阶梯入场' },
      { t: 2.4, label: '前卡推镜点击私信' },
      { t: 4.8, label: '前后卡 3D 从容换位' },
      { t: 6.1, label: '完整输入回复关键词' },
      { t: 8.6, label: '双卡对角优雅定格' },
    ],
    html: function (oa, pal) {
      var cfg = normCfg(oa);
      var f1 = fitBox(cfg.img1W, cfg.img1H, 340, 458);
      var f2 = fitBox(cfg.img2W, cfg.img2H, 428, 458);
      var l1 = Math.round((W - f1.w) / 2), t1 = Math.round((H - f1.h) / 2);
      var l2 = Math.round((W - f2.w) / 2), t2 = Math.round((H - f2.h) / 2);
      var dmCx = ((cfg.dmBox.x + cfg.dmBox.w * 0.5) * 100).toFixed(2);
      var dmCy = ((cfg.dmBox.y + cfg.dmBox.h * 0.5) * 100).toFixed(2);

      return '<div class="oa-bg"><div class="oa-grid" style="opacity:.44"></div></div>'
        + '<div class="oa-scene">'
        + '  <div class="oa-cam oa13-cam">'
        + '    <div class="oa-card oa13-c2" style="left:' + l2 + 'px;top:' + t2 + 'px;width:' + f2.w + 'px;height:' + f2.h + 'px;z-index:10">'
        + '      <div class="oa-face" style="border-radius:16px"><img src="' + cfg.img2 + '" alt="">' + chatOverlaysHtml(cfg, f2.w) + '</div>'
        + '    </div>'
        + '    <div class="oa-card oa13-c1" style="left:' + l1 + 'px;top:' + t1 + 'px;width:' + f1.w + 'px;height:' + f1.h + 'px;z-index:16">'
        + '      <div class="oa-face" style="border-radius:16px"><img src="' + cfg.img1 + '" alt=""><div class="oa-dm-hot" style="' + boxStyle(cfg.dmBox) + '"></div>' + img1OverlaysHtml(cfg) + '<div class="oa-rip1" style="left:' + dmCx + '%;top:' + dmCy + '%"></div>' + cursorSvg('oa13-cur') + '</div>'
        + '    </div>'
        + '  </div>'
        + '</div>';
    },
    setup: function (r, ctx) {
      var cfg = normCfg(ctx.oa);
      r._cfg = cfg;
      r._cam = r.querySelector('.oa13-cam');
      r._c1 = r.querySelector('.oa13-c1');
      r._c2 = r.querySelector('.oa13-c2');
      r._dmHot = r.querySelector('.oa-dm-hot');
      r._rip1 = r.querySelector('.oa-rip1');
      r._cur = r.querySelector('.oa13-cur');
      cacheChat(r);

      r._cur.style.left = ((cfg.dmBox.x + cfg.dmBox.w * 0.5) * 100).toFixed(2) + '%';
      r._cur.style.top = ((cfg.dmBox.y + cfg.dmBox.h * 0.5) * 100).toFixed(2) + '%';
      r._dmX = parseFloat(r._c1.style.left) + parseFloat(r._c1.style.width) * (cfg.dmBox.x + cfg.dmBox.w * 0.5);
      r._dmY = parseFloat(r._c1.style.top) + parseFloat(r._c1.style.height) * (cfg.dmBox.y + cfg.dmBox.h * 0.5);
      var ipt = inputFocusPt(cfg);
      r._inX = parseFloat(r._c2.style.left) + parseFloat(r._c2.style.width) * ipt.nx;
      r._inY = parseFloat(r._c2.style.top) + parseFloat(r._c2.style.height) * ipt.ny;
    },
    tick: function (r, t) {
      var intro = seg(t, 0.0, 1.10, E.outQuint);
      var swap = seg(t, 4.72, 5.78, E.inOutQuart);
      var pull = seg(t, 7.55, 8.75, E.inOutQuart);

      var arc = Math.sin(swap * Math.PI);
      r._c1.style.zIndex = swap < 0.5 ? '16' : '8';
      r._c2.style.zIndex = swap < 0.5 ? '10' : '16';

      var c1x = lerp(-40, 0, intro) + lerp(0, -210, swap) - arc * 95;
      var c1z = lerp(-60, 0, intro) + lerp(0, -140, swap);
      var c1ry = lerp(14, 0, intro) + lerp(0, 18, swap);
      r._c1.style.opacity = (seg(t, 0.0, 0.48, E.outCubic) * lerp(1, 0.58, swap)).toFixed(3);
      r._c1.style.transform = 'translate3d(' + c1x.toFixed(1) + 'px,0,' + c1z.toFixed(1) + 'px) rotateY(' + c1ry.toFixed(2) + 'deg) scale(' + lerp(1.0, 0.84, swap).toFixed(4) + ')';

      var c2x = lerp(220, 150, intro) * (1 - swap) + arc * 90 + lerp(0, 52, pull);
      var c2z = lerp(-150, -110, intro) * (1 - swap);
      var c2ry = lerp(-18, -14, intro) * (1 - swap) + lerp(0, -4, pull);
      r._c2.style.opacity = (seg(t, 0.30, 0.85, E.outCubic) * lerp(0.54, 1.0, swap)).toFixed(3);
      r._c2.style.transform = 'translate3d(' + c2x.toFixed(1) + 'px,0,' + c2z.toFixed(1) + 'px) rotateY(' + c2ry.toFixed(2) + 'deg) scale(' + lerp(0.84, 1.0, swap).toFixed(4) + ')';

      if (t < 4.92) {
        var d1 = seg(t, 2.30, 3.55, E.inOutQuart) * (1 - seg(t, 4.48, 4.92, E.inOutCubic));
        var z1 = lerp(1.0, 2.35, d1);
        setMgCam(r._cam, (W * 0.5 - r._dmX) * (z1 - 1) * d1, (H * 0.5 - r._dmY) * (z1 - 1) * d1, z1);
      } else {
        var zIn2 = seg(t, 5.42, 6.00, E.inOutCubic) * (1 - pull);
        var z2 = lerp(1.0, 1.66, zIn2);
        setMgCam(r._cam, (W * 0.5 - r._inX) * (z2 - 1) * zIn2, (H * 0.52 - r._inY) * (z2 - 1) * zIn2, z2);
      }

      var dip = Math.sin(inv(t, 4.18, 4.54) * Math.PI);
      r._dmHot.style.opacity = (seg(t, 2.90, 3.45, E.outCubic) * (1 - swap)).toFixed(3);
      r._dmHot.style.transform = 'scale(' + (1 - dip * 0.08).toFixed(4) + ')';
      var cm = seg(t, 3.42, 4.12, E.outQuart);
      r._cur.style.opacity = (seg(t, 3.32, 3.68, E.outCubic) * (1 - swap)).toFixed(3);
      r._cur.style.transform = 'translate3d(' + lerp(66, 0, cm).toFixed(1) + 'px,' + lerp(48, 0, cm).toFixed(1) + 'px,0) scale(' + (1 - dip * 0.24).toFixed(3) + ')';
      var rp = inv(t, 4.26, 4.86);
      r._rip1.style.opacity = (Math.sin(rp * Math.PI) * 0.92).toFixed(3);
      r._rip1.style.transform = 'scale(' + lerp(0.08, 1.08, E.outQuart(rp)).toFixed(3) + ')';

      tickChatSequence(r, r._cfg, t, 5.90, 7.10, 7.45);
    },
  };

  /* =========================================================================
     14 · 漫画分镜 · 波普格栅切镜 (oa-creative-comic-pop) [创意风格 · 8.0s]
     ========================================================================= */
  var oa14 = {
    id: 'oa-creative-comic-pop',
    index: '12',
    group: 'oa-creative',
    name: '漫画分镜 · 波普格栅切镜',
    en: 'Graphic Comic 2-Panel Pop',
    tag: '漫画分镜',
    dur: 10.0,
    rest: 9.25,
    summary: '波普漫画双格分镜排版：粗黑描边 + 实心撞色硬阴影，左格弹入图 1 点击「私信」，右侧第二格柔滑展开并零裁切完整键入关键词发送，尾段弹出醒目贴纸！',
    refs: ['漫画双格分镜', '硬阴影粗描边', '防裁切完整输入', '波普视觉冲击'],
    beats: [
      { t: 0.0, label: '左格 01 从容弹入主页' },
      { t: 2.3, label: '左格推近点击「私信」' },
      { t: 4.8, label: '右格 02 柔和展开对话' },
      { t: 6.1, label: '完整无裁切输入关键词' },
      { t: 8.6, label: '双格分镜与贴纸定格' },
    ],
    html: function (oa, pal) {
      var cfg = normCfg(oa);
      var f1 = fitBox(cfg.img1W, cfg.img1H, 344, 444);
      var f2 = fitBox(cfg.img2W, cfg.img2H, 416, 440);
      var p1W = 392, p1H = 486, p2W = 468, p2H = 486;
      var l1 = Math.round((p1W - f1.w) / 2), t1 = Math.round((p1H - f1.h) / 2);
      var l2 = Math.round((p2W - f2.w) / 2), t2 = Math.round((p2H - f2.h) / 2);
      var dmCx = ((cfg.dmBox.x + cfg.dmBox.w * 0.5) * 100).toFixed(2);
      var dmCy = ((cfg.dmBox.y + cfg.dmBox.h * 0.5) * 100).toFixed(2);

      return '<div class="oa-bg"><div class="oa-grid" style="opacity:.48"></div></div>'
        + '<div class="oa-scene">'
        /* 左格 01 */
        + '  <div class="oa14-g1" style="position:absolute;left:36px;top:54px;width:' + p1W + 'px;height:' + p1H + 'px;border-radius:16px;overflow:hidden;background:#fffdf7;border:3px solid #18181b;box-shadow:8px 8px 0 #18181b;z-index:12;opacity:0">'
        + '    <div style="position:absolute;left:12px;top:12px;padding:4px 10px;border-radius:8px;background:#ffd166;border:2px solid #18181b;color:#18181b;font:900 11px/1 ui-monospace,monospace;z-index:25">PANEL 01 · ' + esc(accTagText(cfg)) + '</div>'
        + '    <div class="oa-cam oa14-cam1" style="width:' + p1W + 'px;height:' + p1H + 'px">'
        + '      <div class="oa-card oa14-c1" style="left:' + l1 + 'px;top:' + t1 + 'px;width:' + f1.w + 'px;height:' + f1.h + 'px">'
        + '        <div class="oa-face" style="border-radius:10px;box-shadow:none;border:1.5px solid rgba(24,24,27,.15)"><img src="' + cfg.img1 + '" alt=""><div class="oa-dm-hot" style="' + boxStyle(cfg.dmBox) + '"></div>' + img1OverlaysHtml(cfg) + '<div class="oa-rip1" style="left:' + dmCx + '%;top:' + dmCy + '%"></div>' + cursorSvg('oa14-cur') + '</div>'
        + '      </div>'
        + '    </div>'
        + '  </div>'
        /* 右格 02 */
        + '  <div class="oa14-g2" style="position:absolute;left:454px;top:54px;width:' + p2W + 'px;height:' + p2H + 'px;border-radius:16px;overflow:hidden;background:#fffdf7;border:3px solid #18181b;box-shadow:8px 8px 0 #ff4d2e;z-index:14;opacity:0">'
        + '    <div style="position:absolute;left:12px;top:12px;padding:4px 10px;border-radius:8px;background:#ff4d2e;border:2px solid #18181b;color:#fff;font:900 11px/1 ui-monospace,monospace;z-index:25">PANEL 02 · 回复「' + esc(cfg.keyword || '关键词') + '」</div>'
        + '    <div class="oa-cam oa14-cam2" style="width:' + p2W + 'px;height:' + p2H + 'px">'
        + '      <div class="oa-card oa14-c2" style="left:' + l2 + 'px;top:' + t2 + 'px;width:' + f2.w + 'px;height:' + f2.h + 'px">'
        + '        <div class="oa-face" style="border-radius:10px;box-shadow:none;border:1.5px solid rgba(24,24,27,.15)"><img src="' + cfg.img2 + '" alt="">' + chatOverlaysHtml(cfg, f2.w) + '</div>'
        + '      </div>'
        + '    </div>'
        + '  </div>'
        /* 波普贴纸 */
        + '  <div class="oa14-badge" style="position:absolute;right:44px;bottom:24px;padding:8px 16px;border-radius:12px;background:#2563eb;border:2.5px solid #18181b;box-shadow:4px 4px 0 #18181b;color:#fff;font-size:13px;font-weight:900;z-index:30;opacity:0">⚡ ' + esc(cfg.replyNote) + '</div>'
        + '</div>';
    },
    setup: function (r, ctx) {
      var cfg = normCfg(ctx.oa);
      r._cfg = cfg;
      r._g1 = r.querySelector('.oa14-g1');
      r._g2 = r.querySelector('.oa14-g2');
      r._cam1 = r.querySelector('.oa14-cam1');
      r._cam2 = r.querySelector('.oa14-cam2');
      r._c1 = r.querySelector('.oa14-c1');
      r._c2 = r.querySelector('.oa14-c2');
      r._badge = r.querySelector('.oa14-badge');
      r._dmHot = r.querySelector('.oa-dm-hot');
      r._rip1 = r.querySelector('.oa-rip1');
      r._cur = r.querySelector('.oa14-cur');
      cacheChat(r);

      r._cur.style.left = ((cfg.dmBox.x + cfg.dmBox.w * 0.5) * 100).toFixed(2) + '%';
      r._cur.style.top = ((cfg.dmBox.y + cfg.dmBox.h * 0.5) * 100).toFixed(2) + '%';
      r._dmX = parseFloat(r._c1.style.left) + parseFloat(r._c1.style.width) * (cfg.dmBox.x + cfg.dmBox.w * 0.5);
      r._dmY = parseFloat(r._c1.style.top) + parseFloat(r._c1.style.height) * (cfg.dmBox.y + cfg.dmBox.h * 0.5);
      var ipt = inputFocusPt(cfg);
      r._inX = parseFloat(r._c2.style.left) + parseFloat(r._c2.style.width) * ipt.nx;
      r._inY = parseFloat(r._c2.style.top) + parseFloat(r._c2.style.height) * ipt.ny;
    },
    tick: function (r, t) {
      var p1In = seg(t, 0.04, 0.88, E.outBack);
      r._g1.style.opacity = seg(t, 0.02, 0.35, E.outCubic).toFixed(3);
      r._g1.style.transform = 'translateX(' + lerp(-60, 0, clamp(p1In, 0, 1.05)).toFixed(1) + 'px) scale(' + lerp(0.88, 1.0, clamp(p1In, 0, 1.04)).toFixed(4) + ')';

      var d1 = seg(t, 2.20, 3.45, E.inOutQuart) * (1 - seg(t, 4.70, 5.55, E.inOutCubic));
      var z1 = lerp(1.0, 2.05, d1);
      setMgCam(r._cam1, (196 - r._dmX) * (z1 - 1) * d1, (243 - r._dmY) * (z1 - 1) * d1, z1);

      var dip = Math.sin(inv(t, 4.15, 4.52) * Math.PI);
      r._dmHot.style.opacity = seg(t, 2.85, 3.40, E.outCubic).toFixed(3);
      r._dmHot.style.transform = 'scale(' + (1 - dip * 0.09).toFixed(4) + ')';
      var cm = seg(t, 3.40, 4.08, E.outQuart);
      r._cur.style.opacity = seg(t, 3.30, 3.65, E.outCubic).toFixed(3);
      r._cur.style.transform = 'translate3d(' + lerp(64, 0, cm).toFixed(1) + 'px,' + lerp(44, 0, cm).toFixed(1) + 'px,0) scale(' + (1 - dip * 0.24).toFixed(3) + ')';
      var rp = inv(t, 4.24, 4.88);
      r._rip1.style.opacity = (Math.sin(rp * Math.PI) * 0.94).toFixed(3);
      r._rip1.style.transform = 'scale(' + lerp(0.08, 1.08, E.outQuart(rp)).toFixed(3) + ')';

      var p2In = seg(t, 4.72, 5.66, E.outQuart);
      r._g2.style.opacity = seg(t, 4.70, 5.08, E.outCubic).toFixed(3);
      r._g2.style.transform = 'translateX(' + lerp(64, 0, clamp(p2In, 0, 1.04)).toFixed(1) + 'px) scale(' + lerp(0.88, 1.0, clamp(p2In, 0, 1.04)).toFixed(4) + ')';

      var pull = seg(t, 7.55, 8.65, E.inOutQuart);
      var zIn2 = seg(t, 5.45, 5.95, E.inOutCubic) * (1 - pull);
      var z2 = lerp(1.0, 1.05, zIn2);
      setMgCam(r._cam2, (234 - r._inX) * (z2 - 1) * zIn2, (295 - r._inY) * (z2 - 1) * zIn2, z2);
      tickChatSequence(r, r._cfg, t, 5.90, 7.10, 7.45);

      var bIn = seg(t, 8.35, 8.95, E.outBack);
      r._badge.style.opacity = seg(t, 8.32, 8.68, E.outCubic).toFixed(3);
      r._badge.style.transform = 'rotate(-2deg) scale(' + lerp(0.65, 1.0, clamp(bIn, 0, 1.05)).toFixed(3) + ')';
    },
  };

  /* =========================================================================
     15 · 丝带海报 · 动感弹幕片尾 (oa-creative-kinetic-ribbon) [创意风格 · 8.0s]
     ========================================================================= */
  var oa15 = {
    id: 'oa-creative-kinetic-ribbon',
    index: '13',
    group: 'oa-creative',
    name: '丝带海报 · 动感弹幕片尾',
    en: 'Kinetic Marquee Ribbon Outro',
    tag: '丝带弹幕',
    dur: 10.0,
    rest: 9.25,
    summary: '爆款短视频片尾海报风：背景缓慢斜向滚动关键词丝带弹幕，点击私信后 1.0s 横向丝带扫屏切入图 2 完整输入关键词，尾段底部弹出高转化行动胶囊条。',
    refs: ['斜向滚动弹幕丝带', '1.0s 横向流光转场', '防裁切关键词输入', '短视频高转化片尾'],
    beats: [
      { t: 0.0, label: '丝带弹幕与主页入场' },
      { t: 2.4, label: '聚焦「私信」按键点击' },
      { t: 4.8, label: '1.0s 横向彩带扫屏切图2' },
      { t: 6.1, label: '完整输入关键词并回复' },
      { t: 8.6, label: '底部行动胶囊全景定格' },
    ],
    html: function (oa, pal) {
      var cfg = normCfg(oa);
      var f1 = fitBox(cfg.img1W, cfg.img1H, 326, 440);
      var f2 = fitBox(cfg.img2W, cfg.img2H, 424, 440);
      var l1 = Math.round((W - f1.w) / 2), t1 = Math.round((H - f1.h) / 2) - 10;
      var l2 = Math.round((W - f2.w) / 2), t2 = Math.round((H - f2.h) / 2) - 10;
      var dmCx = ((cfg.dmBox.x + cfg.dmBox.w * 0.5) * 100).toFixed(2);
      var dmCy = ((cfg.dmBox.y + cfg.dmBox.h * 0.5) * 100).toFixed(2);
      var kwRep = esc(cfg.keyword || 'AUTO REPLY');
      var ribbonText = (kwRep + '  ✦  ' + esc(cfg.replyNote) + '  ✦  ').repeat(6);
      var dk = !!pal.dark;
      var ribCol = dk ? 'rgba(255,255,255,.07)' : 'rgba(225,29,72,.085)';

      return '<div class="oa-bg"><div class="oa-grid" style="opacity:.35"></div>'
        + '  <div class="oa15-rb1 oa-mono" style="position:absolute;left:-140px;top:92px;width:1600px;font-size:34px;font-weight:900;letter-spacing:.08em;color:' + ribCol + ';transform:rotate(-6deg);white-space:nowrap;pointer-events:none">' + ribbonText + '</div>'
        + '  <div class="oa15-rb2 oa-mono" style="position:absolute;left:-260px;bottom:84px;width:1600px;font-size:34px;font-weight:900;letter-spacing:.08em;color:' + ribCol + ';transform:rotate(-6deg);white-space:nowrap;pointer-events:none">' + ribbonText + '</div>'
        + '</div>'
        + '<div class="oa-scene">'
        + '  <div class="oa-cam oa15-cam1">'
        + '    <div class="oa-card oa15-c1" style="left:' + l1 + 'px;top:' + t1 + 'px;width:' + f1.w + 'px;height:' + f1.h + 'px">'
        + '      <div class="oa-face" style="border-radius:18px"><img src="' + cfg.img1 + '" alt=""><div class="oa-dm-hot" style="' + boxStyle(cfg.dmBox) + '"></div>' + img1OverlaysHtml(cfg) + '<div class="oa-rip1" style="left:' + dmCx + '%;top:' + dmCy + '%"></div>' + cursorSvg('oa15-cur') + '</div>'
        + '    </div>'
        + '  </div>'
        + '  <div class="oa-cam oa15-cam2" style="display:none">'
        + '    <div class="oa-card oa15-c2" style="left:' + l2 + 'px;top:' + t2 + 'px;width:' + f2.w + 'px;height:' + f2.h + 'px">'
        + '      <div class="oa-face" style="border-radius:18px"><img src="' + cfg.img2 + '" alt="">' + chatOverlaysHtml(cfg, f2.w) + '</div>'
        + '    </div>'
        + '  </div>'
        + '  <div class="oa15-wipe" style="position:absolute;left:-20%;top:-15%;width:140%;height:130%;background:linear-gradient(125deg,' + pal.accent + ',' + (pal.accent2 || '#f97316') + ');transform:translateX(-115%) skewX(-14deg);z-index:28;pointer-events:none"></div>'
        + '  <div class="oa15-cta" style="position:absolute;left:50%;bottom:24px;transform:translateX(-50%);padding:10px 22px;border-radius:999px;background:linear-gradient(135deg,' + pal.accent + ',' + (pal.accent2 || '#f97316') + ');color:#fff;font-size:13.5px;font-weight:850;box-shadow:0 14px 32px ' + (pal.accentGlow || 'rgba(225,29,72,.34)') + ';z-index:30;opacity:0;white-space:nowrap">💬 私信发送「' + kwRep + '」· ' + esc(cfg.replyNote) + '</div>'
        + '</div>';
    },
    setup: function (r, ctx) {
      var cfg = normCfg(ctx.oa);
      r._cfg = cfg;
      r._rb1 = r.querySelector('.oa15-rb1');
      r._rb2 = r.querySelector('.oa15-rb2');
      r._cam1 = r.querySelector('.oa15-cam1');
      r._cam2 = r.querySelector('.oa15-cam2');
      r._c1 = r.querySelector('.oa15-c1');
      r._c2 = r.querySelector('.oa15-c2');
      r._wipe = r.querySelector('.oa15-wipe');
      r._cta = r.querySelector('.oa15-cta');
      r._dmHot = r.querySelector('.oa-dm-hot');
      r._rip1 = r.querySelector('.oa-rip1');
      r._cur = r.querySelector('.oa15-cur');
      cacheChat(r);

      r._cur.style.left = ((cfg.dmBox.x + cfg.dmBox.w * 0.5) * 100).toFixed(2) + '%';
      r._cur.style.top = ((cfg.dmBox.y + cfg.dmBox.h * 0.5) * 100).toFixed(2) + '%';
      r._dmX = parseFloat(r._c1.style.left) + parseFloat(r._c1.style.width) * (cfg.dmBox.x + cfg.dmBox.w * 0.5);
      r._dmY = parseFloat(r._c1.style.top) + parseFloat(r._c1.style.height) * (cfg.dmBox.y + cfg.dmBox.h * 0.5);
      var ipt = inputFocusPt(cfg);
      r._inX = parseFloat(r._c2.style.left) + parseFloat(r._c2.style.width) * ipt.nx;
      r._inY = parseFloat(r._c2.style.top) + parseFloat(r._c2.style.height) * ipt.ny;
    },
    tick: function (r, t) {
      r._rb1.style.transform = 'rotate(-6deg) translateX(' + (-t * 36).toFixed(1) + 'px)';
      r._rb2.style.transform = 'rotate(-6deg) translateX(' + (t * 30 - 240).toFixed(1) + 'px)';

      var wp = seg(t, 4.72, 5.74, E.inOutQuart);
      r._wipe.style.transform = 'translateX(' + lerp(-115, 115, wp).toFixed(1) + '%) skewX(-14deg)';

      var show1 = t < 5.24;
      r._cam1.style.display = show1 ? 'block' : 'none';
      if (show1) {
        var pop1 = seg(t, 0.05, 0.95, E.outBack);
        r._c1.style.transform = 'translateY(' + lerp(44, 0, clamp(pop1, 0, 1.05)).toFixed(1) + 'px) scale(' + lerp(0.88, 1.0, clamp(pop1, 0, 1.04)).toFixed(4) + ')';
        var d1 = seg(t, 2.35, 3.65, E.inOutQuart);
        var z1 = lerp(1.0, 2.40, d1);
        setMgCam(r._cam1, (W * 0.5 - r._dmX) * (z1 - 1) * d1, (H * 0.5 - r._dmY) * (z1 - 1) * d1, z1);

        var dip = Math.sin(inv(t, 4.22, 4.58) * Math.PI);
        r._dmHot.style.opacity = seg(t, 2.95, 3.55, E.outCubic).toFixed(3);
        r._dmHot.style.transform = 'scale(' + (1 - dip * 0.09).toFixed(4) + ')';
        var cm = seg(t, 3.48, 4.18, E.outQuart);
        r._cur.style.opacity = seg(t, 3.38, 3.72, E.outCubic).toFixed(3);
        r._cur.style.transform = 'translate3d(' + lerp(68, 0, cm).toFixed(1) + 'px,' + lerp(50, 0, cm).toFixed(1) + 'px,0) scale(' + (1 - dip * 0.24).toFixed(3) + ')';
        var rp = inv(t, 4.30, 4.94);
        r._rip1.style.opacity = (Math.sin(rp * Math.PI) * 0.94).toFixed(3);
        r._rip1.style.transform = 'scale(' + lerp(0.08, 1.08, E.outQuart(rp)).toFixed(3) + ')';
      }

      var show2 = t >= 5.20;
      r._cam2.style.display = show2 ? 'block' : 'none';
      if (show2) {
        var pull = seg(t, 7.55, 8.75, E.inOutQuart);
        var z2 = lerp(1.66, 1.0, pull);
        setMgCam(r._cam2, (W * 0.5 - r._inX) * (z2 - 1) * (1 - pull), (H * 0.52 - r._inY) * (z2 - 1) * (1 - pull), z2);
        tickChatSequence(r, r._cfg, t, 5.90, 7.10, 7.45);
      }

      var ctaP = seg(t, 8.25, 8.90, E.outBack);
      r._cta.style.opacity = seg(t, 8.20, 8.58, E.outCubic).toFixed(3);
      r._cta.style.transform = 'translateX(-50%) translateY(' + lerp(28, 0, clamp(ctaP, 0, 1.05)).toFixed(1) + 'px)';
    },
  };

  /* 精选 13 套高转化公众号回复模板（6 套 MG + 5 套创意样式 + 2 套线框/双屏） */
  var CURATED_OA_THEMES = {
    'oa-mg-guide':                'mint',
    'oa-mg-circle-wipe':          'sunset',
    'oa-mg-editorial-split':      'cream',
    'oa-mg-kinetic-tape':         'bauhaus',
    'oa-mg-phone-frame':          'aurora',
    'oa-mg-grid-pop':             'cream',
    'oa-creative-polaroid':       'cream',
    'oa-creative-spotlight-drawer':'studio',
    'oa-creative-browser-stack':  'aurora',
    'oa-creative-comic-pop':      'bauhaus',
    'oa-creative-kinetic-ribbon': 'sunset',
    'oa-wireframe-dm':            'studio',
    'oa-dual-split':              'graphite',
  };
  var OA_EFFECTS = [oa02, oa06, oa07, oa08, oa09, oa10, oa11, oa12, oa13, oa14, oa15, oa01, oa03];
  for (var oi = 0; oi < OA_EFFECTS.length; oi++) {
    OA_EFFECTS[oi].index = (oi + 1 < 10 ? '0' : '') + (oi + 1);
    OA_EFFECTS[oi].defaultTheme = CURATED_OA_THEMES[OA_EFFECTS[oi].id] || 'cream';
  }

  function mountEffect(container, effect, oaData, options) {
    options = options || {};
    var stageMode = options.stageMode || 'auto';
    var cfg = normCfg(oaData);
    var pal = getPalette(cfg, stageMode, effect);

    container.innerHTML = '';
    var root = document.createElement('div');
    root.className = 'oa-root';
    if (global.HaloStageThemes) global.HaloStageThemes.applyVars(root, pal);
    root.style.setProperty('--oa-accent', pal.accent);
    root.style.setProperty('--oa-bg', pal.bg);
    root.style.setProperty('--oa-grid', pal.gridLine);
    root.style.setProperty('--oa-ink', pal.ink);
    root.style.setProperty('--oa-ink-sub', pal.inkSub);

    var atmoCss = global.HaloStageThemes ? global.HaloStageThemes.getBackdropCss() : '';
    root.innerHTML = '<style>' + SHARED_CSS + '\n' + atmoCss + '</style>' + effect.html(cfg, pal);
    if (global.HaloStageThemes) {
      var bgEl = root.querySelector('.oa-bg');
      if (bgEl) bgEl.insertAdjacentHTML('afterbegin', global.HaloStageThemes.buildBackdropHtml(pal));
    }
    if (options.transparent) root.classList.add('wr-alpha');
    container.appendChild(root);

    effect.setup(root, { oa: cfg, palette: pal });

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

    var ctx = { oa: cfg, palette: pal };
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
      },
    };
  }

  global.OAMotionEngine = {
    W: W,
    H: H,
    EFFECTS: OA_EFFECTS,
    normCfg: normCfg,
    getById: function (id) {
      for (var i = 0; i < OA_EFFECTS.length; i++) {
        if (OA_EFFECTS[i].id === id) return OA_EFFECTS[i];
      }
      return OA_EFFECTS[0];
    },
    mountEffect: mountEffect,
  };
})(typeof window !== 'undefined' ? window : globalThis);
