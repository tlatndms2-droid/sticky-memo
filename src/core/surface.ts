import { setIcon, type MarkdownView } from "obsidian";
import { Card } from "./card";
import type { Memos } from "./memos";
import type { Memo, Point } from "./types";
import type { UiSlots } from "./ui";

/** 제목 줄 높이. 메모를 어디에 두어도 이만큼은 보여야 다시 잡을 수 있다. */
const HEADER_HEIGHT = 34;
const TOOLBAR_TOP = 12;
const TOOLBAR_GAP = 4;

/** md 하나를 연 편집 화면 하나. 메모 카드와 툴바를 그린다. */
export class NoteSurface {
	private readonly editorEl: HTMLElement;
	private readonly scrollerEl: HTMLElement;
	/** 본문과 함께 스크롤되는 메모가 놓이는 자리 */
	private readonly flowLayer: HTMLElement;
	/** 화면에 고정한 메모가 놓이는 자리 */
	private readonly pinLayer: HTMLElement;
	/** 목록과 창처럼 고정한 메모보다 위에 와야 하는 것이 놓이는 자리 */
	readonly panelLayer: HTMLElement;
	private readonly toolbarEl: HTMLElement;
	private readonly cards = new Map<string, Card>();
	private readonly resizes: ResizeObserver;
	private readonly additions: MutationObserver;

	/** 편집기가 아직 준비되지 않았으면 null. 다음 화면 변경 때 다시 부른다. */
	static attach(view: MarkdownView, path: string, memos: Memos, slots: UiSlots): NoteSurface | null {
		const editorEl = view.contentEl.querySelector<HTMLElement>(".markdown-source-view .cm-editor");
		const scrollerEl = editorEl?.querySelector<HTMLElement>(":scope > .cm-scroller");
		return editorEl && scrollerEl ? new NoteSurface(view, path, memos, slots, editorEl, scrollerEl) : null;
	}

	private constructor(readonly view: MarkdownView, public path: string, readonly memos: Memos, readonly slots: UiSlots, editorEl: HTMLElement, scrollerEl: HTMLElement) {
		this.editorEl = editorEl;
		this.scrollerEl = scrollerEl;
		this.flowLayer = scrollerEl.createDiv({ cls: "sticky-memo-layer sticky-memo-flow" });
		this.pinLayer = editorEl.createDiv({ cls: "sticky-memo-layer sticky-memo-pins" });
		this.toolbarEl = editorEl.createDiv({ cls: "sticky-memo-toolbar", attr: { role: "toolbar", "aria-label": "스티키 메모" } });
		this.panelLayer = editorEl.createDiv({ cls: "sticky-memo-layer sticky-memo-panels" });
		// 메모를 누른 것을 편집기가 본문을 누른 것으로 받아 커서를 옮기지 않게 한다.
		[this.flowLayer, this.pinLayer, this.toolbarEl, this.panelLayer].forEach((el) => ["mousedown", "click", "dblclick", "contextmenu"].forEach((type) => el.addEventListener(type, (event) => event.stopPropagation())));
		this.resizes = new ResizeObserver(() => this.layout());
		[scrollerEl, scrollerEl.querySelector(".cm-sizer")].forEach((el) => el && this.resizes.observe(el));
		// 드로잉 툴바가 나중에 켜지거나 꺼져도 버튼 자리를 다시 잡는다.
		this.additions = new MutationObserver(() => this.watchDrawingToolbar());
		this.additions.observe(editorEl, { childList: true });
		this.watchDrawingToolbar();
		this.render();
	}

	/** 옵시디언이 편집기를 새로 만들었으면 다시 붙여야 한다. */
	get isAttached(): boolean {
		return this.flowLayer.isConnected && this.view.contentEl.contains(this.editorEl);
	}

	get scrollTop(): number {
		return this.scrollerEl.scrollTop;
	}

	set scrollTop(top: number) {
		this.scrollerEl.scrollTop = top;
	}

	/** 메모를 놓을 수 있는 보이는 화면의 크기 */
	get viewport(): { width: number; height: number } {
		return { width: this.scrollerEl.clientWidth, height: this.scrollerEl.clientHeight };
	}

