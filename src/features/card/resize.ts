import type { Point } from "../../core/types";
import type { CardContext, CardPart } from "../../core/ui";

const DIRECTIONS = ["n", "s", "e", "w", "ne", "nw", "se", "sw"];
const MIN = { w: 190, h: 80 };
const MAX = { w: 900, h: 800 };

type Box = Point & { w: number; h: number };

const between = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

/** 끈 변만 움직이고 반대쪽 변은 제자리에 둔다. */
function resized({ x, y, w, h }: Box, dir: string, dx: number, dy: number, viewWidth: number): Box {
	const box = { x, y, w, h };
	if (dir.includes("e")) box.w = between(w + dx, MIN.w, Math.max(MIN.w, Math.min(MAX.w, viewWidth - x)));
	if (dir.includes("s")) box.h = between(h + dy, MIN.h, MAX.h);
	if (dir.includes("w")) {
		box.w = between(w - dx, MIN.w, Math.max(MIN.w, Math.min(MAX.w, x + w)));
		box.x = x + w - box.w;
	}
	if (dir.includes("n")) {
		box.h = between(h - dy, MIN.h, Math.max(MIN.h, Math.min(MAX.h, y + h)));
		box.y = y + h - box.h;
	}
	return box;
}

/** 네 변과 네 모서리의 크기 조절 손잡이 */
export class ResizeHandles implements CardPart {
	constructor(private readonly card: CardContext) {
		DIRECTIONS.forEach((dir) => {
			const handle = card.el.createDiv({ cls: "sticky-memo-resize", attr: { "data-dir": dir } });
			handle.addEventListener("pointerdown", (event) => this.start(event, handle, dir));
		});
	}

	update(): void {}

	private start(event: PointerEvent, handle: HTMLElement, dir: string): void {
		if (event.button !== 0) return;
		event.preventDefault();
		handle.setPointerCapture(event.pointerId);
		const { card } = this;
		const { surface, memo } = card;
		const from: Box = { ...surface.clamp(memo, memo), w: memo.w, h: memo.h };
		const scrolled = surface.scrollTop;
		let box: Box | null = null;
		const move = (next: PointerEvent) => {
			// 끄는 동안 본문이 스크롤돼도 끄는 변이 마우스를 따라가게 한다.
			const shift = memo.pinned ? 0 : surface.scrollTop - scrolled;
			box = resized(from, dir, next.clientX - event.clientX, next.clientY - event.clientY + shift, surface.viewport.width);
			this.draw(box);
		};
		const end = (last: PointerEvent) => {
			handle.removeEventListener("pointermove", move);
			handle.removeEventListener("pointerup", end);
			handle.removeEventListener("pointercancel", end);
			const now = card.memos.find(card.path, card.id);
			if (!box || !now) return;
			if (last.type === "pointerup") card.memos.update(card.path, card.id, this.changed(box, dir));
			else this.draw({ ...surface.clamp(now, now), w: now.w, h: now.h });
		};
		handle.addEventListener("pointermove", move);
		handle.addEventListener("pointerup", end);
		handle.addEventListener("pointercancel", end);
	}

	/** 끌지 않은 방향의 값은 화면에 맞춰 당겨진 것일 수 있어 저장하지 않는다. */
	private changed({ x, y, w, h }: Box, dir: string): Partial<Box> {
		return {
			...(/[ew]/.test(dir) ? { x: Math.round(x), w: Math.round(w) } : {}),
			...(/[ns]/.test(dir) ? { y: Math.round(y), h: Math.round(h) } : {}),
		};
	}

	private draw({ x, y, w, h }: Box): void {
		this.card.el.setCssStyles({ left: `${x}px`, top: `${y}px`, width: `${w}px`, height: this.card.memo.folded ? "" : `${h}px` });
	}
}
