import type { CardContext, CardPart } from "../../core/ui";

/** 마지막으로 누른 메모를 위로 올린다. 노트를 오가도 순서가 남도록 order를 카드 밖에 둔다. */
export class StackOrder implements CardPart {
	constructor(private readonly card: CardContext, private readonly order: Map<string, number>) {
		if (!order.has(card.id)) this.raise();
		card.el.addEventListener("pointerdown", () => this.raise(), true);
	}

	update(): void {
		this.card.el.setCssStyles({ zIndex: String(this.order.get(this.card.id) ?? 0) });
	}

	destroy(): void {
		// 닫은 메모를 다시 열면 다른 메모에 가려지지 않고 맨 위에 나오게 한다.
		if (this.card.memos.find(this.card.path, this.card.id)?.closed) this.order.delete(this.card.id);
	}

	private raise(): void {
		this.order.set(this.card.id, Math.max(0, ...this.order.values()) + 1);
		this.update();
	}
}
