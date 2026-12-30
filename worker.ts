// Plan mode on a session's worker: the mode kind's tools (`enter`, `exit`, `ask`, `submit`), the read-only gate and
// the parking of the `ask` and `submit` calls, the last two installed while the session holds a mode thing
// (mirroring the recipes' rc-approvals: a gate is `beforeTool`, a question is a `notice: false` request the call
// parks on).
//
// - The gate blocks the write tools while plan mode is on: the same names a script's nested calls carry, so a
//   codemode script cannot write around it.
// - The `ask` and `submit` calls park in their own `beforeTool`: the questions or the plan go up as a request from
//   that call, the call sleeps on its settlement, and on the wake the tool runs and answers the model (an approval
//   also turns the mode off: executing an approved plan is the person's yes for this round of work).

import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
	agentTool,
	arr,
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
	SessionSettings,
	thingHarness,
	thingTools,
} from "@earendil-works/pi-roam/v1/worker/harness";
import {
	ANSWER_MAX,
	DefaultsKind,
	FEEDBACK_MAX,
	MAX_CHOICES,
	MAX_QUESTIONS,
	ModeId,
	ModeKind,
	PLAN_MAX,
	PlanApproval,
	PlanQuestion,
	QUESTION_MAX,
	SUBMIT_TOOL,
} from "./contract.ts";
import { planModePlugin } from "./plugin.ts";

/** Why the approval request is raised, as its card and the Inbox show it. */
const WHY = "The agent submitted a plan for review. Plan mode stays read-only until you approve it.";

/** Why the questions request is raised. */
const WHY_ASK =
	"The agent has planning questions that change what it would build. Plan mode stays read-only until you answer.";

/** What the gate asked about in a parked call's task: the request it raised. */
type Asked = { readonly request: RequestId };

/** The memos of a parked call's task holding its `Asked`, by the call's tool. */
const ASKED = planModePlugin.id("asked");
const ASKED_Q = planModePlugin.id("asked-question");

/** The tools' shared note on the optional `mode`. */
const MODE_OPTIONAL =
	"Leave `mode` out: it is this session's own plan-mode thing (from " +
	agentTool(ModeKind.name, "enter") +
	"); pass it only to act on another one.";

export default defineFacet((host, self) => {
	// The session's working folder, read from the worker runtime once its part is registered; `save` exports into it.
	let folder: string | undefined;
	// The session's mode thing (its id and whether it is on), kept by the part while one is held; `enter` reuses it.
	let modeThing: { readonly id: ModeId; readonly on: boolean } | undefined;

	// The tools, always installed (an acting kind's tools are installed always).
	thingTools(self, ModeKind, {
		description:
			"Plan mode: turn read-only planning on for the session, off again, ask the person their planning questions, submit a plan for their approval, and export a plan into the project.",
		tools: ({ here }) => [
			enter(here, () => modeThing),
			exit(() => modeThing),
			ask(() => modeThing),
			submit(() => modeThing),
			save(() => folder),
		],
	});

	// The gate and the prompt as a part of their own, installed while the session holds a mode thing and re-given
	// whenever its `active` flips.
	contribute(host, planModePlugin.id("plan-mode"), (s) => {
		try {
			const settings = s.registry(SessionSettings).value;
			folder = settings?.known ? settings.location?.folder : undefined;
		} catch {
			// The settings not back yet: `save` answers an empty path until a later pass reads it.
		}
		thingHarness(s, ModeKind, (things) => {
			const rows = things.flatMap((each) => {
				const read = withTicks(each.ref, "read");
				return read === undefined ? [] : [{ read, thing: each.thing as ModeId }];
			});
			if (rows.length === 0) {
				modeThing = undefined;
				return {};
			}
			const held = rows.map((row) => row.read);
			const on = () => held.some((read) => read.active?.value === true);
			modeThing = { id: rows[rows.length - 1]!.thing, on: on() };
			return {
				description: "Plan mode: a read-only planning gate and a plan approval on this session's tools.",
				hooks: [gate(on), parking(() => modeThing)],
				prompt: [{ key: "plan-mode", render: () => (on() ? PLAN_INSTRUCTIONS : undefined) }],
				// A flip of `active` gives the part again: the prompt follows it.
				again: againWhen(
					held.flatMap((read) => (read.active === undefined ? [] : [read.active])),
					(value) => value,
				),
			};
		});
	});

	// The place default: an Admin's defaults thing at a place above the session gates its writes too, until the
	// agent turns plan mode on for its session (`enter`) and follows the plan-mode flow.
	contribute(host, planModePlugin.id("plan-defaults"), (s) =>
		thingHarness(s, DefaultsKind, (things) => {
			const held = things.flatMap((each) => {
				const read = withTicks(each.ref, "read");
				return read === undefined ? [] : [read];
			});
			if (held.length === 0) return {};
			const on = () => held.some((read) => read.defaultOn?.value === true);
			return {
				description: "Plan mode's place default: read-only planning for the sessions below a place.",
				hooks: [gate(on)],
				prompt: [{ key: "plan-defaults", render: () => (on() ? DEFAULTS_INSTRUCTIONS : undefined) }],
				again: againWhen(
					held.flatMap((read) => (read.defaultOn === undefined ? [] : [read.defaultOn])),
					(value) => value,
				),
			};
		}),
	);
});

