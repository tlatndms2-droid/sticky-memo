import { setIcon } from "obsidian";
import { COLORS } from "../../core/colors";
import type { NoteSurface } from "../../core/surface";
import type { Memo, MemoColor, Point } from "../../core/types";
import type { ListPanel } from "../../core/ui";
import { reveal } from "./actions";
import { Row } from "./row";

const WIDTH = 360;
/** 편집기 가장자리와의 최소 간격 */
const EDGE = 8;
/** 처음 열 때 오른쪽의 메모 툴바를 가리지 않는 간격 */
const TOOLBAR_SPACE = 60;
const UNCOVER_GAP = 16;

const COLOR_KEYS = Object.keys(COLORS) as MemoColor[];

/** 메모 목록 창. 노트 화면마다 하나씩 있다. */
export class ListWindow implements ListPanel {
	/** 다른 탭에 가려져 있어도 열어 둔 목록이면 true */
	isOpen = false;
	readonly el: HTMLElement;
	readonly rowsEl: HTMLElement;
	private readonly headingEl: HTMLElement;
	private readonly filterEl: HTMLElement;
	private readonly chips = new Map<MemoColor | null, HTMLElement>();
	private readonly pickButton: HTMLElement;
	private readonly allBox: HTMLInputElement;
	private readonly allText: HTMLElement;
	private readonly footerEl: HTMLElement;
	private readonly otherEl: HTMLElement;
	private readonly rows = new Map<string, Row>();
	private readonly resizes: ResizeObserver;
	private readonly picked = new Set<string>();
	private color: MemoColor | null = null;
	/** 사용자가 옮긴 자리. 옮기지 않았으면 null이고 툴바 옆에 놓는다. */
	private at: Point | null = null;
	/** 목록 대신 그려진 내용. 나중에 그린 것이 있으면 앞의 것은 목록을 되돌리지 못한다. */
	private other: object | null = null;
	private stopDrag: (() => void) | null = null;

	constructor(readonly surface: NoteSurface) {
		this.el = surface.panelLayer.createDiv({ cls: "sticky-memo-list", attr: { role: "region", "aria-label": "메모 목록" } });
		this.el.hide();
		const header = this.el.createDiv({ cls: "sticky-memo-list-header" });
		this.headingEl = header.createSpan();
		const close = header.createEl("button", { cls: "sticky-memo-list-icon", attr: { "aria-label": "목록 닫기" } });
		setIcon(close, "x");
		close.addEventListener("click", () => this.toggle());
		header.addEventListener("pointerdown", (event) => this.startMove(header, event));

		this.filterEl = this.el.createDiv({ cls: "sticky-memo-list-filter", attr: { role: "group", "aria-label": "색으로 골라 보기" } });
		this.addChips();

		const bar = this.el.createDiv({ cls: "sticky-memo-list-pick" });
		const all = bar.createEl("label");
		this.allBox = all.createEl("input", { type: "checkbox", cls: "sticky-memo-list-check" });
		this.allText = all.createSpan();
		this.allBox.addEventListener("change", () => this.select(this.visibleIds, this.allBox.checked));
		this.pickButton = bar.createEl("button", { text: "선택", attr: { "aria-pressed": "false" } });
		this.pickButton.addEventListener("click", () => this.togglePicking());

		this.rowsEl = this.el.createDiv({ cls: "sticky-memo-list-rows" });
		this.footerEl = this.el.createDiv({ cls: "sticky-memo-list-footer" });
		this.otherEl = this.el.createDiv({ cls: "sticky-memo-list-other" });
		this.resizes = new ResizeObserver(() => this.place());
		[surface.panelLayer.parentElement, this.el].forEach((el) => el && this.resizes.observe(el));
	}

	// ── 다른 기능이 쓰는 것 (ListPanel) ──

	get selectedIds(): string[] {
		return this.selected.map((memo) => memo.id);
	}

	get visibleIds(): string[] {
		return this.visible.map((memo) => memo.id);
	}

	replaceBody(title: string, draw: (el: HTMLElement) => void): () => void {
		const mine = (this.other = {});
		this.otherEl.empty();
		this.el.addClass("is-replaced");
		this.headingEl.setText(title);
		draw(this.otherEl);
		this.place();
		return () => {
			if (this.other !== mine) return;
			this.other = null;
			this.otherEl.empty();
			this.el.removeClass("is-replaced");
			this.render();
		};
	}

	// ── 읽기 ──

	get memos(): readonly Memo[] {
		return this.surface.memos.get(this.surface.path)?.memos ?? [];
	}

	/** 목록 순서대로 늘어놓은 고른 메모 */
	get selected(): Memo[] {
		return this.memos.filter((memo) => this.picked.has(memo.id));
	}

	isSelected(id: string): boolean {
		return this.picked.has(id);
	}

	private get visible(): Memo[] {
		return this.memos.filter((memo) => !this.filter || memo.color === this.filter);
	}

