import { Scope } from "obsidian";
import { memoBody } from "../../core/types";
import type { CardContext } from "../../core/ui";
import type { MemoInput } from "./input";

/** 마크다운을 글자 그대로 고치는 기본 입력창. 글자를 칠 때마다 넘겨 두므로 어떻게 닫혀도 쓰던 글이 남는다. */
export class PlainInput implements MemoInput {
	private readonly input: HTMLTextAreaElement;
	/** 부모가 없는 단축키 묶음. 입력 중에 굵게 같은 단축키가 본문 편집기로 가지 않게 한다. */
	private readonly scope = new Scope();
	/** 마지막으로 보이거나 넘긴 메모의 글 */
	private known: string;
	private composing = false;

	constructor(private readonly card: CardContext, private readonly onDone: () => void) {
		this.input = createEl("textarea", { cls: "sticky-memo-input", attr: { placeholder: "메모 내용" } });
		this.known = card.memo.text;
		this.input.value = memoBody(card.memo);
		card.bodyEl.after(this.input);
		this.input.addEventListener("focus", this.holdKeys);
		this.input.addEventListener("blur", this.onBlur);
		this.input.addEventListener("input", () => {
			this.known = this.input.value;
			card.memos.update(card.path, card.id, { text: this.known });
		});
		this.input.addEventListener("compositionstart", () => (this.composing = true));
		this.input.addEventListener("compositionend", () => (this.composing = false));
		this.input.addEventListener("keydown", (event) => {
			event.stopPropagation();
			// 한글을 조합하는 중의 Esc는 조합만 끝낸다.
			if (event.key === "Escape" && !event.isComposing) this.onDone();
		});
		this.focus();
	}

	focus(): void {
		this.input.focus({ preventScroll: true });
	}

	/** 다른 창이나 기기에서 이 메모의 글이 바뀌었을 때만 입력창에 옮긴다. 커서 자리는 지킨다. */
	sync(): void {
		const { memo } = this.card;
		if (this.composing || memo.text === this.known) return;
		this.known = memo.text;
		const { selectionStart, selectionEnd, scrollTop } = this.input;
		this.input.value = memoBody(memo);
		this.input.setSelectionRange(selectionStart, selectionEnd);
		this.input.scrollTop = scrollTop;
	}

	destroy(): void {
		this.input.removeEventListener("blur", this.onBlur);
		this.releaseKeys();
		this.input.remove();
	}

	private readonly holdKeys = () => {
		const { keymap } = this.card.surface.view.app;
		keymap.popScope(this.scope);
		keymap.pushScope(this.scope);
	};

	private readonly releaseKeys = () => this.card.surface.view.app.keymap.popScope(this.scope);

	private readonly onBlur = () => {
		this.releaseKeys();
		// 다른 프로그램으로 잠깐 옮겨 간 것이면 돌아와서 이어 쓰게 둔다.
		if (this.input.doc.activeElement !== this.input) this.onDone();
	};
}
