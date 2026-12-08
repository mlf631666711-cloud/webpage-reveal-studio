# Halo Stage · 液态玻璃网页 / 图片 / 公众号动效工作台 (`webpage-reveal-studio`)

> **零外部依赖** · 一站式 **59 式 60fps 确定性展示动效工作台**：支持 **🌐 25 式网页采集动效**、**🖼 24 式图片自动拆解 2× 超清动画（含 MG / 玻璃线框）**、**💬 10 式公众号留言自动回复模板（含 6 式 MG 展示风格）**，内置 **8 路并发极速视频导出引擎**（10 秒 1080P60 视频 12–18 秒直出，支持 4K / 1080P MP4 与带 Alpha 透明底 MOV）。

[![✨ 在线动效预览界面 · 立即体验 59 式动效](https://img.shields.io/badge/%E2%9C%A8_%E5%9C%A8%E7%BA%BF%E5%8A%A8%E6%95%88%E9%A2%84%E8%A7%88%E7%95%8C%E9%9D%A2-Live_Demo-0ea5a4?style=for-the-badge)](https://mlf631666711-cloud.github.io/webpage-reveal-studio/)

[![点击打开在线 59 式展示动效预览界面](docs/demo-wireframe-reveal.webp)](https://mlf631666711-cloud.github.io/webpage-reveal-studio/)

## 🌐 在线动效预览界面

无需安装任何环境，直接点击进入 GitHub Pages 在线工作台体验全部 **59 式 60fps 动效**（或在克隆仓库后直接双击 `index.html` 离线使用）：

👉 **[https://mlf631666711-cloud.github.io/webpage-reveal-studio/](https://mlf631666711-cloud.github.io/webpage-reveal-studio/)**

- 左上角顶层切换三大界面分类：**🌐 网页 25** · **🖼 图片 24** · **💬 公众号回复模板 10**；
- 离线模式即可直接上传本地图片自动拆解元素、替换公众号双图与关键词、一键导出单动效 HTML；
- 本地运行 `node server.mjs`（或双击 `启动工作台.bat`）可进一步解锁 **任意网页在线实时采集** 与 **8 路并发 4K / 1080P MP4 & Alpha 透明底 MOV 视频渲染**。

## ✨ 三大核心动效引擎（共 59 式）

### 1. 🖼 图片转动画 · 24 式元素拆解与 2× 超清锐化引擎
- **纯 Canvas 零依赖元素解析**：上传/拖拽/粘贴任意海报、封面或产品图，自动识别标志、主副标题、按钮与核心主视觉，完成 **边框漫水去底抠像** + **局部边缘渐变无损 PNG 干净底图重建**，告别平庸的整图旋转。
- **2× 超清超分 + 亮度通道防振铃 USM 锐化**：内置「✨ 2×超清 / 💎 极致锐利 / 原图直出」实时档位，搭配原生 `CSS zoom` 像素重光栅化，镜头微距推近依然文字锐利无虚边。
- **五大风格矩阵**：**MG 动画（5 式）**、**玻璃线框（5 式）**、**镜头叙事（5 式）**、**空间解构（5 式）**、**视觉风格（4 式）**，支持「🧩 调整元素拆解」可视化拖拽微调每个元素框与语义角色。

![24 式图片转动画与 2× 超清玻璃线框工作台](docs/preview-image-motion.png)

### 2. 💬 公众号留言回复模板 · 10 套高转化片尾风格（含 6 套 MG 展示 · 内置模拟 Demo）
- 专为知识科普、开源项目与短视频片尾「搜公众号 → 点私信 → 回复关键词领资料」场景打造，内置完全虚构的模拟演示素材（`星辰动效实验室` / `Halo2026`），点击即可替换为自己的主页截图与聊天回复截图。
- **自动隐私遮罩**：默认无缝隐藏图 2 右侧个人头像，替换不同深浅主题微信截图时自动采样聊天底色贴合；支持实时修改公众号名称、逐字键入关键词与回复提示标签。
- **6 套纯 MG 展示模板（`MG 展示模板 · 06`，8.0s · 60fps）**：
  - **02 清爽 MG · 三步引导卡片**：顶部三步胶囊进度条 + MG 色块推幕 + 悬浮关键词胶囊 + 结尾认证印章。
  - **06 MG 圆形虹膜 · 波普几何切镜**：圆环虹膜遮罩开场 + 波普箭头指引点击私信 + 双环径向圆形虹膜转场切入打字。
  - **07 MG 杂志拼贴 · 左文右图教学卡**：左侧大字动态排版 + 三步实时打钩清单，右侧高清视窗同步演练点击与打字。
  - **08 MG 卡牌聚拢 · 扇形洗牌切镜**：五张撞色卡牌从四周飞散聚拢、扇形微晃亮出主页，点击「私信」后帅气甩牌抽卡切入图 2。
  - **09 MG 扁平手机 · 弹性气泡导览**：极简矢量扁平手机框 + 灵动岛状态胶囊 + 微信原生左右推屏转场 + 双侧导览气泡。
  - **10 MG 阶梯波浪 · 极简步骤卡**：杂志暖色调四柱阶梯波浪开合转场 + 底部极简纯白步骤胶囊指示器 + 轻盈刻度定格。
- **4 套经典 / 线框 / 电影模板（`经典 / 线框 · 04`，8.0s · 60fps）**：
  - **01 玻璃线框 · 经典私信全流程** · **03 双屏同框 · 联动同步演示** · **04 电影微距 · 景深呼吸运镜** · **05 悬浮气泡 · 关键词高光直出**。

![10 套公众号留言自动回复模板（含 6 套 MG 展示）](docs/preview-oa-templates.png)

### 3. 🌐 网页展示动画 · 25 式 2× Retina 实时采集引擎
- 输入任意网页链接，自动抓取 `2880×1800` 无损首屏、无字骨架层与真实 DOM 坐标，生成 **线框美学 / 创意展示 / 拆解拼装 / 电影运镜 / 展开入场** 25 式动效。
- 支持 **✨ 全页高光展示区** 框选、**🎯 多点聚焦框（含 DOM 吸附）**、液态玻璃冷雾青 / 深青夜场双主题切换与 `⌘K` 跨全库 54 式速搜。

![液态玻璃画廊与高光导演台](docs/preview-gallery.png)

## 🚀 快速开始

### 方式一：双击离线体验（零安装，推荐首次体验）
克隆或下载仓库后，**直接双击打开根目录的 `index.html`** 即可立即体验图片转动画（24 式）、公众号回复模板（5 式）及示例网页动效（25 式），支持直接替换本地图片并导出独立 HTML。

### 方式二：启动本地工作台（解锁网址实时采集 + 4K/1080P 视频渲染）
需本机安装 **Node.js 22+**（含内置 `WebSocket` 与 `fetch`）及 Chrome/Edge；视频导出另需安装 `ffmpeg`。

```bash
# Windows 用户可直接双击「启动工作台.bat」，或在终端运行：
node server.mjs --open
```

端口就绪后会自动在浏览器打开 `http://127.0.0.1:4188`（请保持黑色终端窗口不要关闭）。

> **排查提示：如果打开 `127.0.0.1:4188` 提示「拒绝连接 / ERR_CONNECTION_REFUSED」**
> 1. 请确认已通过 `启动工作台.bat` 或 `node server.mjs` 启动本地服务，且**不要关闭终端窗口**；
> 2. 请确认本机已安装 Node.js（终端运行 `node -v` 应返回 `v22.x`），未安装时新版 `启动工作台.bat` 会给出提示并自动回退打开离线版 `index.html`；
> 3. 若开启了系统代理/科学上网工具，请确认代理规则已放行 `127.0.0.1` / `localhost`（或直接用 `index.html` 离线使用）。

### 方式三：命令行极速渲染 4K / 1080P MP4 或 Alpha 透明底 MOV
采用 **?render=1 极简舞台 + 多 Chrome 进程并发集群（默认 8 路并发）+ 有序零落盘管道直喂 ffmpeg**，1080P 60fps 8–10 秒成片仅需约 **12–20 秒**：

```bash
# 导出公众号双屏联动模板 1080P 60fps 超清 MP4 (CRF 13 · BT.709)
node export-video.mjs --effect=oa-dual-split --res=1080p --format=mp4 --fps=60

# 导出图片转动画 MG 动效 1080P 60fps 超清 MP4
node export-video.mjs --effect=img-mg-block-pop --res=1080p --format=mp4 --fps=60

# 导出 4K UHD (3840×2160) Apple ProRes 4444 MOV（带 16-bit Alpha 透明底，剪映/PR/AE 拖入即抠底）
node export-video.mjs --effect=willphan-wireframe-reveal --res=4k --format=mov-alpha --fps=60

# 采集任意新网页并重建 index.html
node capture.mjs https://example.com --build
```

| 导出格式参数 | 容器 / 编码 | 透明通道 | 适用场景 |
| :--- | :--- | :---: | :--- |
| `--format=mp4` | MP4 / H.264 (`yuv420p` · CRF 13 · BT.709) | 否 | B 站 / 小红书 / 抖音 / PPT 直接播放 |
| `--format=mov-alpha` | MOV / ProRes 4444 (`yuva444p10le`) | **16-bit Alpha** | Premiere / AE / Final Cut / 剪映专业叠加抠底 |
| `--format=mov-qtrle` | MOV / Animation (`argb`) | **无损 Alpha** | 轻快无损 UI 动效透明素材叠加 |
| `--format=mov` | MOV / ProRes 422 HQ (`yuv422p10le`) | 否 | 10-bit 广播级高码率后期母版 |

![4K 与带 Alpha 透明底视频导出弹层](docs/preview-export.png)

## 📁 目录结构

```text
webpage-reveal-studio/
├── capture.mjs          # 零依赖 Chrome CDP 采集与 DOM 深度拆解引擎
├── build.mjs            # 单文件工作台编译器（打包为离线 index.html）
├── server.mjs           # 本地液态玻璃工作台服务（含在线采集/换图/高光/渲染 API）
├── export-video.mjs     # 8 路并发 4K/1080P MP4 与带 Alpha 透明底 MOV 极速渲染器
├── src/
│   ├── animations.js        # 25 式网页展示动效引擎
│   ├── image-parser.js      # 2× 超清超分 USM 锐化 + 漫水抠像 + 干净底图解析器
│   ├── image-animations.js  # 24 式图片转动画引擎（MG / 玻璃线框 / 镜头 / 解构 / 风格）
│   ├── oa-templates.js      # 10 式公众号私信与关键词自动回复模板引擎（含 6 式 MG）
│   └── studio-template.html # 液态玻璃三分类工作台主模板
├── assets/
│   ├── demo-cover.jpg       # 图片转动画默认演示封面
│   └── oa-demo/             # 公众号模板模拟演示双图（零真实隐私数据）
├── docs/                # README 动效预览动图与界面截图
├── index.html           # GitHub Pages 在线预览 & 离线双击工作台
└── 启动工作台.bat        # Windows 一键启动脚本（自动检测 Node.js 与端口就绪后打开浏览器）
```

## 🙏 致谢与灵感

- 线框美学动效系列致敬开源项目 [willdphan/willphan-skills](https://github.com/willdphan/willphan-skills)（`ui-wireframe-reveal`）。

## 📄 License

[MIT](./LICENSE)
