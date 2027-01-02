# oh-my-finals v3.1 ⚡ 多端 Agent 期末刷题工作台（Agent Plugins 1.1.0）

面向高校硬核理工 / CS 课程（预置 **计算机组成原理、离散数学、数据结构与算法、概率论与数理统计**，支持界面内一键**新增 / 编辑任意自定义科目**）的高效期末复习系统。

核心理念：**会的秒过不废话，不会的直击首处错因并给出最简订正**。v3.1 将 `packages/antigravity-oh-my-finals/` 升级为 **Agent Plugins 1.1.0 统一多端包**，同时支持 **Antigravity、ChatGPT / Codex、Claude Code / Desktop、VS Code / Copilot / Cursor**，并与 **DeepSeek Harness 原生融合插件（`packages/dsh-oh-my-finals/` v2.2）** 及离线单页 HTML 刷题器并行维护。

---

## 多端宿主支持矩阵

| 客户端 | 接入包 / 清单 | 模型对接方式 |
| --- | --- | --- |
| **Antigravity** | `packages/antigravity-oh-my-finals/`（`.antigravity-plugin/` + `sidecars/tutor/`） | `aux_pane` 直连当前对话实时跟随主下拉框；`global` 读取最近主对话模型（已过滤抽屉会话污染）并回显真实 `actualModel` |
| **ChatGPT / OpenAI Codex** | `packages/antigravity-oh-my-finals/`（`plugin.json` + `mcp.json` + `.codex-plugin/`） | **仅默认跟随宿主**：显示 `跟随宿主 · ChatGPT`，支持 `↳ 同步宿主` |
| **Claude Code / Desktop** | `packages/antigravity-oh-my-finals/`（`.claude-plugin/` + `.mcp.json`） | **仅默认跟随宿主**：显示 `跟随宿主 · Claude`，支持 `↳ 同步宿主` |
| **VS Code / Copilot / Cursor 等** | `packages/antigravity-oh-my-finals/bin/oh-my-finals-mcp`（stdio） | 宿主原生模型 |
| **DeepSeek Harness** | `packages/dsh-oh-my-finals/` | 完整 13-slot 原生融合，直接共享宿主 `model-selection` + `session-controller` |

---

## v3.1 核心更新

- **模型仅默认跟随当前客户端**：
  - 移除输入框模型下拉、思考强度下拉、手动刷新项及第三方 API 入口，仅保留单个只读状态胶囊。
  - 对话右侧面板（`aux_pane`）优先直连宿主当前对话（`跟随当前对话 · <宿主>`），切换下拉框立即生效；全局视图（`global`）诚实显示 **`最近对话 · <模型>`**（过滤抽屉会话防污染）并每轮回显真实 `actualModel`。
- **统一 Agent Plugins 1.1.0 多端包（零重复资源）**：
  - 同包内置 `plugin.json`、`mcp.json`、`.antigravity-plugin/plugin.json`、`com.google.antigravity/mcp_config.json`、`mcp_config.json`、`.claude-plugin/plugin.json`、`.codex-plugin/plugin.json` 与 `.mcp.json`，通过全部严格 Schema 校验与零绝对路径/零密钥检查。
  - 工作台自动识别宿主名（`getHostVersion()`），支持 MCP Apps `updateModelContext`（**`↳ 同步宿主`** 按钮）。
- **保留 v3.0 全部核心工作台能力**：
  - 极简 **`无题 · 刷题 · 错题`** 三栏主页（「速览、考点图谱、考前小抄」全面融入 AI 助教）、离线 KaTeX 20 套 `.woff2` 字体内联、6 类矢量图引擎、Matrix C++17 真编译判题、USB/ADB + 局域网零 App 手写纸投屏枢纽与分层可检索错题本（单题上下文聚焦 + LaTeX 安全截断）。

---

## 快速安装与使用

### 方式 A：安装到 Antigravity（推荐）

```bash
git clone https://github.com/CharksChen/oh-my-finals.git
cd oh-my-finals

cp -R packages/antigravity-oh-my-finals ~/.gemini/config/plugins/oh-my-finals
mkdir -p ~/.gemini/antigravity/scratch
ln -s "$(pwd)" ~/.gemini/antigravity/scratch/oh-my-finals
```

### 方式 B：接入 Claude Code / Desktop 或 ChatGPT / Codex

- **Claude Code**：`claude --plugin-dir "$(pwd)/packages/antigravity-oh-my-finals"`
- **Claude Desktop / VS Code / Cursor**：以 stdio 挂载 `packages/antigravity-oh-my-finals/bin/oh-my-finals-mcp`
- **ChatGPT / Codex**：直接加载 `packages/antigravity-oh-my-finals/`（Agent Plugins `1.1.0`）

各端完整配置示例见 [packages/antigravity-oh-my-finals/README.md](packages/antigravity-oh-my-finals/README.md)。

### 方式 C：安装为 DeepSeek Harness 插件

```bash
dsh plugin --profile desktop add link:$(pwd)/packages/dsh-oh-my-finals
dsh plugin --profile web add link:$(pwd)/packages/dsh-oh-my-finals
```

### 方式 D：作为通用 Agent Skill / 离线单页 HTML 刷题器使用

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
│   ├── antigravity-oh-my-finals/             # v3.1 统一多端包（Agent Plugins 1.1.0 + Antigravity/Claude/Codex）
│   │   ├── plugin.json / mcp.json            # Agent Plugins 1.1.0 根清单
│   │   ├── .antigravity-plugin/              # Antigravity 原生覆写
│   │   ├── com.google.antigravity/           # Antigravity MCP 扩展参数
│   │   ├── .claude-plugin/ / .mcp.json       # Claude Code / Desktop 清单
│   │   ├── .codex-plugin/                    # OpenAI Codex / ChatGPT 兼容清单
│   │   ├── assets/logo.svg                   # 24×24 自适应单色线性图标
│   │   ├── bin/oh-my-finals-mcp
│   │   ├── rules/AGENTS.md
│   │   ├── sidecars/tutor/                   # Official Sidecar agentapi + agy CLI 动态探测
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
