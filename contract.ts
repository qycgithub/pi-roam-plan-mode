// Plan mode's contract. Data only: every facet imports it.
//
// - `ModeKind` (`qiyc.plan-mode.mode`): the switch. One thing per session (its agents make it with the `enter` tool);
//   `active` says whether plan mode is on. The gate is installed while an active one is held (`worker.ts`).
// - `PlanApproval` (`qiyc.plan-mode.approval`): the request a person answers on its card or in the Inbox: approve the
//   plan, ask for changes with their words, or cancel. Raised by the session's agents from the `submit` call the gate
//   parks, so its card shows under that call; `notice: false`: its settlement wakes the parked call.

import {
	admin,
	agentTool,
	arr,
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

/** The most questions one `ask` raises, and the longest a question or an answer is. */
export const MAX_QUESTIONS = 5;
export const QUESTION_MAX = 400;
export const ANSWER_MAX = 4_000;

/** The most choices one question offers (a person may always write their own answer). */
export const MAX_CHOICES = 5;

/** The plan's three decisions. */
export const DECISIONS = ["approve", "feedback", "cancel"] as const;
export type Decision = (typeof DECISIONS)[number];

/** Plan mode's one view (`qiyc.plan-mode.mode`). */
export const ModeView = planModePlugin.view("mode");

/** Plan mode defaults' one view (`qiyc.plan-mode.defaults`). */
export const DefaultsView = planModePlugin.view("defaults");

/** One review entry in the mode's history. */
export const ReviewEntry = obj({
	title: str({ min: 1, max: 160 }),
	revision: int({ min: 1, max: 100 }),
	decision: str({ min: 1, max: 20 }),
	at: int({ min: 0 }),
});

/** Plan mode's switch: a session-held thing whose `active` flag the gate reads. */
export const ModeKind = planModePlugin.thing("mode", {
	version: 1,
	make: { atLeast: editor },
	state: { active: bool(), history: arr(ReviewEntry) },
	methods: {
		/** Turns plan mode on or off. */
		setActive: method(obj({ active: bool() })),
		/** Notes a submitted plan's review in the mode's history. */
		record: method(
			obj({
				title: str({ min: 1, max: 160 }),
				revision: int({ min: 1, max: 100 }),
				decision: str({ min: 1, max: 20 }),
			}),
		),
	},
	ticks: {
		read: { label: messages.message("tickRead"), gives: ["active", "history"], atLeast: viewer },
		write: { label: messages.message("tickWrite"), gives: ["read", "setActive", "record"], atLeast: participant },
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

/** One planning question: its text, and the choices a person may pick from (none: a free answer). */
export const QuestionItem = obj({
	question: str({ min: 1, max: QUESTION_MAX }),
	choices: opt(arr(str({ min: 1, max: 200 }), { max: MAX_CHOICES })),
});

/** The agent's planning questions: 1 to `MAX_QUESTIONS`, each answered with the person's words (a choice's text or
 * their own). Raised by the session's agents from the `ask` call the gate parks; `notice: false`: its settlement
 * wakes the parked call. */
export const PlanQuestion = planModePlugin.request("question", {
	version: 1,
	input: obj({ questions: arr(QuestionItem, { min: 1, max: MAX_QUESTIONS }) }),
	answer: obj({ answers: arr(str({ min: 1, max: ANSWER_MAX }), { max: MAX_QUESTIONS }) }),
	answeredBy: { atLeast: participant },
	raisedBy: "agents",
	workerRaise: true,
	notice: false,
	title: messages.message("questionTitle"),
	describe: ({ questions }) => questions[0]?.question ?? "A planning question",
	validateAnswer: ({ questions }, { answers }) => {
		if (answers.length !== questions.length)
			throw invalid("args", "Answer every question.", { message: messages.message("answerAll") });
		answers.forEach((text, index) => {
			const choices = questions[index]?.choices;
			if (choices !== undefined && !choices.includes(text))
				throw invalid("args", "Pick one of the offered answers or write your own.", {
					message: messages.message("pickAnswer"),
				});
		});
	},
	waiting: "Waiting for answers to the agent's questions",
});

/** Plan mode's place defaults: an Admin makes one at a place to turn plan mode on for every session below it (the
 * gate reads its `defaultOn`; the agents' instructions say to call `enter` and follow the plan-mode flow). */
export const DefaultsKind = planModePlugin.thing("defaults", {
	version: 1,
	make: { atLeast: admin },
	state: { defaultOn: bool() },
	methods: {
		/** Turns the place's plan-mode default on or off. */
		setDefaultOn: method(obj({ on: bool() })),
	},
	ticks: {
		read: { label: messages.message("tickRead"), gives: ["defaultOn"], atLeast: viewer },
		edit: { label: messages.message("tickEdit"), for: "people", gives: ["read", "setDefaultOn"], atLeast: admin },
	},
});
