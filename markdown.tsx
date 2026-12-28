// A lightweight Markdown renderer for the plugin's cards and panes (the platform gives plugins no markdown engine):
// headings, fenced code, lists, blockquotes and paragraphs as blocks; bold, italic, inline code and links inline.
// Enough for plans and questions; anything fancier is shown as its text.

import { Heading } from "@earendil-works/elanor-react";
import type { CSSProperties, ReactNode } from "react";

const mono: CSSProperties = { fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", fontSize: "0.9em" };
const codeBox: CSSProperties = {
	...mono,
	background: "rgba(128, 128, 128, 0.12)",
	borderRadius: 6,
	padding: "8px 10px",
	whiteSpace: "pre-wrap",
	wordBreak: "break-word",
	margin: 0,
};
const inlineCode: CSSProperties = {
	...mono,
	background: "rgba(128, 128, 128, 0.16)",
	borderRadius: 4,
	padding: "1px 4px",
};
const paragraph: CSSProperties = { margin: 0, lineHeight: 1.5 };

/** Renders `text` as Markdown blocks. */
export function Markdown({ text, compact = false }: { readonly text: string; readonly compact?: boolean }) {
	const blocks = parseBlocks(text);
	return (
		<div style={{ display: "flex", flexDirection: "column", gap: compact ? 4 : 8 }} data-md>
			{blocks.map((block) => (
				<Block key={blockKey(block)} block={block} compact={compact} />
			))}
		</div>
	);
}

type Block =
	| { readonly kind: "code"; readonly code: string }
	| { readonly kind: "heading"; readonly level: number; readonly text: string }
	| { readonly kind: "list"; readonly ordered: boolean; readonly items: readonly string[] }
	| { readonly kind: "quote"; readonly text: string }
	| { readonly kind: "paragraph"; readonly text: string };

/** A block's key: its kind and the start of its content. */
function blockKey(block: Block): string {
	switch (block.kind) {
		case "code":
			return `code:${block.code.slice(0, 40)}`;
		case "heading":
			return `h:${block.level}:${block.text.slice(0, 40)}`;
		case "list":
			return `l:${block.items[0] ?? ""}`;
		case "quote":
			return `q:${block.text.slice(0, 40)}`;
		default:
			return `p:${block.text.slice(0, 40)}`;
	}
}

function parseBlocks(text: string): Block[] {
	const blocks: Block[] = [];
	const lines = text.split("\n");
	let paragraphLines: string[] = [];
	let list: { ordered: boolean; items: string[] } | undefined;
	let quote: string[] = [];
	const flush = () => {
		if (paragraphLines.length > 0) blocks.push({ kind: "paragraph", text: paragraphLines.join(" ") });
		paragraphLines = [];
		if (list !== undefined) blocks.push({ kind: "list", ordered: list.ordered, items: list.items });
		list = undefined;
		if (quote.length > 0) blocks.push({ kind: "quote", text: quote.join(" ") });
		quote = [];
	};
	let inCode = false;
	let code: string[] = [];
	for (const line of lines) {
		if (line.trimStart().startsWith("```")) {
			if (inCode) {
				blocks.push({ kind: "code", code: code.join("\n") });
				code = [];
				inCode = false;
			} else {
				flush();
				inCode = true;
			}
			continue;
		}
		if (inCode) {
			code.push(line);
			continue;
		}
		const heading = /^(#{1,4})\s+(.*)$/.exec(line);
		const item = /^\s*(?:([-*+])\s+(.*)|(\d+)[.)]\s+(.*))$/.exec(line);
		const quoted = /^>\s?(.*)$/.exec(line);
		if (heading !== null) {
			flush();
			blocks.push({ kind: "heading", level: heading[1]!.length, text: heading[2]! });
		} else if (item !== null) {
			if (quote.length > 0 || paragraphLines.length > 0) flush();
			const ordered = item[3] !== undefined;
			const content = ordered ? item[4]! : item[2]!;
			if (list === undefined || list.ordered !== ordered) {
				if (list !== undefined) flush();
				list = { ordered, items: [] };
			}
			list.items.push(content);
		} else if (quoted !== null) {
			if (list !== undefined || paragraphLines.length > 0) flush();
			quote.push(quoted[1]!);
		} else if (line.trim() === "") {
			flush();
		} else {
			if (list !== undefined || quote.length > 0) flush();
			paragraphLines.push(line.trim());
		}
	}
	if (inCode && code.length > 0) blocks.push({ kind: "code", code: code.join("\n") });
	flush();
	return blocks;
}

function Block({ block, compact }: { readonly block: Block; readonly compact: boolean }) {
	switch (block.kind) {
		case "code":
			return (
				<pre style={codeBox} data-md-code>
					{block.code}
				</pre>
			);
		case "heading": {
			const level = Math.min(6, block.level + 2) as 1 | 2 | 3 | 4 | 5 | 6;
			const size = Math.min(6, Math.max(1, block.level + (compact ? 2 : 1))) as 1 | 2 | 3 | 4 | 5 | 6;
			return (
				<Heading level={level} size={size} style={{ margin: 0 }} data-md-heading={block.level}>
					{inline(block.text)}
				</Heading>
			);
		}
		case "list":
			return (
				<div
					style={{ display: "flex", flexDirection: "column", gap: 2 }}
					data-md-list={block.ordered ? "ordered" : "bullet"}
				>
					{block.items.map((item) => (
						<div key={item} style={{ ...paragraph, paddingLeft: 4 }}>
							{block.ordered ? `${block.items.indexOf(item) + 1}. ` : "•  "}
							{inline(item)}
						</div>
					))}
				</div>
			);
		case "quote":
			return (
				<div
					style={{ ...paragraph, borderLeft: "3px solid rgba(128,128,128,0.4)", paddingLeft: 10, opacity: 0.9 }}
					data-md-quote
				>
					{inline(block.text)}
				</div>
			);
		default:
			return (
				<p style={paragraph} data-md-paragraph>
					{inline(block.text)}
				</p>
			);
	}
}

/** Inline marks: **bold**, *italic*, `code` and [text](url). */
function inline(text: string): ReactNode[] {
	const out: ReactNode[] = [];
	const re = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`|\[[^\]]+\]\([^)\s]+\))/g;
	let last = 0;
	let key = 0;
	for (const match of text.matchAll(re)) {
		if (match.index > last) out.push(text.slice(last, match.index));
		const token = match[0];
		if (token.startsWith("**")) out.push(<strong key={key++}>{token.slice(2, -2)}</strong>);
		else if (token.startsWith("`"))
			out.push(
				<code key={key++} style={inlineCode}>
					{token.slice(1, -1)}
				</code>,
			);
		else if (token.startsWith("*")) out.push(<em key={key++}>{token.slice(1, -1)}</em>);
		else {
			const link = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(token);
			out.push(
				<span key={key++} style={{ color: "var(--piw-accent, #0969da)", textDecoration: "underline" }}>
					{link?.[1] ?? token}
				</span>,
			);
		}
		last = match.index + token.length;
	}
	if (last < text.length) out.push(text.slice(last));
	return out;
}
