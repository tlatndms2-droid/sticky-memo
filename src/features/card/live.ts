import type { Extension } from "@codemirror/state";
import { EditorView, placeholder, type ViewUpdate } from "@codemirror/view";
import type { App, Component, Editor, TFile } from "obsidian";
import { memoBody, type Point } from "../../core/types";
import type { CardContext } from "../../core/ui";
import type { MemoInput } from "./input";

/** 옵시디언 안의 편집기에서 여기서 쓰는 부분. 공개된 API가 아니라 옵시디언이 바뀌면 달라질 수 있다. */
interface LiveEditor extends Component {
	readonly cm: EditorView;
	readonly editor: Editor;
	readonly editorEl: HTMLElement;
	parseFrontmatter: boolean;
	sourceMode: boolean;
	set(text: string, clear: boolean): void;
	destroy(): void;
	buildLocalExtensions(): Extension[];
	onUpdate(update: ViewUpdate, changed: boolean): void;
}

/** 편집기가 자기가 놓인 화면으로 여기는 것 */
interface Owner {
	app: App;
	readonly file: TFile | null;
	editor?: Editor;
	editMode?: LiveEditor;
	hoverPopover: null;
	getMode(): "source";
	syncScroll(): void;
	onMarkdownScroll(): void;
}

type EditorClass = new (app: App, containerEl: HTMLElement, owner: Owner) => LiveEditor;

interface Embed extends Component {
	editable: boolean;
	showEditor(): void;
	editMode?: LiveEditor;
}

type AppWithEmbeds = App & { embedRegistry: { embedByExtension: { md(context: { app: App; containerEl: HTMLElement }, file: TFile | null, subpath: string): Embed } } };

/** 입력하다가 잠깐 여는 창. 여기로 포커스가 가도 입력을 끝내지 않는다. */
const OVERLAY = ".modal-container, .menu, .suggestion-container, .popover";

let editorClass: EditorClass | null = null;

/** 편집기 클래스는 따로 내주지 않아, 노트를 끼워 넣을 때 쓰는 편집기를 하나 만들어 그 부모를 얻는다. */
function findEditorClass(app: App): EditorClass {
	if (editorClass) return editorClass;
	const embed = (app as AppWithEmbeds).embedRegistry.embedByExtension.md({ app, containerEl: createDiv() }, null, "");
	embed.load();
	try {
		embed.editable = true;
		embed.showEditor();
		const found = Object.getPrototypeOf(Object.getPrototypeOf(embed.editMode)).constructor as EditorClass;
		if (typeof found.prototype.buildLocalExtensions !== "function" || typeof found.prototype.set !== "function") throw new Error("편집기의 구조가 다릅니다.");
		return (editorClass = found);
	} finally {
		embed.unload();
	}
}

/** 노트와 같은 라이브 프리뷰로 메모 글을 고치는 입력창. 글자를 칠 때마다 넘겨 두므로 어떻게 닫혀도 쓰던 글이 남는다. */
export class LiveInput implements MemoInput {
	private readonly el: HTMLElement;
	private readonly doc: Document;
	private readonly live: LiveEditor;
	private readonly owner: Owner;
	/** 마지막으로 보이거나 넘긴 메모의 글. 다른 곳에서 바뀐 것을 가려낼 때 쓴다. */
	private known: string;
	/** 처음 띄울 때 편집기가 첫 줄을 보이려고 노트까지 스크롤하지 않게 한다. */
	private starting = true;
	private setting = false;
	private closed = false;

