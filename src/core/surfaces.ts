import { MarkdownView, TFile, type App, type Plugin, type TAbstractFile } from "obsidian";
import { Memos } from "./memos";
import { NoteSurface } from "./surface";
import { isLivePreview, UiSlots } from "./ui";

/** 옵시디언 밖에서 이름을 바꾸면 삭제와 생성으로 나뉘어 온다. 이 시간 안에 짝이 맞으면 이름 바꾸기로 본다. */
const RENAME_WINDOW = 10_000;

interface Seen {
	path: string;
	stamp: string;
	at: number;
}

/** 이름을 바꿔도 그대로인 값. 복사한 파일은 만든 때가 달라 구분된다. */
const stampOf = ({ stat }: TFile) => `${stat.ctime}:${stat.mtime}:${stat.size}`;

/** 열린 모든 md 화면에 메모를 붙이고, md의 이름 바꾸기와 삭제를 메모에 전한다. */
export class Surfaces {
	private readonly byView = new Map<MarkdownView, NoteSurface>();
	private deleted: Seen[] = [];
	private created: Seen[] = [];

	constructor(private readonly app: App, private readonly memos: Memos, private readonly slots: UiSlots) {}

	/** 지금 쓰고 있는 md 화면. 명령어가 어느 노트에 적용될지 정할 때 쓴다. */
	get active(): NoteSurface | null {
		const view = this.app.workspace.getActiveViewOfType(MarkdownView);
		return (view && this.byView.get(view)) ?? null;
	}

	/** 메모가 아닌 설정이 바뀌었을 때 열린 화면을 모두 다시 그린다. */
	render(): void {
		this.byView.forEach((surface) => surface.render());
	}

	start(plugin: Plugin): void {
		const { workspace, vault } = this.app;
		plugin.registerEvent(this.memos.onChange((path) => this.byView.forEach((surface) => surface.path === path && surface.render())));
		plugin.registerEvent(workspace.on("quit", (tasks) => tasks.addPromise(this.memos.flush())));
		plugin.register(() => this.stop());
		workspace.onLayoutReady(() => {
			plugin.registerEvent(workspace.on("layout-change", () => this.sync()));
			plugin.registerEvent(workspace.on("file-open", () => this.sync()));
			plugin.registerEvent(workspace.on("active-leaf-change", () => this.sync()));
			plugin.registerEvent(vault.on("rename", (file, from) => this.onRename(file, from)));
			plugin.registerEvent(vault.on("delete", (file) => this.onDelete(file)));
			plugin.registerEvent(vault.on("create", (file) => this.onCreate(file)));
			plugin.registerDomEvent(window, "focus", () => void this.memos.refresh());
			this.sync();
		});
	}

	private stop(): void {
		this.byView.forEach((surface) => surface.destroy());
		this.byView.clear();
		void this.memos.flush();
	}

	private sync(): void {
		const views = new Map<MarkdownView, string>();
		this.app.workspace.iterateAllLeaves(({ view }) => {
			if (view instanceof MarkdownView && view.file && isLivePreview(view)) views.set(view, view.file.path);
		});
		[...this.byView].forEach(([view, surface]) => {
			if (views.get(view) === surface.path && surface.isAttached) return;
			surface.destroy();
			this.byView.delete(view);
		});
		views.forEach((path, view) => !this.byView.has(view) && this.attach(view, path));
		this.memos.keepOnly(new Set(views.values()));
	}

	private attach(view: MarkdownView, path: string): void {
		const surface = NoteSurface.attach(view, path, this.memos, this.slots);
		if (!surface) return;
		this.byView.set(view, surface);
		this.memos.load(path).catch((error) => this.memos.report("메모를 불러오지 못했습니다. 메모 파일은 바꾸지 않았습니다.", error));
	}

	private rename(from: string, to: string): void {
		this.byView.forEach((surface) => surface.path === from && (surface.path = to));
		this.memos.renameNote(from, to);
	}

	private onRename(file: TAbstractFile, from: string): void {
		if (file instanceof TFile && file.extension === "md") this.rename(from, file.path);
	}

	private onDelete(file: TAbstractFile): void {
		if (!(file instanceof TFile) || file.extension !== "md") return;
		const seen = { path: file.path, stamp: stampOf(file), at: Date.now() };
		const twin = this.takeTwin(this.created, seen);
		if (twin) this.adopt(seen.path, twin.path);
		else {
			this.deleted.push(seen);
			this.mark(file.path, true);
		}
	}

	private onCreate(file: TAbstractFile): void {
		if (!(file instanceof TFile) || file.extension !== "md") return;
		const seen = { path: file.path, stamp: stampOf(file), at: Date.now() };
		const twin = this.takeTwin(this.deleted, seen);
		if (twin) this.adopt(twin.path, seen.path);
		else {
			this.created.push(seen);
			this.mark(file.path, false);
		}
	}

	private takeTwin(list: Seen[], seen: Seen): Seen | undefined {
		this.deleted = this.deleted.filter((item) => seen.at - item.at < RENAME_WINDOW);
		this.created = this.created.filter((item) => seen.at - item.at < RENAME_WINDOW);
		const twin = list.find((item) => item.stamp === seen.stamp && item.path !== seen.path && seen.at - item.at < RENAME_WINDOW);
		if (twin) list.splice(list.indexOf(twin), 1);
		return twin;
	}

	private adopt(from: string, to: string): void {
		this.rename(from, to);
		this.mark(to, false);
	}

	private mark(path: string, deleted: boolean): void {
		this.memos.markNote(path, deleted).catch((error) => this.memos.report("노트가 삭제되거나 돌아온 것을 메모에 적지 못했습니다.", error));
	}
}
