const DRAG_START = 5;
const SCROLL_EDGE = 40;
const SCROLL_STEP = 10;
const SCROLL_INTERVAL = 30;

export interface Sorting {
	/** 끌 수 있는 것. data-id에 메모 id가 있다. */
	selector: string;
	/** 여기서 누르면 끌지 않는다. */
	ignore: string;
	move(id: string, target: string, after: boolean): void;
	/** 끄는 동안 다시 그리지 않도록 시작과 끝을 알린다. stop을 부르면 끌기를 그만둔다. */
	onStart(stop: () => void): void;
	onEnd(): void;
}

/** box 안의 것을 끌어서 순서를 바꾼다. */
export function makeSortable(box: HTMLElement, sorting: Sorting): void {
	box.addEventListener("pointerdown", (event) => {
		const pressed = event.target as HTMLElement;
		const item = pressed.closest<HTMLElement>(sorting.selector);
		if (event.button === 0 && item && !pressed.closest(sorting.ignore)) startSort(box, item, event, sorting);
	});
}

function startSort(box: HTMLElement, item: HTMLElement, down: PointerEvent, sorting: Sorting): void {
	const listening = new AbortController();
	const { signal } = listening;
	let last = down;
	let moved = false;
	let target: { el: HTMLElement; after: boolean } | null = null;
	let scrolling = 0;

	const mark = (next: typeof target) => {
		target?.el.removeClasses(["is-before", "is-after"]);
		target = next;
		target?.el.addClass(target.after ? "is-after" : "is-before");
	};
	const aim = () => {
		const all = [...box.querySelectorAll<HTMLElement>(sorting.selector)];
		const el = all.find((one) => last.clientY < one.getBoundingClientRect().bottom) ?? all.at(-1);
		if (!el || el === item) return mark(null);
		const { top, height } = el.getBoundingClientRect();
		mark({ el, after: last.clientY > top + height / 2 });
	};
	const autoScroll = () => {
		const { top, bottom } = box.getBoundingClientRect();
		const step = last.clientY < top + SCROLL_EDGE ? -SCROLL_STEP : last.clientY > bottom - SCROLL_EDGE ? SCROLL_STEP : 0;
		if (!step) return;
		box.scrollTop += step;
		aim();
	};
	const stop = () => {
		if (signal.aborted) return;
		listening.abort();
		window.clearInterval(scrolling);
		mark(null);
		item.removeClass("is-dragged");
		if (moved) sorting.onEnd();
	};

	box.addEventListener("pointermove", (event) => {
		last = event;
		if (!moved) {
			if (Math.hypot(last.clientX - down.clientX, last.clientY - down.clientY) < DRAG_START) return;
			moved = true;
			// 누르자마자 잡으면 체크 칸을 누를 수 없어 끌기 시작한 뒤에 잡는다.
			box.setPointerCapture(event.pointerId);
			item.addClass("is-dragged");
			scrolling = window.setInterval(autoScroll, SCROLL_INTERVAL);
			sorting.onStart(stop);
		}
		aim();
	}, { signal });
	const { ownerDocument } = box;
	ownerDocument.addEventListener("pointerup", () => {
		const dropped = target;
		stop();
		if (dropped) sorting.move(item.dataset.id!, dropped.el.dataset.id!, dropped.after);
	}, { signal });
	ownerDocument.addEventListener("pointercancel", stop, { signal });
	box.addEventListener("lostpointercapture", stop, { signal });
}
