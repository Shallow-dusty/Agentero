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
	/** Filtered folders start expanded for each new query. */
	query?: string;
	disabled?: boolean;
	onOpenFile: (vaultRelPath: string) => void;
	/** Expand a lazy folder; receives its absolute path. */
	onLoadDir?: (absPath: string) => void;
	className?: string;
};

function* directories(
	nodes: SidebarTreeNode[],
): Generator<Extract<SidebarTreeNode, { kind: "directory" }>> {
	for (const node of nodes) {
		if (node.kind !== "directory") continue;
		yield node;
		yield* directories(node.children);
	}
}

type PickerRow = {
	node: SidebarTreeNode;
	key: number;
	children: PickerRow[];
};

/** Match exact rows first; reuse a render key for a proven source handoff only. */
function reconcileRows(
	nodes: SidebarTreeNode[],
	previous: PickerRow[],
	allocate: () => number,
	collapsed: Set<string>,
): PickerRow[] {
	const identity = (node: SidebarTreeNode) => `${node.kind}:${node.path}`;
	const alias = (node: SidebarTreeNode) => `${node.kind}:${node.alias}`;
	const exact = new Map(previous.map((row) => [identity(row.node), row]));
	const reserved = new Set(nodes.map(identity));
	const aliases = new Map(
		previous
			.filter(({ node }) => node.alias && !reserved.has(identity(node)))
			.map((row) => [alias(row.node), row]),
	);
	return nodes.map((node) => {
		let prior = exact.get(identity(node));
		if (!prior && node.alias) {
			const key = alias(node);
			const candidate = aliases.get(key);
			if (
				candidate &&
				Boolean(candidate.node.indexed) !== Boolean(node.indexed)
			) {
				prior = candidate;
				aliases.delete(key);
				if (node.kind === "directory" && collapsed.delete(prior.node.path)) {
					collapsed.add(node.path);
				}
			}
		}
		return {
			node,
			key: prior?.key ?? allocate(),
			children:
				node.kind === "directory"
					? reconcileRows(
							node.children,
							prior?.children ?? [],
							allocate,
							collapsed,
						)
					: [],
		};
	});
}

/**
 * Read-only browser over the left tree's row primitives: expand, select and
 * keyboard navigation, without create, rename, drag or context menus.
 */
export function VaultFilePicker({
	nodes,
	query = "",
	disabled = false,
	onOpenFile,
	onLoadDir,
	className,
}: VaultFilePickerProps) {
	const [browseExpanded, setBrowseExpanded] = useState<Set<string>>(
		() => new Set(),
	);
	const [view, setView] = useState(() => ({
		nodes: [] as SidebarTreeNode[],
		query,
		rows: [] as PickerRow[],
		nextKey: 0,
		collapsed: new Set<string>(),
	}));
	if (view.nodes !== nodes || view.query !== query) {
		let nextKey = view.nextKey;
		const collapsed =
			view.query === query ? new Set(view.collapsed) : new Set<string>();
		const rows = reconcileRows(nodes, view.rows, () => nextKey++, collapsed);
		setView({ nodes, query, rows, nextKey, collapsed });
	}
	// A refresh can add folders to the same search. Expand new matches without
	// reopening folders the user collapsed or remounting rows that keep focus.
	const filterDirs = query
		? [...directories(nodes)].map((node) => node.path)
		: null;
	const expanded = filterDirs
		? new Set(filterDirs.filter((path) => !view.collapsed.has(path)))
		: browseExpanded;
	const onExpandedChange = (next: Set<string>) => {
		if (disabled) return;
		if (filterDirs) {
			const collapsed = new Set(view.collapsed);
			for (const path of filterDirs) {
				if (next.has(path)) collapsed.delete(path);
				else collapsed.add(path);
			}
			setView({ ...view, collapsed });
			return;
		}
		for (const dir of directories(nodes)) {
			if (dir.pending && next.has(dir.path) && !browseExpanded.has(dir.path)) {
				onLoadDir?.(dir.absPath);
			}
		}
		setBrowseExpanded(next);
	};
	const renderRows = (items: PickerRow[], depth: number, parentPath?: string) =>
		items.map(({ node, key, children }) => {
			const row = { path: node.path, parentPath, cursorId: String(key) };
			if (node.kind === "directory") {
				return (
					<div key={key} role="none">
						<FileTreeFolderRow
							{...row}
							name={node.name}
							style={treeRowIndentStyle(depth)}
						/>
						{expanded.has(node.path)
							? renderRows(children, depth + 1, node.path)
							: null}
					</div>
				);
			}
			const Icon = contextPathIcon(node.path);
			return (
				<FileTreeFile
					key={key}
					{...row}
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
	if (!nodes.length) return null;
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
			{renderRows(view.rows, 0)}
		</FileTree>
	);
}
