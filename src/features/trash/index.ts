import { debounce } from "obsidian";
import type { ListPanel } from "../../core/ui";
import type StickyMemoPlugin from "../../main";
import { Orphans } from "./orphans";
import { TrashWithUndo } from "./undo";
import { TrashView } from "./view";

/** 폴더째 지우거나 되살릴 때 노트마다 다시 읽지 않도록 모아서 읽는 시간 */
const RELOAD_DELAY = 300;

// E 휴지통: 되돌리기, 복구, 완전 삭제, 삭제된 노트의 메모
export function registerTrash(plugin: StickyMemoPlugin): void {
	const { app, memos, slots } = plugin;
	const views = new Map<ListPanel, TrashView>();
	const panels = new Set<ListPanel>();
	const undo = new TrashWithUndo(app, memos);
	let shownCount = 0;

	const livePanels = () => {
		panels.forEach((panel) => !panel.surface.panelLayer.isConnected && panels.delete(panel));
		return [...panels];
	};
	const orphans = new Orphans(memos, () => {
		views.forEach((view) => view.refresh());
		if (orphans.count === shownCount) return;
		shownCount = orphans.count;
		// 목록을 다시 그리게 할 통로가 메모의 변경 알림뿐이라, 숨김 상태를 그대로 다시 넣어 버튼의 개수를 맞춘다.
		new Set(livePanels().map((panel) => panel.surface.path)).forEach((path) => memos.setHidden(path, memos.isHidden(path)));
	});

	slots.trash = (path, ids) => undo.trash(path, ids);
	slots.cardMenu.push((menu, card) => {
		menu.addItem((item) => item.setIcon("trash-2").setTitle("삭제").onClick(() => undo.trash(card.path, [card.id])));
	});
	slots.listFooter.push({
		order: 20,
		icon: "trash-2",
		label: (panel) => {
			panels.add(panel);
			orphans.loadIfStale();
			return `휴지통 ${(memos.get(panel.surface.path)?.trash.length ?? 0) + orphans.count}`;
		},
		onClick: (panel) => {
			views.set(panel, new TrashView(panel, orphans, () => views.delete(panel)));
			// 다른 기기에서 동기화된 것까지 보이도록 열 때마다 새로 읽는다.
			void orphans.load();
		},
	});

	const reload = debounce(() => {
		if (livePanels().length) orphans.loadIfStale();
	}, RELOAD_DELAY, true);
	const onVaultChange = () => {
		orphans.invalidate();
		reload();
	};
	plugin.registerEvent(memos.onChange((path) => {
		views.forEach((view) => view.panel.surface.path === path && view.refresh());
	}));
	// 옵시디언이 켜지는 동안에는 모든 파일에 만들기 알림이 오므로 다 켜진 뒤부터 듣는다.
	app.workspace.onLayoutReady(() => {
		plugin.registerEvent(app.vault.on("delete", onVaultChange));
		plugin.registerEvent(app.vault.on("create", (file) => {
			undo.noteCreated(file.path);
			onVaultChange();
		}));
		plugin.registerEvent(app.vault.on("rename", onVaultChange));
	});
	plugin.register(() => {
		reload.cancel();
		undo.dismiss();
		views.forEach((view) => view.close());
	});
}
