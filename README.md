# GDB Memory Dashboard — 使用指南

## 简介

GDB Memory Dashboard 是一个单页 Web 应用，用于可视化 Kubernetes 集群中容器的内存分析数据。它按 **POD → 容器 → 进程 → Arena/Partition** 的层级结构展示内存信息，适合在大规模集群中快速定位内存问题。

## 快速开始

### 1. 准备数据

确保 `result/` 目录下有两个关键文件：

**`result/container_stats.json`** — 所有容器的统计信息
```json
{
  "containers": [
    {
      "container_id": "abc123...",       // 64位十六进制容器ID
      "container_name": "my-app-main-001", // 容器名称
      "pod_name": "my-app",              // 所属 POD 名称
      "state": "Running",                // 容器状态
      "image": "registry.io/app:v1.0",   // 镜像信息
      "created": "2026-06-11T08:00:00Z", // 创建时间
      "memory_usage_bytes": 536870912,   // 内存使用（字节）
      "memory_limit_bytes": 1073741824,  // 内存限制（字节）
      "memory_usage_percent": 50.0       // 使用百分比
    }
  ]
}
```

**`result/{container_id}.json`** — 每个容器独立的进程内存详情
```json
{
  "processes": [
    {
      "pid": "12345",
      "comm": "java",
      "arena": [
        { "name": "main", "system_bytes": 268435456, "in_use_bytes": 201326592 },
        { "name": "heap", "system_bytes": 536870912, "in_use_bytes": 402653184 },
        { "name": "Total", "system_bytes": 805306368, "in_use_bytes": 603979776,
          "max_mmap_regions": 1024, "max_mmap_bytes": 1073741824 }
      ],
      "partition": {
        "zone_0": "Memory zone zone_0\n  Total: 140.8 MiB | Used: 116.3 MiB\n  Utilization: 82.6%\n  Chunks: 264 | Fragmentation: 19.9%"
      }
    }
  ]
}
```

### 2. 启动服务

在项目根目录下：

```bash
# 方式一：Node.js（推荐）
cd "D:\01 workspace\Memory tool\gdb-memory"
npx serve .

# 方式二：Python
python -m http.server 8080

# 方式三：直接用浏览器打开 index.html（部分浏览器可能因跨域限制无法加载 JSON）
```

浏览器访问 `http://localhost:3000`。

## 功能说明

### 概览页

| 模块 | 说明 |
|------|------|
| **侧边栏** | POD 层级树，点击展开/折叠子容器列表 |
| **摘要卡片** | POD 总数、容器总数、总内存消耗、平均使用率 |
| **容器表格** | 所有容器的列表，包含状态徽章、内存进度条 |
| **搜索** | 侧边栏搜索框可过滤 POD/容器，实时筛选树和表格 |
| **刷新** | `↻ Refresh` 按钮重新加载数据 |
| **快捷键** | 暂未配置全局快捷键（搜索框键入即可过滤） |

### 容器详情

点击概览页中任意容器行（表格或侧边栏均可），右侧内容区域切换为该容器的详细信息：

| 模块 | 说明 |
|------|------|
| **返回** | `← Overview` 按钮回到概览 |
| **信息头** | 容器名、ID、POD、状态、镜像、内存进度条 |
| **进程概览** | 进程数量、总进程内存、Arena 总数 |
| **进程过滤** | 输入 PID 或进程名，实时过滤进程列表 |
| **进程卡片** | 点击展开查看 Arena 内存表和 Partition 分区信息 |
| **全部展开/折叠** | 暂不支持（每个进程需单独点击展开） |

### Arena 内存表

展开进程卡片后显示：

- 每个 Arena 的 `system_bytes`（系统分配）、`in_use_bytes`（实际使用）、使用率百分比和进度条
- **◆ Total** 行汇总全部 Arena，并显示 `max_mmap_regions` 和 `max_mmap_bytes`（如果数据中有）

### Partition 分区

位于 Arena 表下方，每个分区名称可独立展开/折叠，内容以代码块样式展示分区详情文本。

## 数据加载机制

- `container_stats.json` 在页面初始化时加载，约 10~20 KB，适合 300+ 容器场景
- 各个 `{container_id}.json` 在**首次点击**容器时才按需加载
- 已加载的容器数据会**缓存**在内存中，切换回来无需重新请求
- 单个容器 JSON 可能达数 MB，加载期间显示 loading 动画，不会阻塞 UI

## 接入真实数据

### 数据采集脚本参考

容器内存分析 JSON 通常由 GDB 或 jemalloc 工具生成。文件名必须精确匹配 `container_id`。

确保 `container_stats.json` 中的 `container_id` 与 `{container_id}.json` 的文件名**一一对应**：

```bash
# 检查一致性
ls result/ | grep -c ".json"
# 统计文件数量应为：containers 数量 + 1（container_stats.json 自身）
```

### 大文件优化建议

如果单个容器 JSON 超过 5 MB 导致加载较慢：

1. 在采集侧减少不必要的 Arena 或 Partition 条目
2. 对 `partition` 字符串做截断处理
3. 按进程分文件存储，进一步降低单文件大小

## 文件结构

```
gdb-memory/
├── index.html           ← 唯一入口文件（单页应用）
├── result/
│   ├── container_stats.json          ← 容器统计（必需）
│   └── {container_id}.json           ← 各容器详情（必需，按需加载）
└── README.md            ← 本文件
```

## 常见问题

**Q: 页面显示 "Loading data..." 但不显示内容**

打开浏览器开发者工具（`F12`）→ `Console` 查看报错。通常是 `container_stats.json` 不存在或格式错误。

**Q: 点击容器没反应**

检查 Console 是否有 JavaScript 报错。确认 `container_stats.json` 中该容器的 `container_id` 与 `result/` 下的 JSON 文件名完全一致。

**Q: 可以直接双击 index.html 打开吗**

部分浏览器允许 `file://` 协议加载同目录 JSON，部分会拦截。推荐使用 `npx serve` 或 `python -m http.server`。

**Q: 如何更换界面风格**

修改 `index.html` 中 `<style>` 标签里 `:root` 的 CSS 变量，主要颜色变量：

- `--ac`：主题色（默认青色）
- `--gn`：绿色（正常状态）
- `--am`：橙色（警告）
- `--rd`：红色（危险）
- `--bg0` ~ `--bg3`：背景层级
