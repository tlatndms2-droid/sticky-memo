import { Notice } from "obsidian";
import type { NoteSurface } from "../../core/surface";
import type { ListPanel } from "../../core/ui";
import type StickyMemoPlugin from "../../main";
import type { Mode } from "./document";
import { CompileWindow } from "./window";

const ICON = "file-text";

/** 고른 메모가 있으면 그 메모, 없으면 목록에 보이는 메모 */
const idsFrom = ({ selectedIds, visibleIds }: ListPanel) => (selectedIds.length ? selectedIds : visibleIds);

// D compile md: 고르기, 미리보기, 순서, 새 md 만들기
export function registerCompile(plugin: StickyMemoPlugin): void {
	const windows = new Map<NoteSurface, CompileWindow>();

	const close = (surface: NoteSurface) => {
		windows.get(surface)?.destroy();
		windows.delete(surface);
	};
	const open = (surface: NoteSurface, ids: string[], mode: Mode) => {
		if (!ids.length) {
			new Notice(surface.memos.get(surface.path) ? "md로 만들 메모가 없습니다." : "이 노트의 메모를 아직 불러오지 못했습니다.");
			return;
		}
		close(surface);
		// 저장하는 사이 창을 새로 열었으면 새 창을 닫지 않는다.
		const opened: CompileWindow = new CompileWindow(surface, ids, mode, () => windows.get(surface) === opened && close(surface));
		windows.set(surface, opened);
	};
	const closeAll = () => [...windows.keys()].forEach(close);
	const renderAll = () => windows.forEach((opened) => opened.render());
	// 같은 알림을 받는 화면 정리가 이 함수보다 늦게 불리므로, 그것이 끝난 뒤에 확인한다.
	const prune = () => queueMicrotask(() => [...windows.keys()].filter((surface) => !surface.panelLayer.isConnected).forEach(close));

	plugin.slots.listFooter.push({
		order: 10,
		icon: ICON,
		label: ({ selectedIds }) => (selectedIds.length ? `선택한 ${selectedIds.length}개 compile md` : "compile md"),
		onClick: (list) => open(list.surface, idsFrom(list), "one"),
	});
	plugin.slots.cardMenu.push((menu, card) =>
		menu.addItem((item) => item.setTitle("이 메모만 compile md").setIcon(ICON).onClick(() => open(card.surface, [card.id], "each"))),
	);
	plugin.addCommand({
		id: "compile",
		name: "compile md",
		checkCallback: (checking) => {
			const surface = plugin.surfaces.active;
			if (surface && !checking) {
				const list = plugin.slots.listPanel(surface);
				const all = (surface.memos.get(surface.path)?.memos ?? []).map((memo) => memo.id);
				open(surface, list ? idsFrom(list) : all, "one");
			}
			return surface !== null;
		},
	});
	const { workspace, vault } = plugin.app;
	plugin.registerEvent(workspace.on("layout-change", prune));
	plugin.registerEvent(workspace.on("file-open", prune));
	plugin.registerEvent(workspace.on("active-leaf-change", prune));
	plugin.registerEvent(plugin.memos.onChange((path) => windows.forEach((opened, surface) => surface.path === path && opened.render())));
	// 폴더의 파일이 달라지면 미리보기에 보이는 만들 이름도 달라진다.
	plugin.registerEvent(vault.on("create", renderAll));
	plugin.registerEvent(vault.on("delete", renderAll));
	plugin.registerEvent(vault.on("rename", renderAll));
	plugin.register(closeAll);
}