	/** 고른 색의 메모가 하나도 남지 않으면 전체를 보인다. */
	private get filter(): MemoColor | null {
		return this.memos.some((memo) => memo.color === this.color) ? this.color : null;
	}

	/** 창 기준 높이에 있는 줄과, 그 줄의 아래쪽 절반인지 */
	rowAt(clientY: number): { row: Row; after: boolean } | null {
		const rows = this.visibleIds.flatMap((id) => this.rows.get(id) ?? []);
		const row = rows.find(({ el }) => clientY < el.getBoundingClientRect().bottom) ?? rows.at(-1);
		if (!row) return null;
		const box = row.el.getBoundingClientRect();
		return { row, after: clientY > box.top + box.height / 2 };
	}

	// ── 바꾸기 ──

	toggle(): void {
		this.stopDrag?.();
		this.isOpen = !this.isOpen;
		this.el.toggle(this.isOpen);
		this.render();
		// 툴바 버튼의 눌림 표시를 맞춘다.
		this.surface.render();
	}

	select(ids: string[], on: boolean): void {
		ids.forEach((id) => (on ? this.picked.add(id) : this.picked.delete(id)));
		this.render();
	}

	/** 걸러진 목록에서도 전체 순서의 target 바로 앞이나 뒤로 옮긴다. */
	moveNextTo(id: string, target: string, after: boolean): void {
		const ids = this.memos.map((memo) => memo.id);
		const from = ids.indexOf(id);
		ids.splice(from, 1);
		const to = ids.indexOf(target) + (after ? 1 : 0);
		if (to !== from) this.surface.memos.reorder(this.surface.path, id, to);
	}

	/** 메모로 이동하고, 이 창이 메모를 가리면 비켜난다. */
	reveal(memo: Memo): void {
		const card = reveal(this.surface, memo);
		if (card) this.uncover(card);
	}

	scrollToRow(row: HTMLElement): void {
		const box = this.rowsEl.getBoundingClientRect();
		const { top, bottom } = row.getBoundingClientRect();
		if (top < box.top) this.rowsEl.scrollTop -= box.top - top;
		else if (bottom > box.bottom) this.rowsEl.scrollTop += bottom - box.bottom;
	}

	/** 끄는 동안에는 줄을 다시 그리지 않는다. 그 사이 바뀐 것은 놓은 뒤에 그린다. */
	beginDrag(stop: () => void): void {
		this.stopDrag = stop;
	}

	endDrag(): void {
		this.stopDrag = null;
		this.render();
	}

	destroy(): void {
		this.stopDrag?.();
		this.resizes.disconnect();
		this.el.remove();
	}

	private setFilter(color: MemoColor | null): void {
		this.color = color;
		this.render();
	}

	private togglePicking(): void {
		const on = !this.el.hasClass("is-picking");
		this.el.toggleClass("is-picking", on);
		this.pickButton.setAttribute("aria-pressed", String(on));
		if (!on) this.picked.clear();
		this.render();
	}

	// ── 그리기 ──

	render(): void {
		if (!this.isOpen || this.stopDrag || this.other) return;
		// 거른 색이 사라졌으면 그 색이 다시 생겨도 저절로 걸러지지 않게 한다.
		this.color = this.filter;
		const { visible, color } = this;
		this.headingEl.setText(color ? `${COLORS[color].name} 메모 ${visible.length}` : `메모 목록 ${this.memos.length}`);
		this.renderChips();
		this.renderPick(visible);
		this.renderRows(visible);
		this.renderFooter();
		this.place();
	}

	private addChips(): void {
		const add = (color: MemoColor | null, label: string) => {
			const chip = this.filterEl.createEl("button", { attr: { "aria-label": label } });
			if (color) chip.createEl("i").setCssStyles({ background: COLORS[color].header, borderColor: COLORS[color].accent });
			chip.createSpan({ text: color ? "" : "전체" });
			chip.addEventListener("click", () => this.setFilter(this.color === color ? null : color));
			this.chips.set(color, chip);
		};
		add(null, "전체 보기");
		COLOR_KEYS.forEach((color) => add(color, `${COLORS[color].name}만 보기`));
	}

	private renderChips(): void {
		this.chips.forEach((chip, color) => {
			chip.setAttribute("aria-pressed", String(this.color === color));
			if (!color) return;
			const count = this.memos.filter((memo) => memo.color === color).length;
			chip.toggle(count > 0);
			chip.lastElementChild!.setText(String(count));
		});
	}

	private renderPick(visible: Memo[]): void {
		const count = visible.filter((memo) => this.picked.has(memo.id)).length;
		const total = this.selectedIds.length;
		this.allBox.checked = count > 0 && count === visible.length;
		this.allBox.indeterminate = count > 0 && count < visible.length;
		this.allText.setText(`${this.color ? `${COLORS[this.color].name} ` : ""}전체 선택${total ? ` · 선택 ${total}개` : ""}`);
	}

