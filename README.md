# zcode-auto-compact · ZCode 自动上下文压缩

让 ZCode 自带的上下文自动压缩**按你设定的百分比提前触发**，并直接在**上下文容量弹窗里拖两个滑钮**——拖完即时生效，全部会话生效，不经过模型。

<!-- TODO: 补一张最终版弹窗截图到 docs/ 并取消注释：<p><img src="docs/popup.png" width="360"/></p> -->

```
软阈值（每轮开始 / 任务结束）= 窗口 × 30%；硬阈值（任务中最晚）= 窗口 × 40%；都不晚于 ZCode 原生阈值
任务中进入软阈值后，遇到自然检查点就压；没有检查点就在任务结束补判
弹窗滑钮按当前会话模型读写；设置窗口里的两个滑钮是全局默认
每模型可覆盖，如 GLM-5.4 用 30/40、deepseek-flash 用 20/25
```

默认 30/40：1M 窗口在每轮开始时用到约 300K 就先压；任务进行中进入 300K~400K 后，
遇到自然检查点（助手刚给出可见说明，或刚更新了任务清单）就压，不会在工具执行中间打断；
涨到 400K 则在下一个步边界必压。整段任务都在静默调工具、没遇到检查点，就在任务正常结束时补判。
原生默认要到 ~90% 以上才压。

## 功能一览

| 能力 | 说明 |
| --- | --- |
| 弹窗内双滑钮 | 悬停输入框旁的上下文用量指示器（圆环/百分比）→ 弹窗顶部「自动压缩阈值」两个滑钮：左=软阈值，右=任务中最晚硬阈值，中间半透明带子是「任务中找合适时机压缩」的区间。滑钮按**当前会话模型**自动读写：换模型就显示该模型的值，拖动只改该模型；标题行会显示模型名。拖动停顿 250ms 即写入 |
| 两档时机 | 每轮开始按软阈值压（上一轮工具链已收尾）；任务进行中进入软阈值后，遇到自然检查点（助手有可见说明，或刚更新任务清单）就压，到硬阈值则在下一个步边界必压。可切回旧的「每步都按软阈值」 |
| 任务结束压缩 | 任务正常结束（模型已给出最终回复、没有待执行的工具调用）时再按软阈值判一次：整段任务都没遇到检查点，就在这里兜底压掉，下一轮开始不必等。默认开，设置窗口或 `--turn-end off` 可关 |
| 按模型覆盖 | 弹窗滑钮按当前模型自动建/改精确项；也可在设置窗口「按模型设置 → 管理…」或 `config --model …` 显式管理。匹配串支持 `provider/model`、`modelId`、前缀 `*`（如 `deepseek*`、`glm-5.*`），未命中用全局值；**同一个模型挂在多个供应商时，用 `provider/model` 分别设不同区间**（精确项优先于 modelId 项）。每次判定实时读配置 |
| 远程会话 | 远程 SSH 工作区跑在 ZCode Server 上，压缩由远端引擎判定。在远端安装本插件后，SessionStart 会把同一补丁打到 `~/.zcode/server/releases/<版本>/runtime/zcode.cjs`，Server 升级后自动重打（重打后下一次 agent 启动生效）。本机滑钮只写本机设置；远程阈值改远端的 `~/.zcode/zcode-auto-compact/config.json` |
| 即时生效 | 运行中的引擎**每次判定压缩时实时重读配置**——改完当前会话与所有会话立即按新阈值，无需重启 |
| 设置窗口 | `/compact-settings` 打开；`/compact-settings 30 40` 直接设；双击插件目录 `settings.cmd` 秒开（不经过模型） |
| 自动更新 | 经 ZCode 官方 CLI（`plugins marketplace update` + `plugins update`）：新会话检查、每小时限频、安装前语法预检、坏版本拒装 |
| 自修复 | ZCode 升级覆盖引擎/asar 后，下个会话自动重打补丁；目标代码形状不符则拒绝改动并在设置里显示状态 |
| 版本识别 | 从 `app.asar` 的 `package.json` 读实际 ZCode 版本（远程 Server 读 `current.json`），状态与设置窗口里显示；锚点按代码形状匹配，3.19.1 / 4.0.0 / 4.1.2 / 4.2.1 通用 |
| 零打扰 | 不往模型上下文注入任何文字；无状态条、无监控常驻（仅换文件时短暂存在后台 waiter） |

## 实现与安全

