import { createElement, Fragment, type ReactNode } from "react";
import { configFor, type AnyData, type Kind } from "./configs";
import type { Metadata } from "./shared";

/**
 * Server-renders an editor document for visitors: the same block render functions the
 * editor uses, with slots (a section's columns, a grid's cards) rendered as plain elements.
 */
export default function PageRender({ kind, data, meta }: { kind: Kind; data: AnyData; meta: Metadata }) {
	const config = configFor(kind) as any;
	const puck = { metadata: meta, isEditing: false, dragRef: null, renderDropZone: () => null };

	const renderItems = (items: any[] = []): ReactNode[] => items.map((item, i) => renderItem(item, item?.props?.id ?? i));

	function renderItem(item: any, key: string | number): ReactNode {
		const block = config.components[item?.type];
		if (!block) return null;
		const props: Record<string, unknown> = { ...block.defaultProps, ...item.props, puck };
		for (const [name, field] of Object.entries<any>(block.fields ?? {})) {
			if (field?.type !== "slot") continue;
			const children = Array.isArray(props[name]) ? (props[name] as any[]) : [];
			props[name] = ({ as = "div", className, style }: { as?: any; className?: string; style?: object }) =>
				createElement(as, { className, style }, ...renderItems(children));
		}
		return createElement(Fragment, { key }, createElement(block.render, props));
	}

	const root = config.root;
	return createElement(root.render, { ...root.defaultProps, ...(data.root as any)?.props, puck, editMode: false, children: renderItems(data.content as any[]) });
}
