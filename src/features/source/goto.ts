import { EditorView } from "@codemirror/view";
import type { NoteSurface } from "../../core/surface";
import type { Memo } from "../../core/types";
import type { TextRange } from "./find";
import { MARK_CLASS, setMark } from "./highlight";

const MARK_TIME = 2500;
/** 문장을 놓을 기본 높이 */
const SENTENCE_TOP = 300;
/** 문장과 메모 사이에 두는 거리 */
const GAP = 40;
/** 아직 그리지 않은 문단의 높이는 어림값이라, 그려진 뒤 자리를 다시 맞추는 횟수 */
const SETTLE_TRIES = 12;

const BLOCK_CLASS = "sticky-memo-source-block";
const COVERING_CLASS = "is-over-source";

interface Box {
	left: number;
	right: number;
	top: number;
	bottom: number;
}

const overlaps = (a: Box, b: Box) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

/** 편집 화면마다 지금 강조를 지우는 함수 */
const active = new Map<NoteSurface, () => void>();

export function clearMarks(surface: NoteSurface): void {
	active.get(surface)?.();
}

export function clearAllMarks(): void {
	[...active.values()].forEach((clear) => clear());
}

/** 옵시디언이 공개 형식에 적어 두지 않은 CodeMirror 편집기 */
export const editorView = (surface: NoteSurface): EditorView => (surface.view.editor as unknown as { cm: EditorView }).cm;

/** 원래 문장을 메모에 가리지 않는 높이로 스크롤하고 잠깐 강조한다. */
export async function showSentence(surface: NoteSurface, memo: Readonly<Memo>, range: TextRange): Promise<void> {
	clearMarks(surface);
	const cm = editorView(surface);
	const marked: Element[] = [];
	const clear = () => {
		window.clearTimeout(timer);
		active.delete(surface);
		marked.forEach((el) => el.removeClasses([BLOCK_CLASS, COVERING_CLASS]));
		cm.dispatch({ effects: setMark.of(null) });
	};
	let timer = window.setTimeout(clear, MARK_TIME);
	active.set(surface, clear);

	unfold(surface, cm.state.doc.lineAt(range.from).number - 1);
	cm.dispatch({ effects: [setMark.of(range), EditorView.scrollIntoView(range.from, { y: "start", yMargin: defaultTop(surface) })] });
	let sentence: Element[] = [];
	for (let i = 0; i < SETTLE_TRIES; i++) {
		await nextFrame();
		if (active.get(surface) !== clear) return;
		sentence = sentenceEls(cm, range);
		const box = bounds(surface, sentence);
		if (!box) continue;
		const before = surface.scrollTop;
		surface.scrollTop += box.top - sentenceTop(surface, memo, box);
		if (i > 0 && Math.abs(surface.scrollTop - before) < 1) break;
	}
	// 표나 콜아웃처럼 통째로 그려진 곳에는 글자 강조가 들어가지 않아 그 상자를 강조한다.
	const mark = (el: Element, cls: string) => {
		el.addClass(cls);
		marked.push(el);
	};
	sentence.filter((el) => !el.hasClass(MARK_CLASS)).forEach((el) => mark(el, BLOCK_CLASS));
	coveringCards(surface, sentence).forEach((el) => mark(el, COVERING_CLASS));
	window.clearTimeout(timer);
	timer = window.setTimeout(clear, MARK_TIME);
}

const nextFrame = () => new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()));

const defaultTop = (surface: NoteSurface) => Math.min(SENTENCE_TOP, surface.viewport.height / 3);

/** 문장이 접힌 제목이나 목록 안에 있으면 그 접힘만 편다. */
function unfold(surface: NoteSurface, line: number): void {
	const mode = surface.view.currentMode as unknown as { getFoldInfo(): { folds: { from: number; to: number }[]; lines: number } | null; applyFoldInfo(info: object): void };
	const info = mode.getFoldInfo();
	const folds = info?.folds.filter((fold) => line <= fold.from || line > fold.to);
	if (info && folds && folds.length < info.folds.length) mode.applyFoldInfo({ ...info, folds });
}

/** 화면에 그려진 문장. 글자를 강조할 수 없는 곳이면 그 자리를 대신 그린 상자다. */
function sentenceEls(cm: EditorView, range: TextRange): Element[] {
	const marks = [...cm.contentDOM.querySelectorAll(`.${MARK_CLASS}`)];
	if (marks.length) return marks;
	const block = [...cm.contentDOM.children].filter((el) => cm.posAtDOM(el) <= range.from).at(-1);
	return block ? [block] : [];
}

function bounds(surface: NoteSurface, els: Element[]): Box | null {
	const rects = els.flatMap((el) => [...el.getClientRects()]).filter((rect) => rect.width > 1);
	if (!rects.length) return null;
	const start = surface.toScreen({ x: Math.min(...rects.map((rect) => rect.left)), y: Math.min(...rects.map((rect) => rect.top)) });
	const end = surface.toScreen({ x: Math.max(...rects.map((rect) => rect.right)), y: Math.max(...rects.map((rect) => rect.bottom)) });
	return { left: start.x, top: start.y, right: end.x, bottom: end.y };
}

/** 문장을 놓을 높이. 기본 높이, 메모 위, 메모 아래 중에서 메모에 가리지 않는 첫 자리다. */
function sentenceTop(surface: NoteSurface, memo: Readonly<Memo>, sentence: Box): number {
	const spot = surface.screenSpot(memo);
	const card = { left: spot.x, right: spot.x + memo.w, top: spot.y - GAP / 2, bottom: spot.y + memo.h + GAP / 2 };
	const tall = sentence.bottom - sentence.top;
	const { scrollHeight, clientHeight } = editorView(surface).scrollDOM;
	// 글의 맨 처음과 끝에서는 원하는 높이까지 스크롤되지 않으므로 실제로 놓일 높이로 바꿔 따진다.
	const reachable = (top: number) => {
		const scrolled = surface.scrollTop + sentence.top - top;
		return sentence.top + surface.scrollTop - Math.max(0, Math.min(scrolled, scrollHeight - clientHeight));
	};
	const fits = (top: number) => top >= 0 && top + Math.min(tall, GAP) <= clientHeight && !overlaps({ ...sentence, top, bottom: top + tall }, card);
	const preferred = reachable(defaultTop(surface));
	return [preferred, reachable(spot.y - tall - GAP), reachable(spot.y + memo.h + GAP)].find(fits) ?? preferred;
}

/** 그래도 문장을 가리는 메모. 강조하는 동안만 비쳐 보이게 한다. */
function coveringCards(surface: NoteSurface, sentence: Element[]): Element[] {
	const rects = sentence.flatMap((el) => [...el.getClientRects()]);
	return (surface.memos.get(surface.path)?.memos ?? [])
		.map((memo) => surface.cardEl(memo.id))
		.filter((el): el is HTMLElement => el !== null && rects.some((rect) => overlaps(el.getBoundingClientRect(), rect)));
}
