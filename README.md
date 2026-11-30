<div align="center">
  <img src="assets/icon.svg" alt="Antigravity Context Monitor" width="96" height="96" />
  <h1>Antigravity Context Monitor</h1>
  <p>
    Native Auxiliary Pane Sidecar UI Plugin for Google Antigravity 2.0 / IDE<br />
    <sub>实时上下文窗口用量圆环 · 缓存命中拆分 · 每步 Token 增长轨迹</sub>
  </p>
  <p>
    <a href="#简体中文">简体中文</a> · <a href="#english">English</a>
  </p>
  <p>
    <img src="assets/preview.png" alt="Antigravity Context Monitor Preview" width="840" />
  </p>
</div>

---

## 简体中文

**Antigravity Context Monitor** 是专为 **Google Antigravity 2.0 / IDE** 设计的原生右侧辅助栏（Auxiliary Pane）实时上下文窗口（Context Window）用量监控插件（Sidecar UI Plugin）。

Antigravity 桌面端默认不在输入框旁展示当前对话的上下文占用百分比，但底层会在 `<appData>/brain/<conversationId>/.system_generated/logs/transcript.jsonl` 的每一步 `PLANNER_RESPONSE` 中实时记录精确的 `input_tokens`、`cache_read_tokens` 和 `output_tokens`。本插件通过官方 `sidecar_sdk` 将其实时可视化在右侧辅助栏中。

### 核心特性

- **100% 自动跟随当前对话**：基于 `window.sidecar.conversationId` 自动锁定当前左侧正在进行的会话，切换对话时自动同步，无需手动选择，并自动过滤后台子代理（Subagent）日志干扰。
- **按模型自动匹配窗口上限**：
  - **自动模式（默认）**：识别到 `Gemini` 系列模型自动按 **`1M`（1,000,000 tokens）** 计；识别到 `Claude`（Sonnet / Opus / Haiku）系列模型自动按 **`200k`（200,000 tokens）** 计。
  - 支持一键手动切换 `200k`（软压缩警戒线）或 `1M` 档位。
- **真实账单拆分（避免缓存过期误导）**：
  - 清晰区分 **缓存命中输入 (`cache_read_tokens`)**、**未命中缓存输入 (`input_tokens`)** 与 **本步净增上下文 (`Δ Context`)**。
  - 当隔天或超时导致服务端 KV 缓存刷新（`cache_read_tokens = 0`）时，自动标注 `缓存已刷新`，不会将缓存重算误认为单步上下文暴涨。
- **历史峰值、压缩识别与子代理汇总**：
  - 自动统计会话的**历史峰值 Token** 与 `/compact`（或后端自动压缩）触发次数，并在轨迹列表中高亮标记 **`压缩 -xxxk`**。
  - 若当前主会话派出了子代理（Subagents），自动汇总关联子代理个数及子代理上下文消耗。
- **零外部依赖**：纯原生 Node ESM + `sidecar_sdk`，通过文件 `mtime:size` 缓存实现毫秒级轮询、零额外 CPU 占用。

### 安装方法

将本仓库克隆或复制到 Antigravity 的全局插件目录 `~/.gemini/config/plugins/context-monitor`：

#### Windows (PowerShell)
```powershell
git clone https://github.com/Su-1003/antigravity-context-monitor.git "$HOME\.gemini\config\plugins\context-monitor"
```

#### macOS / Linux
```bash
git clone https://github.com/Su-1003/antigravity-context-monitor.git ~/.gemini/config/plugins/context-monitor
```

### 使用方法

1. 放入 `~/.gemini/config/plugins/context-monitor` 后，Antigravity 会自动发现并启动 `context-monitor/context_pane` 后台服务（也可在客户端点击 `customization://context-monitor` 查看状态）。
2. 在任意对话中让 Agent 输出胶囊链接 `[Context](sidecar://context-monitor/context_pane/)`，点击即可在右侧辅助栏（Auxiliary Pane）常驻展开监控面板。

