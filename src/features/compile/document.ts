import { COLORS } from "../../core/colors";
import { memoBody, memoTitle, type Memo } from "../../core/types";

export type Mode = "one" | "each";

/** 만들 md 하나. 맨 위의 원본 링크는 저장할 경로가 정해져야 알 수 있어 따로 붙인다. */
export interface Draft {
	/** 확장자를 뺀 이름. 같은 이름이 있으면 뒤에 번호가 붙는다. */
	name: string;
	sections: { id: string; title: string; text: string }[];
}

/** 파일 이름은 대부분 255바이트까지다. 뒤에 붙는 말과 번호, 확장자가 들어갈 자리를 남긴다. */
const NAME_BYTES = 200;
/** 윈도우가 장치 이름으로 쓰는 말. 확장자를 붙여도 파일을 만들 수 없다. */
const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i;

/** order는 이 창에서 정한 순서다. 번호는 여기서의 자리이므로 뺀 메모의 번호는 비게 된다. */
export function draftFiles(noteName: string, order: readonly Memo[], included: ReadonlySet<string>, mode: Mode): Draft[] {
	const picked = order.filter((memo) => included.has(memo.id));
	if (!picked.length) return [];
	const section = (memo: Memo, heading: string) => ({ id: memo.id, title: memoTitle(memo), text: [heading, bodyOf(memo)].filter(Boolean).join("\n\n") });
	if (mode === "each") return picked.map((memo) => ({ name: safeName(memoTitle(memo)), sections: [section(memo, `# ${memoTitle(memo)}`)] }));
	const { color } = picked[0]!;
	const colorName = picked.length > 1 && picked.every((memo) => memo.color === color) ? `${COLORS[color].name} ` : "";
	return [{ name: `${shorten(noteName)} - ${colorName}메모`, sections: picked.map((memo) => section(memo, `## ${order.indexOf(memo) + 1}. ${memoTitle(memo)}`)) }];
}

/** 나누는 줄 앞에 빈 줄이 없으면 윗줄이 제목으로 바뀐다. */
export function fileText(head: string, sections: Draft["sections"]): string {
	return `${head}\n\n${sections.map(({ text }) => text).join("\n\n---\n\n")}\n`;
}

/** 이미 있는 이름이면 뒤에 번호를 붙인다. */
export function* nameCandidates(name: string): Generator<string> {
	yield name;
	for (let number = 2; ; number++) yield `${name} ${number}`;
}

/** 옵시디언 링크나 운영체제에서 쓸 수 없는 글자를 뺀 파일 이름 */
function safeName(title: string): string {
	const cleaned = title
		.normalize("NFC")
		.replace(/[\\/:*?"<>|#^[\]\u0000-\u001f\u007f]/g, "")
		.replace(/\s+/g, " ")
		.replace(/^[.\s]+/, "");
	const name = shorten(cleaned).replace(/[.\s]+$/, "");
	if (!name) return "새 메모";
	return RESERVED.test(name) ? `메모 ${name}` : name;
}

function shorten(name: string): string {
	const encoder = new TextEncoder();
	let bytes = 0;
	let short = "";
	for (const char of name) {
		bytes += encoder.encode(char).length;
		if (bytes > NAME_BYTES) break;
		short += char;
	}
	return short;
}

/** 제목 아래에 넣을 글. 첫 줄은 제목에 그대로 담겼을 때만 빼서 체크박스나 링크, 줄인 글이 사라지지 않게 한다. */
function bodyOf(memo: Memo): string {
	const text = memoBody(memo);
	const [first = "", ...rest] = text.split("\n");
	const inTitle = first.replace(/^#{1,6} /, "").trim() === memoTitle(memo);
	return closeFence((inTitle ? rest.join("\n") : text).replace(/^(?:[^\S\n]*\n)+/, "").trimEnd());
}

/** 닫지 않은 코드 블록이 있으면 닫는다. 그대로 두면 뒤에 오는 메모까지 코드가 된다. */
function closeFence(text: string): string {
	let open: { indent: string; mark: string } | null = null;
	for (const line of text.split("\n")) {
		const [, indent = "", mark = "", rest = ""] = line.match(/^(\s*)(`{3,}|~{3,})(.*)$/) ?? [];
		if (!mark) continue;
		if (!open) {
			if (mark[0] === "~" || !rest.includes("`")) open = { indent, mark };
		} else if (mark.startsWith(open.mark) && !rest.trim()) open = null;
	}
	return open ? `${text}\n${open.indent}${open.mark}` : text;
}