	private renderRows(visible: Memo[]): void {
		const ids = new Set(visible.map((memo) => memo.id));
		const focused = this.rowsEl.ownerDocument.activeElement;
		const top = this.rowsEl.scrollTop;
		this.rows.forEach((row, id) => {
			if (ids.has(id)) return;
			row.el.remove();
			this.rows.delete(id);
		});
		const numbers = new Map(this.memos.map((memo, index) => [memo.id, index + 1]));
		visible.forEach((memo, index) => {
			const row = this.rows.get(memo.id) ?? new Row(this, memo.id);
			this.rows.set(memo.id, row);
			row.update(numbers.get(memo.id)!);
			const current = this.rowsEl.children[index];
			if (current !== row.el) this.rowsEl.insertBefore(row.el, current ?? null);
		});
		this.rowsEl.scrollTop = top;
		// 줄의 자리를 옮기면 포커스가 풀리므로 되돌린다.
		if (focused !== this.rowsEl.ownerDocument.activeElement && this.rowsEl.contains(focused)) (focused as HTMLElement).focus({ preventScroll: true });
	}

	private renderFooter(): void {
		const buttons = [...this.surface.slots.listFooter].sort((a, b) => a.order - b.order);
		this.footerEl.toggle(buttons.length > 0);
		if (this.footerEl.childElementCount !== buttons.length) {
			this.footerEl.empty();
			buttons.forEach((button) => {
				const el = this.footerEl.createEl("button");
				setIcon(el.createSpan(), button.icon);
				el.createSpan();
				el.addEventListener("click", () => button.onClick(this));
			});
		}
		buttons.forEach((button, index) => this.footerEl.children[index]!.lastElementChild!.setText(button.label(this)));
	}

	// ── 창의 자리 ──

	/** 창이 좁아져도 목록 전체가 편집기 안에 있게 한다. 옮긴 자리는 기억해 두고 넓어지면 돌아간다. */
	private place(): void {
		if (!this.isOpen) return;
		const { width, height } = this.surface.viewport;
		this.el.setCssStyles({ width: `${Math.max(0, Math.min(WIDTH, width - EDGE * 2))}px`, maxHeight: `${Math.max(0, height - EDGE * 2)}px` });
		const spot = this.inside(this.at ?? this.defaultSpot());
		this.el.setCssStyles({ left: `${spot.x}px`, top: `${spot.y}px` });
	}

	private inside(at: Point): Point {
		const { width, height } = this.surface.viewport;
		return {
			x: Math.max(EDGE, Math.min(at.x, width - this.el.offsetWidth - EDGE)),
			y: Math.max(EDGE, Math.min(at.y, height - this.el.offsetHeight - EDGE)),
		};
	}

	private defaultSpot(): Point {
		const toolbar = this.surface.panelLayer.parentElement?.querySelector<HTMLElement>(":scope > .sticky-memo-toolbar");
		return { x: this.surface.viewport.width - TOOLBAR_SPACE - this.el.offsetWidth, y: toolbar ? toolbar.offsetTop + toolbar.offsetHeight + 5 : EDGE };
	}

	private uncover(card: HTMLElement): void {
		if (!this.isOpen) return;
		const memo = card.getBoundingClientRect();
		const { x, y } = this.surface.toScreen({ x: memo.left, y: memo.top });
		const { offsetWidth: w, offsetHeight: h } = this.el;
		const covered = (at: Point) => Math.max(0, Math.min(at.x + w, x + memo.width) - Math.max(at.x, x)) * Math.max(0, Math.min(at.y + h, y + memo.height) - Math.max(at.y, y));
		const now = { x: this.el.offsetLeft, y: this.el.offsetTop };
		if (!covered(now)) return;
		// 왼쪽, 오른쪽, 아래, 위 순서로 보고, 좁아서 다 가리면 가장 덜 가리는 자리로 간다.
		const spots = [{ x: x - w - UNCOVER_GAP, y: now.y }, { x: x + memo.width + UNCOVER_GAP, y: now.y }, { x: now.x, y: y + memo.height + UNCOVER_GAP }, { x: now.x, y: y - h - UNCOVER_GAP }].map((at) => this.inside(at));
		this.at = spots.reduce((best, at) => (covered(at) < covered(best) ? at : best));
		this.place();
	}

	private startMove(header: HTMLElement, down: PointerEvent): void {
		if (down.button !== 0 || (down.target as HTMLElement).closest("button")) return;
		down.preventDefault();
		header.setPointerCapture(down.pointerId);
		const start = { x: this.el.offsetLeft, y: this.el.offsetTop };
		const listening = new AbortController();
		const { signal } = listening;
		header.addEventListener("pointermove", (event) => {
			this.at = this.inside({ x: start.x + event.clientX - down.clientX, y: start.y + event.clientY - down.clientY });
			this.place();
		}, { signal });
		["pointerup", "pointercancel", "lostpointercapture"].forEach((type) => header.addEventListener(type, () => listening.abort(), { signal }));
	}
}
