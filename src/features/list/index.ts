import type { NoteSurface } from "../../core/surface";
import type StickyMemoPlugin from "../../main";
import { ListWindow } from "./window";

// B 메모 목록: 색 필터, 순서, 끌어서 열기, 여러 개 선택
export function registerList(plugin: StickyMemoPlugin): void {
	const windows = new Map<NoteSurface, ListWindow>();

	const toggle = (surface: NoteSurface) => {
		const list = windows.get(surface) ?? new ListWindow(surface);
		windows.set(surface, list);
		list.toggle();
	};
	const drop = (surface: NoteSurface, list: ListWindow) => {
		list.destroy();
		windows.delete(surface);
	};
	// 같은 알림을 받는 화면 정리가 이 함수보다 늦게 불리므로, 그것이 끝난 뒤에 확인한다.
	const prune = () => queueMicrotask(() => windows.forEach((list, surface) => !surface.panelLayer.isConnected && drop(surface, list)));

	plugin.slots.listPanel = (surface) => windows.get(surface) ?? null;
	plugin.slots.toolbar.push({
		order: 30,
		icon: () => "list",
		label: "메모 목록",
		isActive: (surface) => windows.get(surface)?.isOpen ?? false,
		onClick: toggle,
	});
	plugin.addCommand({
		id: "toggle-list",
		name: "메모 목록 열기 / 닫기",
		checkCallback: (checking) => {
			const surface = plugin.surfaces.active;
			if (surface && !checking) toggle(surface);
			return surface !== null;
		},
	});
	const { workspace } = plugin.app;
	plugin.registerEvent(workspace.on("layout-change", prune));
	plugin.registerEvent(workspace.on("file-open", prune));
	plugin.registerEvent(workspace.on("active-leaf-change", prune));
	plugin.registerEvent(plugin.memos.onChange((path) => windows.forEach((list, surface) => surface.path === path && list.render())));
	// 색으로 거른 채 만들어도 새 메모가 목록에 보이게 한다.
	plugin.registerEvent(plugin.memos.onAdd((path) => windows.forEach((list, surface) => surface.path === path && list.setFilter(null))));
	plugin.register(() => windows.forEach((list, surface) => drop(surface, list)));
}
