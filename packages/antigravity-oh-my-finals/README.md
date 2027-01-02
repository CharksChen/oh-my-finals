# oh-my-finals 刷题工作台（Antigravity 原生插件 v3.0.0）

面向高校硬核理工 / CS 课程（预置 **计算机组成原理、离散数学、数据结构与算法、概率论与数理统计**，支持界面内一键新增 / 编辑自定义科目）的做题驱动期末复习工作台。

## v3.0.0 核心特性

1. **极简三栏架构 & 跨学科「无题」主页**：
   - 顶栏精简为 **`无题 · 刷题 · 错题`** 三栏；打开即直达 **无题模式** 主页（不限学科、隐藏学科栏，自动根据投屏画面或提问识别所属学科）。
   - 原「速览、考点图谱、考前小抄」全面融入 AI 助教能力，支持在任意视图下按需生成并同步落盘 `cheatsheet.md` / `syllabus.md`。
   - 刷题页去除冗余「提示」与「急救卡」按钮，且仅在顶栏右上角保留唯一统一的 **「投屏」** 入口。
2. **Official Sidecar 桥接 · 免 Key 自动直连客户端模型**：
   - 通过官方插件 Sidecar（`sidecars/tutor/`）自动调用 `agentapi`，在**左侧栏全屏视图**与**对话右侧辅助面板**均免 API Key 自动使用当前 Antigravity 客户端模型。
   - 右下角提供 **「模型」+「思考强度」** 双独立下拉选择器（与主对话框保持一致：`Orchestrator (Neon)`、`Gemini Neon`、`Gemini Carbon`、`Gemini Helium`、`Gemini Hydrogen` 及各自支持的 `Low / Medium / High / Extra` 档位），并保留可选第三方 OpenAI 兼容 API（DeepSeek / Gemini / OpenAI / Ollama 本地）流式直连配置弹窗。
   - 右侧 AI 助教消息头动态显示当前所选模型名，空态快捷项升级为极简 2 列紧凑胶囊网格，全局支持 `⌘V` 粘贴截图直接入画布。
3. **分层可检索错题本 & 单题上下文聚焦**：
   - 1:1 复刻刷题页同款 **46px 悬停自动展开侧栏**（支持图钉固定 / 题号状态速跳 / 实时搜索 / 按状态、错因、考频归纳 / 错因标签过滤 / `遮解` 滑动开关）。
   - 右侧按「题目原干 → 我的失分点 → 核心解法 → 考场防坑法则」四层卡片展示，支持一键切换 `待重做 / 待复测 / 已斩杀`、`遮住重做` 自测与二次确认删除。
   - 错题页提问**默认仅绑定当前选中的这一道错题**（一题一会话，切题自动切换）；内置 LaTeX 安全截断，避免公式在 `$...$` / `$$...$$` 中间被截断。
4. **离线 KaTeX 公式 & 原生视觉一致性**：
   - 修复离线 KaTeX 20 套 `.woff2` 字体内联样式，支持 `####`–`######` 标题、分割线、窄栏长公式横向滚动，以及对偶发反引号包裹纯 LaTeX 的自动渲染。
   - 左侧栏图标升级为 **24×24 透明底单色线性闪电 SVG**（自动适配深浅色主题），左右顶栏 42px 齐平。
5. **零依赖 Python MCP 服务 & 对话内原生卡片**：
   - `finals_open_workbench` / `finals_get_status` / `finals_publish_quiz` / `finals_record_mistake` / `finals_update_doc` / `finals_index_materials` / `finals_read_tablet_pages`。
   - 内置 USB/ADB 平板投屏、局域网零 App 手写纸与离线 QR 码、macOS 原生窗口捕获与多页缩略图，以及 Matrix 单/多文件 C++17 真编译判题。

## 快速安装

```bash
git clone https://github.com/CharksChen/oh-my-finals.git
cd oh-my-finals

# 安装 Antigravity 原生插件
cp -R packages/antigravity-oh-my-finals ~/.gemini/config/plugins/oh-my-finals

# 将本仓库作为默认复习工作区（或通过 mcp_config.json 的 OH_MY_FINALS_DIR 指定任意路径）
mkdir -p ~/.gemini/antigravity/scratch
ln -s "$(pwd)" ~/.gemini/antigravity/scratch/oh-my-finals
```

如需重新构建 `server/ui/workbench.html` 与 `card.html`：

```bash
python3 ~/.gemini/config/plugins/oh-my-finals/server/build_app_html.py
```

安装后在 Antigravity 左侧栏点击 **「刷题」**（或在任意对话辅助面板点 **`+ → 刷题`**）即可使用。
