import type { IconName, MarkdownView, Menu } from "obsidian";
import type { Memos } from "./memos";
import type { NoteSurface } from "./surface";
import type { Memo } from "./types";

/** 메모 카드 하나. 기능은 여기 있는 자리에 버튼이나 내용을 붙인다. */
export interface CardContext {
	readonly memos: Memos;
	readonly surface: NoteSurface;
	readonly id: string;
	/** 지금 노트 경로. 이름이 바뀔 수 있으므로 저장해 두지 말고 쓸 때마다 읽는다. */
	readonly path: string;
	/** 지금 메모 내용 */
	readonly memo: Readonly<Memo>;
	readonly el: HTMLElement;
	/** 제목 줄 전체. 여기를 끌면 메모가 움직인다. */
	readonly headerEl: HTMLElement;
	/** 제목 줄 오른쪽의 버튼 자리. 닫기 버튼이 맨 끝에 있다. */
	readonly actionsEl: HTMLElement;
	readonly bodyEl: HTMLElement;
	/** 메모 아래쪽 자리. 비어 있으면 보이지 않는다. */
	readonly footerEl: HTMLElement;
}

export interface CardPart {
	/** 메모가 바뀔 때마다 부른다. 붙인 직후에도 한 번 부른다. */
	update(): void;
	destroy?(): void;
}

export interface ToolbarButton {
	/** 작은 것이 위에 온다. */
	order: number;
	icon(surface: NoteSurface): IconName;
	label: string;
	isActive?(surface: NoteSurface): boolean;
	/** button은 누른 버튼이다. 그 옆에 무엇을 띄울 때 쓴다. */
	onClick(surface: NoteSurface, button: HTMLElement): void;
}

/** 메모 목록 창이 목록 아래 버튼에 넘겨주는 것 */
export interface ListPanel {
	readonly surface: NoteSurface;
	/** 목록에서 고른 메모. 고르지 않았으면 비어 있다. */
	readonly selectedIds: string[];
	/** 색으로 거른 뒤 목록에 보이는 메모 */
	readonly visibleIds: string[];
	/** 목록 대신 다른 내용을 그린다. 돌려받은 함수를 부르면 목록으로 돌아간다. */
	replaceBody(title: string, draw: (el: HTMLElement) => void): () => void;
}

export interface ListFooterButton {
	order: number;
	icon: IconName;
	label(panel: ListPanel): string;
	onClick(panel: ListPanel): void;
}

/** 기능이 화면에 끼어드는 자리. 기능끼리 서로의 파일을 고치지 않게 한다. */
export class UiSlots {
	readonly cardParts: ((card: CardContext) => CardPart)[] = [];
	/** 카드의 "더 보기" 메뉴에 항목을 더한다. */
	readonly cardMenu: ((menu: Menu, card: CardContext) => void)[] = [];
	readonly toolbar: ToolbarButton[] = [];
	readonly listFooter: ListFooterButton[] = [];
	/** 이 화면의 메모 목록. 아직 연 적이 없으면 null이다. */
	listPanel: (surface: NoteSurface) => ListPanel | null = () => null;
	/** 메모를 휴지통으로 옮기고 되돌리기를 보인다. 휴지통 기능이 채운다. */
	trash: (path: string, ids: string[]) => void = () => undefined;
	/** 카드 내용을 그리는 기능이 있으면 true로 바꾼다. 그러면 기본 글 표시를 하지 않는다. */
	bodyTaken = false;
}

/** 라이브 프리뷰인지. 읽기 모드와 소스 모드에서는 메모를 보이지 않는다. */
export function isLivePreview(view: MarkdownView): boolean {
	const state = view.getState();
	return state.mode === "source" && state.source !== true;
}
