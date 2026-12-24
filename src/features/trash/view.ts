import { Notice, setIcon, TFile } from "obsidian";
import { COLORS } from "../../core/colors";
import { memoTitle, type Memo, type NoteData, type TrashedMemo } from "../../core/types";
import type { ListPanel } from "../../core/ui";
import { deletedText, Peek } from "./item";
import type { Orphans } from "./orphans";

interface Item {
	memo: Readonly<Memo>;
	deletedAt: string | undefined;
	path: string;
	/** 노트가 볼트에서 사라진 메모 */
	orphan: boolean;
}

const EMPTY_ALL = "all";
/** 같은 자리를 두 번 눌러 확인까지 지나가 버리지 않게 확인 버튼을 잠깐 막는 시간 */
const CONFIRM_GUARD = 500;

/** 목록 자리에 그리는 휴지통 */
export class TrashView {
	private readonly root = createDiv({ cls: "sticky-memo-trash", attr: { role: "group", "aria-label": "메모 휴지통" } });
	private readonly resizes: ResizeObserver;
	private back: () => void = () => {};
	private peek: Peek | null = null;
	/** 확인을 묻고 있는 메모의 id. 비우기를 묻고 있으면 EMPTY_ALL이다. */
	private asking: string | null = null;
	private askedAt = 0;
	/** 마지막으로 그린 내용. 메모 글을 쓰는 동안처럼 휴지통과 상관없는 변경에는 다시 그리지 않는다. */
	private drawn = "";

	constructor(readonly panel: ListPanel, private readonly orphans: Orphans, private readonly onClose: () => void) {
		this.draw();
		this.resizes = new ResizeObserver(() => this.closeIfHidden());
		this.resizes.observe(this.root);
	}

	/** 메모가 바뀌었을 때 부른다. */
	refresh(): void {
		if (!this.root.isConnected) this.dispose();
		else if (this.content !== this.drawn) this.draw();
	}

	close(): void {
		this.back();
		this.dispose();
	}

	private dispose(): void {
		this.resizes.disconnect();
		this.peek?.unload();
		this.onClose();
	}

	/** 목록을 닫거나 노트를 바꾸면 휴지통도 끝낸다. 다른 탭에 잠시 가려진 것은 그대로 둔다. */
	private closeIfHidden(): void {
		if (!this.root.isConnected) this.dispose();
		else if (!this.root.isShown() && this.panel.surface.view.contentEl.isShown()) this.close();
	}

	private get memos() {
		return this.panel.surface.memos;
	}

	private get mine(): readonly TrashedMemo[] {
		return this.memos.get(this.panel.surface.path)?.trash ?? [];
	}

	private get content(): string {
		return JSON.stringify([this.panel.surface.path, this.mine, this.orphans.notes, this.orphans.unreadable]);
	}

	// ── 그리기 ──

	private draw(): void {
		const { mine, orphans } = this;
		this.drawn = this.content;
		const items = mine.map(({ memo, deletedAt }) => ({ memo, deletedAt, path: this.panel.surface.path, orphan: false }));
		const groups = orphans.notes.map((note) => ({ note, items: itemsOf(note) }));
		const all = [...items, ...groups.flatMap((group) => group.items)];
		if (this.asking === EMPTY_ALL ? !items.length : !all.some(({ memo }) => memo.id === this.asking)) this.asking = null;
		if (this.peek && !all.some(({ memo }) => memo.id === this.peek!.memo.id)) this.closePeek();

		const scrollTop = this.root.parentElement?.scrollTop ?? 0;
		this.root.empty();
		const back = this.root.createEl("button", { cls: "sticky-memo-trash-button" });
		setIcon(back.createSpan(), "arrow-left");
		back.appendText("메모 목록으로");
		back.addEventListener("click", () => this.close());

		this.drawMine(items);
		groups.forEach((group) => this.drawOrphans(group.note, group.items));
		if (orphans.unreadable) this.hint(`읽지 못한 메모 파일이 ${orphans.unreadable}개 있습니다. 지우지 않고 그대로 두었습니다.`);

		this.back = this.panel.replaceBody(`휴지통 ${all.length}`, (el) => el.append(this.root));
		this.root.parentElement!.scrollTop = scrollTop;
	}

	private drawMine(items: Item[]): void {
		const heading = this.heading(`이 노트에서 삭제한 메모 ${items.length}`);
		if (this.asking === EMPTY_ALL) this.confirm(this.root, `${items.length}개 비우기`, () => this.memos.purge(this.panel.surface.path, items.map(({ memo }) => memo.id)));
		else if (items.length) this.button(heading, "비우기", () => this.ask(EMPTY_ALL));
		if (!items.length) this.hint("비어 있습니다.");
		items.forEach((item) => this.drawItem(item));
	}

