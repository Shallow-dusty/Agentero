import { lstat, stat } from "@tauri-apps/plugin-fs";
import i18n from "@/i18n";
import { commands, type HtmlPreviewGrant } from "@/lib/core/bindings";
import { callApiResult } from "@/lib/core/ipc";
import {
	basenameOf,
	dirnameOf,
	normalizeLocalPath,
	normalizePath,
} from "@/lib/core/path";
import { paperDirFromPath } from "@/lib/paper/detect";
import { canonicalPaperPdfPath, findLocalPdfPath } from "@/lib/paper/media";
import { notesPathForPaper } from "@/lib/paper/paths";
import { fuzzyScore } from "@/lib/shell/commands/match";
import { readVaultBytes, readVaultFile } from "@/lib/vault/fs";
import { joinVaultPath } from "@/lib/vault/path";
import { isMarkdownPath, isTextOpenable } from "@/lib/vault/path-kinds";
import { isRemoteVaultHandle } from "@/lib/vault/remote/remote-vault";
import { ensureLocalFsScope } from "@/lib/vault/scope";
import { getVaultPath, vaultStore } from "@/lib/vault/store";
import { isPathMissingError } from "@/lib/vault/tree";
import type { FileNode } from "@/lib/vault/types";
import type { WikiSearchCandidate } from "@/lib/wiki/api";
import { dockHandle } from "@/lib/workspace/dock-registry";
import { getActiveTab, getTabs } from "@/lib/workspace/store";
import { tabIsPaperNoteDocument } from "@/lib/workspace/tabs/notes-split";
import { isHtmlPath, isImagePath } from "@/lib/workspace/viewer";

export type SidebarFileData = {
	pdfBytes?: ArrayBuffer;
	markdown?: string;
	text?: string;
	imageBytes?: Uint8Array;
	htmlGrant?: HtmlPreviewGrant;
};

export type SidebarFileTarget = {
	vaultRelPath: string;
} & (
	| { kind: "pdf"; pane: "translation"; sourceViewId: string }
	| { kind: "pdf" | "notes" | "html" | "image" | "text"; pane?: undefined }
);

/**
 * PDFs a paper's translation step writes beside its source. They are
 * generated artifacts: search and entry pages skip them, while a direct link
 * still opens them as a plain PDF.
 */
const GENERATED_TRANSLATION_PDF =
	/^papers\/.+\/translations\/(?:translated|bilingual)\.pdf$/i;

export function isGeneratedTranslationPdf(vaultRelPath: string): boolean {
	return GENERATED_TRANSLATION_PDF.test(vaultRelPath);
}

function isWindowsRoot(root: string): boolean {
	return (
		/^[a-z]:(?:\/|$)/i.test(root) || /^\/\/[^/]+\/[^/]+(?:\/|$)/.test(root)
	);
}

// A conservative Windows alias hint, never an identity: Unicode case mapping
// and normalization can equate names the vault actually lists separately.
function windowsAlias(name: string): string {
	return name.replace(/[A-Z]/g, (letter) => letter.toLowerCase());
}

export function sidebarVaultRelative(
	vault: string,
	path: string,
): string | null {
	const root = normalizePath(vault);
	let relative = normalizePath(path);
	if (
		relative.startsWith("/") ||
		/^[a-z]:\//i.test(relative) ||
		relative.startsWith("remote:")
	) {
		const prefix = `${root}/`;
		if (
			!(isWindowsRoot(root)
				? windowsAlias(relative.slice(0, prefix.length)) ===
					windowsAlias(prefix)
				: relative.startsWith(prefix))
		)
			return null;
		relative = relative.slice(prefix.length);
	}
	if (/^[a-z][a-z0-9+.-]*:/i.test(relative) || relative.includes("\0"))
		return null;
	const parts: string[] = [];
	for (const part of relative.split("/")) {
		if (!part || part === ".") continue;
		if (part === "..") {
			if (!parts.length) return null;
			parts.pop();
		} else parts.push(part);
	}
	return parts.join("/") || null;
}

