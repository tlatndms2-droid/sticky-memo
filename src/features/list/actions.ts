import { Notice } from "obsidian";
import type { NoteSurface } from "../../core/surface";
import { COLORS } from "../../core/colors";
import type { Memo, MemoColor, Point } from "../../core/types";
import { arrange, heightOf, type Area } from "./arrange";

/** 메모 툴바가 차지하는 오른쪽 너비 */
const TOOLBAR_WIDTH = 56;
const MARGIN = 12;
const FLASH_TIME = 1200;
/** 메모로 이동했을 때 화면 위에서 메모까지의 거리 */
const REVEAL_TOP = 200;

const idsOf = (memos: readonly Memo[]) => memos.map((memo) => memo.id);

/**
 * 방금 연 메모가 다른 메모에 가려지지 않게 맨 위로 올린다.
 * 겹침 순서는 메모 카드가 정하므로, 카드를 눌렀을 때와 같은 신호를 카드에만 보낸다.
 */
function raise(surface: NoteSurface, ids: string[]): void {
	ids.forEach((id) => surface.cardEl(id)?.dispatchEvent(new PointerEvent("pointerdown")));
}

function spread(surface: NoteSurface, memos: readonly Memo[], at: Point, listEl: HTMLElement): { id: string; at: Point }[] {
	const { width, height } = surface.viewport;
	const full: Area = { left: 0, top: 0, right: Math.max(0, width - TOOLBAR_WIDTH), bottom: height - MARGIN };
	const box = listEl.getBoundingClientRect();
	const besides: Area[] = box.width
		? [
				{ ...full, right: Math.min(full.right, surface.toScreen({ x: box.left, y: 0 }).x - MARGIN) },
				{ ...full, left: surface.toScreen({ x: box.right, y: 0 }).x + MARGIN },
			]
		: [];
	const spots = arrange(memos, at, full, besides);
	return memos.map((memo, i) => ({ id: memo.id, at: spots[i]! }));
}

const pinSpot = (surface: NoteSurface, memo: Memo) => ({ id: memo.id, at: surface.clamp(surface.screenSpot(memo), { ...memo, pinned: true }) });

export function togglePin(surface: NoteSurface, memo: Memo): void {
	if (memo.pinned) surface.memos.unpin(surface.path, [memo.id]);
	else surface.memos.pin(surface.path, [pinSpot(surface, memo)]);
	new Notice(memo.pinned ? "핀을 뺐습니다. 꽂기 전 자리로 돌아갔습니다." : "핀을 꽂았습니다. 스크롤해도 화면에 남습니다.");
}

export function pinMany(surface: NoteSurface, memos: readonly Memo[], on: boolean, listEl: HTMLElement): void {
	if (on) {
		const fresh = memos.filter((memo) => !memo.pinned);
		// 화면 밖에 있던 메모는 그대로 고정하면 보이지 않으므로 화면 안에 놓는다.
		const isAway = (memo: Memo) => {
			const { y } = surface.screenSpot(memo);
			return y < 0 || y + heightOf(memo) > surface.viewport.height;
		};
		const away = fresh.filter(isAway);
		const near = fresh.filter((memo) => !away.includes(memo)).map((memo) => pinSpot(surface, memo));
		const spots = away.length ? spread(surface, away, { x: 340, y: 20 }, listEl) : [];
		surface.memos.pin(surface.path, [...near, ...spots]);
	} else surface.memos.unpin(surface.path, idsOf(memos));
	new Notice(`메모 ${memos.length}개${on ? "에 핀을 꽂았습니다." : "의 핀을 뺐습니다. 꽂기 전 자리로 돌아갔습니다."}`);
}

export function openMany(surface: NoteSurface, memos: readonly Memo[], on: boolean): void {
	if (on) surface.memos.openMemos(surface.path, idsOf(memos));
	else surface.memos.closeMemos(surface.path, idsOf(memos));
	new Notice(`메모 ${memos.length}개를 ${on ? "열었습니다." : "닫았습니다."}`);
}

export function recolor(surface: NoteSurface, memos: readonly Memo[], color: MemoColor): void {
	surface.memos.recolor(surface.path, idsOf(memos), color);
	new Notice(`메모 ${memos.length}개의 색을 바꿨습니다: ${COLORS[color].name}`);
}

/** 고른 메모를 모두 지금 화면에 고정해 연다. */
export function openPinned(surface: NoteSurface, memos: readonly Memo[], at: Point, listEl: HTMLElement): void {
	const ids = idsOf(memos);
	surface.memos.pin(surface.path, spread(surface, memos, at, listEl));
	surface.memos.openMemos(surface.path, ids);
	raise(surface, ids);
	new Notice(`메모 ${memos.length}개를 이 화면에 고정해 열었습니다. 핀을 빼면 원래 자리로 돌아갑니다.`);
}

/** 닫힌 메모를 화면의 at 자리에 연다. */
export function openAt(surface: NoteSurface, memo: Memo, at: Point): void {
	const { x, y } = surface.clamp({ x: at.x, y: Math.max(0, at.y) + (memo.pinned ? 0 : surface.scrollTop) }, memo);
	surface.memos.update(surface.path, memo.id, { x: Math.round(x), y: Math.round(y) });
	surface.memos.openMemos(surface.path, [memo.id]);
	raise(surface, [memo.id]);
}

/** 메모를 보이게 하고 그 자리로 이동한다. 이동한 카드를 돌려준다. */
export function reveal(surface: NoteSurface, memo: Memo): HTMLElement | null {
	if (memo.closed) surface.memos.openMemos(surface.path, [memo.id]);
	else if (surface.memos.isHidden(surface.path)) surface.memos.setHidden(surface.path, false);
	raise(surface, [memo.id]);
	if (!memo.pinned) surface.scrollTop = Math.max(0, surface.clamp(memo, memo).y - REVEAL_TOP);
	const el = surface.cardEl(memo.id);
	if (el) {
		el.addClass("sticky-memo-flash");
		window.setTimeout(() => el.removeClass("sticky-memo-flash"), FLASH_TIME);
	}
	return el;
}
