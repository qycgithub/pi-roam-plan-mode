// The plugin's texts people read: its ticks' labels, its kind's and view's titles, the approval request's, the form's
// buttons and the mode view's.

import { planModePlugin } from "./plugin.ts";

export const messages = planModePlugin.messages({
	en: {
		kindTitle: "Plan mode",
		view: "Plan mode",
		tickRead: "Read",
		tickWrite: "Manage",
		requestTitle: "Review the plan",
		badDecision: "Choose approve, request changes, or cancel.",
		needFeedback: "Describe the changes you want.",
		active: "Plan mode is on: the agent works read-only until its plan is approved.",
		inactive: "Plan mode is off.",
		turnOff: "Turn off",
		approve: "Approve plan",
		askChanges: "Request changes",
		cancel: "Cancel plan",
		feedbackPlaceholder: "What should change in the plan?",
		plan: "Plan",
		answered: "Answered",
	},
	"zh-Hans": {
		kindTitle: "计划模式",
		view: "计划模式",
		tickRead: "读取",
		tickWrite: "管理",
		requestTitle: "审批计划",
		badDecision: "请选择：批准、要求修改或取消。",
		needFeedback: "请描述你希望怎么改。",
		active: "计划模式已开启：agent 只读工作，直到计划获批。",
		inactive: "计划模式已关闭。",
		turnOff: "关闭",
		approve: "批准计划",
		askChanges: "要求修改",
		cancel: "取消计划",
		feedbackPlaceholder: "计划需要改哪里？",
		plan: "计划",
		answered: "已答复",
	},
});