| 改动 | 范围 | 还原 |
| --- | --- | --- |
| 引擎 `resources/glm/zcode.cjs` | 四处：`getAutoCompactThreshold`（软阈值，约 82 → 1.9K 字节，含按模型匹配）+ `autoCompactIfNeeded` 的 rPt 判定点（时机 gate，约 2.5K 字节：按模型硬阈值 + 检查点识别）+ agent 主循环正常结束的 `break` 前（任务结束判定，约 0.8K 字节）+ 模型配置构造器 FCe（补 modelId/providerId，约 40 字节）；阈值取 `min(原生阈值, 窗口×百分比/100)`。gate 在每个模型请求前判定：进入软阈值后，上一个模型步有可见文本或更新过任务清单（检查点）才压；没到硬阈值且不是检查点就跳过，到硬阈值必压；结束判定用 `modelStepIndex=0` 走软阈值兜底。判定点总在工具批执行完、下一次模型请求之前。窗口用 ZCode 自己解析的模型设置 | `restore-engine`：四处都按原文形状精确回退 + 目标函数及紧邻上下文的 SHA256 校验（1.0.2 起，不受同文件里其它补丁影响）；结束判定按块首尾精确匹配后整块移除 |
| `app.asar` | 主入口 `out/main/index.js` **尾部一行** dynamic import（139 字节），其余 31963 个文件逐字节不变，入口经语法检查后才写入 | `restore-asar`：剥离注入行后逐字节还原 |
| 滑钮 UI | 主进程 loader 只做三件事：挂两个滑钮、经主进程读写配置、记日志；全部 try/catch，任何异常不影响 ZCode | 删除 `~/.zcode/zcode-auto-compact/inject-renderer.js`，重启后消失 |

设置存于 `~/.zcode/zcode-auto-compact/config.json`（升级插件不丢）；带防抖与跨进程锁。

## 安装

**前提**：ZCode 桌面版 + Python 3.8+（Windows 官方安装包即含 tkinter；`python3` / `python` / `py -3` 任一可用）。

**方式 A · Git 仓库（推荐，支持自动更新）**

1. ZCode → 插件市场 → 添加 → **添加插件市场**，填以下任一地址 → 添加
   - `Jiajin-zh/zcode-auto-compact`（走 HTTPS）
   - `git@github.com:Jiajin-zh/zcode-auto-compact.git`（**HTTPS 被网络重置时用这个**，需本机有可用的 GitHub SSH key）
2. 个人 → 对应市场 → 「自动上下文压缩」→ 安装
3. **完全退出并重开 ZCode**（托盘退出，关窗不算；首次必须，之后改阈值免重启）
4. 悬停输入框旁的上下文指示器 → 弹窗顶部即两个滑钮

**方式 B · zip（内网/离线）**：从 [dist/](dist/) 下载 zip 解压到**固定目录**，把该目录作为本地插件市场添加，其余同上。

**发给别人**：把 `Jiajin-zh/zcode-auto-compact` 发给对方，对方在 插件市场 → 添加 → 添加插件市场 里粘贴即可（公开仓库，不需要给任何 key）；对方网络到不了 GitHub 时，把 `dist/zcode-auto-compact-v1.1.0.zip` 发过去，解压到固定目录，把该目录作为本地插件市场添加。对方需要 Python 3.8+。

## 配置

| 键 | 默认 | 说明 |
| --- | --- | --- |
| `autoCompactPercent` | `30` | 全局软阈值（没有单独覆盖的模型使用）：每轮开始 / 任务正常结束时，用量达到模型上下文窗口的该百分比就先压；任务中也从该值开始找自然检查点（10–95） |
| `hardCompactPercent` | `40` | 全局硬阈值：任务中涨到该百分比后，下一个步边界必压，不再等检查点（10–95，且不低于软阈值） |
| `compactTiming` | `turn` | `turn`=轮次开始/任务结束用软阈值、任务中进入软阈值后按检查点压、到硬阈值必压；`step`=每步都按软阈值（旧行为） |
| `compactAtTurnEnd` | `true` | 任务正常结束时再按软阈值判一次（`false`：只在下一轮开始压） |
| `modelThresholds` | `{}` | 按模型覆盖，如 `{"glm-5.4":{"autoCompactPercent":30,"hardCompactPercent":40},"deepseek*":{"autoCompactPercent":20,"hardCompactPercent":25}}`；键支持 `providerId/modelId`、`modelId`、前缀 `*`（忽略大小写），未命中用上面的全局值。弹窗滑钮拖动时会自动建/改当前模型的 `modelId` 精确项 |
| `patchEnabled` | `true` | 引擎补丁开关（`restore-engine` 会置 `false`） |
| `asarInject` | `true` | 弹窗滑钮注入开关（`restore-asar` 会置 `false`） |
| `autoUpdate` | `true` | 自动更新开关 |
| `autoUpdateIntervalMinutes` | `60` | 两次自动检查的最小间隔 |

