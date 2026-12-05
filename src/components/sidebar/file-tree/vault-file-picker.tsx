import { useState } from "react";
import { contextPathIcon } from "@/lib/agent/context-path-icon";
import { cn } from "@/lib/core/utils";
import type { SidebarTreeNode } from "@/lib/workspace/sidebar-files";
import {
	FileTree,
	FileTreeFile,
	FileTreeFolderRow,
	FileTreeIcon,
	FileTreeName,
} from "./file-tree-primitives";
import { treeRowIndentStyle } from "./tree-rows";

type VaultFilePickerProps = {
	nodes: SidebarTreeNode[];
	/** Nodes are search results: every folder starts expanded. */
	filtering?: boolean;
	disabled?: boolean;
	onOpenFile: (vaultRelPath: string) => void;
	/** Expand a lazy folder; receives its absolute path. */
	onLoadDir?: (absPath: string) => void;
	className?: string;
};

function directoryPaths(nodes: SidebarTreeNode[], out = new Set<string>()) {
	for (const node of nodes) {
		if (node.kind !== "directory") continue;
		out.add(node.path);
		directoryPaths(node.children, out);
	}
	return out;
}

function pendingDirectories(
	nodes: SidebarTreeNode[],
	out = new Map<string, string>(),
) {
	for (const node of nodes) {
		if (node.kind !== "directory") continue;
		if (node.pending) out.set(node.path, node.absPath);
		pendingDirectories(node.children, out);
	}
	return out;
}

/**
 * Read-only browser over the left tree's row primitives: expand, select and
 * keyboard navigation, without create, rename, drag or context menus.
 */
export function VaultFilePicker({
	nodes,
	filtering = false,
	disabled = false,
	onOpenFile,
	onLoadDir,
	className,
}: VaultFilePickerProps) {
	const [browseExpanded, setBrowseExpanded] = useState<Set<string>>(
		() => new Set(),
	);
	const [filterState, setFilterState] = useState<{
		nodes: SidebarTreeNode[];
		expanded: Set<string>;
	}>();
	const filterExpanded =
		filterState?.nodes === nodes ? filterState.expanded : directoryPaths(nodes);
	const expanded = filtering ? filterExpanded : browseExpanded;
	const onExpandedChange = (next: Set<string>) => {
		if (filtering) {
			setFilterState({ nodes, expanded: next });
			return;
		}
		const pending = pendingDirectories(nodes);
		for (const path of next) {
			const absPath = pending.get(path);
			if (absPath && !browseExpanded.has(path)) onLoadDir?.(absPath);
		}
		setBrowseExpanded(next);
	};
	const rows = (items: SidebarTreeNode[], depth: number) =>
		items.map((node) => {
			if (node.kind === "directory") {
				return (
					<div key={node.path} role="none">
						<FileTreeFolderRow
							path={node.path}
							name={node.name}
							style={treeRowIndentStyle(depth)}
						/>
						{expanded.has(node.path) ? rows(node.children, depth + 1) : null}
					</div>
				);
			}
			const Icon = contextPathIcon(node.path);
			return (
				<FileTreeFile
					key={node.path}
					path={node.path}
					name={node.file.label}
					title={node.path}
					style={treeRowIndentStyle(depth)}
				>
					<FileTreeIcon>
						<Icon className="size-4 text-muted-foreground" aria-hidden />
					</FileTreeIcon>
					<FileTreeName className="min-w-0 flex-1">
						{node.file.label}
					</FileTreeName>
				</FileTreeFile>
			);
		});
	return (
		<FileTree
			className={cn(
				"select-none",
				disabled && "pointer-events-none opacity-60",
				className,
			)}
			aria-disabled={disabled || undefined}
			expanded={expanded}
			onExpandedChange={onExpandedChange}
			onSelect={(path) => {
				if (!disabled) onOpenFile(path);
			}}
		>
			{rows(nodes, 0)}
		</FileTree>
	);
}
