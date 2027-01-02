# oh-my-finals v3.0 ⚡ 做题驱动期末复习工作台（Antigravity & DeepSeek Harness 原生插件）

面向高校硬核理工 / CS 课程（预置 **计算机组成原理、离散数学、数据结构与算法、概率论与数理统计**，支持界面内一键**新增 / 编辑任意自定义科目**）的高效期末复习系统。

核心理念：**会的秒过不废话，不会的直击首处错因并给出最简订正**。v3.0 正式发布 **Antigravity 原生 MCP App + Sidecar 插件（`packages/antigravity-oh-my-finals/`）**，并与 **DeepSeek Harness 原生融合插件（`packages/dsh-oh-my-finals/` v2.2）** 及 **通用 Agent Skill + 离线单页 HTML 刷题器** 并行维护。

---

## v3.0 核心更新（Antigravity 原生插件 `packages/antigravity-oh-my-finals/`）

- **极简三栏架构 & 跨学科「无题」主页**：
  - 顶栏精简为 **`无题 · 刷题 · 错题`** 三栏；打开即进入 **无题模式**（隐藏学科栏、不预设科目，AI 自动识别学科并归档错题）。
  - 「速览、考点图谱、考前小抄」全面融入 AI 助教能力，按需输出并同步落盘 `syllabus.md` / `cheatsheet.md`。
  - 刷题页移除冗余「提示 / 急救卡」按钮，全页仅保留顶栏右上角唯一统一的 **「投屏」** 入口。
- **Official Sidecar 自动直连 Antigravity 客户端模型（免 API Key）**：
  - 内置插件 Sidecar（`sidecars/tutor/`）通过官方 `agentapi` 桥接，在**左侧栏全屏视图**和**对话右侧辅助面板**均免 Key 自动调用当前 Antigravity 客户端模型，支持多轮追问与 MCP 工具联动。
  - 右下角采用与主对话框一致的 **「模型」+「思考强度」** 双独立下拉（`Orchestrator (Neon)` / `Gemini Neon` / `Gemini Carbon` / `Gemini Helium` / `Gemini Hydrogen` + `Low / Medium / High / Extra`），同时保留可选第三方 OpenAI 兼容 API 直连配置弹窗。
- **分层可检索错题本 & 单题上下文聚焦**：
  - 左侧 **46px 悬停自动展开侧栏**（与刷题页同款，支持图钉固定、实时搜索、下划线状态页签、`按状态 / 按错因 / 按考频` 归纳、错因标签筛选与 `遮解` 开关）。
  - 右侧四层精读卡（题目原干 / 我的失分点 / 核心解法 / 考场防坑法则），支持一键切换 `待重做 / 待复测 / 已斩杀`、`遮住重做` 自测与二次确认删除。
  - 错题页 `@上下文` 默认**仅绑定当前选中的这一道错题**（一题一会话，切题自动切换）；内置 LaTeX 安全截断防止公式半截切断。
- **视觉与公式体验全面打磨**：
  - 修复离线 KaTeX 20 套 `.woff2` 字体内联样式，支持 `####`–`######` 标题、分割线、长公式横向滚动及反引号纯 LaTeX 自动渲染。
  - Antigravity 原生单色线性 **24×24 闪电图标**（自适应深浅主题）、42px 齐平顶栏、单色磨砂输入框、2 列紧凑快捷胶囊网格与全局 `⌘V` 粘贴截图入画布。
  - 内置零依赖 Python 投屏桥接（USB/ADB、局域网零 App 手写纸与离线二维码、macOS 原生窗口捕获）及 Matrix C++17 真编译判题。

---

## v2.2 特性保留（DeepSeek Harness 原生融合插件 `packages/dsh-oh-my-finals/`）

- 接入 **13 个 DSH 原生 UI Slot**（支持 **macOS & Windows**，零侵入源码）：主对话原生工具卡片、划词 `记错题 / 出变式`、文件树右键与文档预览导入、无题模式与 2×2 等优先级投屏枢纽、Ribbon/1-Euro/预测笔尖专业手写纸引擎、可调宽 AI 助教右栏（常驻实时读图、一题一会话、`AskUserQuestion` 多选卡）、悬停题型侧栏与 Matrix C++17 机考环境。
- 详情见 [packages/dsh-oh-my-finals/README.md](packages/dsh-oh-my-finals/README.md)。

---

## 快速安装与使用

### 方式 A：安装为 Antigravity 原生插件（v3.0 推荐）

```bash
git clone https://github.com/CharksChen/oh-my-finals.git
cd oh-my-finals

cp -R packages/antigravity-oh-my-finals ~/.gemini/config/plugins/oh-my-finals
mkdir -p ~/.gemini/antigravity/scratch
ln -s "$(pwd)" ~/.gemini/antigravity/scratch/oh-my-finals
```

安装后在 Antigravity 左侧栏点击 **「刷题」**（或在对话右侧辅助面板点 **`+ → 刷题`**）即可免配置开用。详见 [packages/antigravity-oh-my-finals/README.md](packages/antigravity-oh-my-finals/README.md)。

### 方式 B：安装为 DeepSeek Harness 插件

```bash
dsh plugin --profile desktop add link:$(pwd)/packages/dsh-oh-my-finals
dsh plugin --profile web add link:$(pwd)/packages/dsh-oh-my-finals
```

### 方式 C：作为通用 Agent Skill / 离线单页 HTML 刷题器使用

- 将本仓库设为工作区，`.agents/skills/oh-my-finals/` 会自动加载；
- 双击根目录 `starter-4courses-demo.html` 即可在任意浏览器免后端直接刷题。

---

## 目录结构

```text
oh-my-finals/
├── README.md
├── dashboard.md                              # 多课程复习总控看板
├── starter-4courses-demo.html                # 立即可双击打开的离线四科体验刷题页
├── starter-4courses-demo.json                # 四科高频 P0 体验题库（含 Matrix 单/多文件 C++17 题）
├── packages/
│   ├── antigravity-oh-my-finals/             # Antigravity v3.0 原生 MCP App + Sidecar 插件
│   │   ├── plugin.json
│   │   ├── mcp_config.json
│   │   ├── assets/logo.svg                   # 24×24 自适应单色线性图标
│   │   ├── bin/oh-my-finals-mcp
│   │   ├── rules/AGENTS.md
│   │   ├── sidecars/tutor/                   # Official Sidecar agentapi 客户端模型桥接
│   │   ├── server/                           # 零依赖 Python MCP 服务、投屏桥接、HTML 构建器与离线 UI
│   │   └── skills/oh-my-finals/
│   └── dsh-oh-my-finals/                     # DeepSeek Harness v2.2 原生融合插件包
│       ├── package.json
│       ├── cordis.patch.yml
│       ├── README.md
│       └── lib/
├── .agents/skills/oh-my-finals/              # Agent Skill、参考规范、离线 HTML 编译器与 KaTeX 离线包
└── courses/
    ├── coa/                                  # 计算机组成原理（纯卷面）
    ├── discrete-math/                        # 离散数学（纯卷面）
    ├── dsa/                                  # 数据结构与算法（理论卷面 + 实验上机 C++17）
    └── prob-stat/                            # 概率论与数理统计（纯卷面）
```
