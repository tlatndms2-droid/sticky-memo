import { Notice, setIcon } from "obsidian";
import type { CardContext, CardPart } from "../../core/ui";
import type StickyMemoPlugin from "../../main";
import { findSource } from "./find";
import { clearAllMarks, clearMarks, editorView, showSentence } from "./goto";
import { markField } from "./highlight";

// C 원문으로: 원래 문장으로 이동하고 강조
export function registerSource(plugin: StickyMemoPlugin): void {
	plugin.registerEditorExtension(markField);
	plugin.slots.cardParts.push(sourceButton);
	plugin.register(clearAllMarks);
}

function sourceButton(card: CardContext): CardPart {
	let button: HTMLButtonElement | null = null;
	const show = (lost: boolean) => {
		if (!button) return;
		button.empty();
		setIcon(button.createSpan({ cls: "sticky-memo-source-icon" }), "corner-up-left");
		button.createSpan({ text: lost ? "원문을 찾을 수 없음" : "원문으로" });
		button.toggleClass("is-lost", lost);
	};
	return {
		update() {
			// 드래그로 만든 메모에만 붙인다. 빈 자리는 카드가 숨긴다.
			if (button || !card.memo.source) return;
			button = card.footerEl.createEl("button", { cls: "sticky-memo-source", attr: { title: `원래 문장: ${card.memo.source.text}` } });
			button.addEventListener("click", () => show(!goToSource(card)));
			show(false);
		},
	};
}

/** 문장을 못 찾으면 이동도 고정도 하지 않고 false를 돌려준다. */
function goToSource(card: CardContext): boolean {
	const { surface, memo } = card;
	clearMarks(surface);
	const range = memo.source && findSource(editorView(surface).state.doc.toString(), memo.source);
	if (!range) {
		new Notice("원래 문장이 바뀌었거나 지워져 찾을 수 없습니다. 메모는 그대로 남아 있습니다.");
		return false;
	}
	if (!memo.pinned) {
		pinHere(card);
		new Notice("메모를 고정하고 원문으로 이동했습니다. 핀을 빼면 원래 자리로 돌아갑니다.");
	}
	showSentence(surface, card.memo, range).catch((error) => card.memos.report("원문으로 이동하지 못했습니다.", error));
	return true;
}

/** 지금 보이는 자리에 고정한다. 화면 위아래로 걸친 메모는 안쪽으로 당긴다. */
function pinHere({ surface, memo, memos, path, id }: CardContext): void {
	const spot = surface.screenSpot(memo);
	const lowest = Math.max(0, surface.viewport.height - memo.h);
	memos.pin(path, [{ id, at: { x: Math.round(spot.x), y: Math.round(Math.min(Math.max(0, spot.y), lowest)) } }]);
}
