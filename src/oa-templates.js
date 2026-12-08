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

   5 式不同风格模板（均为 8.0s · 60fps 纯函数 tick(root, t, ctx)）：
     01 · 玻璃线框 · 经典私信全流程   (oa-wireframe-dm)
     02 · 清爽 MG  · 三步引导卡片     (oa-mg-guide)
     03 · 双屏同框 · 联动同步演示     (oa-dual-split)
     04 · 电影微距 · 景深呼吸运镜     (oa-cinema-dolly)
     05 · 悬浮气泡 · 关键词高光直出   (oa-pill-spotlight)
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

  /* 补齐默认坐标配置，确保任意截图都有合理初始值 */
  function normCfg(oa) {
    oa = oa || {};
    return {
      img1: oa.img1 || '',
      img1W: Number(oa.img1W) || 532,
      img1H: Number(oa.img1H) || 768,
      img2: oa.img2 || '',
      img2W: Number(oa.img2W) || 593,
      img2H: Number(oa.img2H) || 628,
      accountName: String(oa.accountName || '星辰动效实验室'),
      keyword: String(oa.keyword || 'Halo2026'),
      replyHint: String(oa.replyNote || oa.replyHint || '自动回复开源资料'),
      replyNote: String(oa.replyNote || oa.replyHint || '自动回复开源资料'),
      hideAvatar: oa.hideAvatar !== false,
      chatBg: oa.chatBg || '#1e1e1f',
      accent: oa.accent || '#28d2a0',
      dmBox: oa.dmBox || { x: 0.2575, y: 0.2930, w: 0.1767, h: 0.0443 },
      avatarBox: oa.avatarBox || { x: 0.8955, y: 0.5160, w: 0.0910, h: 0.0720 },
      sentBox: oa.sentBox || { x: 0.6250, y: 0.5120, w: 0.2750, h: 0.0820 },
      replyBox: oa.replyBox || { x: 0.0120, y: 0.6020, w: 0.7350, h: 0.1960 },
      inputBox: oa.inputBox || { x: 0.0340, y: 0.8240, w: 0.8000, h: 0.0920 },
      sendBtnBox: oa.sendBtnBox || { x: 0.8820, y: 0.9380, w: 0.0865, h: 0.0450 },
    };
  }

  function fitBox(imgW, imgH, maxW, maxH) {
    var r = Math.max(0.2, imgW / Math.max(1, imgH));
    var w = maxW, h = w / r;
    if (h > maxH) { h = maxH; w = h * r; }
    return { w: Math.round(w), h: Math.round(h) };
  }

  function getPalette(oa, stageMode) {
    var light = stageMode === 'light';
    var acc = (oa && oa.accent) || '#28d2a0';
    if (light) {
      return {
        dark: false, accent: acc,
        bg: 'radial-gradient(ellipse 86% 74% at 50% 38%, #f6fbfa 0%, #e5efec 62%, #d5e3df 100%)',
        gridLine: 'rgba(12,66,58,.055)',
        ink: '#0d2624', inkSub: 'rgba(18,54,50,.72)',
        pillBg: 'rgba(255,255,255,.84)', pillBd: 'rgba(14,104,88,.22)',
      };
    }
    return {
      dark: true, accent: acc,
      bg: 'radial-gradient(ellipse 84% 72% at 50% 34%, #15232c 0%, #0a1016 58%, #04070a 100%)',
      gridLine: 'rgba(110,232,205,.048)',
      ink: '#f1faf7', inkSub: 'rgba(210,240,232,.72)',
      pillBg: 'rgba(10,24,30,.82)', pillBd: 'rgba(100,238,208,.28)',
    };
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

  /* 共用图 2 内部交互层（隐藏头像 + 发送前遮罩 + 实时打字 + 微信绿发送键） */
  function chatOverlaysHtml(cfg, cardW) {
    var fontSize = Math.max(10, Math.round(cardW * 0.0275));
    var btnFont = Math.max(8.5, Math.round(cardW * 0.0205));
    var caretH = Math.round(fontSize * 1.18);
    var avHtml = cfg.hideAvatar
      ? '<div class="oa-hide-av" style="' + boxStyle(cfg.avatarBox) + ';background:' + cfg.chatBg + '"></div>'
      : '';
    var sendCx = (cfg.sendBtnBox.x + cfg.sendBtnBox.w * 0.5) * 100;
    var sendCy = (cfg.sendBtnBox.y + cfg.sendBtnBox.h * 0.5) * 100;
    return ''
      + avHtml
      + '<div class="oa-mask-sent" style="' + boxStyle(cfg.sentBox) + ';background:' + cfg.chatBg + '"></div>'
      + '<div class="oa-mask-reply" style="' + boxStyle(cfg.replyBox) + ';background:' + cfg.chatBg + '"></div>'
      + '<div class="oa-reply-glow" style="left:' + ((cfg.replyBox.x + 0.092) * 100).toFixed(2) + '%;top:' + ((cfg.replyBox.y + 0.01) * 100).toFixed(2) + '%;width:' + ((cfg.replyBox.w - 0.13) * 100).toFixed(2) + '%;height:' + ((cfg.replyBox.h - 0.018) * 100).toFixed(2) + '%"></div>'
      + '<div class="oa-in-focus"></div>'
      + '<div class="oa-typing" style="' + boxStyle(cfg.inputBox) + ';font-size:' + fontSize + 'px"><span class="oa-typed"></span><i class="oa-caret" style="height:' + caretH + 'px"></i></div>'
      + '<div class="oa-send-rip" style="left:' + sendCx.toFixed(2) + '%;top:' + sendCy.toFixed(2) + '%"></div>'
      + '<div class="oa-send-btn" style="' + boxStyle(cfg.sendBtnBox) + ';font-size:' + btnFont + 'px">发送</div>';
  }

  /* 驱动图 2 聊天打字 + 发送 + 气泡与回复弹出（所有 5 式共用纯函数） */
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
    if (r._maskSent) r._maskSent.style.opacity = (1 - sentPop).toFixed(3);
    if (r._maskReply) r._maskReply.style.opacity = (1 - replyPop).toFixed(3);
    if (r._replyGlow) r._replyGlow.style.opacity = (Math.sin(inv(t, tSend + 0.44, tSend + 1.32) * Math.PI) * 0.84).toFixed(3);
  }

  function cacheChat(r) {
    r._typed = r.querySelector('.oa-typed');
    r._caret = r.querySelector('.oa-caret');
    r._inFocus = r.querySelector('.oa-in-focus');
    r._sendBtn = r.querySelector('.oa-send-btn');
    r._sendRip = r.querySelector('.oa-send-rip');
    r._maskSent = r.querySelector('.oa-mask-sent');
    r._maskReply = r.querySelector('.oa-mask-reply');
    r._replyGlow = r.querySelector('.oa-reply-glow');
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
    '.oa-hide-av{position:absolute;z-index:18;pointer-events:none}',
    '.oa-mask-sent,.oa-mask-reply{position:absolute;z-index:12;pointer-events:none}',
    '.oa-reply-glow{position:absolute;border-radius:8px;border:1.5px solid rgba(56,226,184,.76);box-shadow:0 0 22px rgba(56,226,184,.38);pointer-events:none;z-index:14;opacity:0}',
    '.oa-in-focus{position:absolute;left:.5%;top:80.9%;width:98.8%;height:18.3%;border-radius:8px;border:1.5px solid rgba(45,212,191,.58);box-shadow:0 0 20px rgba(45,212,191,.2),inset 0 0 12px rgba(45,212,191,.08);pointer-events:none;z-index:15;opacity:0}',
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
    dur: 8.0,
    rest: 4.45,
    summary: '前 5 秒图 1 以 3D 厚壁玻璃线框自绘出场并回正，镜头推近「私信」按键鼠标点击；5 秒切入图 2 输入框逐字键入关键词发送，拉出完整画面并无缝隐藏右侧头像。',
    refs: ['3D 玻璃线框出场', '推镜点击私信', '输入框逐字键入', '隐藏右侧头像'],
    beats: [
      { t: 0.0, label: '图1 · 玻璃线框自绘显影' },
      { t: 2.35, label: '推镜聚焦「私信」按键' },
      { t: 4.35, label: '光标点击并切入图2' },
      { t: 5.15, label: '键入关键词并拉出全画面' },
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
        + '      <div class="oa01-marks oa-mono" style="position:absolute;left:0;right:0;top:-22px;display:flex;justify-content:space-between;font-size:9px;letter-spacing:.12em;color:rgba(195,244,234,.75);border-bottom:1px solid rgba(160,235,220,.32);padding-bottom:4px;opacity:0;pointer-events:none"><span>WIREFRAME GLASS // ' + cfg.img1W + '×' + cfg.img1H + '</span><span>' + esc(cfg.accountName) + '</span></div>'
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
        + '        <div class="oa-dm-hot" style="' + boxStyle(cfg.dmBox) + '"></div>'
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
      r._inX = r._f2.l + r._f2.w * 0.48;
      r._inY = r._f2.t + r._f2.h * 0.895;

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
      var s1Exit = seg(t, 4.72, 5.08, E.inOutCubic);
      var s1On = t <= 5.15;
      r._cam1.style.display = s1On ? 'block' : 'none';

      if (s1On) {
        var drawP = seg(t, 0.0, 1.35, E.inOutCubic);
        var veilIn = seg(t, 0.75, 1.55, E.outCubic);
        var imgRev = seg(t, 1.10, 2.10, E.inOutCubic);
        var wfFade = 1 - seg(t, 1.55, 2.30, E.outCubic);
        var level = seg(t, 1.20, 2.45, E.outQuart);

        r._wfO.style.strokeDashoffset = (Number(r._wfO.dataset.len) * (1 - clamp(drawP * 1.12, 0, 1))).toFixed(1);
        for (var i = 0; i < r._wfE.length; i++) {
          var ep = clamp((drawP - i * 0.045) / 0.55, 0, 1);
          r._wfE[i].style.strokeDashoffset = (Number(r._wfE[i].dataset.len) * (1 - E.outCubic(ep))).toFixed(1);
        }
        r._wf.style.opacity = wfFade.toFixed(3);
        r._veil.style.opacity = (veilIn * (1 - seg(t, 1.75, 2.45, E.outCubic)) * 0.9).toFixed(3);
        r._img1.style.opacity = imgRev.toFixed(3);
        r._marks.style.opacity = (seg(t, 0.25, 0.95, E.outCubic) * (1 - seg(t, 2.05, 2.65, E.outCubic))).toFixed(3);

        r._c1.style.opacity = seg(t, 0.0, 0.45, E.outCubic).toFixed(3);
        r._c1.style.transform = 'translate3d(0,' + lerp(42, 0, seg(t, 0.0, 1.6, E.outQuint)).toFixed(1) + 'px,0) rotateX(' + lerp(28, 0, level).toFixed(2) + 'deg) rotateY(' + lerp(-22, 0, level).toFixed(2) + 'deg) rotateZ(' + lerp(3.2, 0, level).toFixed(2) + 'deg) scale(' + lerp(0.85, 1.0, seg(t, 0.0, 2.1, E.outQuart)).toFixed(4) + ')';

        var dolly = seg(t, 2.30, 3.75, E.inOutQuart);
        var z1 = lerp(1.0, 2.75, dolly) + s1Exit * 0.65;
        var tx1 = (W * 0.5 - r._dmX) * (z1 - 1) * dolly;
        var ty1 = (H * 0.5 - r._dmY) * (z1 - 1) * dolly;
        r._cam1.style.transform = 'translate3d(' + tx1.toFixed(1) + 'px,' + ty1.toFixed(1) + 'px,0) rotateY(' + (Math.sin(dolly * Math.PI) * -5.5).toFixed(2) + 'deg) scale(' + z1.toFixed(4) + ')';
        r._cam1.style.opacity = (1 - s1Exit).toFixed(3);

        var hov = seg(t, 3.95, 4.25, E.outCubic);
        var dip = Math.sin(inv(t, 4.30, 4.62) * Math.PI);
        r._dmHot.style.opacity = (seg(t, 3.15, 3.85, E.outCubic) * (1 - s1Exit) * (0.55 + hov * 0.45)).toFixed(3);
        r._dmHot.style.transform = 'scale(' + (1 - dip * 0.075).toFixed(4) + ')';

        var cm = seg(t, 3.55, 4.26, E.outQuart);
        r._cur.style.opacity = (seg(t, 3.50, 3.78, E.outCubic) * (1 - s1Exit)).toFixed(3);
        r._cur.style.transform = 'translate3d(' + lerp(80, 0, cm).toFixed(1) + 'px,' + lerp(68, 0, cm).toFixed(1) + 'px,0) scale(' + (1 - dip * 0.22).toFixed(3) + ')';

        var r1 = inv(t, 4.38, 5.02), r2 = inv(t, 4.46, 5.02);
        r._rip1.style.opacity = (Math.sin(r1 * Math.PI) * 0.95).toFixed(3);
        r._rip1.style.transform = 'scale(' + lerp(0.06, 1.08, E.outQuart(r1)).toFixed(3) + ')';
        r._rip2.style.opacity = (Math.sin(r2 * Math.PI) * 0.72).toFixed(3);
        r._rip2.style.transform = 'scale(' + lerp(0.06, 0.96, E.outCubic(r2)).toFixed(3) + ')';

        var sh1 = inv(t, 1.75, 2.85);
        tickSheen(r._sh1, sh1, Math.sin(sh1 * Math.PI) * 0.85);
      }

      var s2On = t >= 4.78;
      r._cam2.style.display = s2On ? 'block' : 'none';
      if (s2On) {
        var s2In = seg(t, 4.82, 5.14, E.outCubic);
        var pull = seg(t, 6.30, 7.45, E.inOutQuart);
        var z2 = lerp(2.15, 1.0, pull) * lerp(0.92, 1.0, s2In);
        var tx2 = (W * 0.5 - r._inX) * (z2 - 1) * (1 - pull);
        var ty2 = (H * 0.5 - r._inY) * (z2 - 1) * (1 - pull);
        r._cam2.style.transform = 'translate3d(' + tx2.toFixed(1) + 'px,' + ty2.toFixed(1) + 'px,0) rotateX(' + (Math.sin(pull * Math.PI) * 4.5).toFixed(2) + 'deg) scale(' + z2.toFixed(4) + ')';
        r._c2.style.opacity = s2In.toFixed(3);
        tickChatSequence(r, r._cfg, t, 5.12, 6.02, 6.24);
        var sh2 = inv(t, 7.05, 7.90);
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
    group: 'oa-tpl',
    name: '清爽 MG · 三步引导卡片',
    en: 'MG 3-Step Kinetic Guide',
    tag: 'MG 三步引导',
    dur: 8.0,
    rest: 5.75,
    summary: '轻快高留存 MG 教程风！顶栏配备「01 找公众号 → 02 点击私信 → 03 回复关键词」实时动态进度条，配灵动几何符号、悬浮关键词气泡与「资料已送达」弹跳印章。',
    refs: ['顶部三步进度条', 'MG 色块弹入', '悬浮关键词胶囊', '资料送达印章'],
    beats: [
      { t: 0.0, label: '01 · 色块推幕弹出主页' },
      { t: 2.5, label: '02 · 推镜指引点击私信' },
      { t: 4.9, label: '03 · 关键词胶囊注入输入' },
      { t: 6.4, label: '拉出全图与送达印章' },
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
        + '  <span class="oa02-st" data-s="0" style="padding:4px 12px;border-radius:999px;font-size:11.5px;font-weight:700;color:' + pal.inkSub + '">01 搜「' + esc(cfg.accountName) + '」</span>'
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
        + '        <div class="oa-dm-hot" style="' + boxStyle(cfg.dmBox) + '"></div>'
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
      r._inX = parseFloat(r._c2.style.left) + parseFloat(r._c2.style.width) * 0.48;
      r._inY = parseFloat(r._c2.style.top) + parseFloat(r._c2.style.height) * 0.895;
    },
    tick: function (r, t) {
      // 顶部 3 步胶囊高亮切换
      var activeStep = t < 2.35 ? 0 : (t < 4.95 ? 1 : 2);
      for (var s = 0; s < r._sts.length; s++) {
        var on = s === activeStep;
        r._sts[s].style.background = on ? 'linear-gradient(135deg,#12947d,#0b6a5b)' : 'transparent';
        r._sts[s].style.color = on ? '#ffffff' : r._pal.inkSub;
      }
      // MG 矢量符号轻盈弹动
      var dPos = [[116,162],[846,158],[124,492],[838,488]];
      for (var d = 0; d < r._decs.length; d++) {
        var dp = dPos[d];
        r._decs[d].setAttribute('transform', 'translate(' + dp[0] + ',' + (dp[1] + Math.sin(t * 2.6 + d) * 9).toFixed(1) + ') rotate(' + (t * (d % 2 ? -45 : 50)).toFixed(1) + ')');
      }

      // 图 1：MG 色块推幕入场 → 弹性推镜至私信点击 → 向左滑出
      var slideOut = seg(t, 4.72, 5.10, E.inOutQuart);
      r._cam1.style.display = t <= 5.15 ? 'block' : 'none';
      if (t <= 5.15) {
        var blkIn = seg(t, 0.0, 0.45, E.outExpo);
        var blkOut = seg(t, 0.45, 0.95, E.inOutQuart);
        if (t < 0.45) {
          r._blk.style.transformOrigin = '0% 50%'; r._blk.style.transform = 'scaleX(' + blkIn.toFixed(4) + ')'; r._blk.style.opacity = '1';
          r._c1.querySelector('.oa-face').style.opacity = '0';
        } else {
          r._blk.style.transformOrigin = '100% 50%'; r._blk.style.transform = 'scaleX(' + Math.max(0, 1 - blkOut).toFixed(4) + ')'; r._blk.style.opacity = blkOut < 0.99 ? '1' : '0';
          r._c1.querySelector('.oa-face').style.opacity = '1';
        }
        var pop1 = seg(t, 0.45, 1.15, E.outBack);
        r._c1.style.transform = 'translate3d(0,' + lerp(28, 0, clamp(pop1, 0, 1.06)).toFixed(1) + 'px,0) scale(' + lerp(0.92, 1.0, clamp(pop1, 0, 1.05)).toFixed(4) + ')';

        var dolly = seg(t, 2.35, 3.65, E.outQuart);
        var z1 = lerp(1.0, 2.55, dolly);
        var tx1 = (W * 0.5 - r._dmX) * (z1 - 1) * dolly - slideOut * 520;
        var ty1 = (H * 0.52 - r._dmY) * (z1 - 1) * dolly;
        r._cam1.style.transform = 'translate3d(' + tx1.toFixed(1) + 'px,' + ty1.toFixed(1) + 'px,0) scale(' + z1.toFixed(4) + ')';
        r._cam1.style.opacity = (1 - slideOut).toFixed(3);

        var dip = Math.sin(inv(t, 4.28, 4.60) * Math.PI);
        r._dmHot.style.opacity = (seg(t, 2.9, 3.5, E.outCubic) * (1 - slideOut)).toFixed(3);
        r._dmHot.style.transform = 'scale(' + (1 - dip * 0.08).toFixed(4) + ')';
        var cm = seg(t, 3.55, 4.22, E.outBack);
        r._cur.style.opacity = (seg(t, 3.45, 3.72, E.outCubic) * (1 - slideOut)).toFixed(3);
        r._cur.style.transform = 'translate3d(' + lerp(76, 0, clamp(cm, 0, 1.05)).toFixed(1) + 'px,' + lerp(58, 0, clamp(cm, 0, 1.05)).toFixed(1) + 'px,0) scale(' + (1 - dip * 0.22).toFixed(3) + ')';
        var rp = inv(t, 4.35, 4.95);
        r._rip1.style.opacity = (Math.sin(rp * Math.PI) * 0.95).toFixed(3);
        r._rip1.style.transform = 'scale(' + lerp(0.08, 1.12, E.outQuart(rp)).toFixed(3) + ')';
      }

      // 图 2：从右滑入并特写输入框 → 关键词胶囊呼应输入 → 弹性拉出全图 + 送达印章
      r._cam2.style.display = t >= 4.72 ? 'block' : 'none';
      if (t >= 4.72) {
        var slideIn = seg(t, 4.76, 5.18, E.outQuint);
        var pull = seg(t, 6.32, 7.38, E.outBack);
        var pullClamped = clamp(pull, 0, 1.02);
        var z2 = lerp(2.05, 1.0, clamp(pull, 0, 1));
        var tx2 = (W * 0.5 - r._inX) * (z2 - 1) * (1 - clamp(pull, 0, 1)) + lerp(480, 0, slideIn);
        var ty2 = (H * 0.54 - r._inY) * (z2 - 1) * (1 - clamp(pull, 0, 1));
        r._cam2.style.transform = 'translate3d(' + tx2.toFixed(1) + 'px,' + ty2.toFixed(1) + 'px,0) scale(' + z2.toFixed(4) + ')';
        r._c2.style.opacity = slideIn.toFixed(3);
        tickChatSequence(r, r._cfg, t, 5.12, 6.02, 6.24);

        var kpIn = seg(t, 5.02, 5.42, E.outBack);
        var kpOut = seg(t, 6.18, 6.52, E.inCubic);
        r._kwPill.style.opacity = (seg(t, 5.0, 5.25, E.outCubic) * (1 - kpOut)).toFixed(3);
        r._kwPill.style.transform = 'translateX(-50%) translateY(' + (lerp(-28, 0, clamp(kpIn, 0, 1.06)) + kpOut * 40).toFixed(1) + 'px) scale(' + lerp(0.8, 1.0, clamp(kpIn, 0, 1.06)).toFixed(3) + ')';

        var stPop = seg(t, 6.92, 7.45, E.outBack);
        r._stamp.style.opacity = seg(t, 6.90, 7.15, E.outCubic).toFixed(3);
        r._stamp.style.transform = 'rotate(-4deg) scale(' + lerp(0.4, 1.0, clamp(stPop, 0, 1.08)).toFixed(3) + ')';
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
    dur: 8.0,
    rest: 6.95,
    summary: '高转化双窗口同台展示！左侧呈现公众号主页，点击「私信」瞬间发射青光弧线在右侧唤醒聊天窗口，键入关键词发送后镜头拉回双屏同框，观众一眼看清公众号与回复词！',
    refs: ['左右双屏同台', '点击发射青光弧', '右屏实时打字', '双图同框高转化'],
    beats: [
      { t: 0.0, label: '左屏公众号主页 3D 登场' },
      { t: 2.3, label: '光标点击私信发射光弧' },
      { t: 3.7, label: '右屏唤醒并键入关键词' },
      { t: 6.3, label: '拉远双屏同框完整呈现' },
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
        + '        <div class="oa-dm-hot" style="' + boxStyle(cfg.dmBox) + '"></div>'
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
      r._inX = l2 + w2 * 0.48;
      r._inY = t2 + h2 * 0.88;
    },
    tick: function (r, t) {
      tickDusts(r, t, 0.55);

      // 左屏入场 + 微微面向中心 3D 侧角
      var c1In = seg(t, 0.0, 1.15, E.outQuint);
      var c2In = seg(t, 3.25, 4.30, E.outBack);
      var dualSettle = seg(t, 6.25, 7.45, E.outQuart);

      r._c1.style.opacity = seg(t, 0.0, 0.45, E.outCubic).toFixed(3);
      r._c1.style.transform = 'translate3d(' + lerp(-80, 0, c1In).toFixed(1) + 'px,' + lerp(36, 0, c1In).toFixed(1) + 'px,0) rotateY(' + lerp(22, 8, c1In).toFixed(2) + 'deg)';

      r._c2.style.opacity = seg(t, 3.25, 3.70, E.outCubic).toFixed(3);
      r._c2.style.transform = 'translate3d(' + lerp(90, 0, clamp(c2In, 0, 1.05)).toFixed(1) + 'px,' + lerp(30, 0, clamp(c2In, 0, 1.05)).toFixed(1) + 'px,0) rotateY(' + lerp(-24, -8, clamp(c2In, 0, 1.04)).toFixed(2) + 'deg) scale(' + lerp(0.86, 1.0, clamp(c2In, 0, 1.04)).toFixed(4) + ')';

      // 摄影机三段平滑运镜：左屏私信特写 → 右屏输入框特写 → 双屏同框全景
      var zLeft = seg(t, 1.25, 2.35, E.inOutCubic);
      var toRight = seg(t, 3.35, 4.65, E.inOutQuart);
      var toWide = seg(t, 6.20, 7.40, E.inOutQuart);

      var z = lerp(1.0, 1.92, zLeft);
      z = lerp(z, 1.98, toRight);
      z = lerp(z, 1.0, toWide);
      var focusX = lerp(W * 0.5, r._dmX, zLeft);
      focusX = lerp(focusX, r._inX, toRight);
      focusX = lerp(focusX, W * 0.5, toWide);
      var focusY = lerp(H * 0.5, r._dmY, zLeft);
      focusY = lerp(focusY, r._inY, toRight);
      focusY = lerp(focusY, H * 0.5, toWide);

      var tx = (W * 0.5 - focusX) * (z - 1) * (1 - toWide);
      var ty = (H * 0.5 - focusY) * (z - 1) * (1 - toWide);
      r._cam.style.transform = 'translate3d(' + tx.toFixed(1) + 'px,' + ty.toFixed(1) + 'px,0) scale(' + z.toFixed(4) + ')';

      // 点击私信 + 发射青光弧线唤醒右屏
      var dip = Math.sin(inv(t, 2.75, 3.08) * Math.PI);
      r._dmHot.style.opacity = (seg(t, 1.85, 2.45, E.outCubic) * (1 - seg(t, 3.6, 4.1, E.outCubic))).toFixed(3);
      r._dmHot.style.transform = 'scale(' + (1 - dip * 0.08).toFixed(4) + ')';
      var cm = seg(t, 2.15, 2.72, E.outQuart);
      r._cur.style.opacity = (seg(t, 2.05, 2.35, E.outCubic) * (1 - seg(t, 3.45, 3.85, E.outCubic))).toFixed(3);
      r._cur.style.transform = 'translate3d(' + lerp(72, 0, cm).toFixed(1) + 'px,' + lerp(55, 0, cm).toFixed(1) + 'px,0) scale(' + (1 - dip * 0.22).toFixed(3) + ')';
      var rp = inv(t, 2.85, 3.45);
      r._rip1.style.opacity = (Math.sin(rp * Math.PI) * 0.95).toFixed(3);
      r._rip1.style.transform = 'scale(' + lerp(0.08, 1.05, E.outQuart(rp)).toFixed(3) + ')';

      var bp = seg(t, 2.95, 3.65, E.outQuart);
      var bFade = 1 - seg(t, 4.15, 4.95, E.outCubic);
      var blen = Number(r._beam.dataset.len) || 320;
      r._beam.style.strokeDashoffset = (blen * (1 - bp)).toFixed(1);
      r._beam.style.opacity = (bp * bFade).toFixed(3);
      r._bdot.style.opacity = (seg(t, 3.45, 3.70, E.outCubic) * bFade).toFixed(3);

      // 右屏打字 + 发送 + 气泡回复弹出（4.65s – 6.10s）
      tickChatSequence(r, r._cfg, t, 4.68, 5.72, 6.02);

      var sh = inv(t, 6.9, 7.85);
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
        + '        <div class="oa-dm-hot" style="' + boxStyle(cfg.dmBox) + '"></div>'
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
      r._inX = parseFloat(r._c2.style.left) + parseFloat(r._c2.style.width) * 0.48;
      r._inY = parseFloat(r._c2.style.top) + parseFloat(r._c2.style.height) * 0.895;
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
        + '        <div class="oa-dm-hot" style="' + boxStyle(cfg.dmBox) + '"></div>'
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
      r._inX = parseFloat(r._c2.style.left) + parseFloat(r._c2.style.width) * 0.48;
      r._inY = parseFloat(r._c2.style.top) + parseFloat(r._c2.style.height) * 0.895;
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

  var OA_EFFECTS = [oa01, oa02, oa03, oa04, oa05];

  function mountEffect(container, effect, oaData, options) {
    options = options || {};
    var stageMode = options.stageMode || 'auto';
    var cfg = normCfg(oaData);
    var pal = getPalette(cfg, stageMode);

    container.innerHTML = '';
    var root = document.createElement('div');
    root.className = 'oa-root';
    root.style.setProperty('--oa-accent', pal.accent);
    root.style.setProperty('--oa-bg', pal.bg);
    root.style.setProperty('--oa-grid', pal.gridLine);
    root.style.setProperty('--oa-ink', pal.ink);
    root.style.setProperty('--oa-ink-sub', pal.inkSub);

    root.innerHTML = '<style>' + SHARED_CSS + '</style>' + effect.html(cfg, pal);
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
