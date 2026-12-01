import type { ConnectorStatus } from "@/lib/core/bindings";

export function connectorErrorKey(status: ConnectorStatus) {
	switch (status.lastErrorKind) {
		case "addressInUse":
			return "general.connector.addressInUse" as const;
		case "permissionDenied":
			return "general.connector.permissionDenied" as const;
		default:
			return "general.connector.bindFailed" as const;
	}
}