上下文窗口大小自动取自 ZCode 的模型设置（个人规则 > 内置预设 > 宿主默认 200K），与宿主同规则解析。

### 按模型设置示例

```bash
python hooks/autocompact.py config --model GLM-5.4 --percent 30 --hard 40
python hooks/autocompact.py config --model "deepseek*" --percent 20 --hard 25
python hooks/autocompact.py config --model "account:bigmodel-individual-coding-plan/GLM-5.4" --percent 25
python hooks/autocompact.py config --model "account:bigmodel-individual-coding-plan/GLM-5.4" --percent 50 --hard 60
python hooks/autocompact.py config --model "other-provider/GLM-5.4" --percent 20 --hard 25
python hooks/autocompact.py config --model "deepseek*" --clear   # 删除该覆盖
```

同一个 `modelId` 挂在两个供应商时，上面两行 `provider/model` 会分别命中各自的区间；弹窗滑钮在对应供应商下会自动读写对应的精确项。`providerId` 用原文（如 `account:bigmodel-individual-coding-plan`），不要 URL 编码；1.3.3 起弹窗会自动把宿主 DOM 里的 `%3A` 编码解码后再匹配。

匹配顺序：`providerId/modelId` 精确 → `modelId` 精确 → 前缀 `*`（最长优先）→ 全局值（忽略大小写）。
覆盖只改百分比，窗口仍按当前模型自己的窗口计算；没写的软/硬项沿用全局值。

## 命令速查

```bash
python hooks/autocompact.py config [--percent N] [--hard N] [--timing turn|step] [--turn-end on|off] [--patch on|off] [--auto-update on|off] [--reset]
python hooks/autocompact.py config --model <modelId|provider/model|前缀*> [--percent N] [--hard N] [--clear]
python hooks/autocompact.py inject          # 确保弹窗滑钮注入在位（幂等）
python hooks/autocompact.py restore-engine  # 四处引擎改动都还原为原文
python hooks/autocompact.py restore-asar    # 剥离 app.asar 注入行
python hooks/autocompact.py self-update --force   # 立即检查并安装更新
```

## 常见问题

