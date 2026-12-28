// Plan mode on the page: the mode kind's title, icon and its one view (the state, the reviews, and Turn off for those
// who may); the approval request's form (the plan, and approve / request changes / cancel); the questions request's
// form (each question's choices and a free answer); and a composer button that starts plan mode.

import { Button, Form, IconButton, Separator, Stack, Text, TextArea } from "@earendil-works/elanor-react";
import { defineFacet, type Static, Translations } from "@earendil-works/pi-roam/v1";
import {
	ErrorLine,
	LockIcon,
	type RequestFormProps,
	requestForm,
	type ThingViewProps,
	thingPage,
	useAction,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { type ComposerButtonProps, composerPart } from "@earendil-works/pi-roam/v1/web/transcript";
import { useState } from "react";
import {
	ANSWER_MAX,
	DefaultsKind,
	DefaultsView,
	FEEDBACK_MAX,
	MAX_QUESTIONS,
	ModeKind,
	ModeView,
	PlanApproval,
	PlanQuestion,
} from "./contract.ts";
import { messages } from "./messages.ts";
import { planModePlugin } from "./plugin.ts";

export default defineFacet((_host, self) => {
	thingPage(self, ModeKind, {
		title: messages.message("kindTitle"),
		icon: LockIcon,
		views: [
			{
				id: ModeView,
				title: messages.message("view"),
				area: "main",
				component: ModeScreen,
				read: ["active", "history"],
			},
		],
	});
	thingPage(self, DefaultsKind, {
		title: messages.message("defaultsTitle"),
		icon: LockIcon,
		views: [
			{
				id: DefaultsView,
				title: messages.message("defaultsTitle"),
				area: "main",
				component: DefaultsScreen,
				read: ["defaultOn"],
			},
		],
		configuration: true,
	});
	requestForm(self, PlanApproval, PlanApprovalForm, {
		description: ({ input }) => `Plan v${input.revision}: ${input.title}`,
	});
	requestForm(self, PlanQuestion, PlanQuestionForm, {
		description: ({ input }) => input.questions[0]?.question ?? "",
	});
	composerPart(self, { slot: "footer", part: planModePlugin.id("plan-button"), component: PlanButton });
	self.contribute(Translations, messages.translations);
});

/** The mode: whether plan mode is on, its reviews, and Turn off for those who may. */
function ModeScreen({ held }: ThingViewProps<typeof ModeKind, ["active", "history"]>) {
	const { active, history } = held.data; // there: the view renders once its hold is ready
	const write = held.can.write; // undefined without Write
	const action = useAction(held);
	const { t } = useMessages(messages);
	return (
		<Stack gap="small">
			<Text data-plan-mode-active={active}>{active ? t("active") : t("inactive")}</Text>
			{active && write !== undefined && (
				<Button
					data-plan-mode-turn-off
					pending={action.pending}
					onClick={() => action.run((ctx) => write.setActive({ active: false }, ctx))}
				>
					{t("turnOff")}
				</Button>
			)}
			<ErrorLine text={action.error} />
			{history.length > 0 && (
				<Stack gap="small">
					<Separator />
					<Text>{t("history")}</Text>
					{history.map((entry) => (
						<Text key={`${entry.at}-${entry.revision}-${entry.title}`} data-plan-history-entry>
							v{entry.revision} {entry.title} — {entry.decision}
						</Text>
					))}
				</Stack>
			)}
		</Stack>
	);
}

/** The composer button: starts plan mode for the session (a session's composer only). */
function PlanButton({ where, insert, focus }: ComposerButtonProps) {
	const { t } = useMessages(messages);
	if (where.session === undefined) return null;
	return (
		<IconButton
			aria-label={t("planIt")}
			hierarchy="tertiary"
			onClick={() => {
				insert(t("planItPrompt"));
				focus();
			}}
		>
			<LockIcon />
		</IconButton>
	);
}

/** The place default: whether it is on, and the toggle for Admins. */
function DefaultsScreen({ held }: ThingViewProps<typeof DefaultsKind, ["defaultOn"]>) {
	const { defaultOn } = held.data; // there: the view renders once its hold is ready
	const edit = held.can.edit; // undefined without Edit
	const action = useAction(held);
	const { t } = useMessages(messages);
	return (
		<Stack gap="small">
			<Text data-plan-defaults-on={defaultOn}>{defaultOn ? t("defaultOn") : t("defaultOff")}</Text>
			{edit !== undefined && (
				<Button
					data-plan-defaults-toggle
					pending={action.pending}
					onClick={() => action.run((ctx) => edit.setDefaultOn({ on: !defaultOn }, ctx))}
				>
					{t("turnOff")}
				</Button>
			)}
			<ErrorLine text={action.error} />
		</Stack>
	);
}

type ApprovalProps = RequestFormProps<Static<typeof PlanApproval.input>, Static<typeof PlanApproval.answer>>;

/** The plan to review, and the three answers: approve, request changes with their words, cancel. */
function PlanApprovalForm({
	input,
	compact,
	status,
	mine,
	draft,
	setDraft,
	canAnswer,
	answer,
	pending,
	failed,
}: ApprovalProps) {
	const { t } = useMessages(messages);
	const [asking, setAsking] = useState(false);
	const text = draft?.feedback ?? "";
	const change = (value: string) => setDraft({ decision: "feedback", feedback: value.slice(0, FEEDBACK_MAX) });
	if (status === "resolved" && mine !== null && mine !== undefined) {
		const decision = (mine as { decision?: string }).decision;
		const words = (mine as { feedback?: string }).feedback;
		return (
			<Stack align="stretch" gap="small">
				<Separator />
				<Text data-plan-answered>
					{t("answered")}: {decision ?? "?"}
				</Text>
				{words !== undefined && <Text>{words}</Text>}
			</Stack>
		);
	}
	if (!canAnswer) return null;
	return (
		<Form
			onFormSubmit={() => {
				if (!canAnswer || pending) return;
				void answer({ decision: "approve" });
			}}
		>
			<Stack align="stretch" gap={compact ? "small" : "medium"}>
				<Text>
					{t("plan")} v{input.revision}: {input.title}
				</Text>
				<Text data-plan-markdown>{input.markdown}</Text>
				<Stack align="stretch" gap="small">
					<Button type="submit" data-plan-approve pending={pending}>
						{t("approve")}
					</Button>
					{asking ? (
						<Stack align="stretch" gap="small">
							<TextArea
								aria-label={t("feedbackPlaceholder")}
								placeholder={t("feedbackPlaceholder")}
								disabled={pending}
								onValueChange={change}
								rows={compact ? 2 : 4}
								value={text}
							/>
							<Button
								data-plan-feedback
								disabled={pending || text.trim() === ""}
								onClick={() =>
									void answer({
										decision: "feedback",
										feedback: text.trim(),
									})
								}
							>
								{t("askChanges")}
							</Button>
						</Stack>
					) : (
						<Button data-plan-ask disabled={pending} onClick={() => setAsking(true)}>
							{t("askChanges")}
						</Button>
					)}
					<Button
						data-plan-cancel
						disabled={pending || failed}
						onClick={() => void answer({ decision: "cancel" })}
					>
						{t("cancel")}
					</Button>
					<ErrorLine text={failed ? t("badDecision") : undefined} />
				</Stack>
			</Stack>
		</Form>
	);
}

type QuestionProps = RequestFormProps<Static<typeof PlanQuestion.input>, Static<typeof PlanQuestion.answer>>;

/** The questions to answer: each with its choices and a free answer, and one send for the whole set. */
function PlanQuestionForm({
	input,
	compact,
	status,
	mine,
	draft,
	setDraft,
	canAnswer,
	answer,
	pending,
	failed,
}: QuestionProps) {
	const { t } = useMessages(messages);
	const answers: string[] = draft?.answers ?? input.questions.slice(0, MAX_QUESTIONS).map(() => "");
	const change = (index: number, value: string) =>
		setDraft({ answers: answers.map((each, at) => (at === index ? value.slice(0, ANSWER_MAX) : each)) });
	if (status === "resolved" && mine !== null && mine !== undefined) {
		const given = (mine as { answers?: string[] }).answers ?? [];
		return (
			<Stack align="stretch" gap="small">
				<Separator />
				<Text data-plan-answered>{t("answered")}</Text>
				{input.questions.map((each) => (
					<Text key={each.question}>
						{each.question}: {given[input.questions.indexOf(each)] ?? "?"}
					</Text>
				))}
			</Stack>
		);
	}
	if (!canAnswer) return null;
	const valid = answers.every((each) => each.trim() !== "");
	return (
		<Form
			onFormSubmit={() => {
				if (!canAnswer || pending || !valid) return;
				void answer({ answers: answers.map((each) => each.trim()) });
			}}
		>
			<Stack align="stretch" gap={compact ? "small" : "medium"}>
				{input.questions.map((each, index) => (
					<Stack key={each.question} align="stretch" gap="small" data-plan-question>
						<Text>{each.question}</Text>
						{each.choices !== undefined && (
							<Stack align="stretch" gap="small">
								{each.choices.map((choice) => (
									<Button
										key={choice}
										hierarchy="tertiary"
										disabled={pending}
										onClick={() => change(index, choice)}
									>
										{choice}
									</Button>
								))}
							</Stack>
						)}
						<TextArea
							aria-label={t("customAnswer")}
							placeholder={
								each.choices === undefined
									? t("customAnswer")
									: `${t("customAnswer")} / ${each.choices[0] ?? ""} …`
							}
							disabled={pending}
							onValueChange={(value) => change(index, value)}
							rows={2}
							value={answers[index] ?? ""}
						/>
					</Stack>
				))}
				<Button type="submit" data-plan-answers pending={pending} disabled={!valid}>
					{t("submitAnswers")}
				</Button>
				<ErrorLine text={failed ? t("answerAll") : undefined} />
			</Stack>
		</Form>
	);
}