/** The instructions a session gets from its place's plan-mode default. */
const DEFAULTS_INSTRUCTIONS = `Plan mode is on by default for this project (an Admin turned it on for this place). Before anything else, call ${agentTool(ModeKind.name, "enter")} to turn it on for this session; its instructions then tell you how to ask your questions and submit the plan. Until then you are read-only.`;

/** The instructions the agent gets while plan mode is on. */
const PLAN_INSTRUCTIONS = `Plan mode is ON for this session. You are read-only: write, edit and bash are blocked, and so are the terminal tools that run programs or type into terminals. Read and search freely.

How to work:
1. If key choices would change the deliverable (stack, approach, scope), call ${agentTool(ModeKind.name, "ask")} with 1-3 focused questions (each may offer choices; the person may also write their own answer). Do not decide for them what they have not said; questions whose answer safe assumptions can settle are not asked.
2. Then call ${SUBMIT_TOOL} with the complete plan (title, markdown, revision). It parks until the person reviews it; stay read-only while it waits.
3. On the answer: "approved" (plan mode turned off - carry out the plan now); "revise" (revise the plan per the person's feedback and call ${SUBMIT_TOOL} again with revision increased by 1); "cancelled" (ask what they want instead).
4. If an earlier ask or submit was interrupted (the run stopped while it waited), check the existing progress read-only first, then raise the questions or submit again with revision increased - never present an interrupted call as still waiting.
5. When the person asks to leave plan mode, call ${agentTool(ModeKind.name, "exit")}.
6. When a task is done - an approved plan carried out, or any result delivered in plan mode - end your final reply with a Mermaid flowchart or sequence diagram (a \`\`\`mermaid code block) that sums up what was built or how the work flowed, so the person sees the shape of the result at a glance.`;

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

/** The parking on the `ask` and `submit` calls: raise their request, sleep on its settlement. */
function parking(current: () => { readonly id: ModeId; readonly on: boolean } | undefined) {
	return hook(ToolTask, {
		beforeTool: async (call, api, context) => {
			// A submit with no mode to act on is refused before it parks: the person's approval must not wait on a
			// call that cannot run (an agent guessing a mode id used to waste one).
			if (call.name === SUBMIT_TOOL && current() === undefined && call.arguments.mode === undefined)
				return {
					block: `No plan-mode thing in this session: call ${agentTool(ModeKind.name, "enter")} first, then submit the plan.`,
				};
			const asked =
				call.name === SUBMIT_TOOL
					? await api.memo<Asked>(ASKED, context)
					: call.name === ASK_TOOL
						? await api.memo<Asked>(ASKED_Q, context)
						: undefined;
			if (call.name !== SUBMIT_TOOL && call.name !== ASK_TOOL) return undefined;
			if (asked !== undefined) {
				const settled = await api.readSignal(RequestSettled, asked.request, context);
				if (settled?.kind === "value") return undefined; // answered: the tool runs and reads the answer
				return { sleep: { signals: [RequestSettled.key(asked.request)] } };
			}
			const gated = { conversationId: api.conversationId, callId: call.id, taskId: api.taskId };
			// Nothing asked yet on this pass (the branch above returned otherwise), so a failing raise passes through:
			// the tool runs and its execute reports a cancellation.
			const receipt =
				call.name === SUBMIT_TOOL
					? await raiseAsAgents(
							PlanApproval,
							{
								input: {
									title: String(call.arguments.title ?? "").slice(0, 160),
									markdown: String(call.arguments.markdown ?? "").slice(0, PLAN_MAX),
									revision:
										typeof call.arguments.revision === "number" ? Math.max(1, call.arguments.revision) : 1,
								},
								why: WHY,
							},
							withRequestInvocation(gated, context),
						)
					: await raiseAsAgents(
							PlanQuestion,
							{ input: { questions: readQuestions(call.arguments.questions) }, why: WHY_ASK },
							withRequestInvocation(gated, context),
						);
			if (call.name === SUBMIT_TOOL) await api.memo<Asked>(ASKED, { request: receipt.request }, context);
			else await api.memo<Asked>(ASKED_Q, { request: receipt.request }, context);
			// Closed with no wake to come (its session archived while it waited): the tool reports it.
			if (receipt.status !== "open" && receipt.status !== "resolved") return undefined;
			return { sleep: { signals: [RequestSettled.key(receipt.request)] } };
		},
	});
}

