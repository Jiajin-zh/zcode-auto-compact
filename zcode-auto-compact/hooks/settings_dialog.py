#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""zcode-auto-compact 设置弹窗（Tkinter，无第三方依赖）。

由 autocompact.py settings 分离启动；也可直接运行：python settings_dialog.py
"""

import os
import sys
import time
import tkinter as tk
from tkinter import ttk

sys.dont_write_bytecode = True   # 不在插件目录里生成 __pycache__（会被打包进安装副本）
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import autocompact as cc

BG, CARD, FG, MUTED, ACCENT, OK, WARN = ("#f5f6f8", "#ffffff", "#1f2329", "#646a73",
                                        "#3370ff", "#2a9d1f", "#d9660f")
FONT = "Microsoft YaHei UI"
EDITABLE = ("autoCompactPercent", "hardCompactPercent", "compactAtTurnEnd", "patchEnabled", "autoUpdate")


def fmt_time(ts):
    try:
        return time.strftime("%m-%d %H:%M:%S", time.localtime(float(ts)))
    except (TypeError, ValueError):
        return "—"


def engine_text(info):
    """返回 (引擎补丁状态文字, 颜色)。"""
    if not info.get("patchEnabled", True):
        return "引擎补丁：已关闭，ZCode 按默认阈值压缩", MUTED
    state = info.get("state")
    if state == "patched":
        if info.get("gate") is False or info.get("modelInfo") is False:
            return "引擎补丁：旧版补丁在位（点「保存」升级到当前版本）", WARN
        if info.get("loaded"):
            return ("引擎补丁：已加载（ZCode {}，{}；软 {}% / 硬 {}%；任务中检查点：{}；任务结束压缩：{}；按模型覆盖 {} 个）"
                    .format(info.get("zcodeVersion") or info.get("zcodeBuild") or "?",
                            fmt_time(info["heartbeatAt"]), info.get("percent"), info.get("hardPercent"),
                            "开" if info.get("checkpoint") else "关",
                            "开" if info.get("turnEnd") else "关", info.get("modelThresholds") or 0), OK)
        if info.get("heartbeatAt"):
            return ("引擎补丁：已写入，但当前 ZCode 引擎进程还是补丁前的（心跳 {} 早于补丁 {}）"
                    "——托盘退出重开 ZCode 后才生效".format(fmt_time(info["heartbeatAt"]),
                                                            fmt_time(info.get("appliedAt"))), WARN)
        return "引擎补丁：已写入（软 {}% / 硬 {}%），完全重启 ZCode 后生效".format(
            info.get("percent"), info.get("hardPercent")), WARN
    if state == "clean":
        return "引擎补丁：未打上（点「保存」即可打上）", WARN
    if state == "foreign":
        return "引擎补丁：引擎里的目标函数不是原文形状（ZCode 升级后代码有变，或被其它补丁改过），本插件未改动它", WARN
    return "引擎补丁：找不到 ZCode 引擎文件", WARN


def model_manager(parent, on_change, usage=None):
    """按模型覆盖阈值的小窗口。匹配串：modelId / providerId/modelId / 前缀*（忽略大小写）。"""
    cfg = cc.load_config()
    table = dict(cfg.get("modelThresholds") or {})
    win = tk.Toplevel(parent)
    win.title("按模型设置阈值")
    win.configure(bg=BG)
    win.resizable(False, False)
    body = tk.Frame(win, bg=BG, padx=18, pady=14)
    body.pack(fill="both", expand=True)
    tk.Label(body, bg=BG, fg=MUTED, font=(FONT, 8), justify="left", wraplength=470,
             text="弹窗滑钮会按当前模型自动建 modelId 精确项；这里可管理 provider/model 或前缀*。"
                  "匹配顺序：provider/model 精确 → modelId 精确 → 前缀 *（如 glm-5.*）→ 全局。"
                  "同一个模型挂在多个供应商时，用 provider/model 分别设不同区间；"
                  "providerId 用原样（如 account:bigmodel-individual-coding-plan），不要 URL 编码。"
             ).pack(anchor="w", pady=(0, 8))
    lb = tk.Listbox(body, height=6, font=(FONT, 9), bg=CARD, fg=FG, activestyle="none",
                    highlightthickness=1, highlightbackground="#dee0e3")
    lb.pack(fill="both", expand=True)

    def fmt(k, v):
        return "{}    软 {} / 硬 {}".format(k, v.get("autoCompactPercent", "全局"), v.get("hardCompactPercent", "全局"))

    def refresh():
        lb.delete(0, "end")
        for k in sorted(table):
            lb.insert("end", fmt(k, table[k]))

    refresh()
    f = tk.Frame(body, bg=BG)
    f.pack(fill="x", pady=(10, 0))
    key_var, s_var, h_var = tk.StringVar(), tk.StringVar(), tk.StringVar()
    tk.Label(f, bg=BG, fg=FG, font=(FONT, 9), text="模型").grid(row=0, column=0, sticky="w")
    tk.Entry(f, textvariable=key_var, width=30, font=(FONT, 9)).grid(
        row=0, column=1, columnspan=3, sticky="we", padx=(6, 0))
    if usage and len(usage) >= 3 and usage[1]:
        def fill_current():
            key_var.set("{}/{}".format(usage[2], usage[1]) if usage[2] else str(usage[1]))
        ttk.Button(f, text="当前模型", command=fill_current).grid(row=0, column=4, padx=(6, 0))
    tk.Label(f, bg=BG, fg=FG, font=(FONT, 9), text="软%").grid(row=1, column=0, sticky="w", pady=(6, 0))
    tk.Entry(f, textvariable=s_var, width=7, font=(FONT, 9)).grid(
        row=1, column=1, sticky="w", padx=(6, 12), pady=(6, 0))
    tk.Label(f, bg=BG, fg=FG, font=(FONT, 9), text="硬%").grid(row=1, column=2, sticky="w", pady=(6, 0))
    tk.Entry(f, textvariable=h_var, width=7, font=(FONT, 9)).grid(
        row=1, column=3, sticky="w", padx=(6, 0), pady=(6, 0))
    msg = tk.Label(body, bg=BG, fg=MUTED, font=(FONT, 9), wraplength=430, justify="left")
    msg.pack(fill="x", pady=(8, 0))

    def select(_evt=None):
        sel = lb.curselection()
        if not sel:
            return
        k = sorted(table)[sel[0]]
        key_var.set(k)
        s_var.set(str(table[k].get("autoCompactPercent", "")))
        h_var.set(str(table[k].get("hardCompactPercent", "")))

    lb.bind("<<ListboxSelect>>", select)

    def parse():
        k = key_var.get().strip()
        if not k:
            raise ValueError("请先填模型匹配串")
        entry = {}
        for var, key in ((s_var, "autoCompactPercent"), (h_var, "hardCompactPercent")):
            v = var.get().strip()
            if not v:
                continue
            n = int(float(v))
            if not (cc.PCT_MIN <= n <= cc.PCT_MAX):
                raise ValueError("阈值须在 {}-{} 之间".format(cc.PCT_MIN, cc.PCT_MAX))
            entry[key] = n
        if not entry:
            raise ValueError("软/硬至少填一个")
        if (entry.get("autoCompactPercent") is not None and entry.get("hardCompactPercent") is not None
                and entry["hardCompactPercent"] < entry["autoCompactPercent"]):
            entry["hardCompactPercent"] = entry["autoCompactPercent"]
        return k, entry

    def save_table(text):
        cc.save_user_config({"modelThresholds": table})
        cfg2 = cc.load_config()
        res = cc.apply_patch(cfg2["autoCompactPercent"], cfg2)
        refresh()
        on_change()
        if res.get("error"):
            msg.config(text="已保存，但引擎补丁未更新：{}".format(res["error"]), fg=WARN)
        else:
            msg.config(text=text, fg=MUTED)

    def add():
        try:
            k, entry = parse()
        except (ValueError, TypeError) as exc:
            msg.config(text=str(exc), fg=WARN)
            return
        table[k] = entry
        key_var.set("")
        s_var.set("")
        h_var.set("")
        save_table("已保存：{}".format(k))

    def delete():
        sel = lb.curselection()
        if not sel:
            msg.config(text="先在列表里选中一行", fg=WARN)
            return
        k = sorted(table)[sel[0]]
        table.pop(k, None)
        save_table("已删除：{}".format(k))

    btns = tk.Frame(body, bg=BG)
    btns.pack(fill="x", pady=(8, 0))
    ttk.Button(btns, text="添加 / 更新", command=add).pack(side="left")
    ttk.Button(btns, text="删除选中", command=delete).pack(side="left", padx=(8, 0))
    ttk.Button(btns, text="关闭", command=win.destroy).pack(side="right")
    win.transient(parent)


def build(root, cfg, usage, runinfo):
    for w in root.pack_slaves():
        w.destroy()
    root.configure(bg=BG)
    body = tk.Frame(root, bg=BG, padx=22, pady=18)
    body.pack(fill="both", expand=True)

    tk.Label(body, bg=BG, fg=FG, font=(FONT, 15, "bold"), text="自动上下文压缩 · 设置").pack(anchor="w")
    tk.Label(body, bg=BG, fg=MUTED, font=(FONT, 8),
             text="插件 v{}   ·   设置文件 {}".format(cc.plugin_version(), cc.user_config_path())
             ).pack(anchor="w", pady=(2, 12))

    # ---- 用量卡片（只读展示；触发压缩用的是 ZCode 自己的估算） ----
    card = tk.Frame(body, bg=CARD, highlightthickness=1, highlightbackground="#dee0e3")
    card.pack(fill="x", pady=(0, 14))
    inner = tk.Frame(card, bg=CARD, padx=14, pady=11)
    inner.pack(fill="x")
    if usage:
        ctx, model, _provider = usage
        head = tk.Frame(inner, bg=CARD)
        head.pack(fill="x")
        tk.Label(head, bg=CARD, fg=MUTED, font=(FONT, 9), text="当前会话上下文用量（约）").pack(side="left")
        tk.Label(head, bg=CARD, fg=FG, font=(FONT, 12, "bold"),
                 text="{:,} tokens   {}".format(ctx, model)).pack(side="right")
    else:
        tk.Label(inner, bg=CARD, fg=MUTED, font=(FONT, 9), text="当前会话上下文用量：暂无数据").pack(anchor="w")
    tk.Label(inner, bg=CARD, fg=MUTED, font=(FONT, 8),
             text="百分比以 ZCode 上下文窗口弹窗里的「已用 / 总量」为准"
             ).pack(anchor="w", pady=(2, 0))

    # ---- 表单 ----
    form = tk.Frame(body, bg=BG)
    form.pack(fill="x")
    form.columnconfigure(1, weight=1)

    tk.Label(form, bg=BG, fg=FG, font=(FONT, 10), text="全局软阈值（轮次开始 / 找时机）"
             ).grid(row=0, column=0, sticky="w", padx=(0, 18), pady=(4, 2))
    f0 = tk.Frame(form, bg=BG)
    f0.grid(row=0, column=1, sticky="we", pady=(4, 2))
    pct_var = tk.IntVar(value=cfg["autoCompactPercent"])
    pct_lab = tk.Label(f0, bg=BG, fg=ACCENT, font=(FONT, 11, "bold"), width=6, anchor="w")
    sc = tk.Scale(f0, from_=cc.PCT_MIN, to=cc.PCT_MAX, orient="horizontal", showvalue=False, length=220,
                  variable=pct_var, bg=BG, fg=MUTED, troughcolor="#dfe3ea", activebackground=ACCENT,
                  highlightthickness=0, sliderrelief="flat", font=(FONT, 8))
    sc.pack(side="left")
    pct_lab.pack(side="left", padx=(10, 0))

    tk.Label(form, bg=BG, fg=FG, font=(FONT, 10), text="全局硬阈值（任务中必压）"
             ).grid(row=1, column=0, sticky="w", padx=(0, 18), pady=(4, 2))
    f1 = tk.Frame(form, bg=BG)
    f1.grid(row=1, column=1, sticky="we", pady=(4, 2))
    hard_var = tk.IntVar(value=cfg["hardCompactPercent"])
    hard_lab = tk.Label(f1, bg=BG, fg=ACCENT, font=(FONT, 11, "bold"), width=6, anchor="w")
    sc2 = tk.Scale(f1, from_=cc.PCT_MIN, to=cc.PCT_MAX, orient="horizontal", showvalue=False, length=220,
                   variable=hard_var, bg=BG, fg=MUTED, troughcolor="#dfe3ea", activebackground=ACCENT,
                   highlightthickness=0, sliderrelief="flat", font=(FONT, 8))
    sc2.pack(side="left")
    hard_lab.pack(side="left", padx=(10, 0))
    hint = tk.Label(form, bg=BG, fg=MUTED, font=(FONT, 9), justify="left", anchor="w", wraplength=430)
    hint.grid(row=2, column=1, sticky="we", pady=(0, 10))

    tk.Label(form, bg=BG, fg=FG, font=(FONT, 10), text="按模型设置"
             ).grid(row=3, column=0, sticky="w", padx=(0, 18), pady=6)
    f3 = tk.Frame(form, bg=BG)
    f3.grid(row=3, column=1, sticky="we", pady=6)
    mm_lab = tk.Label(f3, bg=BG, fg=MUTED, font=(FONT, 9))
    mm_lab.pack(side="left")
    te_var = tk.BooleanVar(value=bool(cfg["compactAtTurnEnd"]))

    def mm_refresh():
        mm_lab.config(text="已覆盖 {} 个模型（未覆盖的用上面的全局值）"
                           .format(len(cc.load_config().get("modelThresholds") or {})))

    ttk.Button(f3, text="管理…", command=lambda: model_manager(root, mm_refresh, usage)).pack(side="right")
    mm_refresh()

    tk.Label(form, bg=BG, fg=FG, font=(FONT, 10), text="任务结束自动压缩"
             ).grid(row=4, column=0, sticky="w", padx=(0, 18), pady=6)
    f4 = tk.Frame(form, bg=BG)
    f4.grid(row=4, column=1, sticky="we", pady=6)
    tk.Checkbutton(f4, variable=te_var, bg=BG, fg=FG, activebackground=BG, selectcolor=BG,
                   font=(FONT, 9), text="任务正常结束后，用量达到软阈值就先压缩（不等下一轮开始）"
                   ).pack(side="left")

    tk.Label(form, bg=BG, fg=FG, font=(FONT, 10), text="自动更新"
             ).grid(row=5, column=0, sticky="w", padx=(0, 18), pady=6)
    f2 = tk.Frame(form, bg=BG)
    f2.grid(row=5, column=1, sticky="we", pady=6)
    au_var = tk.BooleanVar(value=bool(cfg["autoUpdate"]))
    tk.Checkbutton(f2, variable=au_var, bg=BG, fg=FG, activebackground=BG, selectcolor=BG,
                   font=(FONT, 9), text="发现新版本时自动安装（每个新会话检查一次，最多每小时一次）"
                   ).pack(side="left")

    eng = tk.Label(form, bg=BG, fg=MUTED, font=(FONT, 9), justify="left", anchor="w", wraplength=430)
    eng.grid(row=6, column=0, columnspan=2, sticky="we", pady=(14, 0))
    asr = tk.Label(form, bg=BG, fg=MUTED, font=(FONT, 9), justify="left", anchor="w", wraplength=430)
    asr.grid(row=7, column=0, columnspan=2, sticky="we", pady=(6, 0))

    status = tk.Label(body, bg=BG, fg=MUTED, font=(FONT, 9), text=runinfo, anchor="w", wraplength=430,
                      justify="left")
    status.pack(fill="x", pady=(16, 2))

    foot = tk.Frame(body, bg=BG)
    foot.pack(fill="x")
    ttk.Button(foot, text="保存", style="Accent.TButton", command=lambda: save()).pack(side="right")
    ttk.Button(foot, text="恢复默认", command=lambda: reset()).pack(side="right", padx=(0, 8))
    ttk.Button(foot, text="还原引擎", command=lambda: unpatch()).pack(side="right", padx=(0, 8))

    # ---- 行为 ----
    def on_scale(_v=None):
        p = int(pct_var.get())
        h = int(hard_var.get())
        pct_lab.config(text="{} %".format(p))
        hard_lab.config(text="{} %".format(h))
        hint.config(text="这里是没有单独覆盖的模型使用的全局值；上下文弹窗里的两个滑钮会按当前会话模型"
                          "自动读写（换模型即切换）。每轮开始和任务正常结束时按软阈值（{}%）判定；任务中进入"
                          "软阈值后，遇到自然检查点（助手有可见说明，或刚更新了任务清单）就压；涨到硬阈值（{}%）"
                          "则在下一个步边界必压。整段任务都没遇到检查点，就在任务结束补判。"
                          "硬阈值低于软阈值时按软阈值处理；不打补丁时默认要到约 90% 以上才压缩。"
                          .format(p, h))

    def show_engine():
        text, color = engine_text(cc.engine_info())
        eng.config(text=text, fg=color)
        ai = cc.injection_info()
        if not ai.get("enabled", True):
            atext, acolor = "弹窗滑块：已关闭（上下文弹窗里不显示）", MUTED
        elif ai.get("pending"):
            atext, acolor = "弹窗滑块：待收尾——完全退出 ZCode 后自动换入，重开后出现", WARN
        elif ai.get("state") == "injected":
            if ai.get("sliderAttachAt"):
                atext, acolor = ("弹窗滑块：已在上下文弹窗里（{}）· 拖动即改，全部会话即时生效"
                                 .format(fmt_time(ai["sliderAttachAt"])), OK)
            elif ai.get("loaderBootAt"):
                atext, acolor = "弹窗滑块：已加载，打开上下文弹窗即可见", OK
            else:
                atext, acolor = "弹窗滑块：已注入，完全重启 ZCode 后出现", WARN
        elif ai.get("state") == "clean":
            atext, acolor = "弹窗滑块：未注入（点「保存」即可注入）", WARN
        else:
            atext, acolor = "弹窗滑块：{}".format(ai.get("error") or ai.get("state", "未知状态")), WARN
        asr.config(text=atext, fg=acolor)

    def save():
        p = int(pct_var.get())
        h = max(p, int(hard_var.get()))
        cc.save_user_config({"autoCompactPercent": p, "hardCompactPercent": h, "patchEnabled": True,
                             "compactAtTurnEnd": bool(te_var.get()), "autoUpdate": bool(au_var.get())})
        res = cc.apply_patch(p)
        cc.ensure_injection()   # 同步数据目录里的注入脚本（升级后仅改阈值也能换上新 UI）
        info = cc.engine_info()
        show_engine()
        if res.get("error"):
            status.configure(text="阈值已保存，但引擎补丁未更新：{}".format(res["error"]), fg=WARN)
            return
        if res.get("changed") is False:
            text = "已保存（引擎补丁已是这个阈值）"
        elif info.get("runtimeRead") and info.get("heartbeatAt"):
            text = "已保存，运行中的 ZCode 从下次请求起按新阈值压缩"
        else:
            text = "已保存并写入引擎补丁，完全重启 ZCode 后生效"
        status.configure(text=text, fg=OK)
        root.after(2800, root.destroy)

    def unpatch():
        cc.save_user_config({"patchEnabled": False})   # 同时停止以后自动打补丁
        res = cc.restore_engine()
        show_engine()
        if res.get("error"):
            status.configure(text="未能还原：{}".format(res["error"]), fg=WARN)
            return
        status.configure(text="已把引擎函数还原为原文，ZCode 重启后恢复默认压缩阈值" if res.get("changed")
                             else "引擎本来就是原文，已停止自动打补丁", fg=MUTED)

    def reset():
        cc.save_user_config({k: None for k in EDITABLE})
        new = cc.load_config()
        pct_var.set(new["autoCompactPercent"])
        hard_var.set(new["hardCompactPercent"])
        te_var.set(bool(new["compactAtTurnEnd"]))
        au_var.set(bool(new["autoUpdate"]))
        on_scale()
        status.configure(text="已恢复默认值（点击「保存」后生效）", fg=MUTED)

    sc.config(command=on_scale)
    sc2.config(command=on_scale)
    on_scale()
    show_engine()


def main():
    if sys.platform == "win32":
        try:
            import ctypes
            ctypes.windll.shcore.SetProcessDpiAwareness(1)
        except Exception:
            pass
    root = tk.Tk()
    root.title("自动上下文压缩 · 设置")
    root.tk.call("tk", "scaling", root.winfo_fpixels("1i") / 72.0)
    style = ttk.Style(root)
    style.theme_use("clam")
    style.configure("TButton", font=(FONT, 10), padding=(14, 5))
    style.configure("Accent.TButton", font=(FONT, 10, "bold"), padding=(16, 5),
                    background=ACCENT, foreground="#ffffff")
    style.map("Accent.TButton", background=[("active", "#2860e1")])
    root.resizable(False, False)
    build(root, cc.load_config(), cc.current_context(os.environ.get("ZCODE_SESSION_ID")),
          "上次 hook 运行：{}".format(fmt_time((cc._read_json(cc.DATA_DIR / "last-run.json") or {}).get("time")))
          if (cc._read_json(cc.DATA_DIR / "last-run.json") or {}).get("time")
          else "尚未检测到 hook 运行记录；新会话发一条消息后此处会显示")
    root.update_idletasks()
    sw, sh = root.winfo_screenwidth(), root.winfo_screenheight()
    root.geometry("+{}+{}".format((sw - root.winfo_reqwidth()) // 2, int(sh * 0.36)))
    root.mainloop()


if __name__ == "__main__":
    main()
