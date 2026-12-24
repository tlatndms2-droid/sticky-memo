import type { Memos } from "../../core/memos";
import type { NoteData } from "../../core/types";

/**
 * 삭제된 노트의 메모. 모든 메모 파일을 읽어야 알 수 있으므로 한 번 읽은 것을 창들이 함께 쓴다.
 */
export class Orphans {
	notes: readonly NoteData[] = [];
	/** 읽지 못한 메모 파일의 수 */
	unreadable = 0;
	private stale = true;
	private latest = 0;

	constructor(private readonly memos: Memos, private readonly onLoad: () => void) {}

	get count(): number {
		return this.notes.reduce((sum, note) => sum + note.memos.length + note.trash.length, 0);
	}

	/** 노트가 사라지거나 생겼다. 다음에 볼 때 다시 읽는다. */
	invalidate(): void {
		this.stale = true;
	}

	loadIfStale(): void {
		if (this.stale) void this.load();
	}

	async load(): Promise<void> {
		this.stale = false;
		const turn = ++this.latest;
		try {
			const { notes, unreadable } = await this.memos.orphans();
			// 읽는 사이에 다시 읽기 시작했으면 늦게 온 예전 내용은 버린다.
			if (turn !== this.latest) return;
			this.notes = notes.sort((a, b) => (b.noteDeletedAt ?? "").localeCompare(a.noteDeletedAt ?? "") || a.path.localeCompare(b.path));
			this.unreadable = unreadable;
			this.onLoad();
		} catch (error) {
			this.memos.report("삭제된 노트의 메모를 불러오지 못했습니다.", error);
		}
	}
}
