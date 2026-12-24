import { COLORS } from "../../core/colors";
import type { Point } from "../../core/types";
import { openAt, openPinned } from "./actions";
import type { Row } from "./row";
import type { ListWindow } from "./window";

const DRAG_START = 5;
/** 놓은 메모에서 마우스가 놓이는 자리. 제목 줄을 잡은 모양이 된다. */
const HOLD: Point = { x: 20, y: 17 };
const SCROLL_EDGE = 28;
const SCROLL_STEP = 9;
const SCROLL_INTERVAL = 30;

const contains = (box: DOMRect, { clientX, clientY }: PointerEvent) => clientX >= box.left && clientX <= box.right && clientY >= box.top && clientY <= box.bottom;

/** 줄을 목록 안에서 끌면 순서를 바꾸고, 노트로 끌면 메모를 연다. */
export function startRowDrag(list: ListWindow, row: Row, down: PointerEvent): void {
	down.preventDefault();
	(down.target as HTMLElement).closest("button")?.focus({ preventScroll: true });
	row.el.setPointerCapture(down.pointerId);
	const { surface } = list;
	const listening = new AbortController();
	let last = down;
	let ghost: HTMLElement | null = null;
	let target: { row: Row; after: boolean } | null = null;
	let scrolling = 0;

	const isOut = () => !contains(list.el.getBoundingClientRect(), last);
	const onNote = () => {
		const { x, y } = surface.toScreen({ x: last.clientX, y: last.clientY });
		const { width, height } = surface.viewport;
		return isOut() && x >= 0 && y >= 0 && x <= width && y <= height;
	};
	const mark = (next: typeof target) => {
		target?.row.el.removeClasses(["is-before", "is-after"]);
		target = next;
		if (target && target.row !== row) target.row.el.addClass(target.after ? "is-after" : "is-before");
	};

	const hint = () => {
		if (!isOut()) return "";
		if (list.isSelected(row.id)) return onNote() ? "놓으면 이 화면에 모두 고정되어 열림" : "노트 위에 놓아 주세요";
		if (!row.memo.closed) return "이미 열려 있어 끌어 놓을 수 없음";
		return onNote() ? "놓으면 여기에 열림" : "노트 위에 놓아 주세요";
	};
	const showGhost = () => {
		const { memo } = row;
		if (!ghost) {
			const color = COLORS[memo.color];
			ghost = row.el.ownerDocument.body.createDiv({ cls: "sticky-memo-list-ghost" });
			ghost.setCssStyles({ background: color.body, borderColor: color.border, color: color.text, width: `${memo.w}px` });
			ghost.createEl("b");
			ghost.createSpan();
			row.el.addClass("is-dragged");
		}
		const out = isOut();
		const picked = list.isSelected(row.id);
		const refused = out && !memo.closed && !picked;
		ghost.toggleClass("is-out", out);
		ghost.toggleClass("is-refused", refused);
		ghost.setCssStyles({ left: `${last.clientX - HOLD.x}px`, top: `${last.clientY - HOLD.y}px` });
		ghost.firstElementChild!.setText(out && picked ? `선택한 메모 ${list.selectedIds.length}개` : row.label);
		ghost.lastElementChild!.setText(hint());
		row.el.setCssStyles({ cursor: refused ? "not-allowed" : "grabbing" });
	};

	const move = () => {
		// 끄는 사이 다른 곳에서 지워진 메모
		if (!surface.memos.find(surface.path, row.id)) return stop();
		if (!ghost && Math.hypot(last.clientX - down.clientX, last.clientY - down.clientY) < DRAG_START) return;
		showGhost();
		mark(isOut() ? null : list.rowAt(last.clientY));
	};
	const autoScroll = () => {
		if (!ghost || isOut()) return;
		const box = list.rowsEl.getBoundingClientRect();
		const step = last.clientY < box.top + SCROLL_EDGE ? -SCROLL_STEP : last.clientY > box.bottom - SCROLL_EDGE ? SCROLL_STEP : 0;
		if (!step) return;
		list.rowsEl.scrollTop += step;
		move();
	};
	const drop = () => {
		if (!ghost || !surface.memos.find(surface.path, row.id)) return;
		if (target) {
			if (target.row !== row && surface.memos.find(surface.path, target.row.id)) list.moveNextTo(row.id, target.row.id, target.after);
			return;
		}
		if (!onNote()) return;
		const at = surface.toScreen({ x: last.clientX - HOLD.x, y: last.clientY - HOLD.y });
		if (list.isSelected(row.id)) openPinned(surface, list.selected, at, list.el);
		else if (row.memo.closed) openAt(surface, row.memo, at);
	};
	const stop = () => {
		listening.abort();
		window.clearInterval(scrolling);
		mark(null);
		ghost?.remove();
		ghost = null;
		row.el.removeClass("is-dragged");
		row.el.setCssStyles({ cursor: "" });
		list.endDrag();
	};

	const { signal } = listening;
	row.el.addEventListener("pointermove", (event) => ((last = event), move()), { signal });
	row.el.addEventListener("pointerup", (event) => {
		last = event;
		try {
			drop();
		} finally {
			stop();
		}
	}, { signal });
	row.el.addEventListener("pointercancel", stop, { signal });
	row.el.addEventListener("lostpointercapture", stop, { signal });
	scrolling = window.setInterval(autoScroll, SCROLL_INTERVAL);
	list.beginDrag(stop);
}
