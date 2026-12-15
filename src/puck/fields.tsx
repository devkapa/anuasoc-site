import { useRef, useState } from "react";
import { FieldLabel, type CustomField, type Field } from "@puckeditor/core";
import { imgSrc } from "./shared";

export type Uploader = (file: File) => Promise<string>;
let uploader: Uploader | null = null;
/** The admin app registers how files are saved; the public site never calls this. */
export const setUploader = (fn: Uploader) => {
	uploader = fn;
};

const box: React.CSSProperties = { display: "grid", gap: 8 };
const btn: React.CSSProperties = {
	padding: "6px 10px",
	border: "1px solid #c9ccd1",
	borderRadius: 6,
	background: "#fff",
	cursor: "pointer",
	fontSize: 13,
};

function ImageInput({ value, onChange, readOnly }: { value?: string; onChange: (v: string) => void; readOnly?: boolean }) {
	const input = useRef<HTMLInputElement>(null);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const src = imgSrc(value);

	async function pick(file?: File | null) {
		if (!file || !uploader) return;
		setError("");
		setBusy(true);
		try {
			onChange(await uploader(file));
		} catch (e) {
			setError(e instanceof Error ? e.message : "Upload failed");
		} finally {
			setBusy(false);
		}
	}

	return (
		<div style={box}>
			{src ? (
				<img src={src} alt="" style={{ width: "100%", maxHeight: 160, objectFit: "contain", background: "#f3f4f6", borderRadius: 6 }} />
			) : (
				<div style={{ padding: 16, textAlign: "center", background: "#f3f4f6", borderRadius: 6, color: "#6b7280", fontSize: 13 }}>No image</div>
			)}
			{!readOnly && (
				<div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
					<button type="button" style={btn} disabled={busy} onClick={() => input.current?.click()}>
						{busy ? "Uploading…" : value ? "Replace image" : "Upload image"}
					</button>
					{value && (
						<button type="button" style={btn} onClick={() => onChange("")}>
							Remove
						</button>
					)}
					<input ref={input} type="file" accept="image/*" hidden onChange={(e) => pick(e.currentTarget.files?.[0])} />
				</div>
			)}
			{error && <div style={{ color: "#b91c1c", fontSize: 12 }}>{error}</div>}
		</div>
	);
}

export const imageField = (label: string): CustomField<string> => ({
	type: "custom",
	label,
	render: ({ value, onChange, readOnly }) => (
		<FieldLabel label={label} el="div" readOnly={readOnly}>
			<ImageInput value={value} onChange={onChange} readOnly={readOnly} />
		</FieldLabel>
	),
});

export const text = (label: string, inline = true): Field => ({ type: "text", label, contentEditable: inline });
export const area = (label: string, inline = true): Field => ({ type: "textarea", label, contentEditable: inline });
export const link = (label: string): Field => ({ type: "text", label });
export const rich = (label: string): Field => ({ type: "richtext", label, contentEditable: true });

/** Canberra local time, stored like 2026-10-15T18:00. */
export const dateTimeField = (label: string): CustomField<string> => ({
	type: "custom",
	label,
	render: ({ value, onChange, readOnly }) => (
		<FieldLabel label={label} readOnly={readOnly}>
		<input
			type="datetime-local"
			value={value ?? ""}
			readOnly={readOnly}
			onChange={(e) => onChange(e.currentTarget.value)}
			style={{ width: "100%", boxSizing: "border-box", padding: 8, border: "1px solid #c9ccd1", borderRadius: 6, font: "inherit" }}
		/>
		</FieldLabel>
	),
});
