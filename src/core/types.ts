export type MemoColor = "white" | "yellow" | "purple" | "green" | "pink" | "gray";

export interface Point {
	x: number;
	y: number;
}

export interface Memo {
	id: string;
	/** 마크다운 글. 첫 줄을 제목으로도 쓴다. */
	text: string;
	color: MemoColor;
	/** 고정하지 않은 메모는 노트 맨 위에서, 고정한 메모는 보이는 화면 맨 위에서 잰 위치다. */
	x: number;
	y: number;
	w: number;
	h: number;
	closed: boolean;
	folded: boolean;
	pinned: boolean;
	/** 핀을 꽂기 전 위치. 고정한 메모에만 있다. */
	home?: Point;
	/** 드래그한 문장과 만들 때의 글자 위치. 드래그로 만든 메모에만 있다. */
	source?: { text: string; at: number };
}

export interface TrashedMemo {
	memo: Memo;
	deletedAt: string;
}

export interface NoteData {
	version: 1;
	/** 이 메모들이 붙은 md의 볼트 안 경로 */
	path: string;
	/** 배열 순서가 목록 순서이자 메모 번호다. */
	memos: Memo[];
	trash: TrashedMemo[];
	/** md가 삭제된 것을 본 때. md가 되살아나면 지운다. */
	noteDeletedAt?: string;
}

export const emptyNote = (path: string): NoteData => ({ version: 1, path, memos: [], trash: [] });

export const isEmptyNote = (data: NoteData): boolean => data.memos.length === 0 && data.trash.length === 0;

const TITLE_LENGTH = 40;

/** 첫 줄에서 마크다운 기호를 빼고 길면 줄인 제목 */
export function memoTitle({ text }: Pick<Memo, "text">): string {
	const first = text.split("\n")[0] ?? "";
	const title = first.replace(/^(#{1,6} |[-*] (\[.\] )?)/, "").replace(/\*\*|\[\[|\]\]/g, "").trim();
	return title.length > TITLE_LENGTH ? `${title.slice(0, TITLE_LENGTH)}…` : title || "새 메모";
}

/** 본문에 보일 글. 쓴 글이 사라져 보이지 않게 제목이 된 첫 줄도 넣는다. */
export function memoBody({ text, source }: Pick<Memo, "text" | "source">): string {
	const [first = "", second, ...rest] = text.split("\n");
	if (!source || !first || second === undefined) return text;
	// 1.0.0은 드래그로 만든 메모의 맨 위에 줄인 제목을 한 줄 더 넣었다. 그 줄까지 보이면 같은 글이 두 번 나온다.
	const title = memoTitle({ text: second });
	const added = first.endsWith("…") ? title.startsWith(first.slice(0, -1)) : first === title && !source.text.replace(/\n+/g, "\n").startsWith(`${first}\n${second}`);
	return added ? [second, ...rest].join("\n") : text;
}
