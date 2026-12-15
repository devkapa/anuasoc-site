import { createContext, useContext } from "react";

/** Things deep editor controls need: uploading, the image library, and the site's pages for link pickers. */
export type EdCtx = {
	upload: (file: File) => Promise<string>;
	images: () => Promise<string[]>;
	links: { label: string; url: string }[];
	device: "desktop" | "phone";
};
export const EditorContext = createContext<EdCtx>({ upload: async () => "", images: async () => [], links: [], device: "desktop" });
export const useEd = () => useContext(EditorContext);
