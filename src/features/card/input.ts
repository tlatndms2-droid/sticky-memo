import type { Point } from "../../core/types";
import type { CardContext } from "../../core/ui";
import { LiveInput } from "./live";
import { PlainInput } from "./plain";

/** 메모 글을 고치는 입력창 */
export interface MemoInput {
	focus(): void;
	/** 다른 창이나 기기에서 이 메모의 글이 바뀌었을 때만 입력창에 옮긴다. */
	sync(): void;
	destroy(): void;
}

let warned = false;

/** at은 누른 자리다. 라이브 프리뷰를 띄우지 못해도 글은 쓸 수 있게 기본 입력창으로 연다. */
export function openInput(card: CardContext, onDone: () => void, at: Point | null): MemoInput {
	try {
		return new LiveInput(card, onDone, at);
	} catch (error) {
		if (!warned) card.memos.report("라이브 프리뷰로 입력할 수 없어 기본 입력창을 엽니다.", error);
		warned = true;
		return new PlainInput(card, onDone);
	}
}
