# oh-my-finals v2.0 ⚡ 做题驱动期末复习工作台 & DeepSeek Harness 插件

面向高校硬核理工 / CS 课程（预置 **计算机组成原理、离散数学、数据结构与算法、概率论与数理统计**，支持界面内一键**新增 / 编辑任意自定义科目**）的高效期末复习系统。

核心理念：**会的秒过不废话，不会的 20 秒从底层知识点打穿**。v2.0 同时提供 **DeepSeek Harness 原生特调插件（`dsh-oh-my-finals`）** 与 **Antigravity / 通用 Agent Skill + 离线单页 HTML 刷题器**。

---

## v2.0 核心特性

### 1. DeepSeek Harness 原生特调插件 (`packages/dsh-oh-my-finals/`)
将 **DeepSeek Harness (DSH 0.3.0+)** 深度改造成原生深/浅色「**刷题**」学习界面（完整支持 **macOS & Windows**，零侵入 DSH 源码）：

- **悬停自动展开左侧栏（Linear / Arc 审美）**：
  - 默认保持 `46px` 极简 SVG 题型图标栏，鼠标移入自动滑出 `266px` 悬浮浮层、移出自动收起（**0px 页面位移**），也支持一键图钉固定；按 **`全部 / 选择 / 填空 / 大题 / 上机`** 下划线标签分类筛选。
- **页内专属 AI 助教右栏（永不跳离当前题）**：
  - 自动读取当前题干、评分细则、C++17 判题输出或平板手写图；内嵌 DSH 原生**模型切换**与**工具审批卡片**，支持一键无损跳转回 DeepSeek 主对话继续聊。
- **严格科目考试边界 & Matrix 真实机考 C++17 环境**：
  - 计组 / 离散 / 概统及**数据结构理论题**均为纯卷面考试，不展示代码入口；仅真正的 **`type: "code"` 上机实验题** 开启高校 **Matrix 上机界面**：左侧纯净题目描述，右侧支持**空白 `main.cpp` 单文件**与**多文件补全（驱动与头文件带锁只读）**，底部双栏 Playground，本机 `clang++` / `g++` 真编译判题（`AC / WA / CE / TLE / RE`）。
- **跨平台零依赖硬件 H.264 原画投屏 + AI 全页读图判题（macOS & Windows）**：
  - **免 `scrcpy`、免录屏权限**：仅需 `adb`（支持放入插件 `bin/<platform>-<arch>/` 开箱即用）即可直调安卓平板硬件 AVC 编码器 + Electron 原生 WebCodecs AVCC 硬件解码，默认**平板原生满分辨率原画（12–16 Mbps）**，支持 **`原画 / 高清 / 流畅`** 实时切换与毫秒级低延迟。
  - **全卷面题型支持 & 自由占比**：除上机代码题外，**单选 / 多选 / 填空 / 大题**均统一支持投屏，拖拽中轴自由调整题目与投屏占比，严格保持原设备比例（「完整适应 / 适宽滚动」），内置首次使用引导页。
  - **清晰区分三大入口**：**USB 直连**（原画实时流 + 一键转局域网无线可拔线 + USB 手写纸）、**局域网**（无线 ADB 原画实时流 + 零 App 二进制 WebP 实时手写纸）与 **捕获窗口**（默认折叠无关运行中程序，仅展示投屏窗口与外接屏，支持常用软件自动置顶与 `⌘V` / `Ctrl+V` 贴图）。
  - 点击「发给 AI 判题」自动打包**全部手写页面**发给右侧 AI 助教逐行按评分细则批改。
- **错题自动静默入库 + 智能去重 + 按科目分流**：
  - 答错、点「不会」、大题步骤分未达标或 C++ 提交未通过时自动静默写入对应科目的 `mistakes.md` 与 `cheatsheet.md`（基于指纹去重，绝不重复追加）；完成当场变式自测后自动原地升级为 **`🟡 待复测`**。
- **原生「新增 / 编辑科目」弹窗 & `course.json` 持久化**：
  - 点击顶栏 `+` 或「考点 → 编辑科目」自定义课程全称、顶栏简称、考试形态（纯卷面 / 卷面+C++17上机）与考试日期倒计时，重启完整保留；支持直接把 PDF / PPTX / DOCX / 图片**拖入窗口**导入当前课程课件库。
