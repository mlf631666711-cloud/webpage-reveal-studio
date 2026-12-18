/* ============================================================================
   ImageElementParser · 图片语义元素自动拆解 + 干净底图重建 + 漫水去底抠像引擎
   ----------------------------------------------------------------------------
   零外部依赖（纯 HTML5 Canvas 2D），为「图片转动画」提供真正的元素级图层：
   1. 自动元素解析 autoParse(img)：
      - 采样边缘像素判定背景主色与背景均匀度（海报/平面设计 vs 实拍照片）；
      - 计算前景显著度（色差 + Sobel 边缘梯度），水平闭运算合并中英文词组；
      - 连通域标记 (CCL) + 智能合并提取 4–8 个独立语义元素，按版面位置自动标注角色
        (brand / headline / subhead / cta / badge / hero / accent / phone)。
   2. 干净底图重建 (Clean-Plate Background)：
      - 对海报/纯色/网格底图：采集无元素纯净背景块平铺修补，彻底消除文字与主体飞离后的残留重影；
      - 对实拍复杂图：基于外围 12px 环形像素柔焦扩散修补，呈现自然浅景深散景底图。
   3. 边框漫水去底抠像 (Border Flood-Fill Alpha Keying)：
      - 仅从每个元素裁切框的外围 1px 边界向内漫水去除背景色（保留卡片/按钮内部深色字迹！），
        并对边界做 1px 抗锯齿羽化，实现无方框接缝的真 3D 悬浮透明精灵图层。
   ========================================================================== */
