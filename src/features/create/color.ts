import { addIcon } from "obsidian";
import { COLORS } from "../../core/colors";
import { togglePalette } from "../../core/palette";
import type { MemoColor } from "../../core/types";
import type StickyMemoPlugin from "../../main";

interface Settings {
	newColor?: MemoColor;
}

const iconOf = (color: MemoColor) => `sticky-memo-color-${color}`;

/** 툴바에서 새 메모의 기본 색을 고른다. 고른 색은 볼트 전체에 적용되고 다시 켜도 남는다. */
export function registerNewColor(plugin: StickyMemoPlugin): void {
	const { memos, slots } = plugin;
	(Object.keys(COLORS) as MemoColor[]).forEach((color) => {
		const { header, accent } = COLORS[color];
		addIcon(iconOf(color), `<circle cx="50" cy="50" r="36" fill="${header}" stroke="${accent}" stroke-width="8"/>`);
	});
	const apply = (color: MemoColor) => {
		memos.newColor = color;
		plugin.surfaces.render();
	};
	slots.toolbar.push({
		order: 40,
		icon: () => iconOf(memos.newColor),
		label: "새 메모 기본 색",
		onClick: (surface, button) =>
			togglePalette(surface, button, memos.newColor, (color) => {
				apply(color);
				const settings: Settings = { newColor: color };
				plugin.saveData(settings).catch((error) => memos.report("기본 색을 저장하지 못했습니다. 다시 켜면 예전 색으로 돌아갑니다.", error));
			}),
	});
	plugin.loadData().then(
		(saved: Settings | null) => {
			if (saved?.newColor && saved.newColor in COLORS) apply(saved.newColor);
		},
		(error) => memos.report("저장한 기본 색을 읽지 못했습니다.", error),
	);
}
