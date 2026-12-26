# 图络 TuLuo

以思维导图管理项目与资料的 Windows 桌面软件。文件留在原文件夹，图络只读取目录结构，把项目画成一张可缩放、可折叠的图。

> 当前版本：**1.12.0**（Windows 桌面版；画布文件夹分页、版本节点交互统一、端口圆点与加号整合）
>
> 本仓库是原创实现，功能形态参考规划、设计、工程咨询行业的同类工具，与「案序」等产品没有隶属关系，不包含其代码、图标、文案或品牌资源。

## 现在能做什么

- **项目文件夹 → 思维导图**：选择任意本地文件夹，图络读取目录，把文件夹和文件画成横向树。
- **按需展开 + 文件夹分页**：文件夹默认折叠，点击箭头才读取下一层；画布上展开的文件夹每页显示 10 项，子项下方带标准分页器（总页数、首页/末页、上一页/下一页、页码跳转），图片节点不在画布直接加载原图。
- **搜索**：在整个项目里按文件名搜索，支持多个关键词、结果自动展开定位。
- **预览**：图片、视频、音频、PDF、Word、Excel、PPT、DXF、文本、代码。
- **文件操作**：新建文件夹、重命名、移动、拖拽移动、删除到图络回收站，多选批量操作，完整撤销/重做。
- **版本组**：自动识别 `v1 / v2 / 定稿 / 日期 / (1)` 等版本文件；版本节点单击选中并预览当前定稿、双击用系统应用打开；点击文件名旁的堆叠图标或右键「版本管理」切换版本、标记定稿。
- **节点标注**：颜色、备注、版本标签，只保存在图络里，不改文件名。
- **项目任务**：任务看板、优先级、起止日期、负责人、时间轴。
- **审查记录**：审查人、日期、通过/退回、审查意见。
- **项目台账**：一键导出 Excel（项目 / 任务 / 审查 / 交付）。
- **资料库**：规范、模板、数据、影像、案例分类管理与搜索。
- **知识库**：Markdown 编辑、预览、自动保存、版本历史与恢复。
- **项目地图**：KML / KMZ / GeoJSON / SHP / shapefile 压缩包，图层叠加、项目点位。
- **打包交付**：右键文件夹一键 ZIP、自动清理文件名修改痕迹、交付清单和交付记录。
- **数据包**：导出/导入 `.tuluo` 项目数据包，支持 AES-256-GCM 密码加密。
- **本地优先**：数据和元数据保存在本机，项目原文件不动。
- **三套外观主题**：白模（浅色）、声呐（深色）跟随系统切换，案卷为独立主题；共用同一套布局与组件。
- **详情栏与画布视图**：详情栏默认底部控制台，可在设置切到右侧检查卡；画布支持「导图 / 文件树」两种视图，共享选区与预览。
- **MCP 智能体**：本机 HTTP MCP 服务，外部 AI 可读取项目/文件/知识库，创建任务、写备注、标记定稿。
- **加密同步**：把元数据、任务、审查、备注和知识库用 AES-256-GCM 加密后放进 OneDrive / Nutstore / WPS 等同步文件夹，多台电脑自动同步。
- **本地备份**：每天首次启动自动备份项目元数据/知识库/资料库，保留 14 天。
- **自动更新**：安装版通过 GitHub Releases 自动检查、下载和安装新版本。

## 路线图

