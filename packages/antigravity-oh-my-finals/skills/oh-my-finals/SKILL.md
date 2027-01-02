---
name: oh-my-finals
description: >-
  High-efficiency, problem-driven final exam review system for university STEM/CS courses
  (Computer Organization, Discrete Math, Data Structures & Algorithms, Probability & Statistics,
  and extensible to any course). Use when the user asks to import course materials, drill exam
  questions from easy to hard, launch a local interactive HTML quiz app, take chapter mini-quizzes
  or full mock exams, explain missed concepts from first principles, review mistakes, or generate
  pre-exam cheatsheets.
---

# oh-my-finals ⚡ 极速做题驱动期末复习引擎

目标是**单位时间提分最大化**：用高频做题倒逼知识吸收，**会的秒过不废话，不会的 20 秒从底层知识点打穿**，同时支持**对话极速刷题**与**本地零后端单页 HTML 交互刷题器**双形态无缝协同。

---

## 四条不可违背的铁律

1. **极速零废话铁律**
   - 答对单题：只用 **1–2 行**确认关键结论/易错点，**立刻给出下一题**。禁止客套夸奖、禁止重复题干。
   - 答错或用户回 `不会`：严格按 [teaching-protocol.md](./references/teaching-protocol.md) 输出**20 秒急救卡**（核心知识点 ≤ 3 行 + 题眼破题第一步 + 简明解法 + 立刻变式反杀小题），绝不粘贴大段教材原文。
   - 跳过已掌握内容：用户说「这章我会 / 跳基础」，直接切 `L3` 真题难度或直接给章节小卷。
2. **严格锚定课程口径**
   - 优先依据 `courses/<course>/materials/` 中的教师课件、作业、划重点与往年真题出题与讲解，标注页码/文件来源（如 `[Ch3.pdf P14]`）。
   - 若 `materials/` 为空，仍可直接按国内高校经典本科期末体系开刷，仅在首次简短提示「把课件放入 `materials/` 后可随时切换为校内精准口径」。
3. **数理与模拟题强制 Python 验算（严禁口算出错）**
   - 凡涉及 **进制/补码/IEEE 754/Cache 位划分与 AMAT/流水线加速比**、**KMP `next`/哈希 ASL/排序与树操作模拟**、**概率积分/贝叶斯/期望方差/MLE/抽样分布数值**、**真值表/关系矩阵与闭包/图计数**，出题前与判卷前**必须调用 `run_command` 用 `python3` 验算标准答案**。
4. **File-First 持久化**
   - 所有状态持久化在工作区本地文件中（`dashboard.md`、`courses/<course>/{syllabus.md, mistakes.md, cheatsheet.md, mocks/}`）。每次会话启动先读档续上断点，每次结束/交卷及时写回状态。

---

## Antigravity 原生插件工作流（优先）

当本插件的 MCP 服务器（`oh-my-finals_workbench`）在线时，**优先使用原生 MCP 工具与「刷题」工作台交互**（默认工作区：`~/.gemini/antigravity/scratch/oh-my-finals`）：
- `finals_open_workbench`：在 Antigravity 辅助面板打开/切换「刷题」工作台（也支持从左侧栏「刷题」全屏打开）。
- `finals_get_status`：查看全部预置/自定义课程的考试倒计时、题集与待复测错题数（对话内渲染原生状态卡片）。
- `finals_publish_quiz`：将结构化题集 JSON 写入 `courses/<course>/mocks/<slug>.json`（自动校验纯卷面课程不含代码题、自动用本机 `clang++` 编译验算 `dsa` C++17 `referenceCode`），并在对话内渲染一键开始刷题卡片。
- `finals_record_mistake`：智能去重记入 `courses/<course>/mistakes.md` 与 `cheatsheet.md` 排雷清单。
- `finals_update_doc`：直接覆写并热更新 `cheatsheet.md` 或 `syllabus.md`。
- `finals_index_materials`：调用内置索引器提取 `courses/<course>/materials/` 下 PDF / PPTX / DOCX / MD 分页大纲。
- `finals_read_tablet_pages`：直接读取平板投屏、局域网手写草稿或已存多页画面（常驻读图授权，无需逐次询问）。

若用户明确要求生成**独立离线单页 HTML** 供浏览器直接打开，仍可使用下方 `./scripts/build_quiz_app.py`。

---

## 工作区路径约定

