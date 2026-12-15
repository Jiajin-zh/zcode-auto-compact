# zcode-auto-compact · 自动上下文压缩

让 ZCode **自带的自动压缩**按软/硬两档阈值触发，并且**在上下文弹窗里直接调**——拖完两个滑钮即时生效，全部会话生效，不经过模型。

```
软阈值（每轮开始 / 任务结束）= 窗口 × 30%；硬阈值（任务中最晚）= 窗口 × 40%；都不晚于 ZCode 原生阈值
任务中进入软阈值后，遇到自然检查点就压；没有检查点就在任务结束补判
弹窗滑钮按当前会话模型读写；设置窗口里的两个滑钮是全局默认
```

轮次开始时按软阈值压（上一轮工具链已收尾，摘要不会切断任务）；任务进行中进入软~硬区间后，
遇到自然检查点（助手刚给出可见说明，或刚更新了任务清单）就压，否则等下一个步边界；
涨到硬阈值后下一个步边界必压（安全阀）。

## 设置入口（三选一）

| 入口 | 说明 |
| --- | --- |
| **上下文弹窗里的双滑钮** | 打开输入框旁的上下文容量弹窗，顶部即「自动压缩阈值」两个滑钮：左=软阈值，右=任务中最晚硬阈值，中间半透明带子就是「任务中找合适时机压缩」的区间。滑钮按**当前会话模型**自动读写（标题行显示模型名）：换模型就显示该模型的值，拖动只改该模型；拖动停顿即写入，**即时生效**（运行中的引擎每次判定都会重读配置） |
| `/compact-settings` | 新会话里输入；带数字如 `/compact-settings 30 40` 直接设 |
| 双击 `settings.cmd` | 不开会话也能调；Tk 设置窗口立即打开 |

## 组成（四处引擎改动 + 一处 asar 注入，都可一键还原）

1. **引擎补丁**：`resources/glm/zcode.cjs` 里四处——
   - `getAutoCompactThreshold`：软阈值取 `min(原生阈值, 窗口 × 软阈值 / 100)`，含按模型匹配；
   - `autoCompactIfNeeded` 的 rPt 判定点：任务中的时机 gate——进入软阈值后只放行自然检查点（上一个模型步有可见文本，或工具调用里含任务清单更新），到硬阈值必压；
   - agent 主循环正常结束的 `break` 前：任务结束补判，走软阈值（检查点兜底）；
   - 模型配置构造器 FCe：补 `modelId`/`providerId`，按模型匹配才能生效。

   四处都每次调用重读 `~/.zcode/zcode-auto-compact/config.json`——这就是热生效与全局生效的来源。
2. **弹窗滑钮注入**：`app.asar` 主入口**尾部追加一行** dynamic import（139 字节，其余 31963 个文件逐字节不变），加载 `~/.zcode/zcode-auto-compact/inject-acc.cjs`。它只做三件事：把滑钮脚本注入窗口、经主进程读写配置、记日志。滑钮出现在上下文容量弹窗（`!w-80` 卡片）顶部。

两处改动都有：原样形状校验（不符即拒绝改动，不乱碰）、完整备份、哈希校验的精确还原、ZCode 升级后 SessionStart 自动重打。app.asar 在运行中被锁定时走「待收尾」：后台 waiter 等你完全退出 ZCode 后自动换入（重开生效）。

## 命令

```
python hooks/autocompact.py config [--percent N] [--hard N] [--timing turn|step] [--turn-end on|off] [--patch on|off] [--auto-update on|off] [--reset]
python hooks/autocompact.py config --model <modelId|provider/model|前缀*> [--percent N] [--hard N] [--clear]
python hooks/autocompact.py inject          # 确保弹窗滑钮注入在位（幂等）
python hooks/autocompact.py restore-engine  # 四处引擎改动都还原为原文
python hooks/autocompact.py restore-asar    # 剥离 app.asar 注入行
python hooks/autocompact.py self-update --force
```

## 配置（`~/.zcode/zcode-auto-compact/config.json`）

| 键 | 默认 | 说明 |
| --- | --- | --- |
| `autoCompactPercent` | `30` | 全局软阈值（没有单独覆盖的模型使用）：每轮开始/任务结束按此判定；任务中也从该值开始找自然检查点（10–95） |
| `hardCompactPercent` | `40` | 全局硬阈值：任务中涨到该值后，下一个步边界必压（10–95，且不低于软阈值） |
| `compactTiming` | `turn` | `turn`=轮次开始/任务结束用软阈值、任务中按检查点压、到硬阈值必压；`step`=每步都用软阈值（旧行为） |
| `compactAtTurnEnd` | `true` | 任务正常结束时按软阈值补判（整段任务没遇到检查点时的兜底） |
| `modelThresholds` | `{}` | 按模型覆盖，如 `{"glm-5.4":{"autoCompactPercent":30,"hardCompactPercent":40},"deepseek*":{"autoCompactPercent":20,"hardCompactPercent":25},"account:bigmodel-individual-coding-plan/GLM-5.4":{"autoCompactPercent":50,"hardCompactPercent":60}}`；键支持 modelId / providerId/modelId / 前缀*，未命中用全局值。同一模型多供应商时用 `providerId/modelId` 分别设置，精确项优先；providerId 用原文，不要 URL 编码 |
| `patchEnabled` | `true` | 引擎补丁开关（`restore-engine` 置 `false`） |
| `asarInject` | `true` | 弹窗滑钮注入开关（`restore-asar` 置 `false`） |
| `autoUpdate` | `true` | 新会话启动时自动检查并安装插件更新（经官方 CLI） |