(function (global) {
  'use strict';

  var COMPILE_CACHE = {};

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }

  /* 封面示例图（assets/demo-cover.jpg, 1024×768）的像素级精准元素定义 */
  var DEMO_COVER_ELEMENTS = [
    { id: 'brand',      role: 'brand',    label: 'HW 品牌标志',     x: 0.0460, y: 0.0440, w: 0.1880, h: 0.0780, z: 35,  cutMode: 'key',     keyTol: 44 },
    { id: 'title1',     role: 'headline', label: '主标题 · 任意网页链接', x: 0.0360, y: 0.2320, w: 0.4420, h: 0.1260, z: 68,  cutMode: 'key',     keyTol: 46 },
    { id: 'title2',     role: 'subhead',  label: '副标题 · 一键出大片',   x: 0.0460, y: 0.3540, w: 0.3920, h: 0.1140, z: 82,  cutMode: 'key',     keyTol: 46 },
    { id: 'urlbar',     role: 'cta',      label: 'URL 输入框 & 按钮',   x: 0.0360, y: 0.5040, w: 0.4360, h: 0.1120, z: 96,  cutMode: 'key',     keyTol: 40 },
    { id: 'badge25',    role: 'badge',    label: '25 种展示动效徽章',    x: 0.0440, y: 0.6460, w: 0.3440, h: 0.1360, z: 54,  cutMode: 'key',     keyTol: 42 },
    { id: 'meta_tag',   role: 'meta',     label: '技术规格角标',         x: 0.4700, y: 0.2500, w: 0.5020, h: 0.0720, z: 24,  cutMode: 'key',     keyTol: 34 },
    { id: 'hero_cards', role: 'hero',     label: '3D 多屏网页展台',      x: 0.4640, y: 0.2960, w: 0.5260, h: 0.5140, z: 48,  cutMode: 'key',     keyTol: 36, maskOut: { x: 0.8240, y: 0.5420, w: 0.1520, h: 0.3560, r: 16 } },
    { id: 'phone',      role: 'phone',    label: '前景悬浮手机端',       x: 0.8240, y: 0.5420, w: 0.1520, h: 0.3560, z: 148, cutMode: 'rounded', radius: 18 },
  ];

  function getDemoCoverElements() {
    return JSON.parse(JSON.stringify(DEMO_COVER_ELEMENTS));
  }

  /* 采样图片外围边界，估算背景主色 & 背景是否平滑/统一（平面海报 vs 实拍图） */
  function analyzeBackground(data, W, H) {
    var samples = [];
    var stepX = Math.max(2, Math.floor(W / 32));
    var stepY = Math.max(2, Math.floor(H / 24));
    for (var x = 4; x < W - 4; x += stepX) {
      samples.push([x, 6], [x, H - 7]);
    }
    for (var y = 6; y < H - 6; y += stepY) {
      samples.push([6, y], [W - 7, y]);
    }
    var rSum = 0, gSum = 0, bSum = 0;
    for (var i = 0; i < samples.length; i++) {
      var idx = (samples[i][1] * W + samples[i][0]) * 4;
      rSum += data[idx]; gSum += data[idx + 1]; bSum += data[idx + 2];
    }
    var n = Math.max(1, samples.length);
    var bgR = Math.round(rSum / n), bgG = Math.round(gSum / n), bgB = Math.round(bSum / n);

    var varSum = 0;
    for (var j = 0; j < samples.length; j++) {
      var idx2 = (samples[j][1] * W + samples[j][0]) * 4;
      var dist = Math.abs(data[idx2] - bgR) + Math.abs(data[idx2 + 1] - bgG) + Math.abs(data[idx2 + 2] - bgB);
      varSum += dist;
    }
    var avgVar = varSum / n;
    var lum = 0.299 * bgR + 0.587 * bgG + 0.114 * bgB;
    return {
      r: bgR, g: bgG, b: bgB,
      hex: '#' + [bgR, bgG, bgB].map(function (v) { return ('0' + v.toString(16)).slice(-2); }).join(''),
      isDark: lum < 128,
      avgVariance: avgVar,
      isUniformBg: avgVar < 52,
    };
  }

  /* 面向任意上传图片的自动连通域元素解析器 */
  function autoParseImage(img) {
    var W = img.naturalWidth || img.width || 1024;
    var H = img.naturalHeight || img.height || 768;
    var gw = 192;
    var gh = Math.max(96, Math.round(gw * (H / W)));

    var cv = document.createElement('canvas');
    cv.width = gw; cv.height = gh;
    var ctx = cv.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, gw, gh);
    var px = ctx.getImageData(0, 0, gw, gh).data;
    var bg = analyzeBackground(px, gw, gh);

    // 1. 计算显著前景掩码（背景色差 + 边缘强度）
    var mask = new Uint8Array(gw * gh);
    var thresh = bg.isUniformBg ? 34 : 62;
    for (var y = 1; y < gh - 1; y++) {
      for (var x = 1; x < gw - 1; x++) {
        var idx = (y * gw + x) * 4;
        var dist = Math.abs(px[idx] - bg.r) + Math.abs(px[idx + 1] - bg.g) + Math.abs(px[idx + 2] - bg.b);
        var idxL = (y * gw + x - 1) * 4, idxR = (y * gw + x + 1) * 4;
        var idxU = ((y - 1) * gw + x) * 4, idxD = ((y + 1) * gw + x) * 4;
        var gx = Math.abs(px[idxR] - px[idxL]) + Math.abs(px[idxR + 1] - px[idxL + 1]) + Math.abs(px[idxR + 2] - px[idxL + 2]);
        var gy = Math.abs(px[idxD] - px[idxU]) + Math.abs(px[idxD + 1] - px[idxU + 1]) + Math.abs(px[idxD + 2] - px[idxU + 2]);
        var edge = (gx + gy) * 0.25;
        if (dist > thresh || (!bg.isUniformBg && edge > 42 && dist > 26)) {
          mask[y * gw + x] = 1;
        }
      }
    }

    // 2. 水平膨胀（把同一行的中英文字符粘合成完整标题/按钮块，保留垂直行间距）
    var dil = new Uint8Array(gw * gh);
    for (var y2 = 1; y2 < gh - 1; y2++) {
      for (var x2 = 2; x2 < gw - 2; x2++) {
        if (mask[y2 * gw + x2]) {
          for (var dx = -3; dx <= 3; dx++) dil[y2 * gw + x2 + dx] = 1;
          dil[(y2 - 1) * gw + x2] = 1;
          dil[(y2 + 1) * gw + x2] = 1;
        }
      }
    }

    // 3. 连通域提取 (BFS)
    var visited = new Uint8Array(gw * gh);
    var boxes = [];
    var queue = new Int32Array(gw * gh);
    for (var sy = 2; sy < gh - 2; sy++) {
      for (var sx = 2; sx < gw - 2; sx++) {
        var p0 = sy * gw + sx;
        if (!dil[p0] || visited[p0]) continue;
        var head = 0, tail = 0;
        queue[tail++] = p0;
        visited[p0] = 1;
        var minX = sx, maxX = sx, minY = sy, maxY = sy, area = 0;
        while (head < tail) {
          var p = queue[head++];
          var cx = p % gw, cy = (p - cx) / gw;
          area++;
          if (cx < minX) minX = cx; if (cx > maxX) maxX = cx;
          if (cy < minY) minY = cy; if (cy > maxY) maxY = cy;
          var nb = [p - 1, p + 1, p - gw, p + gw];
          for (var k = 0; k < 4; k++) {
            var np = nb[k];
            if (np >= 0 && np < gw * gh && dil[np] && !visited[np]) {
              visited[np] = 1;
              queue[tail++] = np;
            }
          }
        }
        var bw = (maxX - minX + 1) / gw;
        var bh = (maxY - minY + 1) / gh;
        var boxArea = bw * bh;
        // 过滤极小噪点或整张图都被连成一整块的无效边框
        if (area >= 22 && bw >= 0.045 && bh >= 0.032 && boxArea < 0.72) {
          boxes.push({
            x: clamp(minX / gw - 0.008, 0.005, 0.94),
            y: clamp(minY / gh - 0.008, 0.005, 0.94),
            w: clamp(bw + 0.016, 0.04, 0.98),
            h: clamp(bh + 0.016, 0.035, 0.98),
            area: boxArea,
          });
        }
      }
    }

    // 4. 合并相互重叠或紧密嵌套的碎片
    boxes.sort(function (a, b) { return b.area - a.area; });
    var merged = [];
    for (var bi = 0; bi < boxes.length; bi++) {
      var cur = boxes[bi];
      var absorbed = false;
      for (var mi = 0; mi < merged.length; mi++) {
        var m = merged[mi];
        var ox = Math.max(0, Math.min(cur.x + cur.w, m.x + m.w) - Math.max(cur.x, m.x));
        var oy = Math.max(0, Math.min(cur.y + cur.h, m.y + m.h) - Math.max(cur.y, m.y));
        var inter = ox * oy;
        if (inter > Math.min(cur.w * cur.h, m.w * m.h) * 0.38) {
          var nx1 = Math.min(cur.x, m.x), ny1 = Math.min(cur.y, m.y);
          var nx2 = Math.max(cur.x + cur.w, m.x + m.w), ny2 = Math.max(cur.y + cur.h, m.y + m.h);
          m.x = nx1; m.y = ny1; m.w = nx2 - nx1; m.h = ny2 - ny1; m.area = m.w * m.h;
          absorbed = true;
          break;
        }
      }
      if (!absorbed) merged.push(cur);
    }

    // 若实拍图没有明显孤立物体（解析少于 3 块），自动回退到「构图黄金四分语义块」
    if (merged.length < 3) {
      merged = [
        { x: 0.05, y: 0.06, w: 0.36, h: 0.14, area: 0.05 },
        { x: 0.05, y: 0.24, w: 0.44, h: 0.26, area: 0.11 },
        { x: 0.05, y: 0.56, w: 0.38, h: 0.24, area: 0.09 },
        { x: 0.48, y: 0.16, w: 0.47, h: 0.68, area: 0.32 },
      ];
    }

    // 取前 7 个最具表现力的区域并按阅读顺序（先左后右、从上到下）排序
    merged.sort(function (a, b) { return b.area - a.area; });
    merged = merged.slice(0, 7);
    merged.sort(function (a, b) {
      var colA = a.x > 0.45 ? 1 : 0;
      var colB = b.x > 0.45 ? 1 : 0;
      if (colA !== colB) return colA - colB;
      return a.y - b.y;
    });

    // 5. 自动赋予语义角色与 3D 景深 Z 值
    var heroAssigned = false;
    var elements = merged.map(function (b, idx) {
      var role = 'badge';
      var label = '视觉元素 ' + (idx + 1);
      var z = 45 + (idx % 4) * 24;
      var cutMode = bg.isUniformBg ? 'key' : 'rounded';
      if (!heroAssigned && b.area >= 0.14) {
        role = 'hero'; label = '核心主视觉'; z = 78; heroAssigned = true;
      } else if (b.y < 0.16 && b.h < 0.14) {
        role = 'brand'; label = '顶部标志 / 角标'; z = 36;
      } else if (b.w / b.h > 2.2 && b.y < 0.46) {
        role = idx <= 1 ? 'headline' : 'subhead';
        label = role === 'headline' ? '主标题文字' : '副标题文案';
        z = role === 'headline' ? 68 : 82;
      } else if (b.w / b.h > 2.2 && b.y >= 0.46) {
        role = 'cta'; label = '交互条 / 按钮'; z = 95;
      } else if (b.x > 0.72 && b.h > 0.25) {
        role = 'phone'; label = '前景聚焦主体'; z = 135; cutMode = 'rounded';
      }
      return {
        id: 'el-' + (idx + 1),
        role: role,
        label: label,
        x: +clamp(b.x, 0, 0.95).toFixed(4),
        y: +clamp(b.y, 0, 0.95).toFixed(4),
        w: +clamp(b.w, 0.04, 1 - b.x).toFixed(4),
        h: +clamp(b.h, 0.04, 1 - b.y).toFixed(4),
        z: z,
        cutMode: cutMode,
        keyTol: 40,
        radius: 14,
      };
    });

    return { bg: bg, elements: elements };
  }

  /* 2× 高清超分 + 亮度通道防振铃 USM 锐化（零色边、不放大底噪、专为文字与 UI 清晰度优化） */
  function buildEnhancedMaster(img, sharpnessMode) {
    var srcW = img.naturalWidth || img.width || 1024;
    var srcH = img.naturalHeight || img.height || 768;
    var mode = sharpnessMode || 'hd'; // 'off' | 'hd' | 'ultra'

    // 目标超分倍率：中小图自动 2× 超分（封顶 2400px 兼顾 4K 清晰度与内存速度）；大图保持原分辨率
    var maxDim = Math.max(srcW, srcH);
    var scale = 1;
    if (mode !== 'off') {
      if (maxDim <= 1300) scale = 2;
      else if (maxDim < 2000) scale = Math.min(2, 2400 / maxDim);
    }
    var W = Math.round(srcW * scale);
    var H = Math.round(srcH * scale);

    var cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    var ctx = cv.getContext('2d', { willReadFrequently: true });
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, W, H);

    if (mode !== 'off') {
      var imgData = ctx.getImageData(0, 0, W, H);
      var d = imgData.data;
      var len = W * H;
      var lum = new Float32Array(len);
      for (var i = 0, p = 0; i < len; i++, p += 4) {
        lum[i] = 0.299 * d[p] + 0.587 * d[p + 1] + 0.114 * d[p + 2];
      }

      // 两档参数：'hd' 自然通透不生硬；'ultra' 极致印刷级锐利
      var amount = mode === 'ultra' ? 1.18 : 0.78;
      var thresh = mode === 'ultra' ? 3.5 : 5.5;
      var maxDelta = mode === 'ultra' ? 42 : 30;

      for (var y = 1; y < H - 1; y++) {
        var row = y * W;
        var rowU = row - W;
        var rowD = row + W;
        for (var x = 1; x < W - 1; x++) {
          var idx = row + x;
          var c = lum[idx];
          var l = lum[idx - 1], r = lum[idx + 1];
          var u = lum[rowU + x], dn = lum[rowD + x];
          var ul = lum[rowU + x - 1], ur = lum[rowU + x + 1];
          var dl = lum[rowD + x - 1], dr = lum[rowD + x + 1];

          // 3×3 高斯核局部均值（细节提取）
          var blur = (c * 4 + (l + r + u + dn) * 2 + (ul + ur + dl + dr)) * 0.0625;
          var diff = c - blur;
          var adiff = diff < 0 ? -diff : diff;
          if (adiff <= thresh) continue;

          // 软门限扣除噪点并按局部极值防白边振铃
          var eff = (diff > 0 ? (adiff - thresh) : -(adiff - thresh)) * amount;
          if (eff > maxDelta) eff = maxDelta;
          else if (eff < -maxDelta) eff = -maxDelta;

          var locMin = Math.min(c, l, r, u, dn);
          var locMax = Math.max(c, l, r, u, dn);
          var target = c + eff;
          var margin = mode === 'ultra' ? 14 : 9;
          if (target > locMax + margin) eff = (locMax + margin) - c;
          else if (target < locMin - margin) eff = (locMin - margin) - c;

          var pi = idx * 4;
          var nr = d[pi] + eff;
          var ng = d[pi + 1] + eff;
          var nb = d[pi + 2] + eff;
          d[pi]     = nr < 0 ? 0 : (nr > 255 ? 255 : nr);
          d[pi + 1] = ng < 0 ? 0 : (ng > 255 ? 255 : ng);
          d[pi + 2] = nb < 0 ? 0 : (nb > 255 ? 255 : nb);
        }
      }
      ctx.putImageData(imgData, 0, 0);
    }

    return { canvas: cv, width: W, height: H, scale: scale };
  }

  /* 在高清主画布上构建干净底图（无损 PNG + 局部边缘渐变修补，告别暗块接缝与二次 JPEG 压缩模糊） */
  function buildCleanBackground(srcCanvas, elements, bg) {
    var W = srcCanvas.width;
    var H = srcCanvas.height;
    var cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    var ctx = cv.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(srcCanvas, 0, 0, W, H);

    if (bg.isUniformBg) {
      var fullData = ctx.getImageData(0, 0, W, H);
      var px = fullData.data;

      // 对每个元素框，按其紧邻四周外圈像素做双线性边缘渐变插值修补，完美贴合原图暗角与渐变
      for (var i = 0; i < elements.length; i++) {
        var el = elements[i];
        var rx = Math.max(2, Math.floor(el.x * W) - 2);
        var ry = Math.max(2, Math.floor(el.y * H) - 2);
        var rw = Math.min(W - 2 - rx, Math.ceil(el.w * W) + 4);
        var rh = Math.min(H - 2 - ry, Math.ceil(el.h * H) + 4);
        if (rw <= 2 || rh <= 2) continue;

        // 采样上下左右外缘背景色（仅取接近背景主色的像素，避免被相邻元素污染）
        var topRow = new Float32Array(rw * 3);
        var botRow = new Float32Array(rw * 3);
        var leftCol = new Float32Array(rh * 3);
        var rightCol = new Float32Array(rh * 3);

        var sampleSafe = function (sx, sy) {
          var p = (clamp(sy, 0, H - 1) * W + clamp(sx, 0, W - 1)) * 4;
          var dist = Math.abs(px[p] - bg.r) + Math.abs(px[p + 1] - bg.g) + Math.abs(px[p + 2] - bg.b);
          if (dist < 68) return [px[p], px[p + 1], px[p + 2]];
          return [bg.r, bg.g, bg.b];
        };

        for (var x = 0; x < rw; x++) {
          var st = sampleSafe(rx + x, ry - 2);
          var sb = sampleSafe(rx + x, ry + rh + 1);
          topRow[x * 3] = st[0]; topRow[x * 3 + 1] = st[1]; topRow[x * 3 + 2] = st[2];
          botRow[x * 3] = sb[0]; botRow[x * 3 + 1] = sb[1]; botRow[x * 3 + 2] = sb[2];
        }
        for (var y = 0; y < rh; y++) {
          var sl = sampleSafe(rx - 2, ry + y);
          var sr = sampleSafe(rx + rw + 1, ry + y);
          leftCol[y * 3] = sl[0]; leftCol[y * 3 + 1] = sl[1]; leftCol[y * 3 + 2] = sl[2];
          rightCol[y * 3] = sr[0]; rightCol[y * 3 + 1] = sr[1]; rightCol[y * 3 + 2] = sr[2];
        }

        for (var yy = 0; yy < rh; yy++) {
          var fy = yy / Math.max(1, rh - 1);
          var l3 = yy * 3;
          for (var xx = 0; xx < rw; xx++) {
            var fx = xx / Math.max(1, rw - 1);
            var t3 = xx * 3;
            var pOut = ((ry + yy) * W + (rx + xx)) * 4;
            for (var c = 0; c < 3; c++) {
              var vTB = topRow[t3 + c] * (1 - fy) + botRow[t3 + c] * fy;
              var vLR = leftCol[l3 + c] * (1 - fx) + rightCol[l3 + c] * fx;
              px[pOut + c] = Math.round((vTB + vLR) * 0.5);
            }
          }
        }
      }
      ctx.putImageData(fullData, 0, 0);
    } else {
      // 实拍复杂图：用高斯柔焦版本作为元素区域修补底图，3D 悬浮时呈自然散景
      var blurCv = document.createElement('canvas');
      blurCv.width = W; blurCv.height = H;
      var bCtx = blurCv.getContext('2d');
      bCtx.filter = 'blur(24px) brightness(0.76)';
      bCtx.drawImage(srcCanvas, 0, 0, W, H);
      for (var j = 0; j < elements.length; j++) {
        var el3 = elements[j];
        var x0 = Math.max(0, Math.floor(el3.x * W) - 4);
        var y0 = Math.max(0, Math.floor(el3.y * H) - 4);
        var w0 = Math.min(W - x0, Math.ceil(el3.w * W) + 8);
        var h0 = Math.min(H - y0, Math.ceil(el3.h * H) + 8);
        ctx.drawImage(blurCv, x0, y0, w0, h0, x0, y0, w0, h0);
      }
    }
    return cv.toDataURL('image/png');
  }

  /* 边框漫水去底抠像（基于 2× 超清主画布 + 返回精准像素对齐归一化坐标，彻底消除子像素拉伸模糊） */
  function extractElementSprite(srcCanvas, el, bg, scaleFactor) {
    var W = srcCanvas.width;
    var H = srcCanvas.height;
    var sc = scaleFactor || 1;
    var sx = Math.max(0, Math.floor(el.x * W));
    var sy = Math.max(0, Math.floor(el.y * H));
    var sw = Math.max(4, Math.min(W - sx, Math.ceil(el.w * W)));
    var sh = Math.max(4, Math.min(H - sy, Math.ceil(el.h * H)));

    var cv = document.createElement('canvas');
    cv.width = sw; cv.height = sh;
    var ctx = cv.getContext('2d', { willReadFrequently: true });

    if (el.cutMode === 'rounded') {
      var r = Math.min((el.radius || 16) * sc, sw * 0.25, sh * 0.25);
      ctx.beginPath();
      ctx.moveTo(r, 0);
      ctx.arcTo(sw, 0, sw, sh, r);
      ctx.arcTo(sw, sh, 0, sh, r);
      ctx.arcTo(0, sh, 0, 0, r);
      ctx.arcTo(0, 0, sw, 0, r);
      ctx.closePath();
      ctx.clip();
    }
    ctx.drawImage(srcCanvas, sx, sy, sw, sh, 0, 0, sw, sh);

    // 若指定了 maskOut（如右侧窗口需镂空前景手机重叠区，避免手机在 3D 中出现双影）
    if (el.maskOut) {
      var mo = el.maskOut;
      var mx = Math.round(mo.x * W) - sx;
      var my = Math.round(mo.y * H) - sy;
      var mw = Math.round(mo.w * W);
      var mh = Math.round(mo.h * H);
      var mr = (mo.r || 14) * sc;
      ctx.save();
      ctx.globalCompositeOperation = 'destination-out';
      ctx.beginPath();
      ctx.moveTo(mx + mr, my);
      ctx.arcTo(mx + mw, my, mx + mw, my + mh, mr);
      ctx.arcTo(mx + mw, my + mh, mx, my + mh, mr);
      ctx.arcTo(mx, my + mh, mx, my, mr);
      ctx.arcTo(mx, my, mx + mw, my, mr);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // 边框漫水去底抠像（仅对统一底图 & cutMode === 'key'）
    if (el.cutMode === 'key' && bg.isUniformBg) {
      var imgData = ctx.getImageData(0, 0, sw, sh);
      var d = imgData.data;
      var tol = el.keyTol || 42;
      var softTol = tol + 24;
      var bgR = bg.r, bgG = bg.g, bgB = bg.b;

      var vis = new Uint8Array(sw * sh);
      var q = new Int32Array(sw * sh);
      var head = 0, tail = 0;

      function isBg(p) {
        var i = p * 4;
        if (d[i + 3] === 0) return true;
        var dist = Math.abs(d[i] - bgR) + Math.abs(d[i + 1] - bgG) + Math.abs(d[i + 2] - bgB);
        return dist <= tol;
      }

      // 将裁切框 4 条外边入队作为漫水起点
      for (var bx = 0; bx < sw; bx++) {
        var pTop = bx, pBot = (sh - 1) * sw + bx;
        if (!vis[pTop] && isBg(pTop)) { vis[pTop] = 1; q[tail++] = pTop; }
        if (!vis[pBot] && isBg(pBot)) { vis[pBot] = 1; q[tail++] = pBot; }
      }
      for (var by = 1; by < sh - 1; by++) {
        var pL = by * sw, pR = by * sw + sw - 1;
        if (!vis[pL] && isBg(pL)) { vis[pL] = 1; q[tail++] = pL; }
        if (!vis[pR] && isBg(pR)) { vis[pR] = 1; q[tail++] = pR; }
      }

      // 4-邻域 BFS 漫水
      while (head < tail) {
        var cur = q[head++];
        d[cur * 4 + 3] = 0;
        var cx = cur % sw, cy = (cur - cx) / sw;
        if (cx > 0) { var p1 = cur - 1; if (!vis[p1] && isBg(p1)) { vis[p1] = 1; q[tail++] = p1; } }
        if (cx < sw - 1) { var p2 = cur + 1; if (!vis[p2] && isBg(p2)) { vis[p2] = 1; q[tail++] = p2; } }
        if (cy > 0) { var p3 = cur - sw; if (!vis[p3] && isBg(p3)) { vis[p3] = 1; q[tail++] = p3; } }
        if (cy < sh - 1) { var p4 = cur + sw; if (!vis[p4] && isBg(p4)) { vis[p4] = 1; q[tail++] = p4; } }
      }

      // 对与透明像素相邻的 1px 边缘做柔化抗锯齿，消灭黑边锯齿
      for (var py = 1; py < sh - 1; py++) {
        for (var px2 = 1; px2 < sw - 1; px2++) {
          var p = py * sw + px2;
          if (vis[p]) continue;
          if (vis[p - 1] || vis[p + 1] || vis[p - sw] || vis[p + sw]) {
            var ii = p * 4;
            var dist2 = Math.abs(d[ii] - bgR) + Math.abs(d[ii + 1] - bgG) + Math.abs(d[ii + 2] - bgB);
            if (dist2 < softTol) {
              var a = Math.round(255 * clamp((dist2 - tol * 0.5) / (softTol - tol * 0.5), 0.08, 1));
              d[ii + 3] = Math.min(d[ii + 3], a);
            }
          }
        }
      }
      ctx.putImageData(imgData, 0, 0);
    }

    return {
      spriteSrc: cv.toDataURL('image/png'),
      cx: sx / W,
      cy: sy / H,
      cw: sw / W,
      ch: sh / H,
    };
  }

  /* 同步/异步编译图片图层（带缓存，切换 24 式动效零重复计算） */
  function compileMediaLayers(media, imgObj) {
    if (!media || !media.src) return null;
    var elements = Array.isArray(media.elements) && media.elements.length
      ? media.elements
      : (media.id === 'demo-cover' ? getDemoCoverElements() : null);
    var sharpness = media.sharpness || 'hd';

    var cacheKey = (media.id || 'm') + '|' + sharpness + '|' + (media.src.length) + '|' + JSON.stringify(elements || 'auto');
    if (COMPILE_CACHE[cacheKey]) return COMPILE_CACHE[cacheKey];

    // 需要已加载的 HTMLImageElement
    var img = imgObj;
    if (!img) {
      img = new Image();
      img.src = media.src;
    }
    if (!img.complete || !(img.naturalWidth || img.width)) {
      return null;
    }

    var W = img.naturalWidth || img.width || 1024;
    var H = img.naturalHeight || img.height || 768;
    var tmp = document.createElement('canvas');
    tmp.width = Math.min(256, W);
    tmp.height = Math.max(64, Math.round(tmp.width * (H / W)));
    var tCtx = tmp.getContext('2d', { willReadFrequently: true });
    tCtx.drawImage(img, 0, 0, tmp.width, tmp.height);
    var bg = analyzeBackground(tCtx.getImageData(0, 0, tmp.width, tmp.height).data, tmp.width, tmp.height);

    if (!elements) {
      var parsed = autoParseImage(img);
      elements = parsed.elements;
      media.elements = elements;
    }

    var master = buildEnhancedMaster(img, sharpness);
    var maskEls = elements.filter(function (el) { return el.role === 'mask' || el.role === 'blur'; });
    var visibleEls = elements.filter(function (el) { return el.role !== 'mask' && el.role !== 'blur'; });
    // 若用户添加了隐私遮罩/模糊打码，直接在母版画布上无痕擦除或柔焦，使全部 24 式图片动效同步隐藏
    if (maskEls.length) {
      var mCtx = master.canvas.getContext('2d', { willReadFrequently: true });
      var MW = master.canvas.width, MH = master.canvas.height;
      var blurEls = maskEls.filter(function (el) { return el.role === 'blur'; });
      if (blurEls.length) {
        var bCv = document.createElement('canvas');
        bCv.width = MW; bCv.height = MH;
        var bCtx = bCv.getContext('2d');
        bCtx.filter = 'blur(' + Math.max(12, Math.round(MW * 0.016)) + 'px)';
        bCtx.drawImage(master.canvas, 0, 0, MW, MH);
        blurEls.forEach(function (el) {
          var rx = Math.max(0, Math.floor(el.x * MW));
          var ry = Math.max(0, Math.floor(el.y * MH));
          var rw = Math.max(4, Math.min(MW - rx, Math.ceil(el.w * MW)));
          var rh = Math.max(4, Math.min(MH - ry, Math.ceil(el.h * MH)));
          mCtx.drawImage(bCv, rx, ry, rw, rh, rx, ry, rw, rh);
        });
      }
      var solidMasks = maskEls.filter(function (el) { return el.role === 'mask'; });
      if (solidMasks.length) {
        // 用局部边界插值擦除主画布上的遮罩区域（纯像素级，无需异步加载）
        var fd = mCtx.getImageData(0, 0, MW, MH);
        var px = fd.data;
        solidMasks.forEach(function (el) {
          var rx = Math.max(2, Math.floor(el.x * MW));
          var ry = Math.max(2, Math.floor(el.y * MH));
          var rw = Math.max(4, Math.min(MW - rx - 2, Math.ceil(el.w * MW)));
          var rh = Math.max(4, Math.min(MH - ry - 2, Math.ceil(el.h * MH)));
          var sampleAt = function (sx, sy) {
            sx = Math.max(0, Math.min(MW - 1, sx));
            sy = Math.max(0, Math.min(MH - 1, sy));
            var p = (sy * MW + sx) * 4;
            return [px[p], px[p + 1], px[p + 2]];
          };
          for (var yy = 0; yy < rh; yy++) {
            var fy = yy / Math.max(1, rh - 1);
            var sl = sampleAt(rx - 2, ry + yy), sr = sampleAt(rx + rw + 1, ry + yy);
            for (var xx = 0; xx < rw; xx++) {
              var fx = xx / Math.max(1, rw - 1);
              var st = sampleAt(rx + xx, ry - 2), sb = sampleAt(rx + xx, ry + rh + 1);
              var po = ((ry + yy) * MW + (rx + xx)) * 4;
              for (var c = 0; c < 3; c++) {
                px[po + c] = Math.round(((st[c] * (1 - fy) + sb[c] * fy) + (sl[c] * (1 - fx) + sr[c] * fx)) * 0.5);
              }
            }
          }
        });
        mCtx.putImageData(fd, 0, 0);
      }
    }
    var enhancedSrc = (sharpness === 'off' && !maskEls.length) ? media.src : master.canvas.toDataURL('image/png');
    var cleanBgSrc = buildCleanBackground(master.canvas, visibleEls, bg);
    var layers = visibleEls.map(function (el) {
      var sp = extractElementSprite(master.canvas, el, bg, master.scale);
      return Object.assign({}, el, {
        spriteSrc: sp.spriteSrc,
        cx: sp.cx,
        cy: sp.cy,
        cw: sp.cw,
        ch: sp.ch,
      });
    });

    var compiled = {
      width: W,
      height: H,
      hdWidth: master.width,
      hdHeight: master.height,
      scale: master.scale,
      sharpness: sharpness,
      bg: bg,
      enhancedSrc: enhancedSrc,
      cleanBgSrc: cleanBgSrc,
      layers: layers,
      elements: elements,
    };
    COMPILE_CACHE[cacheKey] = compiled;
    return compiled;
  }

  function prepareMediaAsync(media) {
    return new Promise(function (resolve) {
      if (!media || !media.src) { resolve(null); return; }
      var img = new Image();
      img.onload = function () {
        media.width = img.naturalWidth || media.width || 1024;
        media.height = img.naturalHeight || media.height || 768;
        var compiled = compileMediaLayers(media, img);
        resolve(compiled);
      };
      img.onerror = function () { resolve(null); };
      img.src = media.src;
    });
  }

  function clearCache() { COMPILE_CACHE = {}; }

  global.ImageElementParser = {
    getDemoCoverElements: getDemoCoverElements,
    autoParseImage: autoParseImage,
    compileMediaLayers: compileMediaLayers,
    prepareMediaAsync: prepareMediaAsync,
    clearCache: clearCache,
  };
})(typeof window !== 'undefined' ? window : globalThis);