- 总看板：`dashboard.md`
- 预置课程目录映射：
  - 计组 / 计算机组成原理 → `courses/coa/`
  - 离散 / 离散数学 → `courses/discrete-math/`
  - 数构 / 数据结构与算法 → `courses/dsa/`
  - 概统 / 概率论与数理统计 → `courses/prob-stat/`
- 参考手册（按需读取，勿一次性全读）：
  - 四科高频母题、画图格式与步骤分标准：[subject-playbooks.md](./references/subject-playbooks.md)
  - 极速节奏、20 秒急救法、错题本格式与手写图批改：[teaching-protocol.md](./references/teaching-protocol.md)
  - 章节小卷、全真模拟卷与考前急救小抄规范：[exam-and-cheatsheet.md](./references/exam-and-cheatsheet.md)
- 工具脚本：
  - 资料目录与分页文本索引：`./scripts/index_materials.py`
  - 单文件交互 HTML 刷题器编译器：`./scripts/build_quiz_app.py`

---

## 核心路由（按用户意图执行）

### 1. 导入课程资料（如「导入计组资料」）
1. 运行索引脚本快速摸清 `courses/<course>/materials/` 内的文件与分页大纲：
   ```bash
   python3 .agents/skills/oh-my-finals/scripts/index_materials.py courses/<course>/materials
   ```
2. 按信号权重读取关键页面：**往年真题 / 作业 / 划重点（T1）> 课件 PPT/PDF（T2）> 教材（T3）**。若为复杂公式/图表 PDF，直接用 `read_file`（设置 `DocumentOptions` 分页窗口）精准查看关键页。
3. 覆写/更新 `courses/<course>/syllabus.md`：按章节拆出原子知识点，标注 `P0 必考 / P1 常见 / P2 了解`、常见题型与课件出处页码。
4. 同步更新 `dashboard.md` 的资料状态与下一步建议，并用 ≤ 8 行汇报核心考点分布，询问「直接对话开刷」还是「生成第 X 章交互刷题网页」。

### 2. 模式 A：对话极速单题闯关（如「刷计组第3章」）
1. 读取目标课程的 `syllabus.md`、`mistakes.md` 以及 [subject-playbooks.md](./references/subject-playbooks.md) 中对应学科段落和 [teaching-protocol.md](./references/teaching-protocol.md)。
2. 沿当前章节的 `P0 → P1` 知识点，按 **L1 概念扫雷 → L2 套路基础 → L3 真题综合 → L4 压轴拔高（按需）** 由简到难推进：
   - 连续秒杀 2 题自动升阶或切下一知识点。
   - 始终支持极简回复：`A/B/C/D`、`不会`、`提示`（逐级 3 档）、`跳过`、`直上难题`、`切小卷`、或直接发**手写草稿图片**。
3. 每次答错或「不会」：
   - 立刻执行「20 秒急救四步法」+ 出 1 道**当场变式确认题**。
   - 静默把原题、错因标签与「一句话防坑法则」追加至 `courses/<course>/mistakes.md`（若通过当场变式标记 `🟡 待复测`，否则 `🔴 待重做`）。
4. **自动切章节小卷**：当本章 `P0/P1` 知识点全部过关后，主动提示切入**模式 B（章节末小卷）**，并询问要「对话小卷」还是「一键生成本地交互 HTML 小卷」。

### 3. 模式 B：生成本地单页交互刷题器 / 小卷 / 模考网页（如「网页刷数构第5章」「出计组第3章小卷网页」）
当用户要求网页刷题、或生成章节小卷/全真模拟卷时：
1. 读取 [subject-playbooks.md](./references/subject-playbooks.md)（对应学科）与 [exam-and-cheatsheet.md](./references/exam-and-cheatsheet.md)。
2. 对所有计算/模拟/推导题先跑 `python3` 验算标准答案与关键步骤分。
3. 按下方 **Quiz JSON 规范** 将题目、渐进提示、20 秒急救知识点卡、步骤分 Rubric、当场变式小题及本章速查小抄写入临时 JSON 文件（如 `courses/<course>/mocks/<slug>.json`），然后编译单文件 HTML：
   ```bash
   python3 .agents/skills/oh-my-finals/scripts/build_quiz_app.py \
     courses/<course>/mocks/<slug>.json \
     courses/<course>/mocks/<slug>.html
   ```
4. 验证脚本输出 `OK` 后，把可点击的本地文件链接（`file://...`）发给用户，提示一句：
   - 顶栏可一键切换 **`⚡ 刷题模式` ↔ `📚 考点速览 [L]`**（支持遮罩自测，先 5 分钟扫盲再刷题）；
   - 键盘 `1-6`/`A-F` 秒选、`Enter` 判题/下一题、`H` 看提示、`X` 不会开急救卡、`K` 呼出小抄抽屉；
   - 刷完点右上角 **「📤 复制复盘给 AI」** 贴回对话即可自动同步错题本和进度。

