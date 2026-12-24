import { Notice, type App, type TFile } from "obsidian";
import type { Memos } from "../../core/memos";

interface Pending {
	/** 삭제하기 전 목록 순서대로 */
	ids: string[];
	/** 노트 이름이 바뀌면 옵시디언이 이 파일의 경로도 바꾼다. */
	file: TFile | null;
	path: string;
	/** 안내가 떠 있는 동안 새로 생긴 노트. 옵시디언 밖에서 이름을 바꾸면 노트가 새로 생긴 것으로 온다. */
	created: string[];
	/** 삭제하기 전의 목록 순서 */
	order: string[];
	notice: Notice;
}

/** 메모를 휴지통으로 옮기고 잠깐 "되돌리기"를 보인다. 되돌릴 수 있는 것은 방금 삭제한 것뿐이다. */
export class TrashWithUndo {
	private pending: Pending | null = null;

	constructor(private readonly app: App, private readonly memos: Memos) {}

	trash(path: string, targets: string[]): void {
		const order = this.memos.get(path)?.memos.map((memo) => memo.id) ?? [];
		const ids = order.filter((id) => targets.includes(id));
		if (!ids.length) return;
		this.memos.trash(path, ids);
		this.pending?.notice.hide();
		const pending: Pending = { ids, file: this.app.vault.getFileByPath(path), path, created: [], order, notice: new Notice(this.message(ids.length, () => void this.undo(pending))) };
		this.pending = pending;
	}

	noteCreated(path: string): void {
		this.pending?.created.push(path);
	}

	dismiss(): void {
		this.pending?.notice.hide();
	}

	private message(count: number, onUndo: () => void): DocumentFragment {
		return createFragment((el) => {
			el.appendText(count > 1 ? `메모 ${count}개를 휴지통으로 옮겼습니다.` : "휴지통으로 옮겼습니다.");
			el.createEl("button", { cls: "sticky-memo-undo", text: "되돌리기" }).addEventListener("click", onUndo, { once: true });
		});
	}

	private isTrashed(path: string, id: string): boolean {
		return this.memos.get(path)?.trash.some(({ memo }) => memo.id === id) ?? false;
	}

	/** 메모가 지금 붙어 있는 노트. 삭제한 뒤 이름이 바뀌었을 수 있다. */
	private async locate({ ids, file, path, created }: Pending): Promise<string | null> {
		for (const candidate of [file?.path ?? path, ...created]) {
			await this.memos.load(candidate);
			if (ids.some((id) => this.isTrashed(candidate, id) || this.memos.find(candidate, id))) return candidate;
		}
		return null;
	}

	private async undo(pending: Pending): Promise<void> {
		const { order } = pending;
		let path: string | null;
		try {
			path = await this.locate(pending);
		} catch (error) {
			this.memos.report("메모를 되돌리지 못했습니다. 메모는 휴지통에 있습니다.", error);
			return;
		}
		if (path === null) {
			new Notice("되돌릴 메모를 찾지 못했습니다. 휴지통에서 확인해 주세요.");
			return;
		}
		// 그사이 휴지통에서 직접 복구한 메모는 그대로 둔다.
		const back = pending.ids.filter((id) => this.isTrashed(path, id));
		if (!back.length) return;
		this.memos.restore(path, back);
		back.forEach((id) => this.putBack(path, id, order));
	}

	/** 안내가 떠 있는 동안 목록이 바뀌었어도 앞에 있던 메모 바로 뒤로 돌아간다. */
	private putBack(path: string, id: string, order: string[]): void {
		const ids = this.memos.get(path)!.memos.map((memo) => memo.id);
		const previous = order.slice(0, order.indexOf(id)).filter((other) => ids.includes(other)).at(-1);
		this.memos.reorder(path, id, previous === undefined ? 0 : ids.indexOf(previous) + 1);
	}
}
