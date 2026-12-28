# dsh-oh-my-finals v2.1 — DeepSeek Harness 刷题学习插件

将 **DeepSeek Harness (DSH 0.3.0+)** 深度融合为原生深/浅色「**刷题**」学习工作台（同时支持 **macOS 与 Windows**，零侵入 DSH 源码）。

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

## v2.1 核心能力

1. **DeepSeek Harness 13-Slot 全栈原生融合**：
   - **主对话专属工具卡片（`tool.call.toolview`）**：`finals_publish_quiz`、`finals_record_mistake`、`finals_update_doc`、`finals_get_status` 直接渲染 DSH 原生卡片，一键跳转开始刷题 / 查看错题本 / 打开急救小抄。
   - **主对话划词即学（`conversation.chat.selection-actions`）**：划词选中任意公式/推导，在「引用」旁一键 **`记错题`** 或 **`出变式`**。
   - **文件树右键 & 文档预览栏一键导入**：右键任意 PDF/PPTX/DOCX/MD/图片导入当前科目课件，或右键/预览 `mocks/*.json` 一键打开刷题；新建对话首页提供待斩错题与 **`无题`** 快捷胶囊。
   - **原生设置 / 侧栏红点 / 三组全局快捷键**：`⌘⇧F` 刷题 · `⌘⇧U` 无题模式 · `⌘⇧L` AI 助教（均可在「设置 → 快捷键」自定义），支持「启动时自动进入刷题」开关与动态实时系统提示词。
2. **独立「无题模式」+ 极简同等优先级投屏工作台**：
   - 专为平板自带题目（PDF / GoodNotes / 作业纸）设计：自动展开右侧 AI 助教、切走自动收起，任意发问自动抓取当前平板多页画面，内置 **`读图批改 / 讲透这题 / 只给思路 / 转 LaTeX 笔记 / 收进错题本`** 一键指令。
   - **`USB 数据线` / `局域网无线` / `电脑窗口` / `传图粘贴`** 同等优先级自由选择；内置 macOS `adb` 开箱即用，零 `scrcpy` 硬件 H.264 原画流，支持热插拔自动检测、后台保活不断流、缩放平移、90° 旋转、定格暂停、全屏 60fps Lightbox、多页缩略图增删与毫秒级截帧。
3. **专业级内置手写纸引擎**：
   - 统一闭环笔锋带 + 1-Euro 自适应防抖 + `getPredictedEvents()` 硬件预测零延迟笔尖 + **`钢笔 / 圆珠笔`** 双笔尖 + 荧光笔垫底合成 + 停顿自动拉直直线/坐标轴 + 双指轻点撤销 / 三指轻点重做。
4. **持久化页内 AI 助教右栏**：
   - 自动续接并切换历史刷题 DSH 会话，内置 DSH 原生模型切换、工具审批卡片与 **`AskUserQuestion` 交互多选卡片**，一键转入主对话。
5. **固定居中顶栏、悬停侧栏、Matrix C++17 机考 & 自动错题库**：
   - 三列等宽居中顶栏零位移；悬停自动展开题型侧栏；仅 `type: "code"` 上机实验题开启 Matrix 单/多文件 C++17 真编译判题；错题自动静默指纹去重入库与自定义科目 `course.json` 持久化。
