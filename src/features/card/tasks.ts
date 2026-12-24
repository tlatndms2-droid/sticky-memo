const TASK = /^((?:\s|>)*(?:[-*+]|\d+[.)])\s+\[)(.)(?=\]\s)/;
const FENCE = /^(?:\s|>)*(`{3,}|~{3,})/;

/** 화면에 보이는 index번째 체크박스의 줄을 고친다. 글에서 찾은 개수가 화면의 개수와 다르면 null. */
export function toggleTask(text: string, index: number, total: number, checked: boolean): string | null {
	const lines = text.split("\n");
	const tasks: number[] = [];
	let fence: string | null = null;
	lines.forEach((line, at) => {
		// 첫 줄은 제목이라 체크박스로 그리지 않는다.
		if (at === 0) return;
		const mark = line.match(FENCE)?.[1];
		if (fence) {
			if (mark?.startsWith(fence)) fence = null;
		} else if (mark) fence = mark;
		else if (TASK.test(line)) tasks.push(at);
	});
	if (tasks.length !== total) return null;
	const at = tasks[index]!;
	lines[at] = lines[at]!.replace(TASK, `$1${checked ? "x" : " "}`);
	return lines.join("\n");
}
