import { Notice, setIcon } from "obsidian";
import { COLORS } from "../../core/colors";
import { togglePalette } from "../../core/palette";
import { memoTitle, type Memo } from "../../core/types";
import { openMany, pinMany, recolor, togglePin } from "./actions";
import { startRowDrag } from "./drag";
import type { ListWindow } from "./window";

/** 목록의 한 줄. 메모가 바뀌어도 같은 요소를 고쳐 써서 더블클릭과 포커스가 끊기지 않게 한다. */
export class Row {
	readonly el: HTMLElement;
	readonly gripEl: HTMLElement;
	private readonly checkEl: HTMLInputElement;
	private readonly titleEl: HTMLElement;
	private readonly numberEl: HTMLElement;
	private readonly textEl: HTMLElement;
	private readonly stateEl: HTMLElement;
	private readonly colorEl: HTMLElement;
	private readonly pinEl: HTMLElement;
	private readonly eyeEl: HTMLElement;
	private readonly trashEl: HTMLElement;
	private eyeIcon = "";

	constructor(private readonly list: ListWindow, readonly id: string) {
		this.el = createDiv({ cls: "sticky-memo-list-row" });
		this.gripEl = this.el.createEl("button", { cls: "sticky-memo-list-grip" });
		setIcon(this.gripEl, "grip-vertical");
		this.checkEl = this.el.createEl("input", { type: "checkbox", cls: "sticky-memo-list-check" });
		this.titleEl = this.el.createEl("button", { cls: "sticky-memo-list-title" });
		this.numberEl = this.titleEl.createEl("b");
		this.textEl = this.titleEl.createSpan();
		this.stateEl = this.el.createSpan({ cls: "sticky-memo-list-state" });
		this.colorEl = this.el.createEl("button", { cls: "sticky-memo-list-icon" });
		this.colorEl.createSpan({ cls: "sticky-memo-list-dot" });
		this.pinEl = this.el.createEl("button", { cls: "sticky-memo-list-icon" });
		setIcon(this.pinEl, "pin");
		this.eyeEl = this.el.createEl("button", { cls: "sticky-memo-list-icon" });
		this.trashEl = this.el.createEl("button", { cls: "sticky-memo-list-icon" });
		setIcon(this.trashEl, "trash-2");

		this.checkEl.addEventListener("change", () => list.select([id], this.checkEl.checked));
		this.colorEl.addEventListener("click", () => togglePalette(list.surface, this.colorEl, this.memo.color, (color) => recolor(list.surface, this.targets, color)));
		this.pinEl.addEventListener("click", () => this.onPin());
		this.eyeEl.addEventListener("click", () => this.onEye());
		this.trashEl.addEventListener("click", () => list.surface.slots.trash(list.surface.path, this.targets.map((memo) => memo.id)));
		this.gripEl.addEventListener("keydown", (event) => this.onGripKey(event));
		this.titleEl.addEventListener("keydown", (event) => {
			if (event.key !== "Enter") return;
			event.preventDefault();
			list.reveal(this.memo);
		});
		this.el.addEventListener("dblclick", (event) => this.onDoubleClick(event));
		this.el.addEventListener("pointerdown", (event) => {
			if (event.button === 0 && !this.isControl(event)) startRowDrag(list, this, event);
		});
	}

	get memo(): Memo {
		const memo = this.list.memos.find((one) => one.id === this.id);
		if (!memo) throw new Error(`없는 메모입니다: ${this.id}`);
		return memo;
	}

	/** 색과 삭제가 적용될 메모. 고른 줄에서 누르면 고른 메모 전부다. */
	private get targets(): Memo[] {
		return this.list.isSelected(this.id) ? this.list.selected : [this.memo];
	}

	get label(): string {
		return `${this.list.memos.indexOf(this.memo) + 1}. ${memoTitle(this.memo)}`;
	}

	update(number: number): void {
		const { memo } = this;
		const color = COLORS[memo.color];
		const picked = this.list.isSelected(this.id);
		const many = picked ? `선택한 ${this.list.selectedIds.length}개 ` : "";
		this.el.setCssProps({ "--memo-body": color.body, "--memo-accent": color.accent, "--memo-header": color.header });
		this.el.toggleClass("is-closed", memo.closed);
		this.gripEl.setAttribute("aria-label", `${number}번 메모 순서 바꾸기, 위아래 화살표 키 사용`);
		this.checkEl.checked = picked;
		this.checkEl.setAttribute("aria-label", `${number}번 메모 선택`);
		this.numberEl.setText(`${number}.`);
		this.textEl.setText(memoTitle(memo));
		this.titleEl.title = picked ? "노트로 끌어다 놓으면 선택한 메모가 모두 고정되어 열림" : memo.closed ? "노트로 끌어다 놓으면 그 자리에 열림" : "이미 열려 있음. 더블클릭하면 메모로 이동";
		this.stateEl.setText(`${memo.pinned ? "고정 · " : ""}${memo.closed ? "닫힘" : memo.folded ? "접힘" : "열림"}`);
		this.colorEl.setAttribute("aria-label", `${number}번 ${many}색 바꾸기`);
		this.trashEl.setAttribute("aria-label", `${number}번 ${many}휴지통으로 옮기기`);
		this.pinEl.toggleClass("is-on", memo.pinned);
		this.pinEl.setAttribute("aria-label", `${number}번 ${many}${memo.pinned ? "핀 해제" : "핀 꽂기"}`);
		this.eyeEl.toggleClass("is-on", !memo.closed);
		this.eyeEl.setAttribute("aria-label", `${number}번 ${many}${memo.closed ? "메모 열기" : "메모 닫기"}`);
		const eyeIcon = memo.closed ? "eye-off" : "eye";
		if (eyeIcon !== this.eyeIcon) setIcon(this.eyeEl, (this.eyeIcon = eyeIcon));
	}

	/** 줄을 끌거나 더블클릭하는 것으로 보지 않을 버튼과 체크 칸 */
	private isControl(event: Event): boolean {
		return (event.target as HTMLElement).closest(".sticky-memo-list-icon, .sticky-memo-list-check") !== null;
	}

	private onPin(): void {
		const { memo, list } = this;
		if (list.isSelected(this.id)) pinMany(list.surface, list.selected, !memo.pinned, list.el);
		else togglePin(list.surface, memo);
	}

	private onEye(): void {
		const { memo, list } = this;
		if (list.isSelected(this.id)) openMany(list.surface, list.selected, memo.closed);
		else if (memo.closed) list.reveal(memo);
		else list.surface.memos.closeMemos(list.surface.path, [this.id]);
	}

	private onDoubleClick(event: MouseEvent): void {
		if (this.isControl(event)) return;
		if (this.memo.closed) new Notice("닫힌 메모입니다. 노트로 끌어다 놓으면 열립니다.");
		else this.list.reveal(this.memo);
	}

	private onGripKey(event: KeyboardEvent): void {
		const step = event.key === "ArrowUp" ? -1 : event.key === "ArrowDown" ? 1 : 0;
		if (!step) return;
		event.preventDefault();
		const ids = this.list.visibleIds;
		const target = ids[ids.indexOf(this.id) + step];
		if (!target) return;
		this.list.moveNextTo(this.id, target, step > 0);
		this.list.scrollToRow(this.el);
	}
}