/** The arguments' questions, trimmed to the shape and bounds the request's schema allows. */
function readQuestions(raw: unknown): { question: string; choices?: string[] }[] {
	const list = Array.isArray(raw) ? raw : [];
	return list.slice(0, MAX_QUESTIONS).map((each) => {
		const question =
			typeof each === "object" && each !== null ? String((each as { question?: unknown }).question ?? "") : "";
		const choicesRaw =
			typeof each === "object" && each !== null ? (each as { choices?: unknown }).choices : undefined;
		const choices = Array.isArray(choicesRaw)
			? [...new Set(choicesRaw.map((choice) => String(choice)).filter((choice) => choice !== ""))].slice(
					0,
					MAX_CHOICES,
				)
			: undefined;
		return {
			question: question.slice(0, QUESTION_MAX),
			...(choices === undefined || choices.length === 0 ? {} : { choices }),
		};
	});
}

/** The `ask` tool's installed name (`qiyc__plan_mode__mode__ask`): the parking hook's key. */
export const ASK_TOOL = agentTool(ModeKind.name, "ask");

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

/** qiyc__plan_mode__mode__enter: turns plan mode on for the session, reusing its mode thing when it has one. */
function enter(here: SessionObjects["here"], current: () => { readonly id: ModeId; readonly on: boolean } | undefined) {
	return defineTool({
		name: "enter",
		description:
			"Turns plan mode on for this session: write, edit and bash stay blocked until a submitted plan is approved or the person turns it off. Reuses the session's mode thing when it has one. Answers `{ mode }`. " +
			MAKER_NOTE,
		parameters: obj({ workspace: opt(WorkspaceId) }),
		structuredOutputSchema: obj({ mode: ModeId }),
		execute: async ({ workspace }: { workspace?: WorkspaceId }, _api, context) => {
			const held = current();
			if (held !== undefined) {
				if (!held.on)
					await chord(async (ctx) => {
						await (await getThingWith(ModeKind, held.id, "write", ctx)).setActive({ active: true }, ctx);
					}, context);
				return answered({ mode: held.id });
			}
			return answered({
				mode: await chord(
					(ctx) => makeAsAgents(here, workspace, ModeKind, { name: "Plan mode", input: {} }, ctx),
					context,
				),
			});
		},
	});
}

/** The mode a tool acts on: the session's own (from `enter`) when it has one - the given id is a hint at most, so
 * an agent's guess never wastes a person's answer; else the given one; else a refusal naming the fix. */
function resolveMode(
	given: ModeId | undefined,
	current: () => { readonly id: ModeId; readonly on: boolean } | undefined,
): ModeId {
	const held = current();
	if (held !== undefined) return held.id;
	if (given !== undefined) return given;
	throw new Error(
		`No plan-mode thing in this session: call ${agentTool(ModeKind.name, "enter")} first (its answer is the mode).`,
	);
}

/** qiyc__plan_mode__mode__exit: turns plan mode off. */
function exit(current: () => { readonly id: ModeId; readonly on: boolean } | undefined) {
	return defineTool({
		name: "exit",
		description: `Turns plan mode off for the session: the write tools run again. ${MODE_OPTIONAL} Answers \`{ ok }\`.`,
		parameters: obj({ mode: opt(ModeId) }),
		structuredOutputSchema: obj({ ok: bool() }),
		execute: async ({ mode }, _api, context) =>
			answered({
				ok: await chord(async (ctx) => {
					await (await getThingWith(ModeKind, resolveMode(mode, current), "write", ctx)).setActive(
						{ active: false },
						ctx,
					);
					return true;
				}, context),
			}),
	});
}

