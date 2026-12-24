import type { Memo, NoteData } from "./types";

/** 목록에 있든 휴지통에 있든 같은 방법으로 비교하려고 하나로 묶은 모양 */
interface Entry {
	memo: Memo;
	deletedAt: string | null;
}

// 저장과 읽기를 거치면 속성 순서가 달라질 수 있어 이름순으로 맞춰 비교한다.
export function same(a: unknown, b: unknown): boolean {
	const sorted = (value: unknown) =>
		JSON.stringify(value, (_key, v) => (v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([p], [q]) => (p < q ? -1 : 1))) : v));
	return sorted(a) === sorted(b);
}

function entries(data: NoteData | null): Map<string, Entry> {
	const map = new Map<string, Entry>();
	data?.memos.forEach((memo) => map.set(memo.id, { memo, deletedAt: null }));
	data?.trash.forEach(({ memo, deletedAt }) => map.set(memo.id, { memo, deletedAt }));
	return map;
}

/** 두 기기가 각자 합쳐도 같은 사본이 여러 개 생기지 않도록 내용에서 이름을 만든다. */
function copyId(id: string, text: string): string {
	let hash = 5381;
	for (let i = 0; i < text.length; i++) hash = ((hash * 33) ^ text.charCodeAt(i)) >>> 0;
	return `${id}~${hash.toString(36)}`;
}

/** 한쪽만 바꾼 값은 그쪽을, 둘 다 바꾼 값은 ours를 고른다. */
function pick<T>(base: T, ours: T, theirs: T): T {
	return same(ours, base) ? theirs : ours;
}

function mergeEntry(base: Entry | undefined, ours: Entry, theirs: Entry): Entry[] {
	const from = base?.memo ?? ours.memo;
	const memo = Object.fromEntries(
		[...new Set([...Object.keys(ours.memo), ...Object.keys(theirs.memo)])]
			.map((key) => key as keyof Memo)
			.map((key) => [key, base ? pick(from[key], ours.memo[key], theirs.memo[key]) : ours.memo[key]])
			.filter(([, value]) => value !== undefined),
	) as unknown as Memo;
	// 핀과 위치는 함께 움직여야 하므로 섞지 않고 한쪽 것을 통째로 쓴다.
	const place = base && same(placeOf(ours.memo), placeOf(base.memo)) ? theirs.memo : ours.memo;
	delete memo.home;
	Object.assign(memo, placeOf(place));

	const oursEdited = ours.memo.text !== base?.memo.text;
	const theirsEdited = theirs.memo.text !== base?.memo.text;
	let deletedAt = base ? pick(base.deletedAt, ours.deletedAt, theirs.deletedAt) : ours.deletedAt && theirs.deletedAt;
	// 한쪽이 지우는 동안 다른 쪽이 내용을 고쳤으면 고친 내용을 살린다.
	if ((ours.deletedAt && !theirs.deletedAt && theirsEdited) || (theirs.deletedAt && !ours.deletedAt && oursEdited)) deletedAt = null;

	if (ours.memo.text === theirs.memo.text || !oursEdited || !theirsEdited) return [{ memo, deletedAt }];
	const copy: Memo = { ...memo, id: copyId(memo.id, theirs.memo.text), text: theirs.memo.text, x: memo.x + 28, y: memo.y + 28 };
	return [{ memo, deletedAt }, { memo: copy, deletedAt }];
}

function placeOf(memo: Memo): Pick<Memo, "x" | "y" | "pinned" | "home"> {
	const { x, y, pinned, home } = memo;
	return home ? { x, y, pinned, home } : { x, y, pinned };
}

function mergeId(base: Entry | undefined, ours: Entry | undefined, theirs: Entry | undefined): Entry[] {
	if (same(ours, theirs)) return ours ? [ours] : [];
	if (base && same(ours, base)) return theirs ? [theirs] : [];
	if (base && same(theirs, base)) return ours ? [ours] : [];
	if (ours && theirs) return mergeEntry(base, ours, theirs);
	return [(ours ?? theirs)!];
}

/**
 * 다른 곳에서 바뀐 내용(theirs)을 지금 내용(ours)에 합친다. base는 둘이 갈라지기 전 내용이다.
 * 같은 메모의 글을 양쪽에서 다르게 고쳤으면 한쪽을 버리지 않고 메모 두 장으로 남긴다.
 */
export function mergeNotes(base: NoteData | null, ours: NoteData, theirs: NoteData): NoteData {
	const [b, o, t] = [entries(base), entries(ours), entries(theirs)];
	const ids = (data: NoteData | null) => data?.memos.map((memo) => memo.id) ?? [];
	const lead = base && same(ids(ours), ids(base)) ? t : o;
	const order = [...new Set([...lead.keys(), ...o.keys(), ...t.keys()])];
	const merged = new Map<string, Entry>();
	order.flatMap((id) => mergeId(b.get(id), o.get(id), t.get(id))).forEach((entry) => {
		if (!merged.has(entry.memo.id)) merged.set(entry.memo.id, entry);
	});
	const all = [...merged.values()];
	const noteDeletedAt = pick(base?.noteDeletedAt, ours.noteDeletedAt, theirs.noteDeletedAt);
	return {
		version: 1,
		path: ours.path,
		memos: all.filter((entry) => !entry.deletedAt).map((entry) => entry.memo),
		trash: all.flatMap(({ memo, deletedAt }) => (deletedAt ? [{ memo, deletedAt }] : [])).sort((p, q) => (p.deletedAt < q.deletedAt ? 1 : p.deletedAt > q.deletedAt ? -1 : 0)),
		...(noteDeletedAt ? { noteDeletedAt } : {}),
	};
}
