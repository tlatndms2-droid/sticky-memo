import { Component, Keymap, MarkdownRenderer } from "obsidian";
import { memoBody, type Point } from "../../core/types";
import type { CardContext, CardPart } from "../../core/ui";
import { openInput, type MemoInput } from "./input";
import { toggleTask } from "./tasks";

/** 눌렀을 때 자기 할 일이 있어 입력 상태로 바꾸지 않는 것 */
const INTERACTIVE = "a.external-link, button, input, select, textarea, summary, audio, video, iframe, .callout-fold, .collapse-indicator";

/** 메모 글을 마크다운으로 그리고, 누르면 입력창으로 바꾼다. */
export class MemoBody implements CardPart {
	private rendered: Component | null = null;
	private renderedKey: string | null = null;
	private editor: MemoInput | null = null;

	constructor(private readonly card: CardContext) {
		card.bodyEl.addClass("markdown-rendered");
		card.bodyEl.addEventListener("click", (event) => this.onClick(event));
		card.bodyEl.addEventListener("auxclick", (event) => event.button === 1 && this.openLink(event));
		card.el.addEventListener("sticky-memo:edit", () => this.edit());
	}

	update(): void {
		if (this.editor && this.card.memo.folded) this.stopEditing();
		else if (this.editor) this.editor.sync();
		else this.render();
	}

	destroy(): void {
		this.editor?.destroy();
		this.editor = null;
		this.rendered?.unload();
	}

	private edit(at: Point | null = null): void {
		if (this.editor) return this.editor.focus();
		const { memos, memo, path, id, bodyEl } = this.card;
		if (memo.folded) memos.update(path, id, { folded: false });
		bodyEl.hide();
		this.editor = openInput(this.card, () => this.stopEditing(), at);
	}

	private stopEditing(): void {
		this.editor?.destroy();
		this.editor = null;
		this.card.bodyEl.show();
		this.render();
	}

	private render(): void {
		const { memo, path, bodyEl, memos, surface } = this.card;
		const key = `${path}\n${memo.text}`;
		if (key === this.renderedKey) return;
		this.renderedKey = key;
		this.rendered?.unload();
		const component = (this.rendered = new Component());
		component.load();
		const text = memoBody(memo);
		const old = [...bodyEl.childNodes];
		const { scrollTop } = bodyEl;
		const el = bodyEl.createDiv();
		if (!text.trim()) {
			old.forEach((node) => node.remove());
			el.addClass("sticky-memo-placeholder");
			el.setText("눌러서 내용 쓰기");
			return;
		}
		// 새로 그린 뒤에 바꿔야 체크할 때 깜박이거나 스크롤이 맨 위로 튀지 않는다.
		MarkdownRenderer.render(surface.view.app, text, el, path, component)
			.catch((error) => {
				el.setText(text);
				memos.report("메모를 마크다운 모양으로 그리지 못해 글 그대로 보입니다.", error);
			})
			.finally(() => {
				old.forEach((node) => node.remove());
				bodyEl.scrollTop = scrollTop;
			});
	}

	private onClick(event: MouseEvent): void {
		const target = event.target as HTMLElement;
		if (target.matches("input.task-list-item-checkbox")) return this.toggleCheckbox(target as HTMLInputElement);
		if (this.openLink(event) || target.closest(INTERACTIVE)) return;
		// 글을 드래그해 복사하려는 것이면 그대로 둔다.
		const selection = target.win.getSelection();
		if (selection && !selection.isCollapsed && this.card.bodyEl.contains(selection.anchorNode)) return;
		event.preventDefault();
		this.edit({ x: event.clientX, y: event.clientY });
	}

	private openLink(event: MouseEvent): boolean {
		const link = (event.target as HTMLElement).closest("a.internal-link");
		const href = link?.getAttribute("data-href");
		if (!href) return false;
		event.preventDefault();
		const { surface, path, memos } = this.card;
		surface.view.app.workspace.openLinkText(href, path, Keymap.isModEvent(event)).catch((error) => memos.report("링크한 노트를 열지 못했습니다.", error));
		return true;
	}

	private toggleCheckbox(box: HTMLInputElement): void {
		const { memos, memo, path, id, bodyEl } = this.card;
		const boxes = [...bodyEl.querySelectorAll("input.task-list-item-checkbox")].filter((el) => !el.closest(".internal-embed"));
		const index = boxes.indexOf(box);
		const text = index < 0 ? null : toggleTask(memo.text, index, boxes.length, box.checked);
		// 어느 줄인지 확실하지 않으면 엉뚱한 줄을 고치지 않고 표시만 되돌린다.
		if (text === null) box.checked = !box.checked;
		else memos.update(path, id, { text });
	}
}