| 版本 | 内容 | 状态 |
| --- | --- | --- |
| 0.1 | 核心画布、项目文件夹、文件预览、自动更新 | 已完成 |
| 0.2 | 文件操作、版本组、备注与颜色、撤销栈 | 已完成 |
| 0.3 | Office / CAD 预览、缩略图、相册视图 | 已完成（DWG 需转 DXF） |
| 0.4 | 任务、时间轴、审查记录、台账导出 | 已完成 |
| 0.5 | 资料库、知识库、全文搜索 | 已完成 |
| 0.6 | 项目地图、打包交付、数据包导入导出 | 已完成 |
| 0.7 | MCP 智能体、加密同步 | 已完成 |
| 0.8 | 多选、拖拽、回收站、撤销/重做、文件身份、版本组框、相册、命令面板、搜索筛选 | 已完成 |
| 0.9 | 压缩包/HEIC/旧版 Office 降级、PDF 分批加载、资料库复制导入、知识库页面树、全局搜索 | 已完成 |
| 0.10 | 任务依赖/拖拽/逾期、时间轴拖拽、交付后改动标记、MCP 写权限 | 已完成 |
| 1.0 | 单元测试、每日备份、sandbox、安全与发布基线 | 已完成 |
| 1.1 | 三套外观主题、底部/右侧详情栏、导图/文件树切换、统一快捷键注册表、全局命令面板与帮助、新图标 | 已完成 |

目标是逐步做到与同类产品功能对等：思维导图 + 文件管理 + 项目管理 + 地图 + 资料库 + 知识库 + 智能体。

完整打磨计划见 [docs/POLISH-PLAN.md](docs/POLISH-PLAN.md)（Windows 专用，分 0.8 / 0.9 / 0.10 / 1.0 四个阶段）。

## 外观与快捷键

- **外观**：设置 → 外观主题可选「跟随系统 / 白模 Maquette / 声呐 Sonar / 案卷 Folio」。跟随系统在浅色时用白模、深色时用声呐；案卷为独立主题。
- **布局**：设置 → 布局与画布可切换详情栏位置（底部默认 / 右侧可选）与画布视图（导图 / 文件树）；详情栏位置与主题互相独立。
- **全局**：`Ctrl+K` 命令面板（任意页面可用）· `Ctrl+Shift+F` 全局搜索 · `F1` 或 `Shift+/` 快捷键帮助 · `Ctrl+,` 设置 · `Alt+1…9` 切换主页面 · `Alt+←` 返回上一级。
- **项目**：`Ctrl+1…5` 切换画布/任务/审查/时间线/信息 · `Ctrl+F` 搜索项目文件 · `Ctrl+N` 新建文件夹（在任务/审查页为新建对应记录）· `F2` 重命名 · `Delete` 删除 · `N` 备注 · `P` 预览开关 · `Enter` 打开 · `Ctrl+D` 创建副本 · `F5` 刷新。
- **画布**：`F` 聚焦选中/全部节点 · `Shift+1` 适应画布 · `Ctrl+0` 重置缩放 · `Ctrl+=/-` 放大缩小 · 方向键平移 · `Space`+拖动或中键平移 · 左键框选；`Space` 不再触发预览，`Ctrl+Space` 不再用作全局搜索。
- **知识库**：`Ctrl+S` 保存 · `Ctrl+N` 新建页面 · `Ctrl+F` 搜索页面 · `Ctrl+1/2/3` 编辑/分栏/预览 · `Ctrl+Shift+H` 版本历史。

## 大目录与性能

- 扫描按页读取：先排序再取页，只对当前页条目做 `stat`，目录硬上限 20000 项。
- 画布上每个展开的文件夹按每页 **10 项**分页，子项列下方显示分页器：共 N 页、第一页/最后一页、上一页/下一页、页码窗口跳转；文件夹摘要显示「共 N 项 · 第 x/y 页」。翻页只读取当前页 10 条数据。
- 选中、搜索定位、正在预览的节点即使不在当前页也会固定显示；新建、重命名、移动、复制或压缩出的节点会自动固定，并在目录自动刷新后保留。
- 文件树中展开的目录每次可继续加载 200 项（根目录同样适用）。
- 画布节点不再加载原图缩略图；大相册目录只显示类型图标，选中后在详情栏/检查卡预览。
- 在超大目录里新建、重命名、移动、复制或压缩出的节点会自动固定到当前画布；搜索第 300 项也能正常跳转定位。
- 文件监听按需开启：只对项目根目录和展开/加载过的目录使用原生 `fs.watch`，不再递归遍历整个项目树，也不会为每个文件建监听器；外部改动仍会自动刷新。
- 节点端口：保留彩色圆点（颜色跟随分支色/自定义色）；`+` 新建按钮默认隐藏，悬停到右端圆点附近时动态滑出，可直接点击打开新建菜单。

