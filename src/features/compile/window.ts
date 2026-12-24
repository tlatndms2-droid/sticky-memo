import { Notice, setIcon, TFile } from "obsidian";
import { COLORS } from "../../core/colors";
import type { NoteSurface } from "../../core/surface";
import { memoTitle, type Memo, type MemoColor } from "../../core/types";
import { draftFiles, type Draft, type Mode } from "./document";
import { PreviewSection, Rendered } from "./preview";
import { planPaths, saveDrafts, sourceLine, type SaveResult } from "./save";
import { makeSortable } from "./sort";

const WIDTH = 1020;
const HEIGHT = 826;
/** 편집기 가장자리와의 최소 간격 */
const EDGE = 8;
const NOTICE_TIME = 10_000;

const COLOR_KEYS = Object.keys(COLORS) as MemoColor[];
const MODES: [Mode, string][] = [["one", "하나의 md로 합치기"], ["each", "메모마다 개별 md"]];

let count = 0;

interface PickRow {
	el: HTMLElement;
	gripEl: HTMLElement;
	checkEl: HTMLInputElement;
	numberEl: HTMLElement;
	titleEl: HTMLElement;
}

/** compile md 창. 열 때마다 새로 만들고 닫으면 버린다. */
export class CompileWindow {
	/** 요소끼리 가리킬 때 쓰는 id의 앞부분. 창 두 개를 열어도 겹치지 않는다. */
	private readonly name = `sticky-memo-compile-${++count}`;
	private readonly el: HTMLElement;
	private readonly groupsEl: HTMLElement;
	private readonly modesEl: HTMLElement;
	private readonly countEl: HTMLElement;
	private readonly pickEl: HTMLElement;
	private readonly rowsEl: HTMLElement;
	private readonly filesEl: HTMLElement;
	private readonly makeEl: HTMLButtonElement;
	private readonly rows = new Map<string, PickRow>();
	private readonly sections = new Map<string, PreviewSection>();
	/** 파일마다 맨 위에 보이는 원본 링크 */
	private heads: Rendered[] = [];
	private readonly resizes: ResizeObserver;
	private readonly included: Set<string>;
	/** 이 창에서만 쓰는 순서. 메모의 실제 순서는 바꾸지 않는다. */
	private order: string[];
	private stopSort: (() => void) | null = null;
	private saving = false;

	constructor(readonly surface: NoteSurface, ids: string[], private mode: Mode, private readonly close: () => void) {
		this.included = new Set(ids);
		this.order = this.memos.map((memo) => memo.id);
		const { name } = this;
		this.el = surface.panelLayer.createDiv({ cls: "sticky-memo-compile", attr: { role: "dialog", tabindex: "-1", "aria-labelledby": name } });
		const header = this.el.createDiv({ cls: "sticky-memo-compile-header" });
		header.createSpan({ text: "compile md", attr: { id: name } });
		const closeEl = header.createEl("button", { attr: { "aria-label": "compile md 창 닫기" } });
		setIcon(closeEl, "x");
		closeEl.addEventListener("click", close);

		const body = this.el.createDiv({ cls: "sticky-memo-compile-body" });
		this.groupsEl = this.addLine(body, "묶음", `${name}-groups`);
		this.modesEl = this.addLine(body, "방식", `${name}-modes`);
		this.addGroups();
		this.addModes();

		const columns = body.createDiv({ cls: "sticky-memo-compile-columns" });
		this.pickEl = columns.createDiv({ cls: "sticky-memo-compile-pick", attr: { role: "group", "aria-labelledby": `${name}-pick` } });
		this.countEl = this.pickEl.createDiv({ cls: "sticky-memo-compile-count", attr: { id: `${name}-pick` } });
		this.rowsEl = this.pickEl.createDiv();
		columns.createSpan({ text: "만들어질 md 미리보기", attr: { id: `${name}-files`, hidden: "" } });
		this.filesEl = columns.createDiv({ cls: "sticky-memo-compile-files", attr: { role: "group", tabindex: "0", "aria-labelledby": `${name}-files` } });
		const move = (id: string, target: string, after: boolean) => this.moveNextTo(id, target, after);
		const sorting = { move, onStart: (stop: () => void) => (this.stopSort = stop), onEnd: () => ((this.stopSort = null), this.render()) };
		makeSortable(this.pickEl, { ...sorting, selector: ".sticky-memo-compile-row", ignore: "input" });
		makeSortable(this.filesEl, { ...sorting, selector: ".sticky-memo-compile-section", ignore: ".sticky-memo-compile-out" });

		this.makeEl = body.createEl("button", { cls: "sticky-memo-compile-make" });
		this.makeEl.addEventListener("click", () => void this.make());
		this.el.addEventListener("keydown", (event) => {
			// 한글을 조합하는 중의 Esc는 창을 닫으려는 것이 아니다.
			if (event.key !== "Escape" || event.isComposing) return;
			event.preventDefault();
			event.stopPropagation();
			close();
		});
		this.resizes = new ResizeObserver(() => this.place());
		if (surface.panelLayer.parentElement) this.resizes.observe(surface.panelLayer.parentElement);
		this.place();
		this.render();
		this.el.focus({ preventScroll: true });
	}

