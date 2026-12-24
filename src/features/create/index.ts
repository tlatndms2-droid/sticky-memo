import { addIcon, Notice, type Editor } from "obsidian";
import type { NewMemo } from "../../core/memos";
import type { NoteSurface } from "../../core/surface";
import { memoTitle, type Memo } from "../../core/types";
import type StickyMemoPlugin from "../../main";
import { centerSpot } from "./spot";

const ADD_ICON = "sticky-memo-add";
const TITLE_LENGTH = 18;
const BLANK_SIZE = { w: 290, h: 150 };
const SELECTION_SIZE = { w: 300, h: 170 };

// C 메모 만들기: 우클릭, 명령어, 화면 가운데 생성
export function registerCreate(plugin: StickyMemoPlugin): void {
	// addIcon은 100칸 기준이라 24칸으로 그린 시안의 아이콘을 키워 넣는다.
	addIcon(ADD_ICON, '<g transform="scale(4.1667)" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M16 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V8Z"/><path d="M15 3v4a2 2 0 0 0 2 2h4M9 14h6M12 11v6"/></g>');
	plugin.slots.toolbar.push({ order: 20, icon: () => ADD_ICON, label: "메모 추가", onClick: addBlank });
	plugin.addCommand({ id: "add-from-selection", name: "선택한 글로 메모 만들기", checkCallback: onActiveNote(plugin, addFromSelection) });
	plugin.addCommand({ id: "add-memo", name: "메모 추가", checkCallback: onActiveNote(plugin, addBlank) });
	plugin.registerEvent(
		plugin.app.workspace.on("editor-menu", (menu, editor, info) => {
			const surface = plugin.surfaces.active;
			// 캔버스 카드처럼 메모가 붙지 않는 편집기의 메뉴에는 넣지 않는다.
			if (!surface || surface.view !== info) return;
			const selected = editor.getSelection().trim() !== "";
			menu.addItem((item) =>
				item
					.setTitle(selected ? "선택한 글로 스티키 메모 만들기" : "스티키 메모 추가")
					.setIcon(ADD_ICON)
					.onClick(() => (selected ? addFromSelection(surface) : addBlank(surface))),
			);
		}),
	);
}

function onActiveNote(plugin: StickyMemoPlugin, run: (surface: NoteSurface) => void) {
	return (checking: boolean): boolean => {
		const surface = plugin.surfaces.active;
		if (surface && !checking) run(surface);
		return surface !== null;
	};
}

function addBlank(surface: NoteSurface): void {
	const memo = addAtCenter(surface, { ...BLANK_SIZE, text: "" });
	// 카드 기능이 이 신호를 받아 입력 상태로 바꾼다.
	if (memo) surface.cardEl(memo.id)?.dispatchEvent(new CustomEvent("sticky-memo:edit"));
}

function addFromSelection(surface: NoteSurface): void {
	const { editor } = surface.view;
	const source = readSelection(editor);
	if (!source) {
		new Notice("먼저 본문에서 글을 드래그해 주세요.");
		return;
	}
	const text = source.text.replace(/\n+/g, "\n");
	if (!addAtCenter(surface, { ...SELECTION_SIZE, text: `${shortTitle(text)}\n${text}`, source })) return;
	editor.setCursor(editor.getCursor("to"));
	new Notice("선택한 글로 메모를 만들었습니다.");
}

function addAtCenter(surface: NoteSurface, init: Omit<NewMemo, "x" | "y"> & { w: number; h: number }): Memo | null {
	if (!surface.memos.get(surface.path)) {
		new Notice("이 노트의 메모를 아직 불러오지 못해 새 메모를 만들 수 없습니다.");
		return null;
	}
	return surface.memos.add(surface.path, { ...init, ...centerSpot(surface, init.w, init.h) });
}

/** 선택한 글과 문서에서의 글자 위치. 앞뒤 빈칸은 뺀다. */
function readSelection(editor: Editor): Memo["source"] | null {
	const selected = editor.getSelection();
	const text = selected.trim();
	return text ? { text, at: editor.posToOffset(editor.getCursor("from")) + selected.indexOf(text) } : null;
}

function shortTitle(text: string): string {
	const title = memoTitle({ text } as Memo);
	return title.length > TITLE_LENGTH ? `${title.slice(0, TITLE_LENGTH)}…` : title;
}