## 技术栈

- Electron 45 + React 19 + TypeScript + Vite
- React Flow（画布缩放、平移、节点与连线）
- pdf.js（PDF 预览）
- electron-builder + electron-updater（安装包与自动更新）
- GitHub Releases + 本机一键发版脚本（GitHub API，绕过不稳定的 git push）
- MCP SDK（智能体）、Leaflet / shpjs（地图）、docx-preview / xlsx / pptx-preview（Office 预览）

## 智能体 MCP

侧边栏「智能体」页可以在本机启动 MCP 服务：

- 地址：`http://127.0.0.1:3921/mcp`（端口可改，只监听 127.0.0.1）
- 认证：`Authorization: Bearer <token>`，token 在页面里复制
- 支持 Claude / Codex / Cursor / WorkBuddy / 豆包 / 千问 等支持 HTTP MCP 的客户端
- 工具覆盖项目、目录、文件搜索、文本读取、任务、审查、备注、颜色、定稿、资料库和知识库
- 写工具只修改图络元数据，不会删除、移动或覆盖项目原文件
- 每次工具调用都会记录在「智能体 → 调用记录」里

## 加密同步

设置 → 加密同步：

- 选择 OneDrive / Nutstore / WPS 等云盘里的一个文件夹
- 设置同步密码；密码通过系统安全存储（Windows DPAPI）保存在本机
- 可选「每 60 秒自动同步」，同步内容使用 AES-256-GCM 加密
- 同步项目引用、任务、审查、备注、知识库；不同步原项目文件
- 冲突时远端优先，覆盖前会把本机版本备份到 `%APPDATA%\tuluo\data\sync-backups`

## 下载与安装