export function sidebarFileTarget(
	vault: string,
	path: string,
): SidebarFileTarget | null {
	const vaultRelPath = sidebarVaultRelative(vault, path);
	if (!vaultRelPath) return null;
	if (/\.pdf$/i.test(vaultRelPath)) return { kind: "pdf", vaultRelPath };
	if (isHtmlPath(vaultRelPath)) return { kind: "html", vaultRelPath };
	if (isMarkdownPath(vaultRelPath)) return { kind: "notes", vaultRelPath };
	if (isImagePath(vaultRelPath)) return { kind: "image", vaultRelPath };
	if (isTextOpenable(vaultRelPath)) return { kind: "text", vaultRelPath };
	return null;
}

export function sidebarLauncherFileTarget(
	vault: string,
	path: string,
): SidebarFileTarget | null {
	const target = sidebarFileTarget(vault, path);
	return target && !isGeneratedTranslationPdf(target.vaultRelPath)
		? target
		: null;
}

export function sidebarPaperForPdf(
	path: string,
	paperFolders: string[] | null,
): string | null {
	const paper = paperDirFromPath(path, paperFolders);
	const canonical = paper && canonicalPaperPdfPath(paper);
	return canonical && normalizePath(path) === normalizePath(canonical)
		? paper
		: null;
}

export type SidebarFileResult = SidebarFileTarget & {
	label: string;
	/** Ambiguous index spellings, even when other results fall below the rank limit. */
	blockedAliases?: ReadonlySet<number>;
};

export function sidebarPaperTitle(
	vaultRelPath: string,
	papers: ReadonlyMap<string, { title: string }>,
): string | undefined {
	for (
		let folder = dirnameOf(vaultRelPath);
		folder;
		folder = dirnameOf(folder)
	) {
		const title = papers.get(folder)?.title.trim();
		if (title) return title;
	}
	return undefined;
}

export function collectSidebarSearchFiles(
	tree: FileNode[],
	vault: string,
	papers: ReadonlyMap<string, { title: string }>,
): SidebarFileResult[] {
	const files: SidebarFileResult[] = [];
	const visit = (nodes: FileNode[]) => {
		for (const node of nodes) {
			if (node.kind === "directory") {
				if (node.children) visit(node.children);
			} else {
				const target = sidebarLauncherFileTarget(vault, node.path);
				if (!target) continue;
				const name = basenameOf(target.vaultRelPath);
				const paperTitle =
					target.kind === "pdf" || /^notes\.md$/i.test(name)
						? sidebarPaperTitle(target.vaultRelPath, papers)
						: undefined;
				files.push({ ...target, label: paperTitle || name });
			}
		}
	};
	visit(tree);
	return files;
}

export type SidebarTreeNode = {
	/** Index-only entry, with no exact record in the vault directory tree. */
	indexed?: boolean;
	/** Unique Windows alias hint among siblings (including filtered-out entries). */
	alias?: string;
} & (
	| {
			kind: "directory";
			path: string;
			absPath: string;
			name: string;
			/** Lazy folder whose children are not listed yet. */
			pending: boolean;
			children: SidebarTreeNode[];
	  }
	| { kind: "file"; path: string; file: SidebarFileResult }
);

type SidebarDirectory = Extract<SidebarTreeNode, { kind: "directory" }>;

/** Keep exact spellings in each bucket, scoped to the exact parent directory. */
class SidebarWindowsPaths {
	private names = new Map<string, Set<string>>();

	private key(parent: string, name: string) {
		return `${parent}/${windowsAlias(name)}`;
	}

	add(parent: string, name: string) {
		const key = this.key(parent, name);
		const names = this.names.get(key);
		if (names) names.add(name);
		else this.names.set(key, new Set([name]));
	}

	unique(parent: string, name: string) {
		const names = this.names.get(this.key(parent, name));
		return names?.size === 1 ? names.values().next().value : undefined;
	}

