// Plan mode on the page: the mode and defaults kinds' pages, the approval and questions request forms in one visual
// language (style B: a semantic color bar, semantic buttons, rendered Markdown), the plan's full text in a side pane,
// and a composer button that starts plan mode.

import {
	Button,
	Card,
	Form,
	Heading,
	IconButton,
	Separator,
	Stack,
	Text,
	TextArea,
} from "@earendil-works/elanor-react";
import { defineFacet, mayMake, type RequestId, type Static, Translations } from "@earendil-works/pi-roam/v1";
import {
	CheckIcon,
	CloseIcon,
	DockToRightIcon,
	DraftIcon,
	ErrorLine,
	LockIcon,
	type RequestFormProps,
	requestForm,
	type ThingViewProps,
	thingPage,
	useAction,
	useHeldEach,
	useMakeIn,
	useMessages,
	usePageSlot,
	useRequest,
	useThings,
	useWorkspace,
} from "@earendil-works/pi-roam/v1/web";
import {
	type ComposerButtonProps,
	composerPart,
	SessionParts,
	type SidePartProps,
	sidePart,
	useSessionSide,
} from "@earendil-works/pi-roam/v1/web/transcript";
import type { CSSProperties } from "react";
import { useEffect, useState } from "react";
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
import { PlanDocSide, PlanPending } from "./contract.web.ts";
import { UnlockIcon } from "./icons.tsx";
import { Markdown } from "./markdown.tsx";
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
	self.contribute(SessionParts, [
		sidePart({
			token: PlanDocSide,
			title: messages.message("docTitle"),
			icon: DraftIcon,
			component: PlanDocPane,
			placement: "beside",
			opens: "open",
			tabs: "one",
			route: {
				parse: (segments) =>
					segments[0] === undefined ? undefined : { value: segments[0], inner: segments.slice(1) },
				format: (value) => [value],
			},
		}),
	]);
	composerPart(self, { slot: "footer", part: planModePlugin.id("plan-button"), component: PlanButton });
	self.contribute(Translations, messages.translations);
});

// Style B's shared looks: a card with a semantic left bar, a version chip, semantic action buttons.

const BAR = {
	pending: "#bf8700",
	approved: "#1a7f37",
	cancelled: "#cf222e",
	neutral: "rgba(128, 128, 128, 0.4)",
} as const;

const card = (bar: string): CSSProperties => ({
	borderLeft: `4px solid ${bar}`,
	borderRadius: 8,
	display: "flex",
	flexDirection: "column",
	gap: 10,
});

const chip: CSSProperties = {
	fontSize: "0.75em",
	fontWeight: 600,
	border: "1px solid rgba(128, 128, 128, 0.4)",
	borderRadius: 999,
	padding: "1px 8px",
	whiteSpace: "nowrap",
};

const body: CSSProperties = {
	maxHeight: 360,
	overflowY: "auto",
	background: "rgba(128, 128, 128, 0.06)",
	borderRadius: 6,
	padding: "10px 12px",
};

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

/** The composer button: a real switch on the session's plan mode (its mode thing), not a text inserter. On a
 * new-session screen (no session yet) it keeps a pending mark (a page slot) and turns plan mode on for the session
 * the composer makes the moment it exists — the person's first send needs no prompt text: the agent's instructions
 * ride the mode thing itself. */
function PlanButton({ where, focus }: ComposerButtonProps) {
	const { t } = useMessages(messages);
	const [pending, setPending] = usePageSlot(PlanPending);
	const session = where.session;
	const list = useThings(where.workspace, { kind: ModeKind });
	const rows = list.kind === "ready" ? list.rows.filter((row) => row.kind === ModeKind.name) : [];
	const holds = useHeldEach(
		ModeKind.contract,
		rows.map((row) => ({ workspace: row.from ?? where.workspace, thing: row.thing })),
		["active"],
	);
	const activeAt = holds.findIndex((hold) => hold.kind === "ready" && hold.held.data.active === true);
	const on = activeAt >= 0 || (session === undefined && pending);
	const workspaceHold = useWorkspace(session ?? where.workspace, ["makes"]);
	const canMake = workspaceHold.kind === "ready" && mayMake(workspaceHold.held.data.makes, ModeKind);
	const makeIn = useMakeIn();
	const makeAction = useAction(workspaceHold.kind === "ready" ? workspaceHold.held : undefined);
	const modeAction = useAction(
		holds[activeAt] !== undefined && holds[activeAt]?.kind === "ready" ? holds[activeAt]?.held : undefined,
	);

	// A pending mark on a screen without a session: turn plan mode on the moment its session exists.
	// biome-ignore lint/correctness/useExhaustiveDependencies: fires once per session appearing; re-running would make a second mode thing.
	useEffect(() => {
		if (!pending || session === undefined) return;
		if (rows.length > 0) {
			setPending(false);
			return;
		}
		if (!canMake) return;
		void makeAction
			.run((ctx) => makeIn(session, ModeKind, { name: "Plan mode", input: {} }, ctx))
			.then(() => setPending(false))
			.catch(() => {});
	}, [pending, session, rows.length, canMake]);

	const click = () => {
		if (session === undefined) {
			setPending(!pending);
			focus();
			return;
		}
		const ready = holds.findIndex((hold) => hold.kind === "ready");
		if (ready >= 0 && holds[ready]?.kind === "ready") {
			const hold = holds[ready];
			const turnOn = activeAt < 0;
			void modeAction.run((ctx) => hold.held.can.write?.setActive({ active: turnOn }, ctx));
			return;
		}
		if (canMake) void makeAction.run((ctx) => makeIn(session, ModeKind, { name: "Plan mode", input: {} }, ctx));
		focus();
	};

	return (
		<IconButton
			aria-label={on ? t("planOn") : t("planOff")}
			hierarchy={on ? "primary" : "tertiary"}
			onClick={click}
			data-plan-button-on={on}
		>
			{on ? <LockIcon /> : <UnlockIcon />}
		</IconButton>
	);
}

