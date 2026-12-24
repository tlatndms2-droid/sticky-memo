import type { Memo } from "../../core/types";

export interface TextRange {
	from: number;
	to: number;
}

/** 띄어쓰기와 줄바꿈, 굵게·기울임·강조·취소선 기호는 달라져도 같은 문장으로 본다. */
const IGNORED = /[\s*=~]/;

/** 문서 글에서 메모의 원래 문장을 찾는다. 여럿이면 만들 때 위치와 가장 가까운 것을 고른다. */
export function findSource(doc: string, source: NonNullable<Memo["source"]>): TextRange | null {
	const want = squash(source.text, IGNORED);
	// 기호만 선택해 만든 메모도 찾아가도록 그때는 빈칸만 무시한다.
	return want.text ? nearest(squash(doc, IGNORED), want.text, source.at) : nearest(squash(doc, /\s/), squash(source.text, /\s/).text, source.at);
}

function squash(text: string, ignored: RegExp): { text: string; at: number[] } {
	const at: number[] = [];
	let kept = "";
	for (let i = 0; i < text.length; i++) {
		if (ignored.test(text[i]!)) continue;
		kept += text[i];
		at.push(i);
	}
	return { text: kept, at };
}

function nearest(doc: { text: string; at: number[] }, want: string, near: number): TextRange | null {
	if (!want) return null;
	let best: TextRange | null = null;
	for (let i = doc.text.indexOf(want); i >= 0; i = doc.text.indexOf(want, i + 1)) {
		const from = doc.at[i]!;
		if (!best || Math.abs(from - near) < Math.abs(best.from - near)) best = { from, to: doc.at[i + want.length - 1]! + 1 };
	}
	return best;
}
