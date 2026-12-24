import type { MemoColor } from "./types";

export interface ColorSpec {
	name: string;
	body: string;
	header: string;
	border: string;
	accent: string;
	text: string;
}

/** 디자인 기획서의 색상 값. 순서는 색 고르기와 색 필터에 보이는 순서다. */
export const COLORS: Record<MemoColor, ColorSpec> = {
	white: { name: "흰색", body: "#ffffff", header: "#ffffff", border: "#dadada", accent: "#8a8a8a", text: "#333333" },
	yellow: { name: "노랑", body: "#fdf6dc", header: "#f6e6a6", border: "#e9d895", accent: "#b98a12", text: "#6b4f08" },
	purple: { name: "보라", body: "#f3effe", header: "#ddd2fb", border: "#d6c9f7", accent: "#7a4be8", text: "#4a2c93" },
	green: { name: "초록", body: "#eaf6ec", header: "#c5e6cb", border: "#bcdfc3", accent: "#3b8f4f", text: "#23592f" },
	pink: { name: "분홍", body: "#fdeef3", header: "#f8cfdc", border: "#f2c4d3", accent: "#cc4d79", text: "#7d2a48" },
	gray: { name: "회색", body: "#f3f3f3", header: "#dcdcdc", border: "#d5d5d5", accent: "#777777", text: "#3f3f3f" },
};
