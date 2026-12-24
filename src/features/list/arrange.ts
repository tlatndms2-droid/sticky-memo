import type { Memo, Point } from "../../core/types";

const GAP = 12;
const FOLDED_HEIGHT = 40;

/** 메모를 나눠 놓을 화면 영역 */
export interface Area {
	left: number;
	top: number;
	right: number;
	bottom: number;
}

export const heightOf = (memo: Readonly<Memo>): number => (memo.folded ? FOLDED_HEIGHT : memo.h);

interface Grid {
	spots: Point[];
	width: number;
	height: number;
}

function grid(memos: readonly Memo[], cols: number): Grid {
	const wide = Array<number>(cols).fill(0);
	const tall = Array<number>(cols).fill(0);
	memos.forEach((memo, i) => (wide[i % cols] = Math.max(wide[i % cols]!, memo.w)));
	const spots = memos.map((memo, i) => {
		const col = i % cols;
		const spot = { x: wide.slice(0, col).reduce((sum, w) => sum + w + GAP, 0), y: tall[col]! };
		tall[col]! += heightOf(memo) + GAP;
		return spot;
	});
	return { spots, width: wide.reduce((sum, w) => sum + w + GAP, -GAP), height: Math.max(...tall) - GAP };
}

/** 자리가 모자랄 때 간격을 얼마나 줄여야 모두 들어가는지. 1이면 줄이지 않는다. */
function shrink(starts: number[], sizes: number[], room: number): number {
	return Math.min(1, ...starts.map((start, i) => (start > 0 ? Math.max(0, room - sizes[i]!) / start : 1)));
}

/**
 * 메모를 겹치지 않게 칸으로 나눠 at 가까이에 놓는다.
 * besides는 목록을 피한 자리이고, 여기에 들어가지 않으면 full 전체를 쓴다.
 */
export function arrange(memos: readonly Memo[], at: Point, full: Area, besides: Area[]): Point[] {
	const square = Math.ceil(Math.sqrt(memos.length));
	const grids = memos.map((_, i) => i + 1).sort((a, b) => Math.abs(a - square) - Math.abs(b - square)).map((cols) => grid(memos, cols));
	for (const area of [...besides, full]) {
		const fit = grids.find(({ width, height }) => width <= area.right - area.left && height <= area.bottom - area.top);
		if (fit) return place(fit, memos, at, area);
	}
	const room = (area: Area, { spots }: Grid) => ({
		x: shrink(spots.map((spot) => spot.x), memos.map((memo) => memo.w), area.right - area.left),
		y: shrink(spots.map((spot) => spot.y), memos.map(heightOf), area.bottom - area.top),
	});
	const score = (one: Grid) => Math.min(...Object.values(room(full, one)));
	const best = grids.reduce((a, b) => (score(b) > score(a) ? b : a));
	const scale = room(full, best);
	const spots = best.spots.map((spot) => ({ x: spot.x * scale.x, y: spot.y * scale.y }));
	return place({ ...best, spots }, memos, at, full);
}

function place({ spots, width, height }: Grid, memos: readonly Memo[], at: Point, area: Area): Point[] {
	const x0 = Math.max(area.left, Math.min(at.x, area.right - width));
	const y0 = Math.max(area.top, Math.min(at.y, area.bottom - height));
	return spots.map((spot, i) => ({
		x: Math.round(Math.max(0, Math.min(x0 + spot.x, area.right - memos[i]!.w))),
		y: Math.round(Math.max(0, y0 + spot.y)),
	}));
}
