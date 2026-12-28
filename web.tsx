// Plan mode on the page: the mode kind's title, icon and its one view (the state, and Turn off for those who may),
// and the approval request's form: the plan, and approve / request changes / cancel.

import { Button, Form, Separator, Stack, Text, TextArea } from "@earendil-works/elanor-react";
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
import { useState } from "react";
import { FEEDBACK_MAX, ModeKind, ModeView, PlanApproval } from "./contract.ts";
import { messages } from "./messages.ts";

export default defineFacet((_host, self) => {
	thingPage(self, ModeKind, {
		title: messages.message("kindTitle"),
		icon: LockIcon,
		views: [{ id: ModeView, title: messages.message("view"), area: "main", component: ModeScreen, read: ["active"] }],
	});
	requestForm(self, PlanApproval, PlanApprovalForm, {
		description: ({ input }) => `Plan v${input.revision}: ${input.title}`,
	});
	self.contribute(Translations, messages.translations);
});

/** The mode: whether plan mode is on, and Turn off for those who may. */
function ModeScreen({ held }: ThingViewProps<typeof ModeKind, ["active"]>) {
	const { active } = held.data; // there: the view renders once its hold is ready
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
					{t("plan")} v{(input as { revision?: number }).revision ?? 1}:{" "}
					{(input as { title?: string }).title ?? ""}
				</Text>
				<Text data-plan-markdown>{(input as { markdown?: string }).markdown ?? ""}</Text>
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
