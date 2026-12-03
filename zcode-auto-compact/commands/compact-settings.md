---
description: 打开「自动上下文压缩」设置窗口，或直接设软/硬阈值（例：/compact-settings 30 40）
---
管理 zcode-auto-compact。插件根目录 = 本命令文件所在目录的上一级。Windows 用 `python`。

- 没给数字：`python "<插件根目录>/hooks/autocompact.py" settings`（分离启动设置窗口，立即返回），
  然后一句话告知用户：设置窗口已打开。上下文弹窗里也有两个滑钮，按当前会话模型自动读写（换模型即切换）；设置窗口里的两个滑钮是全局默认。
- 给一个数字（10–95）：`python "<插件根目录>/hooks/autocompact.py" config --percent <数字>`（改全局默认），
  转述返回 JSON 的 `engine`（state/percent/hardPercent/gate/checkpoint/turnEnd/error）与 `asar`（state/pending）字段即可。
- 给两个数字：`--percent <软阈值> --hard <硬阈值>`；硬阈值低于软阈值时按软阈值处理。
- 任务结束自动压缩：默认开。任务中进入软阈值后，遇到自然检查点（助手有可见说明或更新任务清单）就压；整段任务都没遇到检查点，任务正常结束时兜底补判。`config --turn-end off` 关闭兜底（只在下一轮开始判定）；`--turn-end on` 恢复。
- 按模型设置：弹窗滑钮拖一下就会为当前模型自动建精确项；要批量（前缀*）或按 provider/model 指定，用
  `config --model <modelId|provider/model|前缀*> --percent <软> --hard <硬>`；`--model <匹配串> --clear` 删除。
  例：`config --model GLM-5.4 --percent 30 --hard 40`、`config --model "deepseek*" --percent 20 --hard 25`。
- 切回旧的「每步都按软阈值判定」：`config --timing step`；默认 `--timing turn`（轮次开始/任务结束按软阈值；任务中进入软阈值后遇自然检查点就压，到硬阈值必压）。
- 看状态：同上 `config`；还原引擎 `restore-engine`；卸掉弹窗滑块 `restore-asar`；强制更新 `self-update --force`。

用户附加要求：$ARGUMENTS
