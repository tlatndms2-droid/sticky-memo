import esbuild from "esbuild";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";

const production = process.argv[2] === "production";

// 기능 세션이 같은 파일을 고치지 않도록 스타일을 나눠 두고 빌드할 때 하나로 합친다.
// core.css가 먼저 와야 기능 스타일이 기본 모양을 덮을 수 있다.
const mergeStyles = {
	name: "merge-styles",
	setup(build) {
		build.onStart(() => {
			const files = readdirSync("src/styles").filter((name) => name.endsWith(".css") && name !== "core.css").sort();
			writeFileSync("styles.css", ["core.css", ...files].map((name) => readFileSync(`src/styles/${name}`, "utf8").trim()).join("\n\n") + "\n");
		});
	},
};

const context = await esbuild.context({
	entryPoints: ["src/main.ts"],
	bundle: true,
	// 옵시디언이 실행할 때 이미 갖고 있는 모듈은 묶지 않는다.
	external: ["obsidian", "electron", "@codemirror/*", "@lezer/*"],
	format: "cjs",
	target: "es2022",
	logLevel: "info",
	sourcemap: production ? false : "inline",
	treeShaking: true,
	outfile: "main.js",
	plugins: [mergeStyles],
});

if (production) {
	await context.rebuild();
	await context.dispose();
} else {
	await context.watch();
}