- **为什么首次要完全重启？** 引擎与 app.asar 只在进程启动时加载；首次打补丁/注入后需重启一次。之后**改阈值全程热生效**（引擎每次判定重读配置）。
- **任务结束后没压，非要等我发下一条消息？** 先看设置窗口的引擎状态：如果显示「已写入，但当前引擎进程还是补丁前的（心跳 … 早于补丁 …）」或「完全重启后生效」，说明 ZCode 还在用旧进程——**托盘退出重开**（关窗只是隐藏到托盘，进程不退出）。1.2.0 起任务正常结束会补判一次；更早版本没有这一步。
- **怎么给不同模型设不同阈值？** 直接把上下文弹窗里的两个滑钮拖到你想要的值——滑钮按当前模型自动建/改精确项，换模型就显示该模型的值。要批量（如 `deepseek*`、`glm-5.*`）或按 `provider/model` 指定，用设置窗口「按模型设置 → 管理…」或 `config --model <匹配串> --percent N --hard M`。每次判定实时读配置，改完新请求即生效（不用重启）。
- **为什么在 A 模型拖的值，切到 B 模型也跟着变？** 1.3.1 起滑钮按当前模型读写（标题行会显示模型名），不会互相影响。若仍看到联动，先确认已**完全退出重开** ZCode——滑钮的主进程 loader 只在启动时加载；1.3.0 及更早的滑钮只写全局值，按模型要用「按模型设置」。
- **打开模型下拉 / 切换模型时数字乱跳？** 1.3.2 修了两个抖动来源：① 模型下拉打开瞬间，触发按钮上读模型名的属性会消失，旧版会把「选择模型」「管理模型」当成模型名去查阈值，于是滑钮被打回全局值；② 主进程每 15 秒重放滑钮脚本时会用全局值重新初始化，按模型设过阈值的窗口会被周期性打回全局值、最多 5 秒后才纠正。1.3.2 起占位文字会被忽略（保留上一个真实模型），重放也不再覆盖已解析的按模型值。升级后弹窗滑钮脚本热更新；主进程 loader 的修复要**完全退出重开** ZCode 才加载。
- **同一个模型，不同供应商能设不同阈值吗？** 能。用 `providerId/modelId` 作键，例如 `account:bigmodel-individual-coding-plan/GLM-5.4` 和 `other-provider/GLM-5.4` 各设一组，匹配时 `provider/model` 精确项优先于 `modelId` 项。1.3.3 修了 providerId 的编码问题：宿主 DOM 里是 `account%3Abigmodel-...`，配置和引擎里是 `account:bigmodel-...`，旧版两边对不上，导致按供应商的项在弹窗里显示不出来或引擎不生效；现在弹窗和 loader 都会先解码。设置窗口「按模型设置 → 管理…」里有「当前模型」按钮，可直接填入当前 `provider/model`。
- **为什么到了软阈值却不一定马上压？** 任务进行中，软阈值只是「开始找时机」：要等上一个模型步给出可见说明、或刚更新过任务清单（自然检查点），才会压；否则等下一个步边界再看。这样不会在连续调工具的中途突然停下做摘要。涨到硬阈值后，下一个步边界必压（安全阀）。整段任务都没遇到检查点，就由任务**正常结束**时的补判兜底（默认开）。任务被取消/出错结束时不会补判，留给下一次轮次开始。
- **什么时候压最合适？** 轮次边界（你发消息、模型还没回复）、任务中的自然检查点（助手刚说明完进展或更新了任务清单）、任务刚结束（回复已给出、工具链已收尾）都是安全节点。压缩判定总在工具批执行完、下一次模型请求之前，不会打断正在执行的工具。
- **滑动后多久生效？** 停顿 250ms 落盘，下一次模型请求的压缩判定即按新值；所有窗口的两个滑钮即时同步。
- **支持哪些模型？** 窗口按 ZCode 模型设置解析（如 GLM 1M、DeepSeek 1M）；百分比相对当前会话模型的窗口计算。
- **ZCode 升级后会失效吗？** 引擎/asar 会被换新，下个会话自动重打；若新版代码形状改变则拒绝改动（fail-safe），设置窗口会显示状态。
- **ZCode 4.0.0 上引擎补丁没打上？** 需要 1.0.1 及以上。4.0.0 的引擎里压缩后的名字会出现 `$` 开头（如 `$ue`），1.0.0 的形状匹配不认 `$`，把它判成「形状不符」而拒绝改动（状态显示 `foreign`）。1.0.1 起标识符按 `[\w$]+` 匹配，在 3.19.1 上的行为不变。
- **ZCode 4.1.2 上要哪个版本？** 1.1.0 起。4.1.2 把 `shouldAutoCompact` 的压缩名从 `rPt` 换成 `UPt`，1.0.x 的锚点写死 `rPt`，会拒绝改动；1.1.0 按调用形状匹配，3.19.1 / 4.0.0 / 4.1.2 / 4.2.1 都能打。状态与设置窗口里会显示识别到的 ZCode 版本。
- **补丁显示已打上却不生效？** 看数据目录里的 `engine-heartbeat.json` 在新会话里有没有更新（补丁后的函数首次运行时写出）。另外 4.0.0 的桌面端代码里有 `ZCODE_DESKTOP_AGENT_BYTECODE=1` 开关，开启后会话改跑字节码版引擎，源码补丁不生效；当前版本默认不开。
- **和 zcode-adb-patch 一起用要注意什么？** 两者是独立插件，改同一个引擎文件的不同位置，可共存，先后顺序无关（本插件 1.0.2 起）：zcode-adb-patch 替换引擎前后会确认文件有没有被别的进程改过，两个钩子同时运行也不会互相覆盖；本插件的 `restore-engine` 只校验目标函数及紧邻上下文，不被别处的改动误伤。若 adb 补丁是用 `re-patch-adb.sh` 脚本打的，先跑脚本再开新会话（脚本要存下该版本的原版）。本插件低于 1.0.2 时，先让它打、后打 adb 补丁会让 `restore-engine` 因整文件哈希不一致而拒绝写入。
- **钩子以崩溃码退出（3221225477，日志里有 `Fatal Python error: _enter_buffered_busy`）？** 旧版在宿主没有关闭钩子标准输入的情况下，会在工作做完后的退出阶段崩溃（不影响补丁结果）。ZCode 正常会关闭，所以一般遇不到；1.0.2 起改为直接退出。
- **远程 SSH 会话也生效吗？** 默认只改本机，远程会话由远端 ZCode Server 的引擎决定。1.0.8 起支持：在远端（Server 所在机器）安装本插件，SessionStart 会把补丁打到 `~/.zcode/server/releases/<版本>/runtime/zcode.cjs`，Server 升级后自动重打（重打后下一次 agent 启动生效）；设置同样读远端的 `~/.zcode/zcode-auto-compact/config.json`（默认 30/40）。注意本机弹窗滑钮只写本机配置，不会同步到远端。

