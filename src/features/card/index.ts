import type StickyMemoPlugin from "../../main";
import { MemoBody } from "./body";
import { HeaderButtons } from "./header";
import { ResizeHandles } from "./resize";
import { StackOrder } from "./stack";

// A 메모 카드: 마크다운, 색, 크기, 접기, 위치, 고정, 겹침 순서, 전체 숨기기
export function registerCard(plugin: StickyMemoPlugin): void {
	const { slots, memos } = plugin;
	const order = new Map<string, number>();
	slots.bodyTaken = true;
	slots.cardParts.push(
		(card) => new HeaderButtons(card),
		(card) => new MemoBody(card),
		(card) => new ResizeHandles(card),
		(card) => new StackOrder(card, order),
	);
	slots.toolbar.push({
		order: 10,
		label: "메모 전체 보이기 / 숨기기",
		icon: ({ path }) => (memos.isHidden(path) ? "eye-off" : "eye"),
		isActive: ({ path }) => !memos.isHidden(path),
		onClick: ({ path }) => memos.setHidden(path, !memos.isHidden(path)),
	});
	plugin.addCommand({
		id: "toggle-all",
		name: "전체 보이기 / 숨기기",
		checkCallback: (checking) => {
			const surface = plugin.surfaces.active;
			if (!surface) return false;
			if (!checking) memos.setHidden(surface.path, !memos.isHidden(surface.path));
			return true;
		},
	});
}