	destroy(): void {
		this.stopSort?.();
		this.resizes.disconnect();
		this.sections.forEach((section) => section.destroy());
		this.heads.forEach((head) => head.destroy());
		this.el.remove();
	}

	// ── 읽기 ──

	private get memos(): readonly Memo[] {
		return this.surface.memos.get(this.surface.path)?.memos ?? [];
	}

	/** 이 창의 순서로 늘어놓은 메모. 창을 연 뒤에 생긴 메모는 맨 뒤에 온다. */
	private get ordered(): Memo[] {
		const { memos, order } = this;
		const known = order.flatMap((id) => memos.find((memo) => memo.id === id) ?? []);
		return [...known, ...memos.filter((memo) => !order.includes(memo.id))];
	}

	/** 노트의 이름이 바뀌는 순간에는 잠깐 찾지 못할 수 있다. */
	private get note(): TFile | null {
		const file = this.surface.view.app.vault.getAbstractFileByPath(this.surface.path);
		return file instanceof TFile ? file : null;
	}

	private hasAll(memos: readonly Memo[]): boolean {
		return memos.length > 0 && memos.every((memo) => this.included.has(memo.id));
	}

	// ── 바꾸기 ──

	private include(memos: readonly Memo[], on: boolean): void {
		memos.forEach(({ id }) => (on ? this.included.add(id) : this.included.delete(id)));
		this.render();
	}

	private moveNextTo(id: string, target: string, after: boolean): void {
		const ids = this.ordered.map((memo) => memo.id).filter((one) => one !== id);
		const at = ids.indexOf(target);
		// 끄는 사이 다른 곳에서 지워진 메모
		if (at < 0 || !this.surface.memos.find(this.surface.path, id)) return;
		ids.splice(at + (after ? 1 : 0), 0, id);
		this.order = ids;
		this.render();
	}

	/** 미리보기에서는 빼 둔 메모를 건너뛰고 보이는 이웃과 자리를 바꾼다. */
	private onGripKey(event: KeyboardEvent, id: string, grip: HTMLElement, onlyIncluded: boolean): void {
		const step = event.key === "ArrowUp" ? -1 : event.key === "ArrowDown" ? 1 : 0;
		if (!step) return;
		event.preventDefault();
		const ids = this.ordered.map((memo) => memo.id).filter((one) => !onlyIncluded || this.included.has(one));
		const target = ids[ids.indexOf(id) + step];
		if (!target) return;
		this.moveNextTo(id, target, step > 0);
		grip.scrollIntoView({ block: "nearest" });
	}

	private async make(): Promise<void> {
		const { note } = this;
		const drafts = this.drafts(note);
		if (!note || !drafts.length || this.saving) return;
		this.saving = true;
		this.makeEl.disabled = true;
		const result = await saveDrafts(this.surface.view.app, note, drafts);
		this.saving = false;
		this.makeEl.disabled = false;
		this.report(result);
		if (!result.failed.length) return this.close();
		if (!this.el.isConnected) return;
		// 다시 눌렀을 때 이미 만든 것을 또 만들지 않게 실패한 메모만 남긴다.
		this.included.clear();
		this.include(result.failed.flatMap(({ draft }) => this.memos.filter((memo) => draft.sections.some((section) => section.id === memo.id))), true);
	}