## 生效时机

- **第一次**打补丁/注入：需要完全退出并重开 ZCode（只关窗口不算，从托盘退出）。滑钮的主进程 loader 也只在启动时加载。
- **之后改阈值**：弹窗两个滑钮或命令改完即热生效（运行中引擎按调用重读），全部会话通用。
- **按模型**：1.3.1 起弹窗滑钮读写**当前会话模型**的值（标题行显示模型名，换模型即切换）；设置窗口里的两个滑钮是全局默认。1.3.0 及更早的滑钮只写全局。1.3.2 起会忽略模型下拉打开时的「选择模型」「管理模型」等占位文字，且主进程每 15 秒重放滑钮脚本时不再用全局值覆盖按模型值，换模型/打开下拉不再跳变（loader 侧修复需完全重启生效）。1.3.3 起按供应商区分：`providerId/modelId` 精确项优先于 `modelId`，弹窗与 loader 会把宿主 DOM 里 `%3A` 编码的 providerId 解码后再匹配（旧版 `account:...` 供应商的精确项会因此对不上）。
- **ZCode 升级后**：引擎与 asar 会被换新。下个会话启动时插件自动重打补丁；若新版代码形状变了则拒绝乱改，设置窗口里会显示状态。

## 数据目录

`~/.zcode/zcode-auto-compact/`：`config.json`（设置）、`engine-patch.json` / `engine-heartbeat.json`（引擎补丁记录与心跳）、`engine-backup/`、`inject-acc.cjs` / `inject-renderer.js`（注入脚本，删除 `inject-renderer.js` = 滑块消失的应急开关）、`inject-log.jsonl`（注入侧日志：boot / attach / set）、`asar-pending.json`（待收尾替换）、`update.json`、`last-run.json`。

卸载：先 `restore-engine` + `restore-asar`（或弹窗「还原引擎」），再在 ZCode 设置 → 插件里移除本插件，最后删除数据目录 `~/.zcode/zcode-auto-compact/`。

## 远程 SSH 会话（ZCode Server）

远程工作区的 agent 跑在远端的 ZCode Server 上，压缩由远端引擎判定，本机补丁改不到它。1.0.8 起支持：

1. 把本插件装到远端（同一份 zip / Git 市场；远端需 Python 3.8+）
2. 远端的 SessionStart 自动执行 `patch`：优先用 agent 的 `ZCODE_SERVER_RUNTIME_ROOT`，否则读 `~/.zcode/server/current.json` 的 `releaseDir`，定位 `runtime/zcode.cjs` 并打同一补丁
3. 设置读远端的 `~/.zcode/zcode-auto-compact/config.json`（默认 30/40/turn）；本机弹窗滑钮只写本机设置，不会同步到远端
4. Server 升级换 release 后，下一次会话的 SessionStart 自动重打；重打后需再启动一次远端 agent（或等 Server 下次重启）才加载新引擎，代码形状不符则拒绝改动（fail-safe）
5. 远端没有 `app.asar`，弹窗滑钮注入会自动跳过，不影响引擎补丁

## 分发给他人

**前提**（接收方）：ZCode 桌面版 + Python 3.8+（Windows 用官方安装包即含 tkinter；`python3` / `python` / `py -3` 任一可用）。已在 Windows 11 + ZCode 3.19.1 验证；4.0.0 需 1.0.1 及以上（4.0.0 的引擎里出现了 `$` 开头的压缩名字，1.0.0 会把它判成形状不符而拒绝改动），4.0.0 上的引擎补丁已验证。4.1.2 需 1.1.0 及以上（shouldAutoCompact 的压缩名从 `rPt` 改为 `UPt`，旧锚点会拒绝改动）。4.2.1 已适配（1.3.4 起）：引擎四处补丁与心跳已验证，上下文弹窗（`!w-80` / `div.space-y-3` / `data-slot="progress"`）与模型按钮值（`chat-model-select-trigger` / `data-model-current-value`，`custom:<编码 provider>:<编码 model>`）源码锚点均与 4.2.0 一致；弹窗滑钮注入需完全退出重开后生效。其它 ZCode 版本若目标代码形状不符，插件会拒绝改动并在设置里显示状态，不会乱改。

**方式 A：zip 包（本地市场）**

1. 把 `zcode-auto-compact-vX.Y.Z.zip`（内含 `marketplace.json` + `zcode-auto-compact/`）发给对方
2. 对方解压到任意固定目录（解压后目录里直接就是这两个条目）
3. ZCode → 插件市场 → 添加 → 添加插件市场 → 选择该目录 → 添加
4. 个人 → 对应市场 → 自动上下文压缩 → 安装
5. **完全退出并重开 ZCode**（首次需重启加载引擎补丁与弹窗滑钮；托盘退出，关窗不算）
6. 悬停输入框旁的上下文用量指示器 → 弹窗顶部即两个滑钮

**方式 B：GitHub（支持自动更新）**

把 `marketplace.json` + `zcode-auto-compact/` 放进仓库根目录，对方在插件市场用 **Git URL** 添加该仓库后按上面 4–6 步安装。之后你更新仓库，对方的新会话会自动检查并安装新版（每个会话最多查一次、每小时限频，可关）。

**务必告知接收方**：本插件会给 ZCode 的引擎文件（两处判定逻辑）和 `app.asar`（入口尾部一行）打**可精确还原**的补丁；不满意可随时用 `restore-engine` / `restore-asar` 恢复原样，或直接卸载。
