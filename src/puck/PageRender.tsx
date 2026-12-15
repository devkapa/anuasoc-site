import { createElement, Fragment } from "react";
import { configFor, type AnyData, type Kind } from "./configs";
import type { Metadata } from "./shared";

/**
 * Server-renders an editor document for visitors. The blocks have no slots, so this is
 * just "root wraps the blocks in order", which keeps the HTML identical to hand-written markup.
 */
export default function PageRender({ kind, data, meta }: { kind: Kind; data: AnyData; meta: Metadata }) {
	const config = configFor(kind) as any;
	const puck = { metadata: meta, isEditing: false, dragRef: null, renderDropZone: () => null };
	const children = (data.content ?? []).map((item: any, i: number) => {
		const block = config.components[item.type];
		if (!block) return null;
		return createElement(Fragment, { key: item.props?.id ?? i }, createElement(block.render, { ...block.defaultProps, ...item.props, puck }));
	});
	const root = config.root;
	return createElement(root.render, { ...root.defaultProps, ...(data.root as any)?.props, puck, editMode: false, children });
}
