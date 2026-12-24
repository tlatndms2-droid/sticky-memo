import { Events, Notice, TFile, type App, type EventRef } from "obsidian";
import { mergeNotes, same } from "./merge";
import { MemoStorage, UnreadableMemoFile } from "./storage";
import { emptyNote, isEmptyNote, type Memo, type MemoColor, type NoteData, type Point } from "./types";

const SAVE_DELAY = 400;
const RETRY_DELAY = 5000;

interface OpenNote {
	path: string;
	/** 내용이 실제로 저장된 파일의 노트 경로. 이름을 바꾸면 파일을 옮길 때까지 path와 다르다. */
	savedAt: string;
	data: NoteData;
	/** 마지막으로 파일과 같았던 내용. 다른 곳에서 바뀐 것을 가려낼 때 쓴다. */
	base: NoteData | null;
	dirty: boolean;
	timer: number | null;
	/** 합친 뒤 지울 동기화 사본 */
	copies: string[];
}

/** 노트 이름을 바꾸는 중에는 경로만 다를 수 있어 경로는 빼고 비교한다. */
const sameContent = (a: NoteData, b: NoteData | null) => b !== null && same({ ...a, path: "" }, { ...b, path: "" });

export type NewMemo = Partial<Omit<Memo, "id">> & Point;

/**
 * 메모를 읽고 바꾸는 유일한 통로. 화면은 데이터를 직접 고치지 않고 여기 있는 동작만 부른다.
 * 바뀔 때마다 "change"를 알리므로 같은 노트를 연 창과 목록이 모두 같은 내용을 본다.
 */
export class Memos {
	private readonly events = new Events();
	private readonly storage: MemoStorage;
	private readonly open = new Map<string, OpenNote>();
	private readonly hidden = new Set<string>();
	/** 파일 작업을 한 줄로 세워 이름 바꾸기와 저장이 엇갈리지 않게 한다. */
	private queue: Promise<unknown> = Promise.resolve();
	private saveFailed = false;
	/** 색을 정하지 않고 만든 메모의 색 */
	newColor: MemoColor = "white";

	constructor(private readonly app: App) {
		this.storage = new MemoStorage(app);
	}

	onChange(callback: (path: string) => void): EventRef {
		return this.events.on("change", (path) => callback(path as string));
	}

	/** 새 메모를 만들었을 때만 부른다. */
	onAdd(callback: (path: string) => void): EventRef {
		return this.events.on("add", (path) => callback(path as string));
	}

	offref(ref: EventRef): void {
		this.events.offref(ref);
	}

	// ── 읽기 ──

	/** 노트의 메모를 불러온다. 이미 불러왔으면 그대로 둔다. */
	load(path: string): Promise<void> {
		return this.enqueue(async () => {
			if (this.open.has(path)) return;
			const saved = await this.storage.read(path);
			const copies = await this.storage.readCopies(path);
			const data = copies.reduce((merged, copy) => mergeNotes(null, merged, { ...copy.data, path }), saved ?? emptyNote(path));
			const note: OpenNote = { path, savedAt: path, data: structuredClone(data), base: saved, dirty: false, timer: null, copies: copies.map((copy) => copy.file) };
			this.open.set(path, note);
			if (copies.length) this.touch(note);
			else this.events.trigger("change", path);
		});
	}

	/** load가 끝난 노트의 내용. 화면에서 읽기만 한다. */
	get(path: string): Readonly<NoteData> | null {
		return this.open.get(path)?.data ?? null;
	}

	find(path: string, id: string): Readonly<Memo> | null {
		return this.get(path)?.memos.find((memo) => memo.id === id) ?? null;
	}

	/** 지금 볼트에 없는 md에 붙어 있던 메모들. 삭제된 노트의 메모를 보여 줄 때 쓴다. */
	async orphans(): Promise<{ notes: NoteData[]; unreadable: number }> {
		await this.flush();
		const { notes, unreadable } = await this.storage.readAll();
		return { notes: notes.filter((note) => !isEmptyNote(note) && !(this.app.vault.getAbstractFileByPath(note.path) instanceof TFile)), unreadable };
	}

	// ── 바꾸기 ──

	/** 목록 맨 아래에 새 메모를 넣는다. 만든 메모가 바로 보이도록 전체 숨김을 푼다. */
	add(path: string, init: NewMemo): Memo {
		const memo: Memo = { id: crypto.randomUUID(), text: "", color: this.newColor, w: 290, h: 150, closed: false, folded: false, pinned: false, ...init };
		this.hidden.delete(path);
		this.change(path, (data) => data.memos.push(memo));
		this.events.trigger("add", path);
		return structuredClone(memo);
	}

	/** 글, 색, 위치, 크기, 접힘을 바꾼다. 핀과 닫힘은 아래의 전용 동작을 쓴다. */
	update(path: string, id: string, patch: Partial<Pick<Memo, "text" | "color" | "x" | "y" | "w" | "h" | "folded">>): void {
		this.changeMemos(path, [id], (memo) => Object.assign(memo, patch));
	}