## 卸载

`restore-engine` + `restore-asar`（或设置窗口「还原引擎」）→ ZCode 设置 → 插件 → 移除本插件 → 删除 `~/.zcode/zcode-auto-compact/`。

## 兼容性

已在 **Windows 11 + ZCode 3.19.1** 完整验证。**ZCode 4.0.0**：引擎补丁已验证（需 1.0.1）；弹窗滑钮已实测显示（1.0.2 起）。1.0.3 修好标题字号——4.0.0 的原生标题行不再带 `justify-between`，旧逻辑会误克隆下面的小字行，现在按「上下文容量」那个 span 的类名重建（实测 `14px/500` 与原生一致）；1.0.4 让滑钮与原生进度条统一观感：高度、圆角、轨道色、填充色都取自原生 `progress` 元素（实测 `8px/6px`、填充 `rgb(11,127,255)`）。1.0.7 起改为双滑钮（软/硬阈值，中间为任务中不打断的区间），并在引擎的 `autoCompactIfNeeded` 判定点加时机 gate；单滑钮旧样式仍在 1.0.4–1.0.6。1.0.8 起支持 ZCode Server（远程 SSH 会话）：远端安装本插件后自动定位 `~/.zcode/server/current.json` 指向的 release 引擎，并在 Server 升级后重打。1.0.8 同时修正升级细节：只改阈值（`/compact-settings` 或设置窗口保存）时也会同步刷新数据目录里的注入脚本，不必再等下一个会话启动。1.0.9 把标题行右侧的分隔符从 `→` 改为 `-`（`30% - 40%`）。**4.1.2 需 1.1.0 及以上**：4.1.2 把 shouldAutoCompact 的压缩名从 `rPt` 换成 `UPt`，1.0.x 的锚点写死了 `rPt`，会拒绝改动；1.1.0 按调用形状匹配，并在状态/设置里显示识别到的宿主版本（本机读 `app.asar` 的 `package.json`，远程读 `current.json`）。1.3.1 起上下文弹窗的两个滑钮按**当前会话模型**读写（标题行显示模型名，换模型即切换；设置窗口里的两个滑钮是全局默认），同时修正按模型匹配的实现顺序，确保 `provider/model` 精确项优先于 `modelId`。1.3.2 修掉换模型/打开模型下拉时的滑钮跳变：忽略「选择模型」「管理模型」等占位文字，并让主进程每 15 秒重放脚本时按窗口当前模型取值、不再用全局值覆盖。1.3.3 修掉按供应商精确匹配的编码问题：宿主 DOM 的 providerId 是 `account%3A...` 形式，配置/引擎是 `account:...`，现在弹窗与 loader 都会先解码，同一模型挂多个供应商时可以分别用 `providerId/modelId` 设不同阈值区间。1.3.4 适配 ZCode 4.2.1：本机与 ZCode Server 的 4.2.1 引擎四处补丁均按原形状打上（本机心跳已确认运行时读取生效，按供应商的精确项在引擎侧命中）；4.2.1 的上下文弹窗源码锚点仍为 `!w-80` + `div.space-y-3` + `data-slot="progress"`，模型按钮仍用 `chat-model-select-trigger` / `data-model-current-value`（`custom:<编码 provider>:<编码 model>`），弹窗滑钮注入逻辑不变（完全退出重开后生效）；4.2.1 的 `app.asar` 入口尾部同样追加 139 字节 dynamic import，其余文件逐字节不变。macOS/Linux 上引擎补丁与 asar 注入逻辑通用（文件替换无需等待，POSIX 语义），未做系统级验证。补丁按代码形状匹配，版本不符时拒绝改动而非乱改。

## 目录结构

```
marketplace.json            插件市场清单（ZCode 添加市场用）
zcode-auto-compact/       插件本体
  hooks/autocompact.py        主逻辑：引擎补丁/配置/自更新/CLI
  hooks/asar_inject.py        app.asar 注入器（重打包/校验/待收尾）
  hooks/inject-acc.cjs        主进程 loader（配置读写 + 注入渲染层）
  hooks/inject-renderer.js    弹窗双滑钮（版本守卫热更新 + 注入日志）
  hooks/settings_dialog.py    Tk 设置窗口
  commands/compact-settings.md
dist/                       分发 zip
```

## License

MIT（见 [LICENSE](LICENSE)）
