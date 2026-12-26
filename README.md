# oh-my-finals ⚡ 极速做题驱动期末复习 Agent Skill & 离线刷题工作区

面向硬核理工 / CS 课程（预置**计算机组成原理、离散数学、数据结构与算法、概率论与数理统计**，支持一键扩展任意课程）的高效期末复习系统。

核心理念：**会的秒过不废话，不会的 20 秒从底层知识点打穿**，同时打通**对话极速刷题**与**零后端本地单页交互刷题器**。

---

## 核心特性

- **双形态极速复习流**
  - **对话快刷**：导入课件建考点图谱（`P0/P1/P2`）→ 由简到难（`L1→L4`）自适应单题闯关 → 章节末自动切 `3–5` 题小卷 → 错题变式重刷。
  - **本地零后端单页 HTML 刷题器**：一键编译独立 `.html` 文件，浏览器直接打开即可刷，无需 Docker/数据库：
    - **双视图切换**：`⚡ 刷题模式` ↔ `📚 考点速览 [L]`（5 分钟高频知识点平铺 + `🙈 遮罩自测` 主动回忆）
    - **100% 离线 LaTeX 公式**：内置本地化 KaTeX（含 `.woff2` 字体内联），断网 / `file://` 秒开渲染
    - **6 类学科专属离线矢量图引擎**：计组地址切分 & Cache 组相联图（`bitfield`）、流水线时空图（`pipeline`）、数构 KMP/数组盒图（`array-match`）、自动布局二叉树/AVL 树（`tree`）、离散平面图/自环关系图（`graph`）、概统函数曲线与似然极大值图（`plot`）+ 原生 SVG
    - **大题步骤分自评**：一键「全对」或逐项勾选得分步骤，精确估分
    - **一键闭环回写 AI**：点右上角「📤 复制复盘给 AI」贴回对话，自动同步 `mistakes.md`、`syllabus.md`、`cheatsheet.md` 与 `dashboard.md`
- **防算错铁律**：涉及进制/浮点/Cache、KMP/排序/树追踪、概率积分/MLE、真值表/矩阵等题目，强制先用 Python 验算标准答案。
- **零依赖课件索引**：内置 `index_materials.py`，支持纯标准库解析 `PPTX` / `DOCX` / `MD`，以及 macOS 原生 `PDFKit` 零依赖提取 `PDF` 书签目录与逐页摘要。
- **考前两大提分武器**：一键生成高密度一页纸**考前急救小抄**（`cheatsheet.md`）与 100 分制计时**全真模拟卷**（Markdown + 交互 HTML 双版本）。

---

## 快速上手

### 方式 A：作为完整复习工作区使用（推荐）

1. 克隆本仓库并用 Antigravity（或支持 `.agents/skills/` 的 Agent 工具）设为当前工作区，Skill 会自动加载：
   ```bash
   git clone https://github.com/CharksChen/oh-my-finals.git
   ```
2. **先双击体验**：直接用浏览器打开根目录的 `starter-4courses-demo.html`（内置四科高频 P0 题，按 `1-4` 秒选、`H` 提示、`X` 20 秒急救、`L` 切考点速览、`K` 呼出小抄抽屉）。
3. **导入你的课件**：将 PPT / PDF / DOCX / 作业 / 往年真题放入对应课程的 `courses/<course>/materials/`。
4. **直接说人话开刷**：
   - `导入计组资料`
   - `刷计组第3章` / `网页刷计组第3章`
   - `出套概统第7章小卷`
   - `刷数构错题`
   - `生成离散急救小抄`
   - `出一套计组全真模拟卷`
   - `新增课程 操作系统`

### 方式 B：仅复用其中的 Skill

将 `.agents/skills/oh-my-finals/` 复制到任意项目的 `.agents/skills/` 或全局 `~/.gemini/config/skills/`（或兼容 `SKILL.md` 规范的 Agent Skills 目录）即可使用。

---

## 目录结构

```text
oh-my-finals/
├── README.md
├── dashboard.md                              # 多课程复习总控看板
├── starter-4courses-demo.html                # 立即可双击打开的离线四科体验刷题页
├── starter-4courses-demo.json                # 体验页源题库 JSON（含 6 类图示例）
├── .agents/skills/oh-my-finals/
│   ├── SKILL.md                              # 核心主控指令与路由
│   ├── references/
│   │   ├── subject-playbooks.md              # 计组/离散/数构/概统专属题型与步骤分标准
│   │   ├── teaching-protocol.md              # 20 秒急救四步法、提示阶梯与错题本规范
│   │   └── exam-and-cheatsheet.md            # 章节小卷、全真模考与考前急救小抄规范
│   ├── templates/quiz_app.html               # 本地零后端单页交互刷题器模板
│   ├── scripts/
│   │   ├── build_quiz_app.py                 # JSON 校验 + 离线 KaTeX 内联编译器
│   │   └── index_materials.py                # 零依赖 PPTX/DOCX/PDF(macOS PDFKit) 索引器
│   └── vendor/katex/                         # 离线 KaTeX 0.16.11（JS/CSS/woff2 字体）
└── courses/
    ├── coa/                                  # 计算机组成原理
    ├── discrete-math/                        # 离散数学
    ├── dsa/                                  # 数据结构与算法
    └── prob-stat/                            # 概率论与数理统计
        ├── materials/                        # 放课件 / 真题 / 作业
        ├── syllabus.md                       # 考点权重图谱 (P0/P1/P2)
        ├── mistakes.md                       # 结构化错题本 (🔴/🟡/🟢)
        ├── cheatsheet.md                     # 考前急救小抄
        └── mocks/                            # 章节小卷、全真模考与交互 HTML 存档
```
