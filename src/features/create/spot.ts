import type { NoteSurface } from "../../core/surface";
import type { Point } from "../../core/types";

const HEADER_HEIGHT = 34;
/** 자리가 겹칠 때 한 번에 비켜나는 거리 */
const STEP = 28;
/** 두 메모가 같은 자리에 있다고 볼 거리 */
const SAME_SPOT = 12;
/** 비켜난 메모가 보이는 화면 아래로 숨지 않게 남겨 두는 높이 */
const BOTTOM_ROOM = 60;

/** 지금 보이는 화면의 가운데. 같은 자리에 메모가 있거나 고정한 메모에 제목이 가려질 때만 조금 비켜난다. */
export function centerSpot(surface: NoteSurface, w: number, h: number): Point {
	const { width, height } = surface.viewport;
	const right = Math.max(0, width - w);
	const center = { x: Math.round(Math.min(Math.max(0, (width - w) / 2), right)), y: Math.round(Math.max(0, surface.scrollTop + (height - h) / 2)) };
	const taken = (surface.memos.get(surface.path)?.memos ?? [])
		.filter((memo) => !memo.closed)
		.map((memo) => {
			const spot = surface.screenSpot(memo);
			return { x: spot.x, y: spot.y + surface.scrollTop, w: memo.w, h: memo.folded ? HEADER_HEIGHT : memo.h, pinned: memo.pinned };
		});
	const blocked = ({ x, y }: Point) =>
		taken.some(
			(memo) =>
				(Math.abs(memo.x - x) < SAME_SPOT && Math.abs(memo.y - y) < SAME_SPOT) ||
				(memo.pinned && x < memo.x + memo.w && x + w > memo.x && y + HEADER_HEIGHT > memo.y && y < memo.y + memo.h),
		);
	const bottom = surface.scrollTop + height - BOTTOM_ROOM;
	let spot = center;
	while (blocked(spot) && spot.y < bottom) spot = { x: Math.min(spot.x + STEP, right), y: spot.y + STEP };
	return spot.y < bottom ? spot : center;
}