type ApprovalProps = RequestFormProps<Static<typeof PlanApproval.input>, Static<typeof PlanApproval.answer>>;

/** The plan to review (rendered Markdown), and the three semantic answers. */
function PlanApprovalForm({
	request,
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
	const side = useSessionSide();
	const text = draft?.feedback ?? "";
	const change = (value: string) => setDraft({ decision: "feedback", feedback: value.slice(0, FEEDBACK_MAX) });
	const outcome = (mine as { decision?: string } | null | undefined)?.decision;
	const feedback = (mine as { feedback?: string } | null | undefined)?.feedback;
	const settled = status !== "open";
	const bar = !settled
		? BAR.pending
		: outcome === "approved" || outcome === "approve"
			? BAR.approved
			: outcome === "cancelled" || outcome === "cancel"
				? BAR.cancelled
				: BAR.neutral;
	if (settled && canAnswer === false && mine !== null && mine !== undefined) {
		return (
			<Card style={card(bar)} data-plan-answered>
				<Stack align="stretch" gap="small">
					<Heading level={3} size={4} style={{ margin: 0 }}>
						{t("answered")}:{" "}
						{outcome === undefined
							? "?"
							: outcome === "approve" || outcome === "approved"
								? t("approve")
								: outcome === "feedback" || outcome === "revise"
									? t("askChanges")
									: t("cancel")}
					</Heading>
					{feedback !== undefined && <Text>{feedback}</Text>}
					{side !== undefined && (
						<Button
							hierarchy="tertiary"
							iconStart={<DockToRightIcon />}
							onClick={() => side.open(PlanDocSide, request)}
						>
							{t("viewDoc")}
						</Button>
					)}
				</Stack>
			</Card>
		);
	}
	if (!canAnswer) return null;
	return (
		<Card style={card(bar)} data-plan-approval>
			<Stack align="stretch" gap="small">
				<Stack align="start" gap="small">
					<Stack align="start" gap="xxSmall">
						<Heading level={3} size={4} style={{ margin: 0 }}>
							{input.title}
						</Heading>
						<span style={chip} data-plan-revision>
							v{input.revision}
						</span>
					</Stack>
					{side !== undefined && (
						<Button
							hierarchy="tertiary"
							density="compact"
							iconStart={<DockToRightIcon />}
							onClick={() => side.open(PlanDocSide, request)}
						>
							{t("viewDoc")}
						</Button>
					)}
				</Stack>
				<div style={body} data-plan-markdown>
					<Markdown text={input.markdown} compact={compact} />
				</div>
				<Stack align="stretch" gap="small">
					<Stack align="stretch" gap="small">
						<Button
							hierarchy="primary"
							semantic="positive"
							iconStart={<CheckIcon />}
							data-plan-approve
							pending={pending}
							onClick={() => void answer({ decision: "approve" })}
						>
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
									hierarchy="secondary"
									iconStart={<DraftIcon />}
									data-plan-feedback
									disabled={pending || text.trim() === ""}
									onClick={() => void answer({ decision: "feedback", feedback: text.trim() })}
								>
									{t("askChanges")}
								</Button>
							</Stack>
						) : (
							<Button
								hierarchy="secondary"
								iconStart={<DraftIcon />}
								data-plan-ask
								disabled={pending}
								onClick={() => setAsking(true)}
							>
								{t("askChanges")}
							</Button>
						)}
						<Button
							hierarchy="tertiary"
							semantic="negative"
							iconStart={<CloseIcon />}
							data-plan-cancel
							disabled={pending || failed}
							onClick={() => void answer({ decision: "cancel" })}
						>
							{t("cancel")}
						</Button>
					</Stack>
					<ErrorLine text={failed ? t("badDecision") : undefined} />
				</Stack>
			</Stack>
		</Card>
	);
}