/** qiyc__plan_mode__mode__ask: the planning questions, parked until the person answers them. */
function ask(current: () => { readonly id: ModeId; readonly on: boolean } | undefined) {
	return defineTool({
		name: "ask",
		description:
			"Asks the person 1-5 focused planning questions and waits for their answers (it may take a while; stay read-only until it answers). Each question may offer 2-5 choices; the person may write their own answer instead. " +
			MODE_OPTIONAL +
			' Answers `{ answers }` (one per question, in order), or `{ decision: "cancelled" }` if the questions were declined or the request closed.',
		parameters: obj({
			mode: opt(ModeId),
			questions: arr(
				obj({ question: str({ min: 1, max: QUESTION_MAX }), choices: opt(arr(str({ min: 1, max: 200 }))) }),
				{ min: 1, max: MAX_QUESTIONS },
			),
		}),
		structuredOutputSchema: obj({ decision: str(), answers: opt(arr(str({ min: 1, max: ANSWER_MAX }))) }),
		execute: async ({ mode, questions }, api, context) => {
			const asked = await api.memo<Asked>(ASKED_Q, context);
			const settled = asked === undefined ? undefined : await api.readSignal(RequestSettled, asked.request, context);
			const value = settled?.kind === "value" ? settled.value : undefined;
			if (value === undefined || value.status !== "resolved") return answered({ decision: "cancelled" });
			const result: unknown = value.result;
			const answers =
				typeof result === "object" && result !== null && Array.isArray((result as { answers?: unknown }).answers)
					? (result as { answers: unknown[] }).answers.map((each) => String(each).slice(0, ANSWER_MAX))
					: undefined;
			if (answers === undefined || answers.length !== questions.length) return answered({ decision: "cancelled" });
			// The questions' record stays in the conversation; the mode is touched never.
			void resolveMode(mode, current);
			return answered({ decision: "answered", answers });
		},
	});
}

/** qiyc__plan_mode__mode__save: exports a plan's markdown into the session's working folder. */
function save(getFolder: () => string | undefined) {
	return defineTool({
		name: "save",
		description:
			"Exports a plan's markdown into the session's working folder as `plans/<name>.md` (created if missing; an existing file is kept and a version suffix added). Works in plan mode too - it writes the plan itself, nothing else. Answers `{ path }`.",
		parameters: obj({
			name: str({ min: 1, max: 80 }),
			markdown: str({ min: 1, max: PLAN_MAX }),
		}),
		structuredOutputSchema: obj({ path: str() }),
		execute: async ({ name, markdown }, _api, context) => {
			void context;
			const folder = getFolder();
			if (folder === undefined) return answered({ path: "" });
			const slug =
				name
					.toLowerCase()
					.replace(/[^a-z0-9\u4e00-\u9fff]+/g, "-")
					.replace(/^-+|-+$/g, "")
					.slice(0, 40) || "plan";
			const dir = join(folder, "plans");
			const base = join(dir, `${slug}.md`);
			let path = base;
			for (let version = 2; existsSync(path); version += 1) path = join(dir, `${slug}-v${version}.md`);
			await mkdir(dir, { recursive: true });
			await writeFile(path, markdown, "utf8");
			return answered({ path });
		},
	});
}

/** qiyc__plan_mode__mode__submit: the plan, parked until the person reviews it. */
function submit(current: () => { readonly id: ModeId; readonly on: boolean } | undefined) {
	return defineTool({
		name: "submit",
		description:
			'Submits the complete plan and waits for the person\'s review (it may take a while; stay read-only until it answers). An approval turns plan mode off and answers `{ decision: "approved" }`; feedback answers `{ decision: "revise", feedback }` - revise and submit again with revision increased; a cancellation answers `{ decision: "cancelled" }`. ' +
			MODE_OPTIONAL +
			" Answers that decision.",
		parameters: obj({
			mode: opt(ModeId),
			title: str({ min: 1, max: 160 }),
			markdown: str({ min: 1, max: PLAN_MAX }),
			revision: opt(int({ min: 1, max: 100 })),
		}),
		structuredOutputSchema: obj({ decision: str(), feedback: opt(str()) }),
		execute: async ({ mode, title, revision }, api, context) => {
			const target = resolveMode(mode, current);
			const asked = await api.memo<Asked>(ASKED, context);
			const settled = asked === undefined ? undefined : await api.readSignal(RequestSettled, asked.request, context);
			const { decision, feedback } = decisionOf(settled?.kind === "value" ? settled.value : undefined);
			await chord(async (ctx) => {
				const held = await getThingWith(ModeKind, target, "write", ctx);
				await held.record({ title, revision: revision ?? 1, decision }, ctx);
				if (decision === "approved")
					// The person's yes for this round of work: plan mode off, the agent carries the plan out.
					await held.setActive({ active: false }, ctx);
			}, context);
			const out: { decision: string; feedback?: string } =
				feedback === undefined ? { decision } : { decision, feedback };
			return answered(out);
		},
	});
}