	ambiguous(parent: string, name: string) {
		return (this.names.get(this.key(parent, name))?.size ?? 0) > 1;
	}

	match(parent: string, name: string) {
		return this.names.get(this.key(parent, name))?.has(name)
			? name
			: this.unique(parent, name);
	}

	addPath(path: string) {
		for (; path; path = dirnameOf(path)) {
			this.add(dirnameOf(path), basenameOf(path));
		}
	}

	ambiguities(path: string) {
		const blocked = new Set<number>();
		let parent = "";
		for (const [index, segment] of path.split("/").entries()) {
			if (this.ambiguous(parent, segment)) blocked.add(index);
			parent = parent ? `${parent}/${segment}` : segment;
		}
		return blocked;
	}

	resolve(path: string, blocked?: ReadonlySet<number>) {
		let parent = "";
		for (const [index, segment] of path.split("/").entries()) {
			const name = blocked?.has(index) ? segment : this.match(parent, segment);
			if (!name) return undefined;
			parent = parent ? `${parent}/${name}` : name;
		}
		return parent;
	}
}

function sidebarWindowsPaths(
	vault: string,
	tree: readonly FileNode[],
	files: readonly SidebarFileResult[],
) {
	if (!isWindowsRoot(normalizePath(vault))) return undefined;
	const paths = new SidebarWindowsPaths();
	const visit = (nodes: readonly FileNode[]) => {
		for (const node of nodes) {
			const path = sidebarVaultRelative(vault, node.path);
			if (path) paths.add(dirnameOf(path), basenameOf(path));
			if (node.children) visit(node.children);
		}
	};
	visit(tree);
	// Some callers only hold the flattened file list.
	for (const file of files) paths.addPath(file.vaultRelPath);
	return paths;
}

function resolveSidebarFile(
	file: SidebarFileResult,
	byPath: ReadonlyMap<string, SidebarFileResult>,
	paths?: SidebarWindowsPaths,
) {
	const path = file.vaultRelPath;
	const exact = byPath.get(path);
	if (exact) return exact;
	const alias = paths?.resolve(path, file.blockedAliases);
	return (alias ? byPath.get(alias) : undefined) ?? file;
}

/** A known file takes precedence over bare-address heuristics in the launcher. */
export function isKnownSidebarFile(
	vault: string,
	input: string,
	files: readonly SidebarFileResult[],
	tree: readonly FileNode[],
): boolean {
	const target = sidebarLauncherFileTarget(vault, input);
	if (!target) return false;
	const path = target.vaultRelPath;
	if (files.some((file) => file.vaultRelPath === path)) return true;
	const alias = sidebarWindowsPaths(vault, tree, files)?.resolve(path);
	return (
		alias !== undefined && files.some((file) => file.vaultRelPath === alias)
	);
}

function sidebarIndexFiles(
	vault: string,
	wikiHits: readonly WikiSearchCandidate[],
) {
	return wikiHits.flatMap((hit) => {
		if (hit.kind !== "file") return [];
		const target = sidebarLauncherFileTarget(vault, hit.path);
		return target ? [{ ...target, label: hit.label }] : [];
	});
}

function withIndexAmbiguities(
	files: readonly SidebarFileResult[],
	index?: SidebarWindowsPaths,
	loaded?: ReadonlyMap<string, SidebarFileResult>,
): readonly SidebarFileResult[] {
	if (!index) return files;
	for (const file of files) {
		if (loaded?.get(file.vaultRelPath) !== file)
			index.addPath(file.vaultRelPath);
	}
	return files.map((file) => {
		if (loaded?.get(file.vaultRelPath) === file) return file;
		const blocked = index.ambiguities(file.vaultRelPath);
		for (const segment of file.blockedAliases ?? []) blocked.add(segment);
		return blocked.size ? { ...file, blockedAliases: blocked } : file;
	});
}

