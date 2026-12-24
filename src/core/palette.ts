import { COLORS } from "./colors";
import type { NoteSurface } from "./surface";
import type { MemoColor } from "./types";

const MARGIN = 4;

/** 지금 색 고르기를 띄운 버튼과 그것을 닫는 함수 */
const opened = new WeakMap<HTMLElement, () => void>();

export function closePalette(button: HTMLElement): void {
	opened.get(button)?.();
}

/** 버튼 아래에 색 여섯 개를 띄운다. 이미 떠 있으면 닫는다. */
export function togglePalette(surface: NoteSurface, button: HTMLElement, current: MemoColor, onPick: (color: MemoColor) => void): void {
	if (opened.has(button)) {
		closePalette(button);
		return;
	}
	const el = surface.panelLayer.createDiv({ cls: "sticky-memo-palette", attr: { role: "group", "aria-label": "색 고르기" } });
	const doc = el.doc;
	const close = () => {
		doc.removeEventListener("pointerdown", onOutside, true);
		doc.removeEventListener("scroll", close, true);
		el.remove();
		opened.delete(button);
	};
	const onOutside = (event: PointerEvent) => {
		const target = event.target as Node;
		if (!el.contains(target) && !button.contains(target)) close();
	};
	(Object.keys(COLORS) as MemoColor[]).forEach((color) => {
		const { name, header } = COLORS[color];
		const swatch = el.createEl("button", { cls: "sticky-memo-swatch", attr: { "aria-label": name, "aria-pressed": String(current === color) } });
		swatch.setCssStyles({ background: header });
		swatch.addEventListener("click", () => {
			close();
			onPick(color);
		});
	});
	el.addEventListener("keydown", (event) => {
		if (event.key !== "Escape") return;
		event.stopPropagation();
		close();
		button.focus({ preventScroll: true });
	});
	doc.addEventListener("pointerdown", onOutside, true);
	doc.addEventListener("scroll", close, true);
	opened.set(button, close);

	const at = button.getBoundingClientRect();
	const spot = surface.toScreen({ x: at.left, y: at.bottom + MARGIN });
	const { width, height } = surface.viewport;
	el.setCssStyles({
		left: `${Math.max(MARGIN, Math.min(spot.x, width - el.offsetWidth - MARGIN))}px`,
		top: `${Math.max(MARGIN, Math.min(spot.y, height - el.offsetHeight - MARGIN))}px`,
	});
	el.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus({ preventScroll: true });
}
