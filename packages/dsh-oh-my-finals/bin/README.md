# 内置 `adb` 工具目录

`dsh-oh-my-finals` 启动时会**最优先**加载本目录下与当前平台架构匹配的内置 `adb`（若为 `.gz` 压缩归档会在首次运行时自动瞬时解压并赋权），实现开箱即用、免配置环境变量：

```text
bin/
├── darwin-arm64/       # Apple Silicon macOS (M1/M2/M3/M4) — ✅ v2.0 已内置 (ADB 37.0.4)
│   └── adb.gz          # 首次启动自动解压为 adb (0755)
├── darwin-x64/         # Intel macOS — ✅ v2.0 已内置 (ADB 37.0.4)
│   └── adb.gz          # 首次启动自动解压为 adb (0755)
├── win32-x64/          # Windows 64位（放入官方 Platform-Tools 即可免安装）
│   ├── adb.exe         # (或 adb.exe.gz)
│   ├── AdbWinApi.dll
│   └── AdbWinUsbApi.dll
└── linux-x64/          # Linux x64（可选放入官方 adb 或 adb.gz）
    └── adb
```

> 说明：仅需 `adb` 即可完整支持 **USB 有线原画 H.264 实时流**、**局域网无线 ADB 原画 H.264 实时流** 与 **USB 零 App 手写纸**（免 `scrcpy`、免录屏权限）；若当前平台子目录为空（如 Windows 未放包），插件会自动回退搜索本机 `platform-tools` / `winget` / `scoop` 与系统 `PATH`。
