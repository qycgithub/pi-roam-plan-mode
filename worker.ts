// Plan mode on a session's worker: the mode kind's tools (`enter`, `exit`, `submit`), the read-only gate and the
// approval parking, the last two installed while the session holds a mode thing (mirroring the recipes' rc-approvals:
// a gate is `beforeTool`, a question is a `notice: false` request the call parks on).
//
// - The gate blocks the write tools while plan mode is on: the same names a script's nested calls carry, so a
//   codemode script cannot write around it.
// - The `submit` call parks in its own `beforeTool`: the plan goes up as a `PlanApproval` request from that call, the
//   call sleeps on its settlement, and on the wake the tool runs and answers the model with the decision (an approval
//   also turns the mode off: executing an approved plan is the person's yes for this round of work).

import {
	agentTool,
	bool,
	contribute,
	defineFacet,
	int,
	obj,
	opt,
	type RequestId,
	str,
	WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import {
	chord,
	hook,
	RequestSettled,
	type RequestSettledValue,
	raiseAsAgents,
	ToolTask,
	withRequestInvocation,
} from "@earendil-works/pi-roam/v1/worker";
import {
	againWhen,
	answered,
	defineTool,
	getThingWith,
	MAKER_NOTE,
	makeAsAgents,
	type SessionObjects,
	thingHarness,
	thingTools,
} from "@earendil-works/pi-roam/v1/worker/harness";
import { FEEDBACK_MAX, ModeId, ModeKind, PLAN_MAX, PlanApproval, SUBMIT_TOOL } from "./contract.ts";
import { planModePlugin } from "./plugin.ts";

/** Why the approval request is raised, as its card and the Inbox show it. */
const WHY = "The agent submitted a plan for review. Plan mode stays read-only until you approve it.";

/** What the gate asked about in the submit call's task: the request, and the plan's headline. */
type Asked = { readonly request: RequestId; readonly title: string; readonly revision: number };

/** The memo of the submit call's task holding its `Asked`. */
const ASKED = planModePlugin.id("asked");

/** Where a mode's id comes from, as the tools' descriptions say it. */
const MODE_FROM = `\`mode\` from ${agentTool(ModeKind.name, "enter")}'s answer or the session's things ({ kind: "${ModeKind.name}" })`;

export default defineFacet((host, self) => {
	// The tools, always installed (an acting kind's tools are installed always).
	thingTools(self, ModeKind, {
		description:
			"Plan mode: turn read-only planning on for the session, off again, and submit a plan for a person's approval.",
		tools: ({ here }) => [enter(here), exit(), submit()],
	});

	// The gate and the prompt as a part of their own, installed while the session holds a mode thing and re-given
	// whenever its `active` flips.
	contribute(host, planModePlugin.id("plan-mode"), (s) => {
		thingHarness(s, ModeKind, (things) => {
			const held = things.flatMap((each) => {
				const read = withTicks(each.ref, "read");
				return read === undefined ? [] : [read];
			});
			if (held.length === 0) return {};
			const on = () => held.some((read) => read.active?.value === true);
			return {
				description: "Plan mode: a read-only planning gate and a plan approval on this session's tools.",
				hooks: [gate(on), approval()],
				prompt: [{ key: "plan-mode", render: () => (on() ? PLAN_INSTRUCTIONS : undefined) }],
				// A flip of `active` gives the part again: the prompt follows it.
				again: againWhen(
					held.flatMap((read) => (read.active === undefined ? [] : [read.active])),
					(value) => value,
				),
			};
		});
	});
});

/** The instructions the agent gets while plan mode is on. */
const PLAN_INSTRUCTIONS = `Plan mode is ON for this session. You are read-only: write, edit and bash are blocked, and so are the terminal tools that run programs or type into terminals. Read and search freely.

How to work:
1. If key choices would change the deliverable (stack, approach, scope), ask the person 1-3 focused questions in your reply first; do not decide for them what they have not said.
2. Then call ${SUBMIT_TOOL} with the complete plan (title, markdown, revision). It parks until the person reviews it; stay read-only while it waits.
3. On the answer: "approved" (plan mode turned off - carry out the plan now); "revise" (revise the plan per the person's feedback and call ${SUBMIT_TOOL} again with revision increased by 1); "cancelled" (ask what they want instead).
4. When the person asks to leave plan mode, call ${agentTool(ModeKind.name, "exit")}.`;

/** The read-only gate: blocks the write tools while any held mode is active. */
function gate(on: () => boolean) {
	return hook(ToolTask, {
		beforeTool: async (call) => {
			if (!on() || !BLOCKED.has(call.name)) return undefined;
			return {
				block: `Plan mode is on: ${call.name} is blocked. Read what you need, then submit the plan with ${SUBMIT_TOOL} for the person's approval, or the person turns plan mode off.`,
			};
		},
	});
}

/** The write tools plan mode blocks: the coding tools under the names a script's nested calls carry, and the terminal
 * tools that run or type into a terminal. */
const BLOCKED = new Set(["write", "edit", "bash", "pi__terminals__tools__open", "pi__terminals__tools__send"]);

/** The approval parking on the submit call: raise the plan as a request, sleep on its settlement. */
function approval() {
	return hook(ToolTask, {
		beforeTool: async (call, api, context) => {
			if (call.name !== SUBMIT_TOOL) return undefined;
			const asked = await api.memo<Asked>(ASKED, context);
			if (asked !== undefined) {
				const settled = await api.readSignal(RequestSettled, asked.request, context);
				if (settled?.kind === "value") return undefined; // answered: the tool runs and reads the decision
				return { sleep: { signals: [RequestSettled.key(asked.request)] } };
			}
			const input = {
				title: String(call.arguments.title ?? "").slice(0, 160),
				markdown: String(call.arguments.markdown ?? "").slice(0, PLAN_MAX),
				revision: typeof call.arguments.revision === "number" ? Math.max(1, call.arguments.revision) : 1,
			};
			const gated = { conversationId: api.conversationId, callId: call.id, taskId: api.taskId };
			// Nothing asked yet on this pass (the branch above returned otherwise), so a failing raise passes through:
			// the tool runs and its execute reports a cancellation.
			const receipt = await raiseAsAgents(PlanApproval, { input, why: WHY }, withRequestInvocation(gated, context));
			await api.memo<Asked>(
				ASKED,
				{ request: receipt.request, title: input.title, revision: input.revision },
				context,
			);
			// Closed with no wake to come (its session archived while it waited): the tool reports it.
			if (receipt.status !== "open" && receipt.status !== "resolved") return undefined;
			return { sleep: { signals: [RequestSettled.key(receipt.request)] } };
		},
	});
}

/** What the settled request says: the person's decision, their words with it. */
function decisionOf(settled: RequestSettledValue | undefined): {
	decision: "approved" | "revise" | "cancelled";
	feedback?: string;
} {
	if (settled === undefined || settled.status !== "resolved") return { decision: "cancelled" };
	const result: unknown = settled.result;
	const decision =
		typeof result === "object" && result !== null ? (result as { decision?: unknown }).decision : undefined;
	const feedback =
		typeof result === "object" && result !== null ? (result as { feedback?: unknown }).feedback : undefined;
	if (decision === "approve") return { decision: "approved" };
	if (decision === "feedback")
		return {
			decision: "revise",
			feedback: typeof feedback === "string" ? feedback.slice(0, FEEDBACK_MAX) : undefined,
		};
	return { decision: "cancelled" };
}

/** qiyc__plan_mode__mode__enter: turns plan mode on for the session. */
function enter(here: SessionObjects["here"]) {
	return defineTool({
		name: "enter",
		description:
			"Turns plan mode on for this session: write, edit and bash stay blocked until a submitted plan is approved or the person turns it off. Make one per session and reuse it. Answers `{ mode }`. " +
			MAKER_NOTE,
		parameters: obj({ workspace: opt(WorkspaceId) }),
		structuredOutputSchema: obj({ mode: ModeId }),
		execute: async ({ workspace }: { workspace?: WorkspaceId }, _api, context) =>
			answered({
				mode: await chord(
					(ctx) => makeAsAgents(here, workspace, ModeKind, { name: "Plan mode", input: {} }, ctx),
					context,
				),
			}),
	});
}

/** qiyc__plan_mode__mode__exit: turns plan mode off. */
function exit() {
	return defineTool({
		name: "exit",
		description: `Turns plan mode off for the session: the write tools run again. ${MODE_FROM}. Answers \`{ ok }\`.`,
		parameters: obj({ mode: ModeId }),
		structuredOutputSchema: obj({ ok: bool() }),
		execute: async ({ mode }, _api, context) =>
			answered({
				ok: await chord(async (ctx) => {
					await (await getThingWith(ModeKind, mode, "write", ctx)).setActive({ active: false }, ctx);
					return true;
				}, context),
			}),
	});
}

/** qiyc__plan_mode__mode__submit: the plan, parked until the person reviews it. */
function submit() {
	return defineTool({
		name: "submit",
		description:
			'Submits the complete plan and waits for the person\'s review (it may take a while; stay read-only until it answers). An approval turns plan mode off and answers `{ decision: "approved" }`; feedback answers `{ decision: "revise", feedback }` - revise and submit again with revision increased; a cancellation answers `{ decision: "cancelled" }`. Answers that decision.',
		parameters: obj({
			mode: ModeId,
			title: str({ min: 1, max: 160 }),
			markdown: str({ min: 1, max: PLAN_MAX }),
			revision: opt(int({ min: 1, max: 100 })),
		}),
		structuredOutputSchema: obj({ decision: str(), feedback: opt(str()) }),
		execute: async ({ mode }, api, context) => {
			const asked = await api.memo<Asked>(ASKED, context);
			const settled = asked === undefined ? undefined : await api.readSignal(RequestSettled, asked.request, context);
			const { decision, feedback } = decisionOf(settled?.kind === "value" ? settled.value : undefined);
			if (decision === "approved") {
				// The person's yes for this round of work: plan mode off, the agent carries the plan out.
				await chord(async (ctx) => {
					await (await getThingWith(ModeKind, mode, "write", ctx)).setActive({ active: false }, ctx);
				}, context);
			}
			const out: { decision: string; feedback?: string } =
				feedback === undefined ? { decision } : { decision, feedback };
			return answered(out);
		},
	});
}
