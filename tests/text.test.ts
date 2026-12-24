import assert from "node:assert/strict";
import { test } from "node:test";
import { memoBody, memoTitle } from "../src/core/types.ts";
import { toggleTask } from "../src/features/card/tasks.ts";

const source = (text: string) => ({ text, at: 0 });

test("쓴 글은 첫 줄까지 모두 본문에 보인다", () => {
	assert.equal(memoBody({ text: "우유 사기" }), "우유 사기");
	assert.equal(memoBody({ text: "우유 사기\n빵 사기" }), "우유 사기\n빵 사기");
	assert.equal(memoBody({ text: "가\n가나", source: source("가\n가나") }), "가\n가나");
	assert.equal(memoBody({ text: "가\n가", source: source("가\n\n가") }), "가\n가");
});

test("1.0.0에서 드래그로 만든 메모는 덧붙인 제목 줄만 뺀다", () => {
	const long = "물은 조금씩 자주보다 한 번에 충분히 준다.";
	assert.equal(memoBody({ text: `${long.slice(0, 18)}…\n${long}`, source: source(long) }), long);
	assert.equal(memoBody({ text: "굵게\n**굵게**", source: source("**굵게**") }), "**굵게**");
});

test("제목은 기호를 빼고 길면 줄인다", () => {
	assert.equal(memoTitle({ text: "- [ ] 우유 사기\n빵" }), "우유 사기");
	assert.equal(memoTitle({ text: "가".repeat(50) }), `${"가".repeat(40)}…`);
	assert.equal(memoTitle({ text: "" }), "새 메모");
});

test("첫 줄의 체크박스도 눌린다", () => {
	assert.equal(toggleTask("- [ ] 우유\n- [ ] 빵", 0, 2, true), "- [x] 우유\n- [ ] 빵");
	assert.equal(toggleTask("- [ ] 우유\n- [ ] 빵", 1, 2, true), "- [ ] 우유\n- [x] 빵");
});