	recolor(path: string, ids: string[], color: MemoColor): void {
		this.changeMemos(path, ids, (memo) => (memo.color = color));
	}

	openMemos(path: string, ids: string[]): void {
		this.hidden.delete(path);
		this.changeMemos(path, ids, (memo) => (memo.closed = false));
	}

	closeMemos(path: string, ids: string[]): void {
		this.changeMemos(path, ids, (memo) => (memo.closed = true));
	}

	/** 화면의 at 자리에 고정한다. 핀을 뺐을 때 돌아갈 자리를 함께 기억한다. */
	pin(path: string, places: { id: string; at: Point }[]): void {
		const at = new Map(places.map((place) => [place.id, place.at]));
		this.changeMemos(path, [...at.keys()], (memo) => {
			if (!memo.pinned) memo.home = { x: memo.x, y: memo.y };
			memo.pinned = true;
			Object.assign(memo, at.get(memo.id));
		});
	}

	unpin(path: string, ids: string[]): void {
		this.changeMemos(path, ids, (memo) => {
			if (!memo.pinned) return;
			Object.assign(memo, memo.home);
			memo.pinned = false;
			delete memo.home;
		});
	}

	/** 메모 하나를 목록의 index 자리로 옮긴다. */
	reorder(path: string, id: string, index: number): void {
		this.change(path, ({ memos }) => {
			const from = memos.findIndex((memo) => memo.id === id);
			if (from >= 0) memos.splice(index, 0, ...memos.splice(from, 1));
		});
	}

	/** 휴지통으로 옮긴다. 돌려받은 함수를 부르면 원래 순서로 되돌린다. */
	trash(path: string, ids: string[]): () => void {
		const order = this.need(path).data.memos.map((memo) => memo.id);
		const deletedAt = new Date().toISOString();
		this.change(path, (data) => {
			const moved = data.memos.filter((memo) => ids.includes(memo.id));
			data.memos = data.memos.filter((memo) => !ids.includes(memo.id));
			data.trash.unshift(...moved.map((memo) => ({ memo, deletedAt })));
		});
		return () => {
			void this.load(path).then(() => {
				this.restore(path, ids);
				const rank = (memo: Memo) => (order.includes(memo.id) ? order.indexOf(memo.id) : order.length);
				this.change(path, (data) => data.memos.sort((a, b) => rank(a) - rank(b)));
			});
		};
	}

	/** 휴지통에서 꺼내 목록 맨 아래에 넣는다. 위치와 색, 크기는 그대로다. */
	restore(path: string, ids: string[]): void {
		this.hidden.delete(path);
		this.change(path, (data) => {
			data.memos.push(...data.trash.filter(({ memo }) => ids.includes(memo.id)).map(({ memo }) => memo));
			data.trash = data.trash.filter(({ memo }) => !ids.includes(memo.id));
		});
	}

	/** 휴지통에서 완전히 지운다. 되돌릴 수 없으므로 부르기 전에 확인을 받는다. */
	purge(path: string, ids: string[]): void {
		this.change(path, (data) => (data.trash = data.trash.filter(({ memo }) => !ids.includes(memo.id))));
	}

	isHidden(path: string): boolean {
		return this.hidden.has(path);
	}

	/** 이 노트의 메모를 모두 숨기거나 보인다. 메모마다의 열림과 닫힘은 바뀌지 않는다. */
	setHidden(path: string, hidden: boolean): void {
		if (hidden) this.hidden.add(path);
		else this.hidden.delete(path);
		this.events.trigger("change", path);
	}

	// ── md의 이름 바꾸기, 삭제 ──

	renameNote(from: string, to: string): void {
		const note = this.open.get(from);
		// 편집 중인 메모가 끊기지 않게 화면이 보는 이름부터 바로 바꾼다.
		if (note) {
			this.open.delete(from);
			note.path = to;
			note.data.path = to;
			this.open.set(to, note);
		}
		if (this.hidden.delete(from)) this.hidden.add(to);
		void this.enqueue(() => this.moveFile(from, to, note)).catch((error) => this.report("메모를 새 노트 이름으로 옮기지 못했습니다. 예전 파일은 그대로 있습니다.", error));
	}

	private async moveFile(from: string, to: string, note: OpenNote | undefined): Promise<void> {
		const saved = await this.storage.read(from);
		if (note) {
			if (saved) note.data = mergeNotes(note.base, note.data, { ...saved, path: to });
			note.base = null;
			note.savedAt = to;
			await this.write(note);
		} else if (saved) {
			await this.storage.write(to, (onDisk) => (onDisk ? mergeNotes(null, { ...saved, path: to }, onDisk) : { ...saved, path: to }));
		}
		await this.storage.remove(from);
		if (note) this.events.trigger("change", to);
	}