/**
 * The vault tree reduced to the files the launcher can open. Loaded folders
 * without such files are dropped; lazy folders stay so they can be expanded.
 * With a query, only matching files and their folders remain; `searchHits`
 * (the launcher's ranked results, which also cover the wiki index) are added
 * with their folders even when those folders are not loaded yet.
 */
export function buildSidebarFileTree(
	tree: FileNode[],
	vault: string,
	files: readonly SidebarFileResult[],
	query = "",
	searchHits: readonly SidebarFileResult[] = [],
	wikiHits: readonly WikiSearchCandidate[] = [],
): SidebarTreeNode[] {
	const search = query.trim();
	const paths = search ? sidebarWindowsPaths(vault, tree, files) : undefined;
	const index = paths && new SidebarWindowsPaths();
	if (index) {
		for (const file of sidebarIndexFiles(vault, wikiHits))
			index.addPath(file.vaultRelPath);
	}
	const byPath = new Map(files.map((file) => [file.vaultRelPath, file]));
	const directories = new Map<string, SidebarDirectory>();
	const listedFilePaths = new Set<string>();
	const visit = (nodes: FileNode[]): SidebarTreeNode[] => {
		const out: SidebarTreeNode[] = [];
		for (const node of nodes) {
			const path = sidebarVaultRelative(vault, node.path);
			if (!path) continue;
			if (node.kind === "file") {
				if (search) listedFilePaths.add(path);
				const file = byPath.get(path);
				if (
					file &&
					(!search ||
						fuzzyScore(search, file.label) > 0 ||
						fuzzyScore(search, path) > 0)
				)
					out.push({ kind: "file", path, file });
				continue;
			}
			const dir = {
				kind: "directory" as const,
				path,
				absPath: node.path,
				name: node.name,
				pending: Boolean(node.childrenPending),
				children: visit(node.children ?? []),
			};
			if (search) directories.set(path, dir);
			if (dir.children.length || (dir.pending && !search)) out.push(dir);
		}
		return out;
	};
	const nodes = visit(tree);
	if (!search) return nodes;
	const listed = new Set<string>();
	const collect = (items: SidebarTreeNode[]) => {
		for (const item of items) {
			if (item.kind === "file") listed.add(item.path);
			else collect(item.children);
		}
	};
	collect(nodes);
	const ambiguousRows = new Set<SidebarTreeNode>();
	hits: for (const hit of withIndexAmbiguities(searchHits, index, byPath)) {
		const file = resolveSidebarFile(hit, byPath, paths);
		if (listed.has(file.vaultRelPath)) continue;
		const segments = file.vaultRelPath.split("/");
		if (directories.has(file.vaultRelPath)) continue;
		const ancestors: SidebarDirectory[] = [];
		let parent = "";
		for (const [index, segment] of segments.slice(0, -1).entries()) {
			const exact = parent ? `${parent}/${segment}` : segment;
			const blocked = file.blockedAliases?.has(index);
			const name = (!blocked && paths?.match(parent, segment)) || segment;
			const alias = parent ? `${parent}/${name}` : name;
			const loaded = directories.get(alias);
			const path = loaded?.path ?? exact;
			// A stale hit cannot invent a folder where the listing has a file.
			if (listedFilePaths.has(path)) continue hits;
			const dir = loaded ?? {
				kind: "directory" as const,
				path,
				absPath: joinVaultPath(vault, path),
				name: segment,
				pending: false,
				children: [],
				indexed: true,
			};
			ancestors.push(dir);
			parent = path;
		}
		listed.add(file.vaultRelPath);
		let level = nodes;
		for (const [index, ancestor] of ancestors.entries()) {
			const existing = level.find(
				(item): item is SidebarDirectory =>
					item.kind === "directory" && item.path === ancestor.path,
			);
			const dir = existing ?? ancestor;
			if (!existing) level.push(dir);
			if (dir.indexed && file.blockedAliases?.has(index))
				ambiguousRows.add(dir);
			level = dir.children;
		}
		const leaf: SidebarTreeNode = {
			kind: "file",
			path: file.vaultRelPath,
			file,
			indexed: !byPath.has(file.vaultRelPath),
		};
		if (file.blockedAliases?.has(segments.length - 1)) ambiguousRows.add(leaf);
		level.push(leaf);
	}
	if (paths && index) {
		// Check both complete source inventories as well as displayed siblings.
		// A Wiki collision still matters when neither hit makes the rank cut.
		const annotate = (
			items: SidebarTreeNode[],
			parent: string,
			indexParent: string | undefined,
		) => {
			for (const item of items) paths.add(parent, basenameOf(item.path));
			for (const item of items) {
				const name = basenameOf(item.path);
				if (
					!ambiguousRows.has(item) &&
					paths.unique(parent, name) &&
					(indexParent === undefined || !index.ambiguous(indexParent, name))
				) {
					item.alias = windowsAlias(name);
				}
				if (item.kind === "directory") {
					const indexName =
						indexParent === undefined
							? undefined
							: index.match(indexParent, name);
					const indexPath =
						indexName &&
						(indexParent ? `${indexParent}/${indexName}` : indexName);
					annotate(item.children, item.path, indexPath);
				}
			}
		};
		annotate(nodes, "", "");
	}
	return nodes;
}

