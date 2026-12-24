import { Component, MarkdownRenderer, type App } from "obsidian";
import type { Memos } from "../../core/memos";
import type { Memo } from "../../core/types";

/** 삭제한 때를 휴지통에 적는 말로 바꾼다. */
export function deletedText(at: string | undefined): string {
	if (!at) return "";
	const date = new Date(at);
	const now = new Date();
	if (now.getTime() - date.getTime() < 60_000) return "방금 삭제";
	if (date.toDateString() === now.toDateString()) return "오늘 삭제";
	const year = date.getFullYear() === now.getFullYear() ? "" : `${date.getFullYear()}년 `;
	return `${year}${date.getMonth() + 1}월 ${date.getDate()}일 삭제`;
}

/** 휴지통에서 펼쳐 본 메모의 내용. 읽기만 한다. */
export class Peek extends Component {
	readonly el = createDiv({ cls: "sticky-memo-trash-body markdown-rendered" });

	constructor(private readonly app: App, private readonly memos: Memos, private readonly path: string, readonly memo: Readonly<Memo>) {
		super();
		// 링크를 눌러도 창이 옮겨 가지 않게 한다.
		this.el.addEventListener("click", (event) => (event.target as HTMLElement).closest("a.internal-link") && event.preventDefault());
		this.load();
	}

	onload(): void {
		const text = this.memo.text.split("\n").slice(1).join("\n");
		if (!text.trim()) {
			this.el.setText("제목 아래에 쓴 내용이 없습니다.");
			return;
		}
		MarkdownRenderer.render(this.app, text, this.el, this.path, this)
			.then(() => this.el.querySelectorAll("input").forEach((input) => (input.disabled = true)))
			.catch((error) => {
				this.el.setText(text);
				this.memos.report("메모를 마크다운 모양으로 그리지 못해 글 그대로 보입니다.", error);
			});
	}
}
