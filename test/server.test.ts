// The mode kind on the server: making one turns plan mode on (its `active` defaults to true); a Participant's Write
// turns it off and on; a Viewer reads the flag and can't change it.

import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, until } from "@earendil-works/pi-roam/v1";
import { type KindServer, kindServer, within } from "@earendil-works/pi-roam/v1/testing";
import { ModeKind } from "../contract.ts";
import { planModePlugin } from "../plugin.ts";
import modeServer from "../server.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

let k: KindServer<typeof ModeKind>;
beforeEach(async () => {
	k = await kindServer({ name: planModePlugin.name, root: ROOT, server: modeServer }, ModeKind, context);
});
afterEach(() => k.close());

it("starts on (making one is turning it on) and turns off and on for a Participant (Write)", async () => {
	const ann = await k.person("Ann");
	const mode = await k.thingIn(k.pi);
	await k.role(k.pi, mode, { kind: "person", person: ann.person }, "participant");
	await k.holding(ann, k.pi, mode, async (ref, ctx) => {
		await until(ref.active!, (active) => active === true, within("the flag starts on", ctx));
		await ref.setActive!({ active: false }, ctx);
		await until(ref.active!, (active) => active === false, within("the flag off", ctx));
		await ref.setActive!({ active: true }, ctx);
		await until(ref.active!, (active) => active === true, within("the flag on", ctx));
	});
});

it("lets a Viewer read the flag, not change it", async () => {
	const ann = await k.person("Ann");
	const mode = await k.thingIn(k.pi);
	await k.role(k.pi, mode, { kind: "person", person: ann.person }, "viewer");
	await k.holding(ann, k.pi, mode, async (ref, ctx) => {
		assert.equal(ref.setActive, undefined);
		await until(ref.active!, (active) => active === true, within("the flag", ctx));
	});
});
