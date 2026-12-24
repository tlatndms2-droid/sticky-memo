import { Notice, setIcon } from "obsidian";
import type { NoteSurface } from "./surface";
import { memoBody, memoTitle, type Memo, type Point } from "./types";
import type { CardContext, CardPart } from "./ui";

/** 끌었다고 볼 최소 거리. 제목 줄을 눌렀을 때 메모가 흔들리지 않게 한다. */
const DRAG_START = 4;

export class Card implements CardContext {
	readonly el: HTMLElement;
	readonly headerEl: HTMLElement;
	readonly actionsEl: HTMLElement;
	readonly bodyEl: HTMLElement;
	readonly footerEl: HTMLElement;
	private readonly numberEl: HTMLElement;
	private readonly titleEl: HTMLElement;
	private readonly parts: CardPart[];
	private dragging = false;

	constructor(readonly surface: NoteSurface, readonly id: string, parent: HTMLElement) {
		this.el = parent.createDiv({ cls: "sticky-memo-card", attr: { role: "group" } });
		this.headerEl = this.el.createDiv({ cls: "sticky-memo-header" });
		this.numberEl = this.headerEl.createSpan({ cls: "sticky-memo-number" });
		this.titleEl = this.headerEl.createSpan({ cls: "sticky-memo-title", attr: { id: `sticky-memo-title-${id}` } });
		// aria-label을 쓰면 옵시디언이 말풍선을 띄워 본문을 가린다.
		this.el.setAttribute("aria-labelledby", this.titleEl.id);
		this.actionsEl = this.headerEl.createDiv({ cls: "sticky-memo-actions" });
		const close = this.actionsEl.createEl("button", { cls: "sticky-memo-button", attr: { "aria-label": "닫기" } });
		setIcon(close, "x");
		close.addEventListener("click", () => {
			this.memos.closeMemos(this.path, [this.id]);
			new Notice("메모를 닫았습니다. 툴바의 목록에서 다시 열 수 있습니다.");
		});
		this.bodyEl = this.el.createDiv({ cls: "sticky-memo-body" });
		this.footerEl = this.el.createDiv({ cls: "sticky-memo-footer" });
		this.headerEl.addEventListener("pointerdown", (event) => this.startDrag(event));
		this.parts = surface.slots.cardParts.map((create) => create(this));
	}

	get memos() {
		return this.surface.memos;
	}

	get path() {
		return this.surface.path;
	}

	get memo(): Readonly<Memo> {
		const memo = this.memos.find(this.path, this.id);
		if (!memo) throw new Error(`없는 메모입니다: ${this.id}`);
		return memo;
	}

	update(number: number): void {
		const memo = this.memo;
		this.numberEl.setText(`${number}.`);
		this.titleEl.setText(memoTitle(memo));
		this.el.dataset.color = memo.color;
		this.el.toggleClass("is-folded", memo.folded);
		this.el.toggleClass("is-pinned", memo.pinned);
		if (!this.surface.slots.bodyTaken) this.bodyEl.setText(memoBody(memo));
		this.parts.forEach((part) => part.update());
		if (!this.dragging) this.place(memo);
	}

	/** 창이 좁아져 메모가 밖으로 나가면 보이는 안쪽에 그린다. 저장된 위치는 바꾸지 않는다. */
	place(at: Point): void {
		const memo = this.memo;
		const spot = this.surface.clamp(at, memo);
		this.el.setCssStyles({ left: `${spot.x}px`, top: `${spot.y}px`, width: `${memo.w}px`, height: memo.folded ? "" : `${memo.h}px` });
	}

	destroy(): void {
		this.parts.forEach((part) => part.destroy?.());
		this.el.remove();
	}

	private startDrag(event: PointerEvent): void {
		if (event.button !== 0 || (event.target as HTMLElement).closest("button")) return;
		event.preventDefault();
		this.headerEl.setPointerCapture(event.pointerId);
		const start = this.surface.clamp(this.memo, this.memo);
		const scrolled = this.surface.scrollTop;
		let spot: Point | null = null;
		const move = (next: PointerEvent) => {
			const dx = next.clientX - event.clientX;
			const dy = next.clientY - event.clientY;
			if (!spot && Math.hypot(dx, dy) < DRAG_START) return;
			this.dragging = true;
			// 끄는 동안 본문이 스크롤돼도 메모가 마우스를 따라가게 한다.
			const shift = this.memo.pinned ? 0 : this.surface.scrollTop - scrolled;
			spot = this.surface.clamp({ x: start.x + dx, y: start.y + dy + shift }, this.memo);
			this.place(spot);
		};
		const end = (last: PointerEvent) => {
			this.headerEl.removeEventListener("pointermove", move);
			this.headerEl.removeEventListener("pointerup", end);
			this.headerEl.removeEventListener("pointercancel", end);
			this.dragging = false;
			if (!this.memos.find(this.path, this.id)) return;
			if (spot && last.type === "pointerup") this.memos.update(this.path, this.id, { x: Math.round(spot.x), y: Math.round(spot.y) });
			else this.place(this.memo);
		};
		this.headerEl.addEventListener("pointermove", move);
		this.headerEl.addEventListener("pointerup", end);
		this.headerEl.addEventListener("pointercancel", end);
	}
}