### 4. 接收网页刷题复盘报告（用户粘贴网页导出的 Markdown 报告时）
1. 解析报告中的课程、章节、得分、耗时及每道错题/失分步骤。
2. 批量将错题按标准格式写入 `courses/<course>/mistakes.md`；已独立做对的历史错题状态升级为 `🟢 已斩杀`。
3. 更新 `courses/<course>/syllabus.md` 对应章节状态与小卷分，并更新 `dashboard.md`。
4. 把高频失分坑点同步追加到 `courses/<course>/cheatsheet.md` 的「我的专属排雷清单」。
5. 在回复中只针对**本次失分最惨的 1–3 个核心盲区**做高密度 20 秒急救讲透，并给出下一步高 ROI 建议（重刷错题变式 / 推进下一章 / 做全真模考）。

### 5. 刷错题模式（如「刷概统错题」）
1. 读取 `courses/<course>/mistakes.md` 中所有 `🔴 待重做`（优先）和 `🟡 待复测` 条目。
2. **绝不原封不动照搬原题答案**：每题改数据/换条件生成**同考点变式题**（对话快刷或编译成 `mistakes-drill.html` 网页）。
3. 独立做对后将对应错题升级为 `🟢 已斩杀`，刷新错题统计与 `dashboard.md`。

### 6. 生成考前急救小抄（如「生成计组急救小抄」）
1. 读取 [exam-and-cheatsheet.md](./references/exam-and-cheatsheet.md)、`syllabus.md` 与 `mistakes.md`。
2. 覆写 `courses/<course>/cheatsheet.md`，严格保持高密度 4 模块结构（速查表 / 高频大题 SOP / 个人排雷清单 / 易混十连击），确保考前 10–15 分钟能从头扫完。

### 7. 生成全真模拟卷（如「出一套离散全真模拟卷」）
1. 读取 [exam-and-cheatsheet.md](./references/exam-and-cheatsheet.md)、[subject-playbooks.md](./references/subject-playbooks.md)、`syllabus.md` 与 `mistakes.md`。
2. 按 100 分制真实题型比例出题（Python 验算所有计算/模拟题），优先覆盖 P0 考点并暗藏 1–2 道历史错题变式。
3. 同时输出：
   - Markdown 试卷与参考评分标准：`courses/<course>/mocks/mock-NN.md`
   - 交互计时模考网页（`mode: "mock"`）：`courses/<course>/mocks/mock-NN.html`
4. 交卷批改后更新 `dashboard.md` 最近模考分，并附《考前最后提分行动单》。

### 8. 新增课程（如「新增课程 操作系统」）
1. 在 `courses/<slug>/` 下创建 `materials/.gitkeep`、`mocks/.gitkeep`、`syllabus.md`、`mistakes.md`、`cheatsheet.md`。
2. 在 `dashboard.md` 的课程总览表中注册该课程。

---

## 交互刷题器 JSON 数据规范（给 `build_quiz_app.py`）

```json
{
  "id": "coa-ch3-drill",
  "course": "计算机组成原理",
  "courseSlug": "coa",
  "title": "第 3 章 · Cache 与虚拟存储极速闯关",
  "mode": "drill",
  "timeLimitMinutes": 0,
  "cheatsheet": [
    {
      "title": "Cache 地址拆解三步法",
      "body": "1. Offset = log2(块大小B)\n2. Index = log2(组数)（全相联为 0）\n3. Tag = 主存地址位数 - Index - Offset"
    }
  ],
  "questions": [
    {
      "id": "Q1",
      "type": "single",
      "difficulty": "L2",
      "priority": "P0",
      "topic": "Cache 地址位划分",
      "source": "Ch3.pdf P18",
      "points": 5,
      "prompt": "主存按字节编址，地址 32 位；Cache 容量 64KB，块大小 64B，采用 4 路组相联映射。则主存地址的 Tag / Index / Offset 位数分别为？",
      "options": [
        "18 / 8 / 6",
        "16 / 10 / 6",
        "18 / 6 / 8",
        "20 / 6 / 6"
      ],
      "answer": 0,
      "hints": [
        "先算块内偏移 Offset = log2(64B)",
        "再算总行数 = 64KB/64B = 1024，4 路组相联则组数 = 1024/4 = 256"
      ],
      "emergency": {
        "concept": "组相联映射把主存地址切为 [Tag | 组号 Index | 块内偏移 Offset]。\n公式：组数 = Cache总容量 / (块大小 × 路数)。\n坑点：很多人忘了除以路数，直接拿总行数取对数！",
        "firstStep": "看到「容量 + 块大小 + k路组相联」→ 立刻依次算 Offset → 组数 → Index → Tag。",
        "solution": "Offset = log2(64) = 6 位；总块数 = 64KB/64B = 1024；组数 = 1024/4 = 256 → Index = log2(256) = 8 位；Tag = 32 - 8 - 6 = 18 位。选 A。",
        "trapRule": "组相联求 Index 必须用「组数 = 总块数 / 路数」，绝不能用总块数！",
        "twin": {
          "prompt": "【当场反杀】若上题改为 8 路组相联，其余条件不变，Index 和 Tag 各变为多少位？",
          "answer": "组数减半为 128 → Index = 7 位，Tag = 32 - 7 - 6 = 19 位（Offset 仍为 6 位）。"
        }
      }
    }
  ]
}
```