export function rankSidebarSearchFiles(
	vault: string,
	query: string,
	files: readonly SidebarFileResult[],
	wikiHits: readonly WikiSearchCandidate[],
	tree: readonly FileNode[] = [],
): SidebarFileResult[] {
	if (!query.trim()) return [];
	const paths = sidebarWindowsPaths(vault, tree, files);
	const byPath = new Map(files.map((file) => [file.vaultRelPath, file]));
	const results = new Map<string, { file: SidebarFileResult; score: number }>();
	const add = (file: SidebarFileResult, score: number) => {
		const key = file.vaultRelPath;
		if (score > (results.get(key)?.score ?? 0)) {
			results.set(key, { file, score });
		}
	};
	for (const file of files) {
		add(
			file,
			Math.max(
				fuzzyScore(query, file.label),
				fuzzyScore(query, file.vaultRelPath),
			),
		);
	}
	const indexed = sidebarIndexFiles(vault, wikiHits);
	for (const file of withIndexAmbiguities(
		indexed,
		paths && new SidebarWindowsPaths(),
	)) {
		add(
			resolveSidebarFile(file, byPath, paths),
			Math.max(1, fuzzyScore(query, file.label)),
		);
	}
	const exact = sidebarLauncherFileTarget(vault, query);
	if (exact) {
		const file =
			results.get(exact.vaultRelPath)?.file ??
			resolveSidebarFile(
				{ ...exact, label: basenameOf(exact.vaultRelPath) },
				byPath,
				paths,
			);
		const existing = results.get(file.vaultRelPath)?.file;
		if (existing || !results.size || /[/\\]/.test(query)) {
			add(existing ?? file, Number.POSITIVE_INFINITY);
		}
	}
	return [...results.values()]
		.sort((left, right) => right.score - left.score)
		.slice(0, 6)
		.map(({ file }) => file);
}

export function currentSidebarPaperNotes(
	workspaceViewId?: string,
): string | undefined {
	const vault = getVaultPath();
	if (!vault) return;
	const visibleIds = dockHandle()?.visiblePanelIds();
	const focused =
		workspaceViewId && (!visibleIds || visibleIds.includes(workspaceViewId))
			? getTabs().find((tab) => tab.id === workspaceViewId)
			: undefined;
	const tab = focused ?? getActiveTab();
	const isPdf = tab?.mode === "pdf" || tab?.mode === "translation";
	if (tab && !isPdf && !tabIsPaperNoteDocument(tab)) return;
	const knownNotes =
		tab?.notesPath ??
		(tab?.paperMeta?.path ? notesPathForPaper(tab.paperMeta.path) : null);
	if (knownNotes) return sidebarVaultRelative(vault, knownNotes) ?? undefined;
	const path = tab?.path;
	if (!path) return;
	const paper = paperDirFromPath(path, vaultStore.getState().paperFolders);
	return paper
		? (sidebarVaultRelative(vault, notesPathForPaper(paper)) ?? undefined)
		: undefined;
}

