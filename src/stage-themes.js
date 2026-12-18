/* ============================================================================
   HaloStageThemes · 8 套艺术指导级舞台视觉主题引擎（彻底告别单一深蓝调）
   ----------------------------------------------------------------------------
   同时为 网页展示 (16 式) / 图片动画 (15 式) / 公众号回复模板 (8 式) 提供统一、
   高辨识度的多材质舞台背景、光斑氛围、纹理网格、文字对比度与卡片投影系统。

   模式：
     - auto     : ✨ 智能百变（每式动效呈现其专属策划的明亮/质感视觉世界，画廊拒绝千篇一律）
     - cream    : 🧈 奶油暖纸（暖白艺术纸 + 细点阵 + 焦糖暖光，小红书/杂志/Notion 质感）
     - studio   : 🤍 苹果棚拍（极简纯白影棚 + 柔光天棚 + 钛金中性灰，Apple Keynote 风格）
     - sunset   : 🍑 落日桃金（柔粉杏橙丝绸渐变 + 暖阳氛围光，活力 MG 展示）
     - mint     : 🌿 莫兰迪薄荷（清透森系薄荷奶白 + 冰雾呼吸光，清爽产品演示）
     - aurora   : 🔮 极光丁香（柔和丁香紫粉 + 珍珠微光，现代 Linear/Figma 浅色极光）
     - bauhaus  : 🎨 撞色波普（纯白画纸 + 包豪斯红黄蓝几何彩光 + 平面网格，强视觉冲击）
     - graphite : 🖤 质感碳黑（中性高级石墨碳黑 + 香槟暖白微光，零廉价发蓝，高定影院质感）
   ========================================================================== */