到 [Releases](https://github.com/JiuZhang-9/tuluo/releases) 下载最新的 `TuLuo-Setup-*.exe`。

- Windows 10 / 11 x64
- 安装包未做商业代码签名，首次运行 SmartScreen 可能提示；选择「更多信息 → 仍要运行」即可。
- 安装后软件会自动检查新版本，顶栏显示更新状态。

## 本地开发

```bash
npm install
npm run dev        # 开发模式
npm run typecheck  # 类型检查
npm run build      # 构建 out/
npm run dist:win   # 本地打 Windows 安装包（不发布）
```

如果 Electron 下载失败，可使用镜像：

```bash
ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/ npm install
```

## 发布与自动更新

发布由 AI 在本机执行（不需要你写代码）：

```bash
npm run release:gh          # 自动把补丁版本 +1，构建并发布
npm run release:gh 0.2.0    # 指定版本
```

脚本会依次完成：

1. 更新 `package.json` / `package-lock.json` 版本并提交；
2. 跑类型检查、构建；
3. 用 electron-builder 生成 NSIS 安装包；
4. 通过 `gh` 的登录态上传到 GitHub Releases（包含 `latest.yml`）。

已经安装图络的电脑会在启动后检查 `https://github.com/JiuZhang-9/tuluo/releases/latest/download/latest.yml`，
自动下载新版本并提示重启安装。

> 仓库里预留了 GitHub Actions 方案，但当前 `gh` 登录 token 没有 `workflow` scope，暂时由本机脚本发版。
> 授权 `gh auth refresh -s workflow` 后可以补上 `.github/workflows/release.yml`，改为推送即自动发布。

## 版本历史

| 版本 | 发布时间 | 重点 |
| --- | --- | --- |
| [1.12.0](https://github.com/JiuZhang-9/tuluo/releases/tag/v1.12.0) | 2026-12-27 | 画布文件夹每页 10 项 + 标准分页器（总页数/首末页/上下页/页码跳转）；版本节点单击选择预览、双击打开、堆叠图标与右键菜单进入版本管理；隐藏常驻加号改为悬停端口圆点动态显示 |
| [1.11.2](https://github.com/JiuZhang-9/tuluo/releases/tag/v1.11.2) | 2026-12-27 | 按需目录监听替代 chokidar 整树递归监听，解决展开文件夹卡顿与内存占用；恢复展开目录并发扫描；节点左/右端口彩色圆点跟随节点颜色 |
| [1.11.1](https://github.com/JiuZhang-9/tuluo/releases/tag/v1.11.1) | 2026-12-27 | 大目录防卡顿：扫描分页、画布每个文件夹只画前 12 项 + 总数提示、文件树每次加载 200 项、去除画布原图缩略图、超大目录操作/搜索定位自动固定显示 |
| [1.11.0](https://github.com/JiuZhang-9/tuluo/releases/tag/v1.11.0) | 2026-12-27 | UI 整体重做：三套主题（白模浅色/声呐深色跟随系统、案卷独立）、新顶栏与纯图标导航轨、底部默认/右侧可选详情栏、导图/文件树画布视图、统一快捷键注册表与全局命令面板/帮助、任务审查键盘可达性、新图标 |
| [1.10.0](https://github.com/JiuZhang-9/tuluo/releases/tag/v1.10.0) | 2026-12-26 | 直接拖拽移动节点并增加确认窗口；拖拽目标虚框/文字反馈；文件节点隐藏新建文件夹；路径条新增返回上一层按钮 |
| [1.9.0](https://github.com/JiuZhang-9/tuluo/releases/tag/v1.9.0) | 2026-12-26 | 节点右侧 `+` 点击/拖出新建文件夹、Word/Excel/文本/Markdown/便签；右键新增打开方式、创建副本、压缩为 ZIP、在终端中打开、属性 |
| [1.8.3](https://github.com/JiuZhang-9/tuluo/releases/tag/v1.8.3) | 2026-12-15 | 新增画布 F 聚焦选中/全部节点；设置新增展开/收起文件夹自动聚焦画布开关 |
| [1.8.2](https://github.com/JiuZhang-9/tuluo/releases/tag/v1.8.2) | 2026-12-15 | 修复打开项目无限重渲染、项目标签页画布串层、按钮与输入框字体/颜色样式回归 |
| [1.8.1](https://github.com/JiuZhang-9/tuluo/releases/tag/v1.8.1) | 2026-12-15 | 自动更新改走 GitHub API（不依赖 github.com 直连），更新失败原因写入提示与 updater.log |
| [1.8.0](https://github.com/JiuZhang-9/tuluo/releases/tag/v1.8.0) | 2026-12-15 | 展开/收起平滑视野、框选选区保持、便签/节点拖拽跟手、菜单弹窗与 Escape 修复、预览面板与页面过渡、加载骨架与全局交互反馈 |
| [1.7.0](https://github.com/JiuZhang-9/tuluo/releases/tag/v1.7.0) | 2026-12-14 | 节点摘要与悬浮按钮、搜索命中高亮、批量右键、展开/收起、快捷键补全、框选缓存与节点 memo |
| [1.6.0](https://github.com/JiuZhang-9/tuluo/releases/tag/v1.6.0) | 2026-12-13 | 方向键平移、Enter 打开、? 快捷键面板、多选拖拽数量提示、布局变化自动适应 |
| [1.5.2](https://github.com/JiuZhang-9/tuluo/releases/tag/v1.5.2) | 2026-12-12 | 框选可 Esc 取消；批量栏区分已选数量和顶层操作对象 |
| [1.5.1](https://github.com/JiuZhang-9/tuluo/releases/tag/v1.5.1) | 2026-12-12 | 框选拖动时实时高亮将要选中的节点 |
| [1.5.0](https://github.com/JiuZhang-9/tuluo/releases/tag/v1.5.0) | 2026-12-12 | 左键框选、Ctrl/Shift 多选、中键/空格平移、拖拽引用/Alt 移动、画布右键菜单 |
| [1.4.0](https://github.com/JiuZhang-9/tuluo/releases/tag/v1.4.0) | 2026-12-12 | 资料库分类树与状态、高德矢量/影像地图、工作台仪表盘、智能体三档权限、Ctrl+Space 全局搜索 |
| [1.3.0](https://github.com/JiuZhang-9/tuluo/releases/tag/v1.3.0) | 2026-12-11 | 引用文件、画布便签、通讯录与项目角色、审查阶段/结论/参与人 |
| [1.2.0](https://github.com/JiuZhang-9/tuluo/releases/tag/v1.2.0) | 2026-12-11 | 版本栈节点、语义版本归组、画布类型过滤、窄图标栏、选中类型标签 |
| [1.1.0](https://github.com/JiuZhang-9/tuluo/releases/tag/v1.1.0) | 2026-12-11 | 画布聚焦模式、顶部路径条、分支自动配色、节点日期与紧凑根节点 |
| [1.0.1](https://github.com/JiuZhang-9/tuluo/releases/tag/v1.0.1) | 2026-12-11 | 修复节点重叠、初始视图裁切；画布节点原生拖拽移动/归类 |
| [1.0.0](https://github.com/JiuZhang-9/tuluo/releases/tag/v1.0.0) | 2026-12-11 | 单元测试、每日备份、sandbox、1.0 质量基线 |
| [0.10.0](https://github.com/JiuZhang-9/tuluo/releases/tag/v0.10.0) | 2026-12-11 | 任务拖拽/依赖、时间轴拖拽、交付改动标记、MCP 写权限 |
| [0.9.0](https://github.com/JiuZhang-9/tuluo/releases/tag/v0.9.0) | 2026-12-11 | 压缩包/HEIC/Office 降级、资料库复制导入、知识库页面树、全局搜索 |
| [0.8.1](https://github.com/JiuZhang-9/tuluo/releases/tag/v0.8.1) | 2026-12-11 | 版本组框、相册、命令面板、搜索筛选、批量移动 |
| [0.8.0](https://github.com/JiuZhang-9/tuluo/releases/tag/v0.8.0) | 2026-12-11 | 多选、拖拽、回收站、撤销/重做、文件身份 |
| [0.7.0](https://github.com/JiuZhang-9/tuluo/releases/tag/v0.7.0) | 2026-12-11 | MCP 智能体、加密同步 |
| [0.6.1](https://github.com/JiuZhang-9/tuluo/releases/tag/v0.6.1) | 2026-12-11 | 修复交付包重名与文件名清理 |
| [0.6.0](https://github.com/JiuZhang-9/tuluo/releases/tag/v0.6.0) | 2026-12-11 | 项目地图、打包交付、加密数据包 |
| [0.5.0](https://github.com/JiuZhang-9/tuluo/releases/tag/v0.5.0) | 2026-12-11 | 资料库、知识库 |
| [0.4.0](https://github.com/JiuZhang-9/tuluo/releases/tag/v0.4.0) | 2026-12-11 | 任务/审查/时间轴（并入 0.5.0，预发布标记） |
| [0.3.0](https://github.com/JiuZhang-9/tuluo/releases/tag/v0.3.0) | 2026-12-11 | Office / DXF 预览 |
| [0.2.0](https://github.com/JiuZhang-9/tuluo/releases/tag/v0.2.0) | 2026-12-11 | 文件操作、版本组、撤销 |
| [0.1.0](https://github.com/JiuZhang-9/tuluo/releases/tag/v0.1.0) | 2026-12-10 | 核心画布、文件预览、自动更新 |

## 数据位置

- 项目文件：你选择的原文件夹，图络不修改。
- 软件数据：`%APPDATA%\tuluo\data\projects.json`，保存项目引用、展开状态和最近打开时间。
- 换电脑时把项目文件夹带过去，重新添加即可；后续版本会提供数据包导入导出。

## 安全与权限

- 渲染进程启用 `contextIsolation`，关闭 `nodeIntegration`，文件访问全部通过 preload 暴露的白名单 IPC。
- 文件预览协议只允许访问已添加项目根目录内的文件，并做路径穿越校验。
- 当前只读取文件；不会自动删除、移动或覆盖项目里的任何内容。

## 版权

代码和界面为原创实现，保留所有权利。第三方依赖遵循各自的开源许可证。
