import { COLORS } from "../../core/colors";
import type { MemoColor } from "../../core/types";
import type { CardContext } from "../../core/ui";

const MARGIN = 4;

/** 버튼 아래에 색 여섯 개를 띄운다. 돌려받은 함수를 부르면 닫힌다. */
export function openPalette(card: CardContext, button: HTMLElement, onClose: () => void): () => void {
	const layer = card.surface.panelLayer;
	const el = layer.createDiv({ cls: "sticky-memo-palette", attr: { role: "group", "aria-label": "색 고르기" } });
	const doc = el.doc;
	const close = () => {
		doc.removeEventListener("pointerdown", onOutside, true);
		doc.removeEventListener("scroll", close, true);
		el.remove();
		onClose();
	};
	const onOutside = (event: PointerEvent) => {
		const target = event.target as Node;
		if (!el.contains(target) && !button.contains(target)) close();
	};
	(Object.keys(COLORS) as MemoColor[]).forEach((color) => {
		const { name, header } = COLORS[color];
		const swatch = el.createEl("button", { cls: "sticky-memo-swatch", attr: { "aria-label": name, "aria-pressed": String(card.memo.color === color) } });
		swatch.setCssStyles({ background: header });
		swatch.addEventListener("click", () => {
			close();
			card.memos.update(card.path, card.id, { color });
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

	const at = button.getBoundingClientRect();
	const spot = card.surface.toScreen({ x: at.left, y: at.bottom + MARGIN });
	const { width, height } = card.surface.viewport;
	el.setCssStyles({
		left: `${Math.max(MARGIN, Math.min(spot.x, width - el.offsetWidth - MARGIN))}px`,
		top: `${Math.max(MARGIN, Math.min(spot.y, height - el.offsetHeight - MARGIN))}px`,
	});
	el.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus({ preventScroll: true });
	return close;
}