	private report({ made, failed }: SaveResult): void {
		const names = (list: string[]) => list.map((name) => `· ${name}`).join("\n");
		const done = `md ${made.length}개를 만들었습니다. 메모는 그대로 남아 있습니다.\n${names(made)}`;
		if (!failed.length) {
			new Notice(done);
			return;
		}
		failed.forEach(({ draft, error }) => console.error("[sticky-memo]", `md를 만들지 못했습니다: ${draft.name}`, error));
		const lost = `md ${failed.length}개를 만들지 못했습니다. 메모는 그대로 남아 있으니 다시 시도해 주세요.\n${names(failed.map(({ draft }) => `${draft.name}.md`))}`;
		new Notice(made.length ? `${lost}\n\n${done}` : lost, NOTICE_TIME);
	}

	// ── 그리기 ──

	/** 끌거나 저장하는 동안에는 그리지 않는다. 그 사이 바뀐 것은 끝난 뒤에 그린다. */
	render(): void {
		if (this.stopSort || this.saving) return;
		const focused = this.el.ownerDocument.activeElement as HTMLElement | null;
		const hadFocus = this.el.contains(focused);
		this.renderGroups();
		this.modesEl.querySelectorAll("button").forEach((button, index) => button.setAttribute("aria-pressed", String(MODES[index]![0] === this.mode)));
		this.renderRows();
		this.renderFiles();
		// 자리를 옮기거나 사라진 버튼은 포커스를 잃으므로 되돌려 키보드로 이어서 쓸 수 있게 한다.
		if (hadFocus && !this.el.contains(this.el.ownerDocument.activeElement)) (this.el.contains(focused) ? focused! : this.el).focus({ preventScroll: true });
	}

	private addLine(parent: HTMLElement, label: string, id: string): HTMLElement {
		const line = parent.createDiv({ cls: "sticky-memo-compile-line", attr: { role: "group", "aria-labelledby": id } });
		line.createSpan({ text: label, attr: { id } });
		return line;
	}

	private groupOf(color: MemoColor | null): Memo[] {
		return this.memos.filter((memo) => !color || memo.color === color);
	}

	private addGroups(): void {
		[null, ...COLOR_KEYS].forEach((color) => {
			const chip = this.groupsEl.createEl("button", { attr: { "aria-label": `${color ? COLORS[color].name : "전체"} 넣기 / 빼기` } });
			if (color) chip.createEl("i").setCssStyles({ background: COLORS[color].header, borderColor: COLORS[color].accent });
			chip.createSpan();
			chip.addEventListener("click", () => this.include(this.groupOf(color), !this.hasAll(this.groupOf(color))));
		});
	}

	private renderGroups(): void {
		const chips = this.groupsEl.querySelectorAll("button");
		[null, ...COLOR_KEYS].forEach((color, index) => {
			const chip = chips[index]!;
			const memos = this.groupOf(color);
			chip.toggle(!color || memos.length > 0);
			chip.setAttribute("aria-pressed", String(this.hasAll(memos)));
			chip.lastElementChild!.setText(`${color ? COLORS[color].name : "전체"} ${memos.length}`);
		});
	}

	private addModes(): void {
		MODES.forEach(([mode, text]) =>
			this.modesEl.createEl("button", { text }).addEventListener("click", () => {
				this.mode = mode;
				this.render();
			}),
		);
	}

	private addRow(id: string): PickRow {
		// 줄 안의 첫 버튼이 아니라 체크 칸이 눌리도록 for를 적는다.
		const check = `${this.name}-${id}`;
		const el = createEl("label", { cls: "sticky-memo-compile-row", attr: { for: check, "data-id": id, title: "끌어서 순서 바꾸기" } });
		const gripEl = el.createEl("button", { cls: "sticky-memo-compile-grip" });
		setIcon(gripEl, "grip-vertical");
		gripEl.addEventListener("keydown", (event) => this.onGripKey(event, id, gripEl, false));
		const checkEl = el.createEl("input", { type: "checkbox", attr: { id: check } });
		checkEl.addEventListener("change", () => {
			this.include(this.memos.filter((memo) => memo.id === id), checkEl.checked);
			if (checkEl.checked) this.showSection(id);
		});
		const row = { el, gripEl, checkEl, numberEl: el.createEl("b"), titleEl: el.createSpan() };
		this.rows.set(id, row);
		return row;
	}