type QuestionProps = RequestFormProps<Static<typeof PlanQuestion.input>, Static<typeof PlanQuestion.answer>>;

/** The questions to answer: numbered, each with selectable choices and a free answer, one semantic send. */
function PlanQuestionForm({
	request,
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
	const side = useSessionSide();
	const answers: string[] = draft?.answers ?? input.questions.slice(0, MAX_QUESTIONS).map(() => "");
	const change = (index: number, value: string) =>
		setDraft({ answers: answers.map((each, at) => (at === index ? value.slice(0, ANSWER_MAX) : each)) });
	if (status !== "open" && mine !== null && mine !== undefined) {
		const given = (mine as { answers?: string[] }).answers ?? [];
		return (
			<Card style={card(BAR.approved)} data-plan-answered>
				<Stack align="stretch" gap="small">
					<Heading level={3} size={4} style={{ margin: 0 }}>
						{t("answered")}
					</Heading>
					{input.questions.map((each) => (
						<Text key={each.question}>
							{each.question}: {given[input.questions.indexOf(each)] ?? "?"}
						</Text>
					))}
					{side !== undefined && (
						<Button
							hierarchy="tertiary"
							iconStart={<DockToRightIcon />}
							onClick={() => side.open(PlanDocSide, request)}
						>
							{t("viewDoc")}
						</Button>
					)}
				</Stack>
			</Card>
		);
	}
	if (!canAnswer) return null;
	const valid = answers.every((each) => each.trim() !== "");
	return (
		<Card style={card(BAR.pending)} data-plan-questions>
			<Form
				onFormSubmit={() => {
					if (!canAnswer || pending || !valid) return;
					void answer({ answers: answers.map((each) => each.trim()) });
				}}
			>
				<Stack align="stretch" gap={compact ? "small" : "medium"}>
					{input.questions.map((each, index) => (
						<Stack key={each.question} align="stretch" gap="small" data-plan-question>
							<Text style={{ fontWeight: 600 }}>
								{index + 1}. {each.question}
							</Text>
							{each.choices !== undefined && (
								<Stack align="stretch" gap="xxSmall">
									{each.choices.map((choice) => (
										<Button
											key={choice}
											hierarchy={answers[index] === choice ? "primary" : "secondary"}
											density="compact"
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
								placeholder={t("customAnswer")}
								disabled={pending}
								onValueChange={(value) => change(index, value)}
								rows={2}
								value={answers[index] ?? ""}
							/>
						</Stack>
					))}
					<Button
						type="submit"
						hierarchy="primary"
						semantic="positive"
						iconStart={<CheckIcon />}
						data-plan-answers
						pending={pending}
						disabled={!valid}
					>
						{t("submitAnswers")}
					</Button>
					<ErrorLine text={failed ? t("answerAll") : undefined} />
				</Stack>
			</Form>
		</Card>
	);
}

/** The side pane: one request's plan (or questions) in full, rendered. */
function PlanDocPane({ route }: SidePartProps<string>) {
	const { t } = useMessages(messages);
	const state = useRequest(route.value as RequestId);
	const shown = state.shown ?? state.view;
	if (shown === undefined) return null;
	const input = shown.input;
	const isPlan = typeof input === "object" && input !== null && "markdown" in input;
	const title =
		typeof input === "object" && input !== null && "title" in input
			? String((input as { title?: unknown }).title ?? "")
			: shown.description;
	const waiting = shown.outcome === null || shown.outcome === undefined;
	return (
		<Stack align="stretch" gap="medium" style={{ padding: 12 }} data-plan-doc>
			<Stack align="start" gap="xxSmall">
				<Heading level={2} size={4} style={{ margin: 0 }}>
					{isPlan ? title : t("questionTitle")}
				</Heading>
				{isPlan && "revision" in input && (
					<span style={chip}>v{String((input as { revision?: unknown }).revision ?? 1)}</span>
				)}
			</Stack>
			{isPlan ? (
				<Markdown text={String((input as { markdown?: unknown }).markdown ?? "")} />
			) : (
				<Stack align="stretch" gap="small">
					{Array.isArray((input as { questions?: unknown })?.questions) &&
						((input as { questions: { question: string; choices?: string[] }[] }).questions ?? []).map((each) => (
							<Stack key={each.question} align="stretch" gap="xxSmall">
								<Text>
									{(
										(input as { questions: { question: string; choices?: string[] }[] }).questions ?? []
									).indexOf(each) + 1}
									. {each.question}
								</Text>
								{Array.isArray(each.choices) &&
									each.choices.map((choice) => <Text key={choice}>— {choice}</Text>)}
							</Stack>
						))}
				</Stack>
			)}
			{waiting && <Text style={{ opacity: 0.7 }}>{shown.waiting ?? t("waiting")}</Text>}
		</Stack>
	);
}
