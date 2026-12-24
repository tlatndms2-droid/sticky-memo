import { Notice, type App, type TFile } from "obsidian";
import type { Memos } from "../../core/memos";

interface Pending {
	id: string;
	/** 노트 이름이 바뀌면 옵시디언이 이 파일의 경로도 바꾼다. */
	file: TFile | null;
	path: string;
	/** 안내가 떠 있는 동안 새로 생긴 노트. 옵시디언 밖에서 이름을 바꾸면 노트가 새로 생긴 것으로 온다. */
	created: string[];
	/** 삭제하기 전 목록에서 이 메모보다 앞에 있던 메모들 */
	before: string[];
	notice: Notice;
}

/** 메모를 휴지통으로 옮기고 잠깐 "되돌리기"를 보인다. 되돌릴 수 있는 것은 방금 삭제한 하나다. */
export class TrashWithUndo {
	private pending: Pending | null = null;

	constructor(private readonly app: App, private readonly memos: Memos) {}

	trash(path: string, id: string): void {
		const ids = this.memos.get(path)?.memos.map((memo) => memo.id) ?? [];
		this.memos.trash(path, [id]);
		this.pending?.notice.hide();
		const pending: Pending = { id, file: this.app.vault.getFileByPath(path), path, created: [], before: ids.slice(0, ids.indexOf(id)), notice: new Notice(this.message(() => void this.undo(pending))) };
		this.pending = pending;
	}

	noteCreated(path: string): void {
		this.pending?.created.push(path);
	}

	dismiss(): void {
		this.pending?.notice.hide();
	}

	private message(onUndo: () => void): DocumentFragment {
		return createFragment((el) => {
			el.appendText("휴지통으로 옮겼습니다.");
			el.createEl("button", { cls: "sticky-memo-undo", text: "되돌리기" }).addEventListener("click", onUndo, { once: true });
		});
	}

	private isTrashed(path: string, id: string): boolean {
		return this.memos.get(path)?.trash.some(({ memo }) => memo.id === id) ?? false;
	}

	/** 메모가 지금 붙어 있는 노트. 삭제한 뒤 이름이 바뀌었을 수 있다. */
	private async locate({ id, file, path, created }: Pending): Promise<string | null> {
		for (const candidate of [file?.path ?? path, ...created]) {
			await this.memos.load(candidate);
			if (this.isTrashed(candidate, id) || this.memos.find(candidate, id)) return candidate;
		}
		return null;
	}

	private async undo(pending: Pending): Promise<void> {
		const { id, before } = pending;
		let path: string | null;
		try {
			path = await this.locate(pending);
		} catch (error) {
			this.memos.report("메모를 되돌리지 못했습니다. 메모는 휴지통에 있습니다.", error);
			return;
		}
		// 그사이 휴지통에서 직접 복구했으면 더 할 일이 없다.
		if (path !== null && this.memos.find(path, id)) return;
		if (path === null) {
			new Notice("되돌릴 메모를 찾지 못했습니다. 휴지통에서 확인해 주세요.");
			return;
		}
		this.memos.restore(path, [id]);
		const ids = this.memos.get(path)!.memos.map((memo) => memo.id);
		// 안내가 떠 있는 동안 목록이 바뀌었어도 앞에 있던 메모 바로 뒤로 돌아간다.
		const previous = before.filter((other) => ids.includes(other)).at(-1);
		this.memos.reorder(path, id, previous === undefined ? 0 : ids.indexOf(previous) + 1);
	}
}
