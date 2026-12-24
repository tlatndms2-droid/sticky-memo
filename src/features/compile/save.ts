import { normalizePath, type App, type TFile } from "obsidian";
import { fileText, nameCandidates, type Draft } from "./document";

export interface SaveResult {
	/** 만든 파일의 이름 */
	made: string[];
	failed: { draft: Draft; error: unknown }[];
}

/** 원본 노트로 가는 줄. 같은 이름의 노트가 여럿이면 옵시디언이 폴더까지 적어 준다. */
export function sourceLine(app: App, note: TFile, path: string): string {
	return `원본: ${app.fileManager.generateMarkdownLink(note, path)}`;
}

/** 만들면 붙을 이름을 미리 정한다. 미리보기에 실제 이름을 보이기 위해서다. */
export function planPaths(note: TFile, drafts: Draft[]): string[] {
	const key = (name: string) => name.normalize("NFC").toLowerCase();
	const taken = new Set(note.parent?.children.map((child) => key(child.name)));
	return drafts.map((draft) => {
		for (const name of nameCandidates(draft.name)) {
			if (taken.has(key(`${name}.md`))) continue;
			taken.add(key(`${name}.md`));
			return pathIn(note, name);
		}
		throw new Error("쓸 수 있는 이름을 찾지 못했습니다.");
	});
}

/** 하나가 실패해도 나머지는 만들고, 무엇이 됐고 안 됐는지 돌려준다. */
export async function saveDrafts(app: App, note: TFile, drafts: Draft[]): Promise<SaveResult> {
	const result: SaveResult = { made: [], failed: [] };
	for (const draft of drafts) {
		try {
			const path = await freePath(app, note, draft.name);
			const file = await app.vault.create(path, fileText(sourceLine(app, note, path), draft.sections));
			result.made.push(file.name);
		} catch (error) {
			result.failed.push({ draft, error });
		}
	}
	return result;
}

/** 옵시디언이 아직 모르는 파일도 덮어쓰지 않게 저장할 때 디스크에서 다시 확인한다. */
async function freePath(app: App, note: TFile, base: string): Promise<string> {
	for (const name of nameCandidates(base)) {
		const path = pathIn(note, name);
		if (!(await app.vault.adapter.exists(path))) return path;
	}
	throw new Error("쓸 수 있는 이름을 찾지 못했습니다.");
}

const pathIn = (note: TFile, name: string) => normalizePath(`${note.parent?.path ?? ""}/${name}.md`);
