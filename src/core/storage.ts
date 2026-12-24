import { normalizePath, type App } from "obsidian";
import { emptyNote, type NoteData } from "./types";

/** 메모 파일을 못 읽었을 때. 읽지 못한 파일을 빈 내용으로 덮어쓰지 않으려고 따로 구분한다. */
export class UnreadableMemoFile extends Error {}

const stringify = (data: NoteData) => JSON.stringify(data, null, "\t") + "\n";

function parse(text: string, file: string): NoteData {
	let data: Partial<NoteData>;
	try {
		data = JSON.parse(text);
	} catch {
		throw new UnreadableMemoFile(file);
	}
	if (data?.version !== 1 || typeof data.path !== "string" || !Array.isArray(data.memos) || !Array.isArray(data.trash)) throw new UnreadableMemoFile(file);
	return data as NoteData;
}

/**
 * 메모를 노트마다 파일 하나로 저장한다.
 * 플러그인 폴더는 플러그인을 삭제할 때 함께 지워지므로 볼트 설정 폴더 안의 별도 폴더를 쓴다.
 */
export class MemoStorage {
	private readonly folder: string;

	constructor(private readonly app: App) {
		this.folder = normalizePath(`${app.vault.configDir}/sticky-memo`);
	}

	/** 경로에 쓸 수 없는 글자나 긴 이름을 피하려고 md 경로의 해시를 파일 이름으로 쓴다. */
	private async nameOf(path: string): Promise<string> {
		const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(path));
		return [...new Uint8Array(digest)].slice(0, 12).map((byte) => byte.toString(16).padStart(2, "0")).join("");
	}

	private async fileOf(path: string): Promise<string> {
		return `${this.folder}/${await this.nameOf(path)}.json`;
	}

	private async files(): Promise<string[]> {
		if (!(await this.app.vault.adapter.exists(this.folder))) return [];
		return (await this.app.vault.adapter.list(this.folder)).files.filter((file) => file.endsWith(".json"));
	}

	async read(path: string): Promise<NoteData | null> {
		const file = await this.fileOf(path);
		return (await this.app.vault.adapter.exists(file)) ? { ...parse(await this.app.vault.adapter.read(file), file), path } : null;
	}

	/** 동기화 프로그램이 겹친 내용을 "이름 (1).json"처럼 따로 남긴 파일 */
	async readCopies(path: string): Promise<{ file: string; data: NoteData }[]> {
		const name = await this.nameOf(path);
		const copies = (await this.files()).filter((file) => file.startsWith(`${this.folder}/${name}`) && file !== `${this.folder}/${name}.json`);
		return Promise.all(copies.map(async (file) => ({ file, data: parse(await this.app.vault.adapter.read(file), file) })));
	}

	/** 쓰기 직전의 파일 내용을 resolve에 넘겨, 그사이 다른 곳에서 바뀐 것까지 합쳐 쓴다. */
	async write(path: string, resolve: (onDisk: NoteData | null) => NoteData): Promise<void> {
		const adapter = this.app.vault.adapter;
		const file = await this.fileOf(path);
		if (await adapter.exists(file)) {
			await adapter.process(file, (text) => stringify(resolve(parse(text, file))));
			return;
		}
		if (!(await adapter.exists(this.folder))) await adapter.mkdir(this.folder);
		await adapter.write(file, stringify(resolve(null)));
	}

	async remove(path: string): Promise<void> {
		await this.removeFile(await this.fileOf(path));
	}

	async removeFile(file: string): Promise<void> {
		if (await this.app.vault.adapter.exists(file)) await this.app.vault.adapter.remove(file);
	}

	/** 저장된 모든 노트. 읽지 못한 파일은 건너뛰고 몇 개인지 알려 준다. */
	async readAll(): Promise<{ notes: NoteData[]; unreadable: number }> {
		const results = await Promise.allSettled((await this.files()).map(async (file) => parse(await this.app.vault.adapter.read(file), file)));
		const byPath = new Map<string, NoteData>();
		results.forEach((result) => {
			if (result.status === "fulfilled" && !byPath.has(result.value.path)) byPath.set(result.value.path, { ...emptyNote(result.value.path), ...result.value });
		});
		return { notes: [...byPath.values()], unreadable: results.filter((result) => result.status === "rejected").length };
	}
}
