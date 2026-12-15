import { useRef, useState } from "react";
import { FieldLabel, type CustomField } from "@puckeditor/core";
import { imgSrc } from "./shared";

export type Uploader = (file: File) => Promise<string>;
let uploader: Uploader | null = null;
/** The admin app registers how files are saved; the public site never calls this. */
export const setUploader = (fn: Uploader) => {
	uploader = fn;
};
export const uploadImage = (file: File) => {
	if (!uploader) throw new Error("Uploads aren't available here.");
	return uploader(file);
};

function ImageInput({ value, onChange, readOnly }: { value?: string; onChange: (v: string) => void; readOnly?: boolean }) {
	const input = useRef<HTMLInputElement>(null);
	const [busy, setBusy] = useState(false);
	const [over, setOver] = useState(false);
	const [error, setError] = useState("");
	const src = imgSrc(value);

	async function pick(file?: File | null) {
		if (!file) return;
		setError("");
		setBusy(true);
		try {
			onChange(await uploadImage(file));
		} catch (e) {
			setError(e instanceof Error ? e.message : "Upload failed");
		} finally {
			setBusy(false);
		}
	}

	return (
		<div className="asoc-img-field">
			<button
				type="button"
				className={`asoc-img-drop${over ? " over" : ""}`}
				disabled={readOnly || busy}
				onClick={() => input.current?.click()}
				onDragOver={(e) => {
					e.preventDefault();
					setOver(true);
				}}
				onDragLeave={() => setOver(false)}
				onDrop={(e) => {
					e.preventDefault();
					setOver(false);
					pick(e.dataTransfer.files?.[0]);
				}}
			>
				{src ? <img src={src} alt="" /> : <span className="asoc-img-empty">Click or drop an image</span>}
				{!readOnly && <span className="asoc-img-cta">{busy ? "Uploading…" : src ? "Replace" : "Choose image"}</span>}
			</button>
			{value && !readOnly && (
				<button type="button" className="asoc-img-remove" onClick={() => onChange("")}>
					Remove image
				</button>
			)}
			<input ref={input} type="file" accept="image/*" hidden onChange={(e) => pick(e.currentTarget.files?.[0])} />
			{error && <div className="asoc-img-error">{error}</div>}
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

/** Canberra local time, stored like 2026-10-15T18:00. */
export const dateTimeField = (label: string): CustomField<string> => ({
	type: "custom",
	label,
	render: ({ value, onChange, readOnly }) => (
		<FieldLabel label={label} readOnly={readOnly}>
			<input className="asoc-input" type="datetime-local" value={value ?? ""} readOnly={readOnly} onChange={(e) => onChange(e.currentTarget.value)} />
		</FieldLabel>
	),
});