- **深度原生融合 DeepSeek Harness**：
  - **原生 Agent 工具**：`finals_get_status`、`finals_publish_quiz`（自动校验卷面边界 + 自动编译实测 C++17 参考解 + SSE 实时热推送到界面免刷新）、`finals_record_mistake`。
  - **原生 `/finals` 斜杠命令**：在任意对话查看进度、错题与定向出题。
  - **原生设置页 & 快捷键 & 侧栏徽标**：DSH「设置 → 刷题」面板、全局快捷键 `⌘⇧F`/`Ctrl+Shift+F`（切刷题）与 `⌘⇧L`/`Ctrl+Shift+L`（开关 AI 助教）、DSH 主侧栏待复测错题实时徽标、无边框桌面窗口拖拽顶栏。

### 2. Antigravity Skill & 离线单页 HTML 刷题器
- **100% 离线 LaTeX 公式（KaTeX 0.16.11 内联 `.woff2`）+ 6 类离线矢量图引擎**：`bitfield`、`pipeline`、`array-match`、`tree`、`graph`、`plot`。
- **防算错铁律**：计算/模拟题强制 Python 验算标准答案；内置零依赖 `index_materials.py` 解析 PPTX / DOCX / PDF（macOS PDFKit）。
- **独立离线体验页**：双击根目录 `starter-4courses-demo.html` 即可在任意浏览器免后端直接开刷。

---

## 快速安装与使用

### 方式 A：安装为 DeepSeek Harness 插件（推荐）

```bash
git clone https://github.com/CharksChen/oh-my-finals.git
cd oh-my-finals

# 安装到 DeepSeek Harness 桌面端
dsh plugin --profile desktop add link:$(pwd)/packages/dsh-oh-my-finals

# 可选：同时安装到浏览器 Web 端
dsh plugin --profile web add link:$(pwd)/packages/dsh-oh-my-finals
```

> Windows PowerShell 请将 `$(pwd)` 替换为仓库绝对路径；卸载只需 `dsh plugin --profile desktop remove dsh-oh-my-finals`。详细说明见 [packages/dsh-oh-my-finals/README.md](packages/dsh-oh-my-finals/README.md)。

### 方式 B：作为 Antigravity / 通用 Agent Skill 工作区使用

1. 将本仓库设为工作区，`.agents/skills/oh-my-finals/` 会自动加载（也可复制到全局 `~/.gemini/config/skills/`）。
2. 把课件 / 真题放入 `courses/<course>/materials/`，直接说：
   - `导入计组资料` / `刷计组第3章` / `出套概统第7章小卷` / `刷数构错题` / `生成离散急救小抄` / `出一套计组全真模拟卷`

---

## 目录结构

```text
oh-my-finals/
├── README.md
├── dashboard.md                              # 多课程复习总控看板
├── starter-4courses-demo.html                # 立即可双击打开的离线四科体验刷题页
├── starter-4courses-demo.json                # 四科高频 P0 体验题库（含 Matrix 单/多文件 C++17 题）
├── packages/
│   └── dsh-oh-my-finals/                     # DeepSeek Harness v1.0 插件包
│       ├── package.json
│       ├── cordis.patch.yml
│       ├── README.md
│       └── lib/
│           ├── index.js                      # Host 服务：原生工具、/finals、C++17 评测、SSE、错题去重入库、科目管理
│           ├── client.js                     # Client UI：悬停侧栏、Matrix IDE、AI 助教右栏、原生设置/快捷键/徽标
│           ├── cast-server.js                # 跨平台 USB/LAN 平板多页手写投屏与实时同步服务
│           ├── qr.js                         # 零依赖离线 QR 码生成器
│           └── cpp-shim/                     # macOS clang++ <bits/stdc++.h> 兼容层
├── .agents/skills/oh-my-finals/              # Agent Skill、参考规范、离线 HTML 编译器与 KaTeX 离线包
└── courses/
    ├── coa/                                  # 计算机组成原理（纯卷面）
    ├── discrete-math/                        # 离散数学（纯卷面）
    ├── dsa/                                  # 数据结构与算法（理论卷面 + 实验上机 C++17）
    └── prob-stat/                            # 概率论与数理统计（纯卷面）
```