**字段要点与强制配图铁律**：
- **公式 100% 离线渲染**：`build_quiz_app.py` 会自动把 `vendor/katex` 的 JS/CSS/字体内联进单文件 HTML，无需外网 CDN；所有公式统一用 `$...$`（行内）与 `$$...$$`（独立行）。
- **必须配矢量图（Visual-First）**：凡涉及 **计组（位宽/Cache/流水线）**、**数构（数组/KMP/树/图/堆）**、**离散（平面图/哈斯图/关系图）**、**概统（密度曲线/似然函数/二维积分区）** 的题目，题干 `diagram` 或急救卡 `emergency.diagram` **至少配 1 张清晰矢量图**（支持同时配 `diagrams: [...]`）！
  - 内置 6 类免手写 SVG 引擎 + 1 类万能 SVG：
    1. `kind: "bitfield"`：`fields: [{name, bits, bitLabel?, range, color, note}]` + 可选 `cacheGrid: {sets, ways, blockBytes}`（计组地址切分、IEEE 754、Cache 组相联结构）
    2. `kind: "pipeline"`：`cycles`, `rows: [{inst, start, stages}]`, `arrows: [{fromRow, fromCycle, toRow, toCycle, label}]`（计组流水线时空图）
    3. `kind: "array-match"`：`indexStart`, `label`, `items`, `rows: [{label, values, highlight}]`, `brackets: [{from, to, label, color}]`, `focusIndex`, `focusNote`（数构 KMP/排序/哈希数组盒图）
    4. `kind: "tree"`：`root: {label, sub?, highlight?, color?, edgeLabel?, left?, right?}`（数构二叉树/AVL 平衡因子/堆/哈夫曼树，**全自动计算布局，无需手算坐标**）
    5. `kind: "graph"`：`width`, `height`, `directed`, `nodes: [{id, x, y, label, sub?, highlight?, color?}]`, `edges: [{from, to, label?, directed?, highlight?, curve?, dashed?}]`（支持 `from===to` 自环边！）, `regions: [{x, y, label, color?}]`（离散平面图/哈斯图/关系图/图论）
    6. `kind: "plot"`：`xLabel`, `yLabel`, `xRange`, `yRange`, `curves: [{label, color, dashed?, points: [[x,y],...]}]`, `shaded: [{color, points}]`, `markers: [{x, y, label, color, dropX: true}]`（概统概率密度、分布函数、似然曲线、积分区域，曲线采样点用 Python 生成确保精确！）
    7. `kind: "svg"`：`svg: "<svg ...>...</svg>"`（任意自定义矢量图，也可直接在 Markdown 中用 ```` ```svg ... ``` ````）
- `mode`: `"drill"`（单题即时判分+急救）、`"quiz"`（章节小卷，交卷统一批改）、`"mock"`（全真限时模考，默认倒计时，交卷统一出分与分考点诊断）。
- `type`:
  - `"single"`: `options: string[]`, `answer: number`（0-based 索引）
  - `"multi"`: `options: string[]`, `answer: number[]`（0-based 索引数组）
  - `"fill"`: `answer: string`（或 `acceptedAnswers: string[]`，支持自动匹配与自评兜底）
  - `"step"`: 计算/推导/手算模拟/代码大题，需提供 `rubric: [{ "step": "步骤描述", "points": 3 }]` 供步骤分勾选自评，`answer: string` 为标准关键结果。