	private renderRows(): void {
		const memos = this.ordered;
		const ids = new Set(memos.map((memo) => memo.id));
		this.countEl.setText(`넣을 메모 ${memos.filter((memo) => this.included.has(memo.id)).length} / ${memos.length}`);
		this.rows.forEach((row, id) => {
			if (ids.has(id)) return;
			row.el.remove();
			this.rows.delete(id);
		});
		memos.forEach((memo, index) => {
			const row = this.rows.get(memo.id) ?? this.addRow(memo.id);
			const on = this.included.has(memo.id);
			row.el.setCssProps({ "--memo-body": COLORS[memo.color].body, "--memo-accent": COLORS[memo.color].accent });
			row.el.toggleClass("is-out", !on);
			row.gripEl.setAttribute("aria-label", `${index + 1}번 메모 순서 바꾸기, 위아래 화살표 키 사용`);
			row.checkEl.checked = on;
			row.numberEl.setText(`${index + 1}.`);
			row.titleEl.setText(memoTitle(memo));
			const current = this.rowsEl.children[index];
			if (current !== row.el) this.rowsEl.insertBefore(row.el, current ?? null);
		});
	}

	private drafts(note: TFile | null): Draft[] {
		return note ? draftFiles(note.basename, this.ordered, this.included, this.mode) : [];
	}

	private renderFiles(): void {
		const { note } = this;
		// 이름이 바뀌는 중이면 곧 다시 그리게 되므로 보이던 것을 그대로 둔다.
		if (!note && this.memos.length) return;
		const drafts = this.drafts(note);
		const paths = note ? planPaths(note, drafts) : [];
		const top = this.filesEl.scrollTop;
		const shown = new Set(drafts.flatMap((draft) => draft.sections.map((section) => section.id)));
		this.sections.forEach((section, id) => {
			if (shown.has(id)) return;
			section.destroy();
			this.sections.delete(id);
		});
		this.heads.splice(drafts.length).forEach((head) => head.destroy());
		this.filesEl.replaceChildren(...drafts.flatMap((draft, index) => this.drawFile(draft, index, note!, paths[index]!)));
		if (!drafts.length) this.filesEl.createEl("p", { text: this.memos.length ? "넣을 메모를 골라 주세요." : "이 노트에 메모가 없습니다." });
		this.filesEl.scrollTop = top;
		this.makeEl.toggle(drafts.length > 0);
		this.makeEl.setText(`md ${drafts.length}개 만들기`);
	}

	private drawFile(draft: Draft, index: number, note: TFile, path: string): HTMLElement[] {
		const name = createDiv({ cls: "sticky-memo-compile-name" });
		setIcon(name.createSpan(), "file-text");
		name.createSpan({ text: path.split("/").at(-1)! });
		const page = createDiv({ cls: "sticky-memo-compile-page" });
		const head = (this.heads[index] ??= new Rendered(this.surface, createDiv()));
		void head.show(sourceLine(this.surface.view.app, note, path));
		page.append(head.el);
		draft.sections.forEach(({ id, title, text }, at) => {
			if (at) page.createEl("hr");
			const section = this.sections.get(id) ?? this.addSection(id);
			void section.show(title, text);
			page.append(section.el);
		});
		return [name, page];
	}

	private addSection(id: string): PreviewSection {
		const section = new PreviewSection(this.surface, id, () => this.include(this.memos.filter((memo) => memo.id === id), false));
		section.gripEl.addEventListener("keydown", (event) => this.onGripKey(event, id, section.gripEl, true));
		this.sections.set(id, section);
		return section;
	}

	/** 방금 넣은 메모가 미리보기에서 바로 보이게 한다. */
	private showSection(id: string): void {
		const section = this.sections.get(id);
		if (section) this.filesEl.scrollTop += section.el.getBoundingClientRect().top - this.filesEl.getBoundingClientRect().top - 16;
	}

	private place(): void {
		const { width, height } = this.surface.viewport;
		const w = Math.max(0, Math.min(WIDTH, width - EDGE * 2));
		const h = Math.max(0, Math.min(HEIGHT, height - EDGE * 2));
		this.el.setCssStyles({ width: `${w}px`, height: `${h}px`, left: `${(width - w) / 2}px`, top: `${(height - h) / 2}px` });
	}
}
