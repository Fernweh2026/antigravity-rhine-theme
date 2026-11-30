# Antigravity Rhine Theme (`antigravity-rhine-theme`)

为 **Antigravity Desktop** 打造的莱茵生命（Rhine Lab）美术风格启动动画与简约界面主题。

本项目深度参考并移植自以下两个优秀的开源项目，核心设计原则为：**零外部 npm 依赖、极低侵入（仅 1 行容错挂钩）、纯设计变量（Token-only）主题、完全不影响 Antigravity 正常使用与官方自动更新**。

---

## 致谢与灵感来源

本项目的大部分视觉语言、动画时间线与交互设计源自以下两位开源作者的杰出作品：

- **[dsh-startup-screen](https://github.com/6shenhonghong9/dsh-startup-screen)** by **沈宏宏**（MIT License）—— 交互式六幕访问授权启动动画、液态玻璃底板与音频框架。
- **[dsh-rhine-splash](https://github.com/Respawn-ID/dsh-rhine-splash)** by **ArtemisFowl (Respawn-ID)**（MIT License）—— 莱茵生命暖白/暖炭黑配色体系、4.5 秒莱茵终端开屏动画、四种退场动效、档案网格背景与窗口切回动效。

---

## 功能特性

### 1. 双模式启动动画
- **模式一：`access`（交互访问授权 · 默认）**
  - 六幕完整开机序列：黑幕 Antigravity 标识 → 过曝洗白 → 暖白 / 暗色液态玻璃档案底板 → 五步授权验证（含身份卡片与语音/音效）→ 环形准星 → `WELCOME TO [ANTIGRAVITY]` + 色散故障揭幕。
  - 默认身份为 `RHINE LAB` / `0001` / 权限等级 `3`，可在应用内随时自定义；终幕语音提供 `原声 Welcome to Antigravity` / `静音（仅和声钟）` / `系统语音` 三档可选。
- **模式二：`rhine`（莱茵终端开屏 · 4.5 秒）**
  - `REQUESTING ACCESS` 乱码解密 → `PERMISSION AUTHORIZED` → `WELCOME TO ANTIGRAVITY / INTERNAL TERMINAL` + 旋转开放细胞六边形徽记 + `LAB-01` 样本视窗 + 模块方格 (`GEM / MCP / SBX / CTX / AGT`) + 四种莱茵退场动画（`doors` 舱门 / `decode` 代码消散 / `glitch` 故障撕裂 / `iris` 六边形光圈）。
- **托盘恢复 / 窗口切回动效**：支持从系统托盘或最小化恢复时播放 **莱茵终端开屏**，或选择轻量动效（链路扫描 / 六边形光圈 / 故障闪切 / 关闭）。

### 2. 简约抗更新的莱茵生命界面主题
- **纯语义设计变量覆盖**：仅覆写 Antigravity 的 CSS 变量（`--background` / `--foreground` / `--sidebar` / `--card` / `--primary` / `--border` / `--radius-*` 等），自动跟随 Antigravity 内置浅色/深色模式切换。
- **四套聊天窗口档案背景**：
  - `grid`（档案图纸：A/B/C 列标、B-02 橙色斜线格、右上角莱茵印章与条码、描边 `ANTIGRAVITY` 水印）
  - `diagonal`（对角板条）
  - `horizon`（地平线测绘）
  - `plain`（素净网格）
  - 支持每次随机或关闭，纯 `pointer-events: none` 视觉叠层，零布局侵入。
- **应用内实时控制台（`Alt + Shift + R`）**：按快捷键或点击右下角微缩六边形徽标呼出，所有改动即时生效并自动写入 `config.json`。

---

## 快速使用（Windows）

### 环境要求
- Windows 10 / 11 + Antigravity Desktop
- Node.js >= 20（零外部依赖，无需 `npm install`）

### 1. 先看效果预览（不修改 Antigravity）
双击 **`打开效果预览.cmd`**（或运行 `npm run preview`），在浏览器中预览全部启动动画、退场动效、切回动效与莱茵界面主题。

### 2. 安装到 Antigravity
1. **完全退出** Antigravity（Windows 请右键系统托盘图标选择 `Quit`）。
2. 双击 **`安装主题与启动动画.cmd`**（或运行 `npm run install-agy`）。
   - 脚本会自动备份原版 `app.asar` 为 `app.asar.orig`，并在 `dist/main.js` 首行写入仅 1 行带 `try/catch` 兜底的外部加载语句。
3. 重新打开 Antigravity 即可生效。

> 也可在退出 Antigravity 后双击 **`无侵入临时启动.cmd`**，零修改体验一次。

### 3. Antigravity 官方更新后
- Antigravity 更新时会自动覆盖 `app.asar`，**不会影响官方更新**。
- 更新完成后退出应用，再双击一次 **`安装主题与启动动画.cmd`** 即可（你的 `config.json` 配置会完整保留）。

### 4. 卸载与恢复原版
退出 Antigravity 后双击 **`卸载并恢复原版.cmd`**（或运行 `npm run uninstall-agy`），即可从 `app.asar.orig` 逐字节恢复原版。

---

## 免责声明（非商用）

1. **仅供学习交流**：本项目为个人学习与娱乐性质的开源作品，**严禁用于任何商业用途**（包括但不限于售卖、付费分发、商业产品集成、商业宣传或演示）。
2. **第三方素材权利**：本项目的视觉风格参考自《明日方舟》特别映像「莱茵生命：访问」，`assets/audio/` 中的语音与音效素材转引自上游开源项目，相关知识产权均归原权利人所有。本项目不对上述风格与素材主张任何权利。
3. **许可范围**：本项目的 [MIT License](LICENSE) **仅覆盖原创代码与文案**，不覆盖第三方美术风格与音频素材。二次创作或再分发产生的任何责任由行为人自行承担。
4. **权利主张**：如原权利人认为本项目存在侵权内容，请通过 Issue 联系，核实后将立即移除。
