import { Menu, Notice, setIcon } from "obsidian";
import { COLORS } from "../../core/colors";
import type { CardContext, CardPart } from "../../core/ui";
import { openPalette } from "./palette";

/** 제목 줄의 색, 핀, 접기, 더 보기 버튼. 메모 색도 여기서 입힌다. */
export class HeaderButtons implements CardPart {
	private readonly colorEl: HTMLElement;
	private readonly pinEl: HTMLElement;
	private readonly foldEl: HTMLElement;
	private readonly moreEl: HTMLElement;
	private closePalette: (() => void) | null = null;

	constructor(private readonly card: CardContext) {
		const closeEl = card.actionsEl.firstChild;
		const add = (label: string, onClick: () => void) => {
			const button = createEl("button", { cls: "sticky-memo-button", attr: { "aria-label": label } });
			button.addEventListener("click", onClick);
			card.actionsEl.insertBefore(button, closeEl);
			return button;
		};
		this.colorEl = add("색 바꾸기", () => this.togglePalette());
		this.colorEl.createSpan({ cls: "sticky-memo-dot" });
		this.pinEl = add("핀 꽂기", () => this.togglePin());
		setIcon(this.pinEl, "pin");
		this.foldEl = add("접기", () => this.toggleFold());
		this.moreEl = add("더 보기", () => this.openMenu());
		setIcon(this.moreEl, "more-horizontal");
		card.headerEl.addEventListener("dblclick", (event) => {
			if (!(event.target as HTMLElement).closest("button")) this.toggleFold();
		});
	}

	update(): void {
		const { memo, el, surface } = this.card;
		const { body, header, border, accent, text } = COLORS[memo.color];
		el.setCssProps({ "--sm-body": body, "--sm-header": header, "--sm-border": border, "--sm-accent": accent, "--sm-text": text });
		this.pinEl.setAttribute("aria-label", memo.pinned ? "핀 해제" : "핀 꽂기");
		this.foldEl.setAttribute("aria-label", memo.folded ? "펼치기" : "접기");
		setIcon(this.foldEl, memo.folded ? "plus" : "minus");
		this.moreEl.toggle(surface.slots.cardMenu.length > 0);
	}

	destroy(): void {
		this.closePalette?.();
	}

	private togglePalette(): void {
		if (this.closePalette) this.closePalette();
		else this.closePalette = openPalette(this.card, this.colorEl, () => (this.closePalette = null));
	}

	private togglePin(): void {
		const { memos, memo, path, id, surface } = this.card;
		if (memo.pinned) memos.unpin(path, [id]);
		else memos.pin(path, [{ id, at: surface.clamp(surface.screenSpot(memo), { ...memo, pinned: true }) }]);
		new Notice(memo.pinned ? "핀을 뺐습니다. 꽂기 전 자리로 돌아갔습니다." : "핀을 꽂았습니다. 스크롤해도 화면에 남습니다.");
	}

	private toggleFold(): void {
		const { memos, memo, path, id } = this.card;
		memos.update(path, id, { folded: !memo.folded });
	}

	private openMenu(): void {
		const menu = new Menu();
		this.card.surface.slots.cardMenu.forEach((fill) => fill(menu, this.card));
		const { left, bottom } = this.moreEl.getBoundingClientRect();
		menu.showAtPosition({ x: left, y: bottom + 4 }, this.moreEl.doc);
	}
}