	constructor(private readonly card: CardContext, private readonly onDone: () => void, at: Point | null) {
		const { app } = card.surface.view;
		const Base = findEditorClass(app);
		const input = this;
		class CardEditor extends Base {
			/** 노트의 되돌리기 기록을 메모에 불러오지 않게 글을 넣는 동안에는 경로를 비운다. */
			get path(): string {
				return input.setting ? "" : card.path;
			}
			saveHistory(): void {}
			override buildLocalExtensions(): Extension[] {
				return [...super.buildLocalExtensions(), placeholder("메모 내용"), EditorView.scrollHandler.of(() => input.starting)];
			}
			/** 다른 플러그인이 노트를 고친 것으로 여기지 않게 원래의 편집 알림은 보내지 않는다. */
			override onUpdate(update: ViewUpdate): void {
				if (update.docChanged && !input.setting) input.save(update.state.doc.toString());
			}
		}
		this.el = createDiv({ cls: "sticky-memo-input sticky-memo-live" });
		this.owner = { app, get file() { return app.vault.getFileByPath(card.path); }, hoverPopover: null, getMode: () => "source", syncScroll: () => undefined, onMarkdownScroll: () => undefined };
		this.known = card.memo.text;
		card.bodyEl.after(this.el);
		this.doc = this.el.doc;
		try {
			this.live = new CardEditor(app, this.el, this.owner);
			this.owner.editMode = this.live;
			this.owner.editor = this.live.editor;
			this.live.parseFrontmatter = false;
			this.live.sourceMode = false;
			this.live.load();
			this.show(memoBody(card.memo), true);
		} catch (error) {
			this.el.remove();
			throw error;
		}
		this.el.addEventListener("focusout", this.onFocusOut);
		this.el.addEventListener("keydown", this.onKeyDown);
		["keydown", "compositionstart", "pointerdown"].forEach((type) => this.el.addEventListener(type, () => (this.starting = false), true));
		this.doc.addEventListener("pointerdown", this.onPointerDown, true);
		const { cm } = this.live;
		cm.dispatch({ selection: { anchor: at ? cm.posAtCoords(at, false) : cm.state.doc.length } });
		this.focus();
	}

	focus(): void {
		this.live.cm.focus();
	}

	sync(): void {
		const { memo } = this.card;
		if (this.live.cm.composing || memo.text === this.known) return;
		this.known = memo.text;
		this.show(memoBody(memo), false);
	}

	destroy(): void {
		// 아래에서 글을 저장하면 카드가 다시 그려지며 여기로 또 들어올 수 있다.
		if (this.closed) return;
		this.closed = true;
		this.catchUp();
		this.el.removeEventListener("focusout", this.onFocusOut);
		this.doc.removeEventListener("pointerdown", this.onPointerDown, true);
		const { workspace } = this.owner.app;
		// 없어진 편집기에 명령이 가지 않게 한다. 비워 두면 옵시디언이 지금 노트를 쓴다.
		if ((workspace.activeEditor as unknown) === this.owner) workspace.activeEditor = null;
		this.live.unload();
		this.live.destroy();
		this.el.remove();
	}

	/** 편집기는 조합 중인 글자를 조금 늦게 받아 적는다. 그사이 메모가 닫혀도 마지막 글자가 남게 먼저 받아 적는다. */
	private catchUp(): void {
		const { observer } = this.live.cm as unknown as { observer?: { forceFlush?(): void; flush?(): void } };
		observer?.forceFlush?.();
		observer?.flush?.();
	}

	private show(text: string, clear: boolean): void {
		this.setting = true;
		try {
			this.live.set(text, clear);
		} finally {
			this.setting = false;
		}
	}

	private save(text: string): void {
		this.known = text;
		if (this.card.memos.find(this.card.path, this.card.id)) this.card.memos.update(this.card.path, this.card.id, { text });
	}

	private readonly onKeyDown = (event: KeyboardEvent) => {
		event.stopPropagation();
		const isVim = (this.owner.app.vault as unknown as { getConfig(key: string): unknown }).getConfig("vimMode") === true;
		// 한글을 조합하는 중의 Esc는 조합만 끝내고, vim에서는 모드를 바꾸는 키다.
		if (event.key === "Escape" && !event.isComposing && !isVim) this.onDone();
	};

	private readonly onFocusOut = () => {
		// 조합하던 글자가 편집기에 들어온 뒤에 닫는다.
		window.setTimeout(() => {
			const { activeElement } = this.doc;
			// 다른 프로그램으로 잠깐 옮겨 간 것이면 포커스가 그대로 있으므로 돌아와서 이어 쓰게 둔다.
			if (!this.el.isConnected || this.el.contains(activeElement) || activeElement?.closest(OVERLAY)) return;
			this.onDone();
		});
	};

	/** 창을 거쳐 포커스를 잃은 뒤에도 바깥을 누르면 입력을 끝낸다. */
	private readonly onPointerDown = (event: PointerEvent) => {
		const target = event.target as HTMLElement;
		if (this.card.el.contains(target) || target.closest(OVERLAY) || this.el.contains(this.doc.activeElement)) return;
		this.onDone();
	};
}