	private drawOrphans(note: NoteData, items: Item[]): void {
		const name = note.path.split("/").at(-1)!.replace(/\.md$/, "");
		this.heading(`삭제된 노트의 메모 · ${name}`).title = note.path;
		this.hint("노트를 되살리면 메모도 함께 돌아옵니다.");
		items.forEach((item) => this.drawItem(item));
	}

	private drawItem(item: Item): void {
		const { memo } = item;
		const isOpen = this.peek?.memo.id === memo.id;
		const el = this.root.createDiv({ cls: "sticky-memo-trash-item" });
		el.setCssProps({ "--memo-body": COLORS[memo.color].body, "--memo-accent": COLORS[memo.color].accent });
		const top = el.createDiv({ cls: "sticky-memo-trash-top" });
		const name = top.createEl("button", { cls: "sticky-memo-trash-name", attr: { title: "눌러서 내용 보기", "aria-expanded": String(isOpen) } });
		name.createSpan({ text: memoTitle(memo) });
		name.addEventListener("click", () => this.togglePeek(item));
		top.createSpan({ cls: "sticky-memo-trash-date", text: deletedText(item.deletedAt) });
		if (isOpen) el.append(this.peek!.el);
		if (this.asking === memo.id) return this.confirm(el, "완전 삭제", () => this.purge(item));
		const actions = el.createDiv({ cls: "sticky-memo-trash-actions" });
		if (!item.orphan) this.button(actions, "복구", () => this.restore(item));
		this.button(actions, "완전 삭제", () => this.ask(memo.id));
	}

	private heading(text: string): HTMLElement {
		const el = this.root.createEl("h5");
		el.createSpan({ text });
		return el;
	}

	private hint(text: string): void {
		this.root.createEl("p", { cls: "sticky-memo-trash-hint", text });
	}

	private button(parent: HTMLElement, text: string, onClick: () => void): HTMLElement {
		const el = parent.createEl("button", { cls: "sticky-memo-trash-button", text });
		el.addEventListener("click", onClick);
		return el;
	}

	private confirm(parent: HTMLElement, label: string, run: () => void): void {
		const el = parent.createDiv({ cls: "sticky-memo-trash-actions" });
		el.createEl("em", { text: "되돌릴 수 없습니다" });
		this.button(el, "취소", () => this.ask(null));
		this.button(el, label, () => {
			if (Date.now() - this.askedAt < CONFIRM_GUARD) return;
			this.asking = null;
			run();
		}).addClass("is-danger");
	}

	// ── 동작 ──

	private ask(target: string | null): void {
		this.asking = target;
		this.askedAt = Date.now();
		this.draw();
	}

	private togglePeek({ memo, path }: Item): void {
		const wasOpen = this.peek?.memo.id === memo.id;
		this.closePeek();
		if (!wasOpen) this.peek = new Peek(this.panel.surface.view.app, this.memos, path, memo);
		this.draw();
	}

	private closePeek(): void {
		this.peek?.unload();
		this.peek = null;
	}

	private restore({ memo, path }: Item): void {
		this.memos.restore(path, [memo.id]);
		new Notice("복구했습니다. 목록 맨 아래에 있습니다.");
	}

	private purge(item: Item): void {
		if (item.orphan) void this.purgeOrphan(item);
		else this.memos.purge(item.path, [item.memo.id]);
	}

	private async purgeOrphan({ memo, path }: Item): Promise<void> {
		const { app } = this.panel.surface.view;
		try {
			await this.memos.load(path);
			// 확인을 누르기 직전에 노트가 돌아왔으면 살아 있는 메모이므로 지우지 않는다.
			if (app.vault.getAbstractFileByPath(path) instanceof TFile) new Notice("노트가 돌아와 메모를 지우지 않았습니다.");
			else {
				this.memos.trash(path, [memo.id]);
				this.memos.purge(path, [memo.id]);
			}
		} catch (error) {
			this.memos.report("메모를 완전히 삭제하지 못했습니다.", error);
		}
		await this.orphans.load();
	}
}

/** 노트가 사라질 때 붙어 있던 메모와, 그 전에 이미 삭제했던 메모 */
function itemsOf(note: NoteData): Item[] {
	const { path, noteDeletedAt } = note;
	return [
		...note.memos.map((memo) => ({ memo, deletedAt: noteDeletedAt, path, orphan: true })),
		...note.trash.map(({ memo, deletedAt }) => ({ memo, deletedAt, path, orphan: true })),
	];
}
