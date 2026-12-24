import { Component, MarkdownRenderer, setIcon } from "obsidian";
import type { NoteSurface } from "../../core/surface";

/** 마크다운으로 그린 글 하나. 글이 그대로면 다시 그리지 않아 화면이 깜박이거나 튀지 않는다. */
export class Rendered {
	private component: Component | null = null;
	private key: string | null = null;

	constructor(private readonly surface: NoteSurface, readonly el: HTMLElement) {
		el.addClasses(["markdown-rendered", "sticky-memo-compile-text"]);
	}

	async show(text: string): Promise<void> {
		const { path, view, memos } = this.surface;
		const key = `${path}\n${text}`;
		if (key === this.key) return;
		this.key = key;
		this.component?.unload();
		const component = (this.component = new Component());
		component.load();
		const drawn = createDiv();
		if (!this.el.hasChildNodes()) this.el.append(drawn);
		try {
			await MarkdownRenderer.render(view.app, text, drawn, path, component);
		} catch (error) {
			drawn.setText(text);
			memos.report("마크다운 모양으로 그리지 못해 글 그대로 보입니다.", error);
		}
		if (this.component !== component) return drawn.remove();
		// 미리보기의 링크와 체크 칸은 누를 수 없으므로 Tab 키로도 들어가지 않게 한다.
		drawn.querySelectorAll<HTMLElement>("a, input, button, summary, [tabindex]").forEach((el) => (el.tabIndex = -1));
		this.el.replaceChildren(drawn);
	}

	destroy(): void {
		this.component?.unload();
		this.component = null;
		this.el.remove();
	}
}

/** 미리보기 안의 메모 하나 */
export class PreviewSection {
	readonly el: HTMLElement;
	readonly gripEl: HTMLElement;
	private readonly outEl: HTMLElement;
	private readonly text: Rendered;

	constructor(surface: NoteSurface, id: string, onOut: () => void) {
		this.el = createEl("section", { cls: "sticky-memo-compile-section", attr: { "data-id": id, title: "끌어서 순서 바꾸기" } });
		this.gripEl = this.el.createEl("button", { cls: "sticky-memo-compile-grip" });
		setIcon(this.gripEl, "grip-vertical");
		this.outEl = this.el.createEl("button", { cls: "sticky-memo-compile-out" });
		setIcon(this.outEl.createSpan(), "x");
		this.outEl.createSpan({ text: "빼기" });
		this.outEl.addEventListener("click", onOut);
		this.text = new Rendered(surface, this.el.createDiv());
	}

	show(title: string, text: string): Promise<void> {
		this.gripEl.setAttribute("aria-label", `${title} 순서 바꾸기, 위아래 화살표 키 사용`);
		this.outEl.setAttribute("aria-label", `${title} 빼기`);
		return this.text.show(text);
	}

	destroy(): void {
		this.text.destroy();
		this.el.remove();
	}
}