	/** 마우스 위치처럼 창 기준인 좌표를 보이는 화면 기준으로 바꾼다. */
	toScreen(client: Point): Point {
		const box = this.scrollerEl.getBoundingClientRect();
		return { x: client.x - box.left, y: client.y - box.top };
	}

	/** 메모가 지금 보이는 화면에서 있는 자리. 그 자리에 고정할 때 쓴다. */
	screenSpot(memo: Memo): Point {
		const spot = this.clamp(memo, memo);
		return memo.pinned ? spot : { x: spot.x, y: spot.y - this.scrollTop };
	}

	clamp(at: Point, memo: Memo): Point {
		const { width, height } = this.viewport;
		const bottom = memo.pinned ? height : Math.max(height, this.scrollerEl.querySelector<HTMLElement>(".cm-sizer")?.offsetHeight ?? 0);
		return { x: Math.max(0, Math.min(at.x, width - memo.w)), y: Math.max(0, Math.min(at.y, bottom - HEADER_HEIGHT)) };
	}

	cardEl(id: string): HTMLElement | null {
		return this.cards.get(id)?.el ?? null;
	}

	render(): void {
		const memos = this.memos.get(this.path)?.memos ?? [];
		const shown = this.memos.isHidden(this.path) ? [] : memos.filter((memo) => !memo.closed);
		const ids = new Set(shown.map((memo) => memo.id));
		[...this.cards.keys()].filter((id) => !ids.has(id)).forEach((id) => this.removeCard(id));
		shown.forEach((memo) => {
			const layer = memo.pinned ? this.pinLayer : this.flowLayer;
			const card = this.cards.get(memo.id) ?? new Card(this, memo.id, layer);
			this.cards.set(memo.id, card);
			if (card.el.parentElement !== layer) layer.append(card.el);
			card.update(memos.indexOf(memo) + 1);
		});
		this.renderToolbar();
	}

	destroy(): void {
		this.resizes.disconnect();
		this.additions.disconnect();
		[...this.cards.keys()].forEach((id) => this.removeCard(id));
		[this.flowLayer, this.pinLayer, this.toolbarEl, this.panelLayer].forEach((el) => el.remove());
	}

	private removeCard(id: string): void {
		this.cards.get(id)?.destroy();
		this.cards.delete(id);
	}

	private layout(): void {
		this.cards.forEach((card) => {
			if (this.memos.find(this.path, card.id)) card.place(card.memo);
		});
		this.placeToolbar();
	}

	private renderToolbar(): void {
		const buttons = [...this.slots.toolbar].sort((a, b) => a.order - b.order);
		if (this.toolbarEl.childElementCount !== buttons.length) {
			this.toolbarEl.empty();
			buttons.forEach((button) => {
				const el = this.toolbarEl.createEl("button", { cls: "sticky-memo-tool", attr: { "aria-label": button.label } });
				el.addEventListener("click", () => button.onClick(this, el));
			});
		}
		buttons.forEach((button, index) => {
			const el = this.toolbarEl.children[index] as HTMLElement;
			setIcon(el, button.icon(this));
			if (button.isActive) el.setAttribute("aria-pressed", String(button.isActive(this)));
		});
		this.placeToolbar();
	}

	/** 드로잉 툴바는 틀이 먼저 생기고 버튼이 나중에 들어오므로 틀 안도 지켜본다. */
	private watchDrawingToolbar(): void {
		const host = this.editorEl.querySelector(":scope > .mdt-host");
		if (host) this.additions.observe(host, { childList: true, subtree: true });
		this.placeToolbar();
	}

	/** 드로잉 툴바의 버튼 바로 아래에, 없으면 같은 자리에 놓는다. */
	private placeToolbar(): void {
		const drawing = this.editorEl.querySelector<HTMLElement>(":scope > .mdt-host .mdt-visibility");
		const top = drawing ? drawing.offsetTop + drawing.offsetHeight + TOOLBAR_GAP : TOOLBAR_TOP;
		this.toolbarEl.setCssStyles({ top: `${top}px` });
	}
}
