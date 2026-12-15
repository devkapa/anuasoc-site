// Shrinks photos before upload so pages stay fast and the repo stays small.
const MAX = 2000;

export async function prepareImage(file: File): Promise<{ base64: string; ext: string; previewUrl: string }> {
	if (!file.type.startsWith("image/")) throw new Error("That file isn't an image.");
	const keepAsIs = file.type === "image/svg+xml" || file.type === "image/gif" || (file.size < 400_000 && /png|jpe?g|webp/.test(file.type));
	if (keepAsIs) {
		const ext = file.type === "image/svg+xml" ? "svg" : file.type.split("/")[1].replace("jpeg", "jpg");
		return { base64: await toBase64(file), ext, previewUrl: URL.createObjectURL(file) };
	}
	const bmp = await createImageBitmap(file);
	const scale = Math.min(1, MAX / Math.max(bmp.width, bmp.height));
	const canvas = document.createElement("canvas");
	canvas.width = Math.round(bmp.width * scale);
	canvas.height = Math.round(bmp.height * scale);
	canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
	// PNGs may have transparency (logos), so keep them PNG; photos become JPEG.
	const png = file.type === "image/png";
	const blob = await new Promise<Blob>((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error("Couldn't process that image."))), png ? "image/png" : "image/jpeg", 0.85));
	if (blob.size > 20_000_000) throw new Error("That image is too large (over 20 MB even after shrinking).");
	return { base64: await toBase64(blob), ext: png ? "png" : "jpg", previewUrl: URL.createObjectURL(blob) };
}

function toBase64(blob: Blob): Promise<string> {
	return new Promise((res, rej) => {
		const r = new FileReader();
		r.onload = () => res(String(r.result).split(",")[1]);
		r.onerror = () => rej(r.error);
		r.readAsDataURL(blob);
	});
}
