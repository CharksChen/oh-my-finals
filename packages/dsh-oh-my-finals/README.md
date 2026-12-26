# dsh-oh-my-finals v1.0 — DeepSeek Harness 刷题学习插件

将 **DeepSeek Harness (DSH 0.3.0+)** 深度改造为原生深/浅色「**刷题**」学习工作台（同时支持 **macOS 与 Windows**）。

---

## 安装与卸载

```bash
# 安装到 DeepSeek Harness 桌面端
dsh plugin --profile desktop add link:<绝对路径>/oh-my-finals/packages/dsh-oh-my-finals

# 可选：同时安装到浏览器 Web 端（dsh --profile web）
dsh plugin --profile web add link:<绝对路径>/oh-my-finals/packages/dsh-oh-my-finals

# 卸载（零侵入 DSH 源码）
dsh plugin --profile desktop remove dsh-oh-my-finals
```

---

## v1.0 核心能力

1. **悬停自动展开左侧栏（Linear / Arc 风格）**：
   - 默认收缩为 `46px` 单色 SVG 题型图标栏，鼠标移入平滑滑出 `266px` 浮层、移出自动收起（**零布局抖动**），并支持一键图钉固定。
   - 按 **`全部 / 选择 / 填空 / 大题 / 上机`** 下划线标签分类，搭配状态胶囊筛选与 `即判` 开关。
2. **页内专属 AI 助教右栏（深度融合 DSH 会话）**：
   - 无边框流式排版 + 底部悬浮融合输入框（内嵌 `@当前题` 上下文胶囊 + **DSH 原生模型切换**），当 AI 调用需要确认的工具时直接内嵌 **「允许本次 / 拒绝」审批卡片**；点击顶部 `↗` 无损跳转到 DeepSeek 主对话的同一会话。
3. **Matrix 真实机考 C++17 上机环境 & 科目考试边界**：
   - 计组 / 离散 / 概统默认为纯卷面考试，不展示 C++ 入口；数构（及自定义开启上机的科目）内置高校 **Matrix 机考界面**（左侧纯净题目描述，右侧支持**空白 `main.cpp` 单文件**与**多文件工程补全（驱动/头文件带锁只读）**，底部双栏 Playground），自动调用本机 `clang++` / `g++`（含 Windows MinGW/MSYS2/LLVM）真编译判题。
4. **跨平台 USB / 局域网平板多页手写投屏 + AI 全页判题**：
   - 零 App 极简手写纸：双层独立画布（横线/方格/点阵/白纸/护眼米黄/暗夜黑板，擦除不伤底纹）、自由缩放平移、长按变橡皮、全屏沉浸、书写中 ~6 FPS 实时同步，右下角极简翻页胶囊。
   - 支持 **USB 直连（`adb reverse`）**、**Wi-Fi / USB 共享扫码**、**捕获窗口 / `scrcpy`** 与 **`⌘V` / `Ctrl+V` 贴图**；判题时自动打包**全部有笔迹页面**发给 AI 逐行批改。
5. **错题自动静默入库 + 智能去重 + 自定义科目管理**：
   - 答错自动按题分流写入对应科目的 `mistakes.md` 与 `cheatsheet.md`（指纹去重），完成当场变式自测后自动原地升级为 `🟡 待复测`。
   - 顶栏 `+` / 考点页「编辑科目」提供原生深浅主题弹窗，持久写入 `courses/<slug>/course.json`（课程全称、顶栏简称、纯卷面或含 C++17 上机形态、考试日期倒计时），支持拖拽 PDF/PPTX/DOCX/图片直接导入课件。
6. **DeepSeek Harness 全栈原生接入**：
   - **原生 Agent 工具**：`finals_get_status`、`finals_publish_quiz`（自动拦截卷面科代码题 + 编译验证 C++17 参考解 + SSE 实时热推送到页面）、`finals_record_mistake`。
   - **原生 `/finals` 斜杠命令**：`/finals`、`/finals mistakes`、`/finals drill <slug> [考点]`。
   - **原生设置页 / 快捷键 / 侧栏徽标 / 窗口拖拽**：DSH「设置 → 刷题」、可自定义全局快捷键（`⌘⇧F` / `Ctrl+Shift+F` 切刷题，`⌘⇧L` / `Ctrl+Shift+L` 开关 AI 助教）、侧栏待复测错题徽标、顶栏原生窗口拖拽。
