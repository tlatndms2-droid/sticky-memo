import { StateEffect, StateField } from "@codemirror/state";
import { Decoration, EditorView, type DecorationSet } from "@codemirror/view";
import type { TextRange } from "./find";

export const MARK_CLASS = "sticky-memo-source-mark";

/** 강조할 범위. null이면 강조를 지운다. */
export const setMark = StateEffect.define<TextRange | null>();

/** 화면에만 칠한다. md의 글은 바꾸지 않는다. */
export const markField = StateField.define<DecorationSet>({
	create: () => Decoration.none,
	update: (marks, transaction) =>
		transaction.effects.reduce(
			(current, effect) => (effect.is(setMark) ? (effect.value ? Decoration.set(Decoration.mark({ class: MARK_CLASS }).range(effect.value.from, effect.value.to)) : Decoration.none) : current),
			marks.map(transaction.changes),
		),
	provide: (field) => EditorView.decorations.from(field),
});
