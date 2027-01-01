# oh-my-finals v2.2 ⚡ 做题驱动期末复习工作台 & DeepSeek Harness 原生融合插件

面向高校硬核理工 / CS 课程（预置 **计算机组成原理、离散数学、数据结构与算法、概率论与数理统计**，支持界面内一键**新增 / 编辑任意自定义科目**）的高效期末复习系统。

核心理念：**会的秒过不废话，不会的 20 秒从底层知识点打穿**。v2.2 提供 **深度原生融合 DeepSeek Harness 架构的特调插件（`dsh-oh-my-finals`）** 与 **Antigravity / 通用 Agent Skill + 离线单页 HTML 刷题器**。

---

## v2.2 核心特性

### 1. DeepSeek Harness 深度原生融合插件 (`packages/dsh-oh-my-finals/`)
基于 DeepSeek Harness (DSH 0.3.0+) 官方 Cordis 插件系统，接入 **13 个原生 UI Slot**（完整支持 **macOS & Windows**，零侵入 DSH 源码）：

- **主对话原生交互卡片 & 划词即学**：
  - **4 个专属 Tool Call 卡片（`tool.call.toolview`）**：在主对话调用 `finals_publish_quiz`、`finals_record_mistake`、`finals_update_doc`、`finals_get_status` 时渲染 DSH 原生卡片，支持一键 **`立即开始刷题 →`** / **`查看错题本 →`** / **`打开急救小抄 →`**。
  - **主对话划词动作（`conversation.chat.selection-actions`）**：划词选中任意推导、公式或解析，在「引用」旁一键 **`记错题`**（自动入库去重）或 **`出变式`**（直跳刷题台生成同考点变式题）。
  - **文件树右键 & 文档预览栏一键导入**：在 DSH 文件栏右键或 PDF/Markdown 预览顶栏直接 **`导入刷题课件`** 或 **`开始刷这套题`**；新建对话首页展示待斩错题 / 考期倒计时快捷胶囊。
- **独立「无题模式」+ 极简同等优先级投屏体验**：
  - 新增顶部 **`无题`** 标签（`⌘⇧U` / `Ctrl+Shift+U` 全局直达）：无需预设电脑题干，适合平板直接打开 PDF、GoodNotes 或作业纸投屏，自动展开右侧 AI 助教（离开页面自动收起），**任意提问自动附上当前多页平板画面**，并提供 **`读图批改 / 讲透这题 / 只给思路 / 转 LaTeX 笔记 / 收进错题本`** 一键指令。
  - **同等优先级 2×2 投屏枢纽**：`USB 数据线`、`局域网无线`、`电脑窗口`、`传图/粘贴` 零偏见自由选择；支持热插拔自动检测、后台保活不断流、双击/`⌘+滚轮`缩放平移、90° 旋转、定格暂停、全屏 60fps Lightbox、底部多页缩略图条（可单页删除）与毫秒级瞬时截帧判题。
- **专业级内置手写纸引擎**：
  - 统一闭环笔锋带（消除分段香肠节）+ **1-Euro 自适应防抖** + **`getPredictedEvents()` 硬件预测零延迟笔尖** + **`钢笔 / 圆珠笔`** 双笔尖 + 荧光笔 `destination-over` 垫底合成 + 停顿自动拉直直线/坐标轴 + **双指轻点撤销 / 三指轻点重做**。
- **页内专属 AI 助教右栏（持久化 + 原生交互全打通）**：
  - **精致重设计 UI**：渐变品牌标识头、实时状态呼吸灯、分组图标操作栏、玻璃感历史对话弹层（相对时间/当前标记）、卡片式快捷指令、柔和消息气泡、思考过程折叠卡、工具调用胶囊、自动增高输入框与一键复制回答。
  - **宽度自由调节**：拖动右栏左缘手柄可在 300–900px 间自由调宽/收窄（自动为左侧刷题区保留至少 320px）；支持方向键微调（`Shift` 加速）、`Home`/`End` 跳到最窄/最宽、`Enter` 或双击手柄恢复默认 368px，宽度自动记忆在本地偏好中。
  - **实时读图（默认开启，免逐次允许）**：在刷题 / 无题模式中，只要平板投屏、手写草稿或已存多页可用，每次提问都会自动抓取最新画面并随消息附带；模型已获常驻授权，直接读图分析，不再询问“是否允许读图”。右栏顶栏眼睛按钮可随时开关。
  - **一题一会话，切题自动切换**：每道题绑定独立 DSH 助教对话（本地记忆映射）；切换题目自动收起上一题会话并开启/恢复本题专属对话，无需手动点「新建对话」。
  - **自动续接历史 DSH 会话** + 顶栏历史会话切换弹窗；内嵌 DSH 原生 **模型切换**、**工具审批卡片** 与 **`AskUserQuestion` 多选交互卡片**；支持实时动态系统提示词（每轮自动注入自建科目、考期倒计时与待复测错题）与增强 `/finals` 斜杠命令。
- **固定居中顶栏、悬停左侧栏 & Matrix 真实 C++17 机考环境**：
  - 三列等宽居中顶栏零位移；悬停自动滑出 Linear/Arc 题型侧栏；仅真正的 `type: "code"` 上机实验题开启高校 **Matrix 单/多文件 C++17 机考界面**（本机 `clang++` / `g++` 真编译判题）；错题自动静默入库去重与自定义科目 `course.json` 持久化；支持原生「设置 → 刷题」（含启动自动进入开关）与 `⌘⇧F` / `⌘⇧U` / `⌘⇧L` 三组全局快捷键。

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
│   └── dsh-oh-my-finals/                     # DeepSeek Harness v2.2 原生融合插件包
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
