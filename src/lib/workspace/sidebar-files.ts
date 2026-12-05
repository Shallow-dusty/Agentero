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
		const windows = /^[a-z]:\//i.test(root) || root.startsWith("//");
		if (
			!(windows
				? relative.toLowerCase().startsWith(prefix.toLowerCase())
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

export type SidebarFileResult = SidebarFileTarget & { label: string };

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

export type SidebarTreeNode =
	| {
			kind: "directory";
			path: string;
			absPath: string;
			name: string;
			/** Lazy folder whose children are not listed yet. */
			pending: boolean;
			children: SidebarTreeNode[];
	  }
	| { kind: "file"; path: string; file: SidebarFileResult };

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
): SidebarTreeNode[] {
	const search = query.trim();
	const byPath = new Map(files.map((file) => [file.vaultRelPath, file]));
	const visit = (nodes: FileNode[]): SidebarTreeNode[] => {
		const out: SidebarTreeNode[] = [];
		for (const node of nodes) {
			const path = sidebarVaultRelative(vault, node.path);
			if (!path) continue;
			if (node.kind === "file") {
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
			const pending = Boolean(node.childrenPending);
			const children = visit(node.children ?? []);
			if (children.length || (pending && !search))
				out.push({
					kind: "directory",
					path,
					absPath: node.path,
					name: node.name,
					pending,
					children,
				});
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
	for (const file of searchHits) {
		if (listed.has(file.vaultRelPath)) continue;
		listed.add(file.vaultRelPath);
		const segments = file.vaultRelPath.split("/");
		let level = nodes;
		for (let i = 0; i < segments.length - 1; i++) {
			const path = segments.slice(0, i + 1).join("/");
			let dir = level.find(
				(item): item is Extract<SidebarTreeNode, { kind: "directory" }> =>
					item.kind === "directory" && item.path === path,
			);
			if (!dir) {
				dir = {
					kind: "directory",
					path,
					absPath: joinVaultPath(vault, path),
					name: segments[i],
					pending: false,
					children: [],
				};
				level.push(dir);
			}
			level = dir.children;
		}
		level.push({ kind: "file", path: file.vaultRelPath, file });
	}
	return nodes;
}

export function rankSidebarSearchFiles(
	vault: string,
	query: string,
	files: readonly SidebarFileResult[],
	wikiHits: readonly WikiSearchCandidate[],
): SidebarFileResult[] {
	if (!query.trim()) return [];
	const results = new Map<string, { file: SidebarFileResult; score: number }>();
	const add = (file: SidebarFileResult, score: number) => {
		if (score > (results.get(file.vaultRelPath)?.score ?? 0)) {
			results.set(file.vaultRelPath, { file, score });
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
	for (const hit of wikiHits) {
		if (hit.kind !== "file") continue;
		const target = sidebarLauncherFileTarget(vault, hit.path);
		if (target) {
			const labelScore = fuzzyScore(query, hit.label);
			add({ ...target, label: hit.label }, Math.max(1, labelScore));
		}
	}
	const exact = sidebarLauncherFileTarget(vault, query);
	if (
		exact &&
		(results.has(exact.vaultRelPath) || !results.size || /[/\\]/.test(query))
	) {
		add(
			results.get(exact.vaultRelPath)?.file ?? {
				...exact,
				label: basenameOf(exact.vaultRelPath),
			},
			Number.POSITIVE_INFINITY,
		);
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
