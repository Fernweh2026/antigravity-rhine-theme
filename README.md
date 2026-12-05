# Antigravity Rhine Splash · 免注入纯开场动画版 (`no-asar-splash`)

> [!IMPORTANT]
> **致谢与上游说明 / Upstream Attribution**
>
> 本分支基于 **[`soulunamoonyue/antigravity-rhine-theme`](https://github.com/soulunamoonyue/antigravity-rhine-theme)**（MIT License）制作，动画视觉、交互时间线与音画素材全部继承自原仓库及其上游两位开源作者的杰出作品：
> - **[`soulunamoonyue/antigravity-rhine-theme`](https://github.com/soulunamoonyue/antigravity-rhine-theme)** —— Antigravity Desktop 适配版引擎、双模式开屏与专属 `'Welcome to Antigravity'` 语音素材
> - **[`6shenhonghong9/dsh-startup-screen`](https://github.com/6shenhonghong9/dsh-startup-screen)** by **沈宏宏**（MIT License）—— 交互式六幕访问授权启动动画、液态玻璃底板、音频框架与完整 36 项配置模型
> - **[`Respawn-ID/dsh-rhine-splash`](https://github.com/Respawn-ID/dsh-rhine-splash)** by **ArtemisFowl (Respawn-ID)**（MIT License）—— 4.5 秒莱茵生命终端开屏动画与四种退场动效
>
> **原仓库默认 `main` 分支原封不动保留在本 Fork 的 [`main`](https://github.com/Fernweh2026/antigravity-rhine-theme/tree/main) 分支中。** 如需「修改 `app.asar` 注入 + 全套莱茵生命聊天窗口主题配色」的完整原版体验，请直接前往原作者仓库 [`soulunamoonyue/antigravity-rhine-theme`](https://github.com/soulunamoonyue/antigravity-rhine-theme)。

---

## 成品式样展示（本分支效果）

- **实机动画参考视频（Bilibili）**：[`BV1dH1Rz1Ejh`](https://www.bilibili.com/video/BV1dH1Rz1Ejh/)（注：本分支仅保留其中**纯开场动画**部分，不包含原视频中的聊天界面主题配色改动）
- 本分支提供 **两种内置启动动画风格** 与 **嵌入 Antigravity 设置弹窗的原生风格控制台**（保留 Antigravity 原生聊天界面配色，不强行覆盖全局主题）：

| 模式一：`access`（交互访问授权 · 暖白浅色） | 模式一：`access`（交互访问授权 · 深色主题） |
|---|---|
| [![access 浅色成品效果](docs/screenshots/access-light.jpg)](docs/screenshots/access-light.jpg) | [![access 深色成品效果](docs/screenshots/access-dark.jpg)](docs/screenshots/access-dark.jpg) |

| 模式二：`rhine`（莱茵终端开屏 · 4.5 秒） | 设置页：嵌入 Antigravity 设置 → `Rhine 启动动画` |
|---|---|
| [![rhine 模式成品效果](docs/screenshots/rhine-terminal.jpg)](docs/screenshots/rhine-terminal.jpg) | [![Antigravity 设置页嵌入式调节面板](docs/screenshots/settings-embedded.jpg)](docs/screenshots/settings-embedded.jpg) |

---

## 本分支的定位与优势

如果你的 Antigravity 客户端**已经安装了 `AntigravityContextMeter`（Meter 上下文监测插件）或其他会修改/检测 `app.asar` 的注入式插件**，或者你**只想要「纯粹的莱茵生命开场动画」，不希望修改 `app.asar` 核心文件与覆盖客户端原本的主题配色**，本分支提供了一个**零 `app.asar` 侵入（No-ASAR）的纯开场动画版本**：

| 对比维度 | 上游 `main` 原版 | 本分支 `no-asar-splash`（纯开场动画 · 免注入版） |
|---|---|---|
| **是否改动 `app.asar`** | 备份原包并在 `dist/main.js` 注入 1 行引导代码 | **零改动**，全程不拆包、不写入 `app.asar` |
| **与 Meter 等插件共存** | 可能与其他改写 `app.asar` 的工具冲突/互相覆盖 | **天然完全共存**，各自互不干扰 |
| **功能范围** | 启动动画 + 全套莱茵生命 UI 主题 + 切回动效 | **纯启动动画**（保留 Antigravity 原生界面主题） |
| **Antigravity 更新后** | 官方更新会覆盖 `app.asar`，需重新执行安装脚本 | **官方更新完全不影响本插件** |
| **设置面板挂载方式** | 主题包内注入悬浮控制台（`Alt+Shift+R`） | 通过 CDP + Flex 子节点**自然嵌入设置页右侧栏**，兼容 Meter 导航并存切换 |
| **「立即预览」真实效果** | 浏览器预览页 / 应用内播放 | 支持直接在当前 Antigravity 窗内播放（带真窗口实时液态玻璃背景模糊）+ 独立设置窗 |
| **系统支持** | Windows / 通用 Node | 当前桌面快捷方式启动器针对 **Windows 10 / 11** 设计 |

---

## 给朋友的傻瓜式下载与安装指南（Windows 10 / 11）

### 前置准备（只需一次）
1. 已安装 **Antigravity Desktop**；
2. 已安装 **[Node.js 20 或以上版本](https://nodejs.org/)**（官网下载 LTS 安装包，一路 Next 默认安装即可；下载的 GitHub 压缩包里不包含 `electron` 运行时，安装脚本会自动帮你拉取）。

### 第一步：下载并解压到一个固定文件夹
- **方式 A（最简单，直接点链接下载压缩包）**：
  👉 **[点击直接下载 ZIP 压缩包 (`no-asar-splash.zip`)](https://github.com/Fernweh2026/antigravity-rhine-theme/archive/refs/heads/no-asar-splash.zip)**  
  （或者在当前页面右上角点绿色按钮 **`<> Code`** → **`Download ZIP`**）
- **方式 B（Git 克隆）**：
  ```bash
  git clone -b no-asar-splash https://github.com/Fernweh2026/antigravity-rhine-theme.git
  ```

> [!WARNING]
> **请把压缩包解压到一个固定目录再安装**（例如 `D:\RhineSplash\`），**安装后不要删除或移动这个文件夹**（因为桌面 `Antigravity` 快捷方式会通过该目录下的启动器来拉起开场动画）。

### 第二步：先体验动画，再一键安装
1. **（可选）先直接预览效果，零改动电脑**：  
   进到解压目录，双击 **`打开效果预览.cmd`**（或 **`打开设置面板.cmd`**），首次会自动下载 `electron` 依赖（默认源较慢时会自动切换国内 `npmmirror` 镜像）并直接弹出成品开场动画 / 独立参数面板。
2. **正式一键安装到 Antigravity（免改 `app.asar`）**：
   - 先完全退出正在运行的 Antigravity；
   - 双击 **`安装免注入启动动画.cmd`**（或运行 `npm run install-agy`）；
   - 脚本会自动完成：检查/安装 `electron` → 调用系统自带 `.NET csc.exe` 本地编译 8 KB 轻量启动器 `AntigravityRhineLauncher.exe` → 自动备份桌面/开始菜单原始 `Antigravity.lnk` 到 `shortcuts-backup.json` 并接管启动 → 创建桌面「`Rhine 动画设置`」快捷方式与开机静默看门狗。
3. **验证生效**：  
   双击桌面 **`Antigravity`** 快捷方式冷启动即可看到全屏莱茵开场动画；进入客户端后点击左下角 **设置 → `Rhine 启动动画`** 即可调整所有 36 项参数并点「**立即预览**」。

> **关于 Winstep Nexus 等第三方 Dock 用户**：如果平时习惯从 Nexus 等自定义 Dock 栏点图标启动，请把安装脚本更新后的桌面 `Antigravity` 快捷方式重新拖入 Dock 替换一次。

### 第三步：卸载与恢复原版
随时双击 **`卸载并恢复原版.cmd`**（或运行 `npm run uninstall-agy`）：
- 自动停止看门狗进程并清理已打开窗口内的设置页 DOM；
- 按 `shortcuts-backup.json` 逐项恢复桌面和开始菜单的原始 `Antigravity.lnk`；
- 移除「`Rhine 动画设置`」快捷方式、开机自启项和本地编译的 `.exe`；
- **全程未修改过 `app.asar`，无需任何还原补丁。**

---

## 核心架构说明

```text
双击桌面 Antigravity 快捷方式
  └─▶ AntigravityRhineLauncher.exe (C# 原生小壳子，安装时本地编译)
        ├─ 1. 清除残留的 ELECTRON_RUN_AS_NODE 环境变量
        ├─ 2. 冷启动检测：后台拉起 Node 看门狗 (watcher.mjs --play-now)
        │      ├─ 立即启动独立 Electron 全屏窗口播放莱茵开场动画，播完自动退出
        │      └─ 后台通过 CDP (--remote-debugging-port=0) 连接 Antigravity 设置页
        │             └─ 将「Rhine 启动动画」自然嵌入设置左侧栏与右侧 Flex 容器
        └─ 3. 启动原版 Antigravity.exe --remote-debugging-port=0
```

### 技术细节亮点
1. **原生 Flex 子节点嵌入设置页（无遮挡）**：[tools/injector.mjs](tools/injector.mjs) 不采用易遮挡左侧栏和关闭按钮的 `position: absolute` 覆盖层，而是仿照宿主设置页与 `ContextMeter` 的排版方式，将 `#ag-rhine-host-settings-page` 作为 Flex 子节点挂载进设置右侧滚动容器，并在左侧导航栏紧随原生/Meter 项插入 `Rhine 启动动画` 标签（可与 `外观`、`Context Meter` 无缝互斥切换）。
2. **完整 36 项配置 & DSH 配置互通**：内置 **播放 / 身份资料 / 交互 / 语音与音效 / 视觉 / 文案** 六大分组与筛选胶囊、4 秒二次确认恢复默认，并支持直接读取 `%USERPROFILE%\.dsh\dsh-startup.json` 一键导入原有的 DSH `dsh-startup-screen` 偏好设置。
3. **窗内实时液态玻璃预览**：点击设置页顶部 **「立即预览」** 时，直接通过 CDP 将动画层挂载到当前 Antigravity 主窗口上方，让 `glassBackdropBlur` 真实模糊背后的工作区画面，按 `Esc` 立即退出预览且保留设置弹窗。
4. **干净可审计的本地编译启动器**：仓库不预存来历不明的二进制 `.exe`；安装脚本自动调用 Windows 系统自带的 `.NET Framework csc.exe` 当场从 [AntigravityRhineLauncher.cs](AntigravityRhineLauncher.cs) 编译轻量启动器，全程自动备份原始快捷方式，**一键可还原**。

---

## 支持的两个内置动画模式
可在 **设置 → `Rhine 启动动画`**（或独立设置窗 / `app/config.json`）中切换 `splashStyle`：
1. **`access`（交互访问授权六幕 · 默认）**：黑幕徽标扫光 → 过曝洗白 → 档案底板（支持浅色 `#e5e3df` / 深色 `#0b0b0c` / 跟随系统）→ 五步交互访问授权（可开启/关闭人工确认等待、支持真声英语语音与界面音效）→ 环形准星 → `WELCOME TO ANTIGRAVITY` 色散故障揭幕。
2. **`rhine`（莱茵终端开屏 · 4.5 秒）**：快速解密授权 + 旋转六边形徽记 + `LAB-01` 样本视窗 + 舱门/代码消散/故障撕裂/光圈四种退场动效。

> **高分屏性能优化小提示**：在 200%+ 高倍缩放或偏小尺寸屏幕（如 `2520×1680` @ 200%）下，如果开启「液态玻璃」后感觉窗内预览帧率略重，可在设置中把 **磨砂模糊 (`glassBlur`)** 与 **背景模糊 (`glassBackdropBlur`)** 调低至 `8–14px`，或关闭 `液态玻璃` 获得纯锐利实心观感。

---

## 本地自检
运行离线冒烟测试（语法检查、默认配置校验、媒体素材校验、零硬编码泄露检测与本地 `csc.exe` 编译检查）：
```bash
npm test
```

---

## 免责声明（非商用）

1. **仅供学习交流**：本项目与衍生分支均为个人学习与娱乐性质的开源作品，**严禁用于任何商业用途**。
2. **第三方素材权利**：视觉风格参考自《明日方舟》特别映像「莱茵生命：访问」，`app/assets/audio/` 中的语音与音效素材继承自上游项目，相关知识产权均归原权利人所有。
3. **许可范围**：[LICENSE](LICENSE) 中的 MIT 协议仅覆盖原创代码与文案，不覆盖第三方美术风格与音频素材；二次分发或衍生请务必保留上游致谢及非商用声明。
