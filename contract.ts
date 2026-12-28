// Plan mode's contract. Data only: every facet imports it.
//
// - `ModeKind` (`qiyc.plan-mode.mode`): the switch. One thing per session (its agents make it with the `enter` tool);
//   `active` says whether plan mode is on. The gate is installed while an active one is held (`worker.ts`).
// - `PlanApproval` (`qiyc.plan-mode.approval`): the request a person answers on its card or in the Inbox: approve the
//   plan, ask for changes with their words, or cancel. Raised by the session's agents from the `submit` call the gate
//   parks, so its card shows under that call; `notice: false`: its settlement wakes the parked call.

import {
	agentTool,
	bool,
	editor,
	type IdOf,
	int,
	invalid,
	method,
	obj,
	opt,
	participant,
	str,
	viewer,
} from "@earendil-works/pi-roam/v1";
import { messages } from "./messages.ts";
import { planModePlugin } from "./plugin.ts";

/** The longest plan a person reviews whole. */
export const PLAN_MAX = 60_000;

/** The longest revision feedback a person writes. */
export const FEEDBACK_MAX = 4_000;

/** The plan's three decisions. */
export const DECISIONS = ["approve", "feedback", "cancel"] as const;
export type Decision = (typeof DECISIONS)[number];

/** Plan mode's one view (`qiyc.plan-mode.mode`). */
export const ModeView = planModePlugin.view("mode");

/** Plan mode's switch: a session-held thing whose `active` flag the gate reads. */
export const ModeKind = planModePlugin.thing("mode", {
	version: 1,
	make: { atLeast: editor },
	state: { active: bool() },
	methods: {
		/** Turns plan mode on or off. */
		setActive: method(obj({ active: bool() })),
	},
	ticks: {
		read: { label: messages.message("tickRead"), gives: ["active"], atLeast: viewer },
		write: { label: messages.message("tickWrite"), gives: ["read", "setActive"], atLeast: participant },
	},
});

/** The submit tool's installed name (`qiyc__plan_mode__mode__submit`): the approval gate's key. */
export const SUBMIT_TOOL = agentTool(ModeKind.name, "submit");

/** A mode's id. */
export type ModeId = IdOf<typeof ModeKind>;
export const ModeId = str<ModeId>();

/** Approve the plan, ask for changes with their words, or cancel it. A person in the session answers; the first
 * answer settles it. */
export const PlanApproval = planModePlugin.request("approval", {
	version: 1,
	input: obj({
		title: str({ min: 1, max: 160 }),
		markdown: str({ min: 1, max: PLAN_MAX }),
		revision: int({ min: 1, max: 100 }),
	}),
	answer: obj({
		decision: str({ min: 1, max: DECISIONS.reduce((n, each) => Math.max(n, each.length), 0) }),
		feedback: opt(str({ min: 1, max: FEEDBACK_MAX })),
	}),
	answeredBy: { atLeast: participant },
	// Raised by the session's agents, from the call the gate parks: its card shows under that call.
	raisedBy: "agents",
	workerRaise: true,
	// The parked call learns the answer itself (`RequestSettled`): no status entry, so no turn of its own.
	notice: false,
	title: messages.message("requestTitle"),
	describe: ({ title, revision }) => `Plan v${revision}: ${title}`,
	validateAnswer: (_input, { decision, feedback }) => {
		if (!DECISIONS.includes(decision as Decision))
			throw invalid("args", "The decision is not one of approve, feedback or cancel.", {
				message: messages.message("badDecision"),
			});
		if (decision === "feedback" && (feedback === undefined || feedback.trim() === ""))
			throw invalid("args", "Asking for changes needs the person's words.", {
				message: messages.message("needFeedback"),
			});
	},
	waiting: "Waiting for a person to review the plan",
});
