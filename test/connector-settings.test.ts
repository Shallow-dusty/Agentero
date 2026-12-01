// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ConnectorSettingsBlock } from "@/components/settings/panes/general/connector-settings-block";
import i18n from "@/i18n";
import type { ConnectorStatus } from "@/lib/core/bindings";
import { DEFAULT_SETTINGS } from "@/lib/settings/defaults";

const host = vi.hoisted(() => ({
	get: vi.fn(),
	enable: vi.fn(),
	port: vi.fn(),
	onStatus: (_status: ConnectorStatus) => {},
}));
vi.mock("@/lib/core/tauri", () => ({ isTauri: () => true }));
vi.mock("@/hooks/use-tauri-event", () => ({
	useTauriEvent: (_event: unknown, callback: typeof host.onStatus) => {
		host.onStatus = callback;
	},
}));
vi.mock("@/lib/paper/import/connector", () => ({
	connectorGetStatus: host.get,
	connectorSetEnabled: host.enable,
	connectorSetPort: host.port,
}));
vi.mock("@/components/settings/word-settings", () => ({
	WordSettings: () => null,
}));

const failed: ConnectorStatus = {
	enabled: true,
	listening: false,
	port: 23119,
	boundAddress: null,
	lastError: "Address already in use (os error 48)",
	lastErrorKind: "addressInUse",
	vaultPath: null,
	parentDir: "papers",
};
const ready: ConnectorStatus = {
	...failed,
	listening: true,
	boundAddress: "127.0.0.1:23119",
	lastError: null,
	lastErrorKind: null,
};
let container: HTMLDivElement;
let root: Root;
const patch = vi.fn();

beforeEach(() => {
	vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
	vi.clearAllMocks();
	host.get.mockResolvedValue(failed);
	host.enable.mockResolvedValue(failed);
	container = document.createElement("div");
	document.body.append(container);
	root = createRoot(container);
});
afterEach(async () => {
	await act(async () => root.unmount());
	container.remove();
	vi.unstubAllGlobals();
});
async function render() {
	await act(async () => {
		root.render(
			createElement(ConnectorSettingsBlock, {
				settings: { ...DEFAULT_SETTINGS, connectorEnabled: true },
				patch,
			}),
		);
	});
}

it.each([
	["en", "another application", "Retry now"],
	["zh-CN", "其他程序占用", "立即重试"],
])("shows persistent localized failure and retry without changing settings (%s)", async (locale, message, retry) => {
	await i18n.changeLanguage(locale);
	await render();
	expect(container.querySelector('[role="status"]')?.textContent).toContain(
		message,
	);
	const button = container.querySelector<HTMLButtonElement>(
		`button[aria-label="${retry}"]`,
	);
	expect(button).not.toBeNull();
	await act(async () => button?.click());
	expect(host.enable).toHaveBeenCalledWith(true);
	expect(patch).not.toHaveBeenCalled();
	await act(async () => host.onStatus(ready));
	expect(container.querySelector('[role="status"]')).toBeNull();
	expect(container.querySelector(`button[aria-label="${retry}"]`)).toBeNull();
});

it("does not let a delayed status query overwrite a recovery event", async () => {
	let resolve!: (status: ConnectorStatus) => void;
	host.get.mockReturnValue(
		new Promise<ConnectorStatus>((done) => {
			resolve = done;
		}),
	);
	await render();
	await act(async () => host.onStatus(ready));
	await act(async () => resolve(failed));
	expect(container.querySelector('[role="status"]')).toBeNull();
});

it("hides stale failures while disabled", async () => {
	host.get.mockResolvedValue({ ...failed, enabled: false });
	await render();
	expect(container.querySelector('[role="status"]')).toBeNull();
});