(function (global) {
  'use strict';

  var THEME_LIST = [
    { id: 'auto',     name: '智能百变', short: '百变', icon: '✨', swatch: 'conic-gradient(from 45deg,#F9D7B5,#E6D9FF,#CBEFE4,#FFD8C4,#F9D7B5)', dark: false },
    { id: 'cream',    name: '奶油暖纸', short: '奶油', icon: '🧈', swatch: 'linear-gradient(135deg,#FFF9F0,#EFE1CB)', dark: false },
    { id: 'studio',   name: '苹果棚拍', short: '棚拍', icon: '🤍', swatch: 'linear-gradient(135deg,#FFFFFF,#E3E8F0)', dark: false },
    { id: 'sunset',   name: '落日桃金', short: '落日', icon: '🍑', swatch: 'linear-gradient(135deg,#FFE8D6,#F7C4B6)', dark: false },
    { id: 'mint',     name: '莫兰迪薄荷', short: '薄荷', icon: '🌿', swatch: 'linear-gradient(135deg,#ECFBF5,#C8EADB)', dark: false },
    { id: 'aurora',   name: '极光丁香', short: '丁香', icon: '🔮', swatch: 'linear-gradient(135deg,#F3EEFF,#D7DFFF)', dark: false },
    { id: 'bauhaus',  name: '撞色波普', short: '波普', icon: '🎨', swatch: 'linear-gradient(135deg,#FF6B4A 0%,#FFD166 50%,#2563EB 100%)', dark: false },
    { id: 'graphite', name: '质感碳黑', short: '碳黑', icon: '🖤', swatch: 'linear-gradient(135deg,#27272A,#09090B)', dark: true },
  ];

  var THEMES = {
    cream: {
      id: 'cream', dark: false,
      accent: '#D97706', accent2: '#EA580C', accentSoft: 'rgba(217,119,6,0.16)', accentGlow: 'rgba(217,119,6,0.34)',
      bg: 'radial-gradient(ellipse 90% 78% at 18% 14%, #FFFDF8 0%, transparent 56%), radial-gradient(ellipse 76% 70% at 86% 86%, #F6DFC2 0%, transparent 62%), linear-gradient(150deg, #FBF6ED 0%, #F4E9D8 55%, #EFE0CA 100%)',
      orb1: 'radial-gradient(circle, rgba(251,191,36,0.22), transparent 68%)',
      orb2: 'radial-gradient(circle, rgba(244,114,82,0.16), transparent 68%)',
      pattern: 'dots',
      gridLine: 'rgba(120, 86, 48, 0.085)',
      dotColor: 'rgba(138, 96, 52, 0.22)',
      ink: '#231A12', inkSub: '#5C4A38', inkQuiet: '#8C7660',
      chromeBg: 'rgba(255, 251, 244, 0.96)', chromeBorder: 'rgba(120, 86, 48, 0.14)',
      chromeText: '#2B2016', chromeMuted: '#7E6A56',
      pillBg: 'rgba(255, 252, 246, 0.92)', pillBorder: 'rgba(148, 106, 62, 0.20)',
      cardShadow: '0 28px 68px rgba(84, 52, 20, 0.16), 0 6px 18px rgba(84, 52, 20, 0.08)',
      wireStroke: 'rgba(166, 98, 36, 0.72)', wireGlow: 'rgba(217, 119, 6, 0.26)',
      slabBg: 'linear-gradient(145deg, rgba(255,253,248,0.88), rgba(247,236,218,0.72))',
      slabBorder: 'rgba(166, 108, 48, 0.34)',
    },
    studio: {
      id: 'studio', dark: false,
      accent: '#2563EB', accent2: '#0F172A', accentSoft: 'rgba(37,99,235,0.13)', accentGlow: 'rgba(37,99,235,0.28)',
      bg: 'radial-gradient(ellipse 95% 75% at 50% 0%, #FFFFFF 0%, #F5F7FA 54%, #E6EBF2 100%)',
      orb1: 'radial-gradient(circle, rgba(148,163,184,0.18), transparent 68%)',
      orb2: 'radial-gradient(circle, rgba(96,165,250,0.12), transparent 68%)',
      pattern: 'grid',
      gridLine: 'rgba(15, 23, 42, 0.052)',
      dotColor: 'rgba(51, 65, 85, 0.16)',
      ink: '#0F172A', inkSub: '#475569', inkQuiet: '#8290A5',
      chromeBg: 'rgba(255, 255, 255, 0.97)', chromeBorder: 'rgba(15, 23, 42, 0.10)',
      chromeText: '#0F172A', chromeMuted: '#64748B',
      pillBg: 'rgba(255, 255, 255, 0.94)', pillBorder: 'rgba(15, 23, 42, 0.12)',
      cardShadow: '0 30px 72px rgba(15, 23, 42, 0.14), 0 6px 18px rgba(15, 23, 42, 0.07)',
      wireStroke: 'rgba(37, 99, 235, 0.68)', wireGlow: 'rgba(37, 99, 235, 0.24)',
      slabBg: 'linear-gradient(145deg, rgba(255,255,255,0.92), rgba(241,245,249,0.78))',
      slabBorder: 'rgba(37, 99, 235, 0.28)',
    },
    sunset: {
      id: 'sunset', dark: false,
      accent: '#E11D48', accent2: '#F97316', accentSoft: 'rgba(225,29,72,0.14)', accentGlow: 'rgba(249,115,22,0.34)',
      bg: 'radial-gradient(ellipse 84% 74% at 15% 18%, #FFF7F0 0%, transparent 58%), radial-gradient(ellipse 74% 68% at 88% 22%, #FFD6C9 0%, transparent 56%), radial-gradient(ellipse 82% 70% at 50% 100%, #FDE2C4 0%, transparent 64%), linear-gradient(145deg, #FFF5EC 0%, #FDE4D4 56%, #F9D2CC 100%)',
      orb1: 'radial-gradient(circle, rgba(251,113,133,0.24), transparent 68%)',
      orb2: 'radial-gradient(circle, rgba(251,146,60,0.22), transparent 68%)',
      pattern: 'dots',
      gridLine: 'rgba(159, 44, 62, 0.075)',
      dotColor: 'rgba(180, 58, 74, 0.20)',
      ink: '#2D1418', inkSub: '#6D3B44', inkQuiet: '#9C6B74',
      chromeBg: 'rgba(255, 249, 246, 0.96)', chromeBorder: 'rgba(180, 62, 78, 0.14)',
      chromeText: '#2D1418', chromeMuted: '#88515B',
      pillBg: 'rgba(255, 250, 247, 0.92)', pillBorder: 'rgba(225, 29, 72, 0.20)',
      cardShadow: '0 28px 68px rgba(154, 42, 58, 0.16), 0 6px 18px rgba(154, 42, 58, 0.08)',
      wireStroke: 'rgba(225, 29, 72, 0.68)', wireGlow: 'rgba(249, 115, 22, 0.28)',
      slabBg: 'linear-gradient(145deg, rgba(255,250,247,0.88), rgba(253,228,214,0.72))',
      slabBorder: 'rgba(225, 29, 72, 0.30)',
    },
    mint: {
      id: 'mint', dark: false,
      accent: '#0D9488', accent2: '#059669', accentSoft: 'rgba(13,148,136,0.15)', accentGlow: 'rgba(13,148,136,0.32)',
      bg: 'radial-gradient(ellipse 84% 74% at 20% 15%, #F7FFFC 0%, transparent 56%), radial-gradient(ellipse 76% 70% at 84% 84%, #C6EDE0 0%, transparent 60%), linear-gradient(148deg, #F0FAF6 0%, #DEF3EB 55%, #CEEADF 100%)',
      orb1: 'radial-gradient(circle, rgba(20,184,166,0.20), transparent 68%)',
      orb2: 'radial-gradient(circle, rgba(52,211,153,0.18), transparent 68%)',
      pattern: 'grid',
      gridLine: 'rgba(13, 96, 84, 0.068)',
      dotColor: 'rgba(13, 120, 106, 0.20)',
      ink: '#0D2622', inkSub: '#355B54', inkQuiet: '#648982',
      chromeBg: 'rgba(248, 254, 252, 0.96)', chromeBorder: 'rgba(13, 106, 94, 0.13)',
      chromeText: '#0D2622', chromeMuted: '#547A73',
      pillBg: 'rgba(252, 255, 254, 0.92)', pillBorder: 'rgba(13, 148, 136, 0.20)',
      cardShadow: '0 28px 66px rgba(10, 68, 58, 0.15), 0 6px 18px rgba(10, 68, 58, 0.08)',
      wireStroke: 'rgba(13, 148, 136, 0.72)', wireGlow: 'rgba(20, 184, 166, 0.28)',
      slabBg: 'linear-gradient(145deg, rgba(250,255,253,0.90), rgba(220,244,236,0.74))',
      slabBorder: 'rgba(13, 148, 136, 0.30)',
    },
    aurora: {
      id: 'aurora', dark: false,
      accent: '#7C3AED', accent2: '#EC4899', accentSoft: 'rgba(124,58,237,0.15)', accentGlow: 'rgba(124,58,237,0.32)',
      bg: 'radial-gradient(ellipse 84% 72% at 18% 16%, #FAF7FF 0%, transparent 56%), radial-gradient(ellipse 76% 68% at 86% 24%, #E3D7FF 0%, transparent 58%), radial-gradient(ellipse 78% 68% at 62% 94%, #D9ECFF 0%, transparent 62%), linear-gradient(146deg, #F5F2FF 0%, #EBE5FF 54%, #E0E8FF 100%)',
      orb1: 'radial-gradient(circle, rgba(167,139,250,0.26), transparent 68%)',
      orb2: 'radial-gradient(circle, rgba(244,114,182,0.18), transparent 68%)',
      pattern: 'dots',
      gridLine: 'rgba(91, 56, 178, 0.072)',
      dotColor: 'rgba(109, 68, 198, 0.20)',
      ink: '#1E1538', inkSub: '#4F4272', inkQuiet: '#7F73A1',
      chromeBg: 'rgba(252, 250, 255, 0.96)', chromeBorder: 'rgba(109, 68, 198, 0.14)',
      chromeText: '#1E1538', chromeMuted: '#6A5D8F',
      pillBg: 'rgba(253, 251, 255, 0.92)', pillBorder: 'rgba(124, 58, 237, 0.22)',
      cardShadow: '0 28px 70px rgba(64, 34, 132, 0.16), 0 6px 18px rgba(64, 34, 132, 0.08)',
      wireStroke: 'rgba(124, 58, 237, 0.72)', wireGlow: 'rgba(139, 92, 246, 0.30)',
      slabBg: 'linear-gradient(145deg, rgba(252,250,255,0.90), rgba(232,224,255,0.74))',
      slabBorder: 'rgba(124, 58, 237, 0.30)',
    },
    bauhaus: {
      id: 'bauhaus', dark: false,
      accent: '#FF4D2E', accent2: '#2563EB', accentSoft: 'rgba(255,77,46,0.16)', accentGlow: 'rgba(37,99,235,0.30)',
      bg: 'radial-gradient(circle at 8% 12%, rgba(255,209,102,0.34) 0%, transparent 34%), radial-gradient(circle at 92% 88%, rgba(59,130,246,0.22) 0%, transparent 36%), radial-gradient(circle at 90% 14%, rgba(255,77,46,0.18) 0%, transparent 30%), linear-gradient(145deg, #FAF8F2 0%, #F4F1E8 100%)',
      orb1: 'radial-gradient(circle, rgba(255,77,46,0.18), transparent 66%)',
      orb2: 'radial-gradient(circle, rgba(37,99,235,0.18), transparent 66%)',
      pattern: 'bauhaus',
      gridLine: 'rgba(24, 24, 27, 0.075)',
      dotColor: 'rgba(24, 24, 27, 0.22)',
      ink: '#18181B', inkSub: '#3F3F46', inkQuiet: '#71717A',
      chromeBg: 'rgba(255, 253, 248, 0.98)', chromeBorder: 'rgba(24, 24, 27, 0.16)',
      chromeText: '#18181B', chromeMuted: '#52525B',
      pillBg: 'rgba(255, 253, 248, 0.96)', pillBorder: 'rgba(24, 24, 27, 0.22)',
      cardShadow: '0 22px 54px rgba(24, 24, 27, 0.16), 8px 8px 0 rgba(24, 24, 27, 0.08)',
      wireStroke: 'rgba(24, 24, 27, 0.78)', wireGlow: 'rgba(255, 77, 46, 0.28)',
      slabBg: 'linear-gradient(145deg, rgba(255,254,250,0.94), rgba(246,242,232,0.82))',
      slabBorder: 'rgba(24, 24, 27, 0.26)',
    },
    graphite: {
      id: 'graphite', dark: true,
      accent: '#F59E0B', accent2: '#FDE68A', accentSoft: 'rgba(245,158,11,0.20)', accentGlow: 'rgba(245,158,11,0.44)',
      bg: 'radial-gradient(ellipse 84% 70% at 50% 18%, #272524 0%, #161515 54%, #0B0B0C 100%)',
      orb1: 'radial-gradient(circle, rgba(245,158,11,0.18), transparent 68%)',
      orb2: 'radial-gradient(circle, rgba(244,244,245,0.10), transparent 68%)',
      pattern: 'grid',
      gridLine: 'rgba(250, 245, 235, 0.055)',
      dotColor: 'rgba(250, 240, 220, 0.16)',
      ink: '#FAFAF9', inkSub: 'rgba(231, 229, 228, 0.74)', inkQuiet: 'rgba(168, 162, 158, 0.56)',
      chromeBg: 'rgba(28, 27, 27, 0.95)', chromeBorder: 'rgba(255, 255, 255, 0.11)',
      chromeText: 'rgba(245, 245, 244, 0.88)', chromeMuted: 'rgba(168, 162, 158, 0.65)',
      pillBg: 'rgba(28, 27, 27, 0.90)', pillBorder: 'rgba(255, 255, 255, 0.16)',
      cardShadow: '0 34px 86px rgba(0, 0, 0, 0.64), 0 8px 24px rgba(0, 0, 0, 0.42)',
      wireStroke: 'rgba(251, 191, 36, 0.78)', wireGlow: 'rgba(245, 158, 11, 0.36)',
      slabBg: 'linear-gradient(145deg, rgba(42,40,38,0.68), rgba(18,17,17,0.78))',
      slabBorder: 'rgba(251, 191, 36, 0.34)',
    },
  };

  /* 向后兼容旧版 light / dark 参数，同时在 auto 下读取每个动效专属的 defaultTheme */
  function resolveTheme(stageMode, fallbackThemeId, customAccent) {
    var key = String(stageMode || 'auto').toLowerCase();
    if (key === 'light') key = 'studio';
    else if (key === 'dark') key = 'graphite';
    else if (key === 'auto' || !THEMES[key]) {
      key = (fallbackThemeId && THEMES[fallbackThemeId]) ? fallbackThemeId : 'cream';
    }
    var base = THEMES[key] || THEMES.cream;
    var out = Object.assign({}, base);
    if (customAccent && key === 'studio') {
      out.accent = customAccent;
    }
    return out;
  }

  /* 生成统一的艺术化背景 CSS 覆盖层（叠加柔和光球与质感纹理） */
  function getBackdropCss() {
    return [
      '.hs-atmo{position:absolute;inset:0;pointer-events:none;overflow:hidden;z-index:0}',
      '.hs-orb-a{position:absolute;left:-120px;top:-110px;width:480px;height:480px;border-radius:50%;filter:blur(42px);opacity:.92}',
      '.hs-orb-b{position:absolute;right:-110px;bottom:-120px;width:460px;height:460px;border-radius:50%;filter:blur(46px);opacity:.88}',
      '.hs-pat-dots{position:absolute;inset:0;background-image:radial-gradient(var(--hs-dot) 1.15px,transparent 1.15px);background-size:24px 24px;opacity:.65}',
      '.hs-pat-grid{position:absolute;inset:0;background-image:linear-gradient(var(--hs-grid) 1px,transparent 1px),linear-gradient(90deg,var(--hs-grid) 1px,transparent 1px);background-size:36px 36px;opacity:.85}',
      '.hs-pat-bauhaus{position:absolute;inset:0;background-image:linear-gradient(var(--hs-grid) 1px,transparent 1px),linear-gradient(90deg,var(--hs-grid) 1px,transparent 1px);background-size:44px 44px;opacity:.72}',
      '.hs-pat-bauhaus::before{content:"";position:absolute;left:28px;top:24px;width:54px;height:54px;border-radius:50%;border:2.5px solid rgba(255,77,46,.32)}',
      '.hs-pat-bauhaus::after{content:"";position:absolute;right:34px;bottom:28px;width:42px;height:42px;border:2.5px solid rgba(37,99,235,.28);transform:rotate(18deg)}',
      '.wr-alpha .hs-atmo{display:none !important}',
    ].join('\n');
  }

  function buildBackdropHtml(theme) {
    var patCls = theme.pattern === 'dots' ? 'hs-pat-dots' : (theme.pattern === 'bauhaus' ? 'hs-pat-bauhaus' : 'hs-pat-grid');
    return '<div class="hs-atmo">'
      + '<div class="hs-orb-a" style="background:' + theme.orb1 + '"></div>'
      + '<div class="hs-orb-b" style="background:' + theme.orb2 + '"></div>'
      + '<div class="' + patCls + '"></div>'
      + '</div>';
  }

  function applyThemeVars(root, theme) {
    root.setAttribute('data-theme', theme.id);
    root.classList.toggle('hs-light', !theme.dark);
    root.classList.toggle('hs-dark', !!theme.dark);
    root.style.setProperty('--hs-bg', theme.bg);
    root.style.setProperty('--hs-grid', theme.gridLine);
    root.style.setProperty('--hs-dot', theme.dotColor);
    root.style.setProperty('--hs-accent', theme.accent);
    root.style.setProperty('--hs-accent2', theme.accent2 || theme.accent);
    root.style.setProperty('--hs-ink', theme.ink);
    root.style.setProperty('--hs-ink-sub', theme.inkSub);
    root.style.setProperty('--hs-wire', theme.wireStroke);
    root.style.setProperty('--hs-wire-glow', theme.wireGlow);
    root.style.setProperty('--hs-slab-bg', theme.slabBg);
    root.style.setProperty('--hs-slab-bd', theme.slabBorder);
  }

  global.HaloStageThemes = {
    LIST: THEME_LIST,
    THEMES: THEMES,
    resolve: resolveTheme,
    getBackdropCss: getBackdropCss,
    buildBackdropHtml: buildBackdropHtml,
    applyVars: applyThemeVars,
  };
})(typeof window !== 'undefined' ? window : globalThis);