### 目录结构

```text
context-monitor/
├── plugin.json                        # 插件清单
├── README.md                          # 中英双语说明文档
├── assets/
│   ├── icon.svg                       # 插件矢量主图标
│   ├── icon-512.png                   # 512x512 透明底 PNG 主图标
│   ├── icon-3d-512.png                # 512x512 3D 磨砂玻璃版图标
│   ├── icon.ico                       # Windows 多尺寸图标 (16–256px)
│   ├── mark.svg                       # 极简徽标矢量图
│   ├── social-preview.png             # GitHub Social Preview 横幅 (1280x640)
│   └── preview.png                    # 右侧辅助栏效果预览图
└── sidecars/
    └── context_pane/
        ├── sidecar.json               # Sidecar AUX_PANE 视图配置
        ├── package.json               # ESM 模块声明
        ├── main.mjs                   # 读取与解析 transcript.jsonl 的本地服务
        └── index.html                 # 右侧栏圆环仪表盘与轨迹前端
```

---

## English

**Antigravity Context Monitor** is a native Auxiliary Pane Sidecar UI Plugin for **Google Antigravity 2.0 / IDE** that displays a real-time Context Window usage ring gauge and per-step token breakdown.

While the Antigravity desktop client does not natively render a persistent context percentage ring next to the chat input box, it logs exact `input_tokens`, `cache_read_tokens`, and `output_tokens` on every `PLANNER_RESPONSE` step inside `<appData>/brain/<conversationId>/.system_generated/logs/transcript.jsonl`. This plugin visualizes those live metrics directly in the right-hand Auxiliary Pane using the official `sidecar_sdk`.

### Key Features

- **Automatic Active Conversation Tracking**: Automatically binds to the active conversation via `window.sidecar.conversationId` and filters out background subagent logs.
- **Model-Aware Context Limits**:
  - **Auto Mode (Default)**: Automatically selects **`1M` (1,000,000 tokens)** for `Gemini` models and **`200k` (200,000 tokens)** for `Claude` (Sonnet / Opus / Haiku) models.
  - Includes one-click manual overrides for `200k` (soft compaction threshold) and `1M`.
- **Accurate Token & Cache Breakdown**:
  - Separates **Cached Input (`cache_read_tokens`)**, **Uncached Input (`input_tokens`)**, and **Net Step Context Delta (`Δ Context`)**.
  - Detects KV prompt cache expiration (`cache_read_tokens = 0` on subsequent turns) and badges it as a cache refresh rather than a false single-turn context spike.
- **Peak Tracking, Compaction Detection & Subagent Rollup**:
  - Tracks **Peak Context Tokens** and counts `/compact` (or auto-compaction) events, highlighting compaction drops (`压缩 -xxxk`) in green in the step history.
  - Automatically aggregates token usage across child subagents spawned by the current conversation.
- **Zero External Dependencies**: Built with plain Node.js ESM and Antigravity's built-in `sidecar_sdk`, using `mtime:size` caching for zero idle CPU overhead.

### Installation

Clone this repository directly into your global Antigravity plugins directory (`~/.gemini/config/plugins/context-monitor`):

#### Windows (PowerShell)
```powershell
git clone https://github.com/Su-1003/antigravity-context-monitor.git "$HOME\.gemini\config\plugins\context-monitor"
```

#### macOS / Linux
```bash
git clone https://github.com/Su-1003/antigravity-context-monitor.git ~/.gemini/config/plugins/context-monitor
```

### Usage

1. Once placed in `~/.gemini/config/plugins/context-monitor`, Antigravity automatically discovers and launches the `context-monitor/context_pane` sidecar (manageable via `customization://context-monitor`).
2. Click a `[Context](sidecar://context-monitor/context_pane/)` pill in chat to toggle the live Context Monitor panel in the right-hand Auxiliary Pane.

### License

MIT
