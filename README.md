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
- `qiyc__plan_mode__mode__ask` — asks the person 1-5 focused planning questions (each may offer 2-5 choices; they
  may write their own answer); parks until they answer, then answers `{ decision: "answered", answers }`.
- `qiyc__plan_mode__mode__submit` — submits `{ title, markdown, revision? }`; parks until a person reviews it and
  answers `{ decision: "approved" | "revise", feedback? }` or `{ decision: "cancelled" }`. Every settled review is
  recorded in the mode's history.
- `qiyc__plan_mode__mode__exit` — turns plan mode off.
- `qiyc__plan_mode__mode__save` — exports a plan's markdown into the session's working folder as
  `plans/<name>.md` (works in plan mode too; it writes the plan itself, nothing else).

## Kinds

- `qiyc.plan-mode.mode` — the switch: a session-held thing whose `active` flag the gate reads and whose `history`
  records each plan's review; its view shows the state, the reviews and a Turn off button for people.
- `qiyc.plan-mode.approval` — the review request (approve / request changes / cancel), with a form showing the plan.
- `qiyc.plan-mode.question` — the planning questions request, with a form of choices and free answers.
- `qiyc.plan-mode.defaults` — the place default: an Admin makes one at a place to turn plan mode on for every
  session below it (their agents are told to call `enter` and follow the plan-mode flow; until then they are
  read-only).

## Page

A lock button in the composer's footer row starts plan mode (it inserts the opening message; the agent takes it
from there). The mode's view is the switch's state and review history.

## What the gate blocks

`write`, `edit`, `bash`, `pi__terminals__tools__open`, `pi__terminals__tools__send` — under the names a code mode
script's nested calls carry, so a script cannot write around the gate. Reading stays free (read, search, things
listing, docs, web search).

## Known limits

- After an approval the mode turns off for the whole round of execution (the person's yes); it does not flip back
  on at the end of the request. An interrupted ask or submit is not shown as waiting: the agent checks progress
  read-only and raises again (its instructions say so).
- The plan shows as plain text in the forms and the view (no Markdown rendering yet).
- The composer button starts plan mode; the live on/off state shows in the mode thing's view, not as a composer badge.
- Subagents inherit the session's gate (they run on the session's worker) but get their own tool sets.
- MCP tools and other plugins' write tools are not in the gate's block list; narrow those with the session's tool
  switches if a session needs a hard guarantee.