	/** md가 사라져도 메모는 지우지 않고 날짜만 적는다. 동기화가 늦어 잠시 안 보이는 것일 수 있다. */
	markNote(path: string, deleted: boolean): Promise<void> {
		return this.enqueue(async () => {
			const note = this.open.get(path);
			const saved = await this.storage.read(path);
			if (!saved || !!saved.noteDeletedAt === deleted) return;
			const noteDeletedAt = new Date().toISOString();
			const mark = (data: NoteData) => {
				if (deleted) data.noteDeletedAt = noteDeletedAt;
				else delete data.noteDeletedAt;
				return data;
			};
			await this.storage.write(path, (onDisk) => mark(onDisk ?? saved));
			if (note) {
				mark(note.data);
				if (note.base) mark(note.base);
			}
		});
	}

	// ── 저장 ──

	/** 다른 기기에서 동기화된 내용을 화면에 반영한다. */
	async refresh(): Promise<void> {
		await Promise.all(
			[...this.open.values()].map((note) =>
				this.enqueue(async () => {
					if (this.open.get(note.path) !== note) return;
					const saved = await this.storage.read(note.savedAt);
					if (!saved || sameContent(saved, note.base)) return;
					note.data = mergeNotes(note.base, note.data, saved);
					note.base = saved;
					if (sameContent(note.data, saved)) this.events.trigger("change", note.path);
					else this.touch(note);
				}).catch((error) => this.report("메모 파일을 다시 읽지 못했습니다. 화면의 메모는 그대로 둡니다.", error)),
			),
		);
	}

	/** 화면에 없는 노트를 내려놓아 노트가 많아도 열린 것만 기억한다. */
	keepOnly(paths: Set<string>): void {
		[...this.open.values()].filter((note) => !note.dirty && !paths.has(note.path)).forEach((note) => this.open.delete(note.path));
	}

	/** 아직 저장하지 않은 것을 모두 저장하고 끝날 때까지 기다린다. */
	async flush(): Promise<void> {
		[...this.open.values()].filter((note) => note.dirty).forEach((note) => this.save(note));
		await this.queue;
	}

	private need(path: string): OpenNote {
		const note = this.open.get(path);
		if (!note) throw new Error(`메모를 아직 불러오지 않은 노트입니다: ${path}`);
		return note;
	}

	private change(path: string, edit: (data: NoteData) => void): void {
		const note = this.need(path);
		const next = structuredClone(note.data);
		edit(next);
		note.data = next;
		this.touch(note);
	}

	private changeMemos(path: string, ids: string[], edit: (memo: Memo) => void): void {
		this.change(path, (data) => data.memos.filter((memo) => ids.includes(memo.id)).forEach(edit));
	}

	private touch(note: OpenNote): void {
		note.dirty = true;
		this.schedule(note, SAVE_DELAY);
		this.events.trigger("change", note.path);
	}

	private schedule(note: OpenNote, delay: number): void {
		if (note.timer !== null) window.clearTimeout(note.timer);
		note.timer = window.setTimeout(() => this.save(note), delay);
	}

	private save(note: OpenNote): void {
		if (note.timer !== null) window.clearTimeout(note.timer);
		note.timer = null;
		void this.enqueue(() => this.write(note)).then(
			() => (this.saveFailed = false),
			(error) => {
				// 화면의 내용은 그대로 두고 다시 시도한다. 알림은 실패가 이어지는 동안 한 번만 띄운다.
				if (!this.saveFailed) this.report("메모를 저장하지 못했습니다. 화면의 내용은 그대로 두고 다시 시도합니다.", error);
				this.saveFailed = true;
				this.schedule(note, RETRY_DELAY);
			},
		);
	}

	private async write(note: OpenNote): Promise<void> {
		if (isEmptyNote(note.data) && !note.base && !(await this.storage.read(note.savedAt))) {
			note.dirty = false;
			return;
		}
		let written: NoteData = note.data;
		let merged = false;
		await this.storage.write(note.savedAt, (onDisk) => {
			if (onDisk && !sameContent(onDisk, note.base)) {
				note.data = mergeNotes(note.base, note.data, onDisk);
				merged = true;
			}
			return (written = note.data);
		});
		note.base = structuredClone(written);
		note.dirty = !same(note.data, written);
		for (const file of note.copies.splice(0)) await this.storage.removeFile(file);
		if (merged) this.events.trigger("change", note.path);
	}

	private enqueue<T>(work: () => Promise<T>): Promise<T> {
		const result = this.queue.then(work);
		this.queue = result.catch(() => undefined);
		return result;
	}

	report(message: string, error: unknown): void {
		console.error("[sticky-memo]", message, error);
		new Notice(error instanceof UnreadableMemoFile ? `${message}\n읽지 못한 파일: ${error.message}` : message, 10000);
	}
}
