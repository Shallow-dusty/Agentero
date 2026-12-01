import { RotateCw } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
	SettingsGroup,
	SettingsRow,
} from "@/components/settings/settings-layout";
import { StatusDot } from "@/components/settings/status-dot";
import { WordSettings } from "@/components/settings/word-settings";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { useTauriEvent } from "@/hooks/use-tauri-event";
import { events } from "@/lib/core/bindings";
import { errorText } from "@/lib/core/error";
import { notifyError } from "@/lib/core/notify";
import { isTauri } from "@/lib/core/tauri";
import {
	type ConnectorStatus,
	connectorGetStatus,
	connectorSetEnabled,
	connectorSetPort,
} from "@/lib/paper/import/connector";
import { connectorErrorKey } from "@/lib/paper/import/connector-status";
import type { AppSettings } from "@/lib/settings";

export function ConnectorSettingsBlock({
	settings,
	patch,
}: {
	settings: AppSettings;
	patch: (p: Partial<AppSettings>) => void;
}) {
	const { t } = useTranslation(["settings", "common"]);
	const [status, setStatus] = useState<ConnectorStatus | null>(null);
	const [busy, setBusy] = useState(false);
	const statusVersion = useRef(0);
	const applyResponse = useCallback(
		async (request: Promise<ConnectorStatus>) => {
			const version = ++statusVersion.current;
			const next = await request;
			if (version !== statusVersion.current) return null;
			setStatus(next);
			return next;
		},
		[],
	);

	const refresh = useCallback(async () => {
		if (!isTauri()) return;
		try {
			await applyResponse(connectorGetStatus());
		} catch {
			// ignore probe failures in settings
		}
	}, [applyResponse]);

	useEffect(() => {
		void refresh();
	}, [refresh]);

	useTauriEvent(events.connectorStatus, (payload) => {
		statusVersion.current += 1;
		setStatus(payload);
	});

	const onToggle = async (enabled: boolean) => {
		patch({ connectorEnabled: enabled });
		if (!isTauri()) return;
		setBusy(true);
		try {
			const next = await applyResponse(connectorSetEnabled(enabled));
			if (enabled && next?.lastError) {
				notifyError(t(connectorErrorKey(next), { port: next.port }));
			}
		} catch (e) {
			notifyError(errorText(e));
			patch({ connectorEnabled: false });
		} finally {
			setBusy(false);
		}
	};

	const onPortBlur = async (value: string) => {
		const port = Number(value);
		if (!Number.isInteger(port) || port < 1 || port > 65535) {
			notifyError(t("general.connector.invalidPort"));
			return;
		}
		patch({ connectorPort: port });
		if (!isTauri()) return;
		try {
			await applyResponse(connectorSetPort(port));
		} catch (e) {
			notifyError(errorText(e));
		}
	};

	const onRetry = async () => {
		setBusy(true);
		try {
			await applyResponse(connectorSetEnabled(true));
		} catch (e) {
			notifyError(errorText(e));
		} finally {
			setBusy(false);
		}
	};
	const failed = status?.enabled && !status.listening && status.lastError;
	const failureLabel =
		failed && status
			? t(connectorErrorKey(status), { port: status.port })
			: null;

	return (
		<SettingsGroup>
			<SettingsRow
				label={
					<span className="inline-flex items-center gap-1.5">
						{t("general.connector.label")}
						<span className="text-caption font-normal leading-none text-muted-foreground/60">
							{t("general.connector.hint")}
						</span>
					</span>
				}
				htmlFor="connector-enabled"
			>
				<Switch
					id="connector-enabled"
					checked={settings.connectorEnabled}
					disabled={busy}
					onCheckedChange={(v) => void onToggle(v)}
				/>
			</SettingsRow>
			<SettingsRow
				label={
					<>
						{t("general.connector.portLabel")}
						{status?.listening ? (
							<span className="ml-1.5">
								<StatusDot tone="ok" label={t("common:listening")} />
							</span>
						) : null}
						{failureLabel ? (
							<span
								className="mt-1 block"
								title={status?.lastError ?? undefined}
								role="status"
							>
								<StatusDot tone="err" label={failureLabel} />
							</span>
						) : null}
					</>
				}
				htmlFor="connector-port"
			>
				{failed ? (
					<Button
						type="button"
						variant="ghost"
						size="icon"
						title={t("general.connector.retry")}
						aria-label={t("general.connector.retry")}
						disabled={busy}
						onClick={() => void onRetry()}
					>
						<RotateCw className="size-4" aria-hidden />
					</Button>
				) : null}
				<Input
					id="connector-port"
					type="number"
					min={1}
					max={65535}
					className="h-8 w-28"
					defaultValue={settings.connectorPort}
					onBlur={(e) => void onPortBlur(e.currentTarget.value)}
					disabled={busy}
				/>
			</SettingsRow>
			<WordSettings />
		</SettingsGroup>
	);
}
