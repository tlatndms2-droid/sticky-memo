import assert from "node:assert/strict";
import { test } from "node:test";
import { mergeNotes } from "../src/core/merge.ts";
import type { Memo, NoteData } from "../src/core/types.ts";

const memo = (id: string, patch: Partial<Memo> = {}): Memo => ({ id, text: id, color: "white", x: 0, y: 0, w: 290, h: 150, closed: false, folded: false, pinned: false, ...patch });
const note = (memos: Memo[], trash: Memo[] = []): NoteData => ({ version: 1, path: "a.md", memos, trash: trash.map((m) => ({ memo: m, deletedAt: "2026-01-01T00:00:00.000Z" })) });
const texts = (data: NoteData) => data.memos.map((m) => m.text);

test("서로 다른 메모를 고치면 둘 다 반영한다", () => {
	const base = note([memo("1"), memo("2")]);
	assert.deepEqual(texts(mergeNotes(base, note([memo("1", { text: "가" }), memo("2")]), note([memo("1"), memo("2", { text: "나" })]))), ["가", "나"]);
});

test("같은 메모의 글을 다르게 고치면 두 장으로 남긴다", () => {
	const base = note([memo("1")]);
	const ours = note([memo("1", { text: "가" })]);
	const theirs = note([memo("1", { text: "나" })]);
	const merged = mergeNotes(base, ours, theirs);
	assert.deepEqual(texts(merged), ["가", "나"]);
	assert.deepEqual(mergeNotes(theirs, merged, merged), merged);
});

test("한쪽은 글을, 다른 쪽은 색과 위치를 바꾸면 한 장에 합친다", () => {
	const merged = mergeNotes(note([memo("1")]), note([memo("1", { text: "가" })]), note([memo("1", { color: "pink", x: 50 })]));
	assert.equal(merged.memos.length, 1);
	assert.deepEqual([merged.memos[0].text, merged.memos[0].color, merged.memos[0].x], ["가", "pink", 50]);
});

test("한쪽에서만 지운 메모는 휴지통에 있다", () => {
	const merged = mergeNotes(note([memo("1")]), note([], [memo("1")]), note([memo("1")]));
	assert.deepEqual([merged.memos.length, merged.trash.length], [0, 1]);
});

test("지우는 동안 다른 쪽에서 글을 고쳤으면 살린다", () => {
	const merged = mergeNotes(note([memo("1")]), note([], [memo("1")]), note([memo("1", { text: "고침" })]));
	assert.deepEqual([texts(merged), merged.trash.length], [["고침"], 0]);
});

test("완전히 지운 메모가 되살아나지 않는다", () => {
	const base = note([], [memo("1")]);
	assert.equal(mergeNotes(base, note([]), base).trash.length, 0);
});

test("양쪽에서 새로 만든 메모를 모두 남긴다", () => {
	assert.deepEqual(texts(mergeNotes(note([]), note([memo("1")]), note([memo("2")]))), ["1", "2"]);
});

test("갈라지기 전 내용을 몰라도 글이 다르면 둘 다 남긴다", () => {
	assert.deepEqual(texts(mergeNotes(null, note([memo("1", { text: "가" })]), note([memo("1", { text: "나" })]))), ["가", "나"]);
});

test("핀과 돌아갈 자리는 한쪽 것을 함께 쓴다", () => {
	const pinned = memo("1", { pinned: true, x: 5, y: 5, home: { x: 0, y: 900 } });
	assert.deepEqual(mergeNotes(note([memo("1")]), note([memo("1", { text: "가" })]), note([pinned])).memos[0], { ...pinned, text: "가" });
});
