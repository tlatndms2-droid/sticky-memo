import { Plugin } from "obsidian";
import { Memos } from "./core/memos";
import { Surfaces } from "./core/surfaces";
import { UiSlots } from "./core/ui";
import { registerCard } from "./features/card";
import { registerCompile } from "./features/compile";
import { registerCreate } from "./features/create";
import { registerList } from "./features/list";
import { registerSource } from "./features/source";
import { registerTrash } from "./features/trash";

export default class StickyMemoPlugin extends Plugin {
	memos!: Memos;
	slots!: UiSlots;
	surfaces!: Surfaces;

	async onload() {
		this.memos = new Memos(this.app);
		this.slots = new UiSlots();
		this.surfaces = new Surfaces(this.app, this.memos, this.slots);
		// 기능 브랜치가 이 파일을 고치지 않도록 모든 기능을 처음부터 등록해 둔다.
		[registerCard, registerList, registerCreate, registerSource, registerCompile, registerTrash].forEach((register) => register(this));
		this.surfaces.start(this);
	}
}
