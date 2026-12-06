# Halo Stage · 网页展示动画工作台 (`webpage-reveal-studio`)

> **零外部依赖** · 输入任意网页链接，自动无损采集 2× Retina 实屏、无字组件骨架与真实 DOM 坐标，一键生成 **25 式 60fps 确定性网页展示动效**，支持全页可视化自定义高光展示区、多点聚焦框拖拽改字、单动效独立 HTML 导出与 **4K / 1080P MP4 / 带 Alpha 透明底 MOV** 逐帧渲染。

[![✨ 在线动效预览界面 · 立即体验 25 式动效](https://img.shields.io/badge/%E2%9C%A8_%E5%9C%A8%E7%BA%BF%E5%8A%A8%E6%95%88%E9%A2%84%E8%A7%88%E7%95%8C%E9%9D%A2-Live_Demo-0ea5a4?style=for-the-badge)](https://mlf631666711-cloud.github.io/webpage-reveal-studio/)

[![点击打开在线 25 式网页展示动效预览界面](docs/demo-wireframe-reveal.webp)](https://mlf631666711-cloud.github.io/webpage-reveal-studio/)

## 🌐 在线动效预览界面

无需安装任何环境，直接点击进入 GitHub Pages 在线工作台体验全部 **25 式 60fps 网页展示动效**：

👉 **[https://mlf631666711-cloud.github.io/webpage-reveal-studio/](https://mlf631666711-cloud.github.io/webpage-reveal-studio/)**

- 支持 5 大分类丝滑切换、悬停实时预览、全屏演示与时间轴逐帧拖拽；
- 支持浅色 / 深色液态玻璃主题切换、自定义全页高光展示区、拖拽调整多点聚焦框文字与透明底棋盘格预览；
- 本地运行 `node server.mjs` 即可输入任意网址实时采集并导出 4K / 1080P MP4 或带 Alpha 透明底 MOV 视频。

## ✨ 核心特性

- **零依赖纯原生架构**：仅需 Node.js（22+ 内置 `WebSocket` 与 `fetch`）与本机 Chrome/Edge，无需 `npm install` 即可运行；编译生成的 `index.html` 可离线双击即播。
- **25 式 5 大分类动效矩阵（每帧 `tick(root, t)` 纯函数驱动）**：
  - **线框美学（21–25）**：致敬并拓展 `willdphan/willphan-skills` 建筑俯仰发光线框体系，覆盖 3D 厚壁玻璃落板、蓝图激光扫描、CAD 爆炸分层、X-Ray 射线局部实化与双面水晶翻转，全系支持丝滑显影过渡与尾段回正全幅。
  - **创意展示（16–20）**：三折立体折纸、空间光窗双翼视差、暗房快门显影、旗舰硬件双端倒影、液态折射晶幕高光。
  - **拆解拼装（11–15）**：采集真实无字骨架层（`desktop-skeleton.png`）与 DOM 组件/逐行文字坐标，实现整页打字机、骨架先拼+文字 3D 飞入、积木磁吸、图层逐亮、全息光束建构。
  - **电影运镜（06–10）**：3D 推轨多点换焦、微距移轴景深巡航、弧轨环绕物理扫光、2.1× 原生无虚放大镜、希区柯克变焦与变速冲击。
  - **展开入场（01–05）**：链接入框聚光展屏、3D 倾角折翼展平、七叶百叶折幕、等距分层破面展阅、杂志标题让位胶片推入。
- **液态玻璃双主题工作台（Light Halo / Night Deep-Teal）**：
  - 三层通透度液态玻璃质感、弹簧滑动分组胶囊、深墨绿反色节拍检视卡、`⌘K` 快速跳转面板、已采网页在线切换与安全二次确认删除。
- **全页高光展示导演台（告别随机滚动）**：
  - 采集任意网页后自动弹出整页长卷可视化框选器，自由拖拽框选你想重点展示的高光区并填写标题/解说词，右侧实时预览 2× 细节卡片，一键同步驱动全部 25 式动效。
- **多点聚焦框精准定位与自定义文字**：
  - 支持直接拖拽/缩放首屏 3 个聚焦框、一键开启 `DOM 组件吸附` 1:1 贴合真实区块、自由修改框内标签文字（留空则隐藏标签）。
- **超清无损画质与物理光学扫光**：
  - 全链路 2× Retina 无损 PNG（`2880×1800`）+ 大屏原生 `CSS zoom` 物理像素重光栅化，彻底消灭缩放发虚；内置 4 层物理棚拍玻璃扫光（柔光漫反射 + 菲涅尔主副锐芯 + 镀膜色散 + 金属边框追光）。

![液态玻璃画廊与高光导演台](docs/preview-gallery.png)

## 🚀 快速开始

### 方式一：启动本地液态玻璃工作台（推荐）

```bash
node server.mjs
```
（Windows 用户也可直接双击 `启动工作台.bat`）

随后在浏览器打开 `http://127.0.0.1:4188`：
1. 在顶栏粘贴任意网页链接，点击 **「获取网页并生成」**；
2. 采集完成后在弹出的 **「✨ 全页高光展示区」** 框选你想重点展示的区域与标题；
3. 浏览/预览全部 25 式动效，支持一键导出单动效自包含 HTML，或在左侧列表自由切换/删除已采网页。

### 方式二：命令行一键采集并构建离线单文件

```bash
# 采集任意网页并自动生成离线可双击打开的 index.html
node capture.mjs https://github.com/Wireless-TAG-Maker/ESP-CarPlay --build

# 指定深色或浅色采集模式
node capture.mjs https://example.com --theme=dark --build

# 使用已有采集记录重新构建 index.html
node build.mjs [slug]
```

### 方式三：渲染导出 4K / 1080P MP4 或带 Alpha 透明底 MOV 视频（需本机安装 `ffmpeg`）

既可直接在工作台右侧检视卡点击 **「🎬 渲染视频」** 可视化选择格式、分辨率、帧率并在舞台实时预览透明底棋盘格，也可在命令行一键渲染：

```bash
# 导出 1080P 60fps 高清通用 MP4
node export-video.mjs --effect=willphan-wireframe-reveal --res=1080p --format=mp4 --fps=60

# 导出 4K UHD (3840×2160) Apple ProRes 4444 MOV（带 Alpha 透明底，剪映/PR/AE/FCP 拖入即抠底）
node export-video.mjs --effect=willphan-wireframe-reveal --res=4k --format=mov-alpha --fps=60

# 导出 1080P QuickTime Animation MOV（无损 ARGB Alpha 透明底）
node export-video.mjs --effect=21 --res=1080p --format=mov-qtrle --fps=60
```

| 导出格式参数 | 容器 / 编码 | 透明通道 | 适用场景 |
| :--- | :--- | :---: | :--- |
| `--format=mp4` | MP4 / H.264 (`yuv420p`) | 否 | B 站 / 小红书 / 网页 / PPT 直接播放 |
| `--format=mov-alpha` | MOV / ProRes 4444 (`yuva444p10le`) | **16-bit Alpha** | Premiere / AE / Final Cut / 剪映专业叠加抠底 |
| `--format=mov-qtrle` | MOV / Animation (`argb`) | **无损 Alpha** | 轻快无损 UI 动效透明素材叠加 |
| `--format=mov` | MOV / ProRes 422 HQ (`yuv422p10le`) | 否 | 10-bit 广播级高码率后期母版 |

![4K 与带 Alpha 透明底视频导出弹层](docs/preview-export.png)

## 📁 目录结构

```text
webpage-reveal-studio/
├── capture.mjs          # 零依赖 Chrome CDP 采集与 DOM 深度拆解引擎
├── build.mjs            # 单文件展示页编译器（打包为离线 index.html）
├── server.mjs           # 本地液态玻璃工作台服务（含在线采集/高光/聚焦/删除/渲染 API）
├── export-video.mjs     # 确定性 4K/1080P MP4 与带 Alpha 透明底 MOV 渲染器
├── src/
│   ├── animations.js    # 25 式纯函数动效引擎 + 光学扫光 + 全页高光裁切内核
│   └── studio-template.html # 液态玻璃工作台模板（含高光导演台 & 聚焦框编辑器）
├── promo-film.html      # Halo WebStage 32s 宣传短片源码
├── sfx/                 # 宣传短片音效素材
├── docs/                # README 动效预览动图与界面截图
├── index.html           # 在线 GitHub Pages & 离线双击演示页
└── 启动工作台.bat        # Windows 一键启动脚本
```

## 🙏 致谢与灵感

- 线框美学动效系列（21–25）致敬开源项目 [willdphan/willphan-skills](https://github.com/willdphan/willphan-skills)（`ui-wireframe-reveal`）。

## 📄 License

[MIT](./LICENSE)