export async function sidebarPaperPdf(
	vault: string,
	paperPath: string,
): Promise<SidebarFileTarget | null> {
	const relative = sidebarVaultRelative(vault, paperPath);
	if (!relative) return null;
	await ensureLocalFsScope(vault);
	const pdf = await findLocalPdfPath(joinVaultPath(vault, relative));
	return pdf ? sidebarFileTarget(vault, pdf) : null;
}

export async function sidebarPdfPageCount(
	content: ArrayBuffer,
): Promise<number> {
	const { withBackgroundPdfDocument } = await import(
		"@/lib/pdf/background-engine"
	);
	return withBackgroundPdfDocument(
		{ id: crypto.randomUUID(), content: content.slice(0) },
		undefined,
		async (_engine, document) => document.pageCount,
	);
}

export async function restoreSidebarFile(
	vault: string,
	target: SidebarFileTarget,
): Promise<SidebarFileTarget | null> {
	const normalized = sidebarFileTarget(vault, target.vaultRelPath);
	if (normalized?.kind !== target.kind) return null;
	const restored = { ...target, vaultRelPath: normalized.vaultRelPath };
	const path = joinVaultPath(vault, normalized.vaultRelPath);
	if (isRemoteVaultHandle(vault)) return restored;
	try {
		await ensureLocalFsScope(vault);
		const exists = (await stat(normalizeLocalPath(path))).isFile;
		return exists ? restored : null;
	} catch (error) {
		return isPathMissingError(error) ? null : restored;
	}
}

export async function readSidebarFile(
	vault: string,
	target: SidebarFileTarget,
	{ allowMissingNotes = false }: { allowMissingNotes?: boolean } = {},
): Promise<SidebarFileData> {
	const normalized = sidebarFileTarget(vault, target.vaultRelPath);
	if (normalized?.kind !== target.kind)
		throw new Error(i18n.t("app:sidebarTabs.unsupportedFile"));
	const path = joinVaultPath(vault, normalized.vaultRelPath);
	await ensureLocalFsScope(vault);
	if (target.kind !== "html" && !isRemoteVaultHandle(vault)) {
		let entry = vault;
		for (const segment of normalized.vaultRelPath.split("/")) {
			entry = joinVaultPath(entry, segment);
			const info = await lstat(normalizeLocalPath(entry)).catch(
				(error: unknown) => {
					if (
						allowMissingNotes &&
						target.kind === "notes" &&
						entry === path &&
						isPathMissingError(error)
					)
						return null;
					throw error;
				},
			);
			if (!info) return { markdown: "" };
			if (info.isSymlink) {
				throw new Error(i18n.t("app:sidebarTabs.unsupportedFile"));
			}
		}
	}
	switch (target.kind) {
		case "html":
			return {
				htmlGrant: await callApiResult(() =>
					commands.htmlPreviewGrant({ path }),
				),
			};
		case "notes":
			try {
				return { markdown: await readVaultFile(path) };
			} catch (error) {
				if (allowMissingNotes && isPathMissingError(error))
					return { markdown: "" };
				throw error;
			}
		case "image": {
			return { imageBytes: await readVaultBytes(path) };
		}
		case "text":
			return { text: await readVaultFile(path) };
		case "pdf": {
			const bytes = await readVaultBytes(path);
			const buffer = bytes.buffer;
			return {
				pdfBytes:
					buffer instanceof ArrayBuffer &&
					bytes.byteLength === buffer.byteLength
						? buffer
						: new Uint8Array(bytes).buffer,
			};
		}
	}
}
