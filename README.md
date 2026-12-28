# Plan Mode

只读计划模式 / Read-only plan mode for Pi Roam sessions.

计划模式下，agent 只能读不能写：`write`、`edit`、`bash` 和会运行程序/向终端输入键的终端工具全部被拦截。
agent 先澄清关键选择、提交完整计划（`submit`），计划作为审批请求停在它的工具调用下；人批准（模式自动关闭、
开始执行）、要求修改（附意见，agent 修订后重新提交，revision 递增）或取消。模式、计划与审批走 Pi Roam 的
durable 请求与 memo：刷新、重启都不丢。

In plan mode the session's agents are read-only: `write`, `edit`, `bash` and the terminal tools that run programs or
type into terminals are blocked. The agent asks its key questions, then submits a complete plan (`submit`), which
parks as an approval request under its own tool call. A person approves (plan mode turns off; the agent executes),
asks for changes (with their words; the agent revises and resubmits with `revision` increased) or cancels. Mode,
plans and decisions ride Pi Roam's durable requests and memos: refreshes and restarts lose nothing.

## Tools (the session's agents)

- `qiyc__plan_mode__mode__enter` — turns plan mode on for the session (one per session; reuse it).
- `qiyc__plan_mode__mode__submit` — submits `{ title, markdown, revision? }`; parks until a person reviews it and
  answers `{ decision: "approved" | "revise", feedback? }` or `{ decision: "cancelled" }`.
- `qiyc__plan_mode__mode__exit` — turns plan mode off.

## Kinds

- `qiyc.plan-mode.mode` — the switch: a session-held thing whose `active` flag the gate reads; its view shows the
  state and a Turn off button for people.
- `qiyc.plan-mode.approval` — the review request (approve / request changes / cancel), with a form showing the plan.

## What the gate blocks

`write`, `edit`, `bash`, `pi__terminals__tools__open`, `pi__terminals__tools__send` — under the names a code mode
script's nested calls carry, so a script cannot write around the gate. Reading stays free (read, search, things
listing, docs, web search). MCP tools and other plugins' write tools are not in the list; narrow those with the
session's tool switches if a session needs a hard guarantee.

## Known limits (P0)

- After an approval the mode turns off for the whole round of execution (the person's yes); it does not flip back
  on at the end of the request.
- Subagents inherit the session's gate (they run on the session's worker) but get their own tool sets.
