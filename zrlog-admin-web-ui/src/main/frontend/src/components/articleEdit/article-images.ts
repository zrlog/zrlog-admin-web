import type { AxiosInstance, AxiosRequestConfig } from "axios";

// Only convert still images. In an animated PNG the animation control chunk precedes IDAT.
async function stillImage(file: File) {
    if (file.type === "image/jpeg") return true;
    if (file.type !== "image/png") return false;
    const header = new DataView(await file.slice(0, 65536).arrayBuffer());
    for (let offset = 8; offset + 8 <= header.byteLength; offset += 12 + header.getUint32(offset)) {
        const tag = header.getUint32(offset + 4);
        if (tag === 0x6163544c) return false; // acTL
        if (tag === 0x49444154) return true; // IDAT
    }
    return false;
}

export async function compressArticleImage(file: File): Promise<File> {
    if (!window.createImageBitmap || !(await stillImage(file))) return file;
    const source = await window.createImageBitmap(file);
    try {
        const scale = Math.min(1, 2560 / Math.max(source.width, source.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(source.width * scale));
        canvas.height = Math.max(1, Math.round(source.height * scale));
        const context = canvas.getContext("2d");
        if (!context) return file;
        context.drawImage(source, 0, 0, canvas.width, canvas.height);
        const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", 0.86));
        if (!blob || blob.type !== "image/webp" || !blob.size || blob.size >= file.size) return file;
        return new File([blob], file.name.replace(/\.[^.]+$/, "") + ".webp", { type: blob.type });
    } finally {
        source.close();
    }
}

export async function uploadArticleImages(
    client: AxiosInstance,
    files: File[],
    compress: boolean,
    urls: string[],
    signal: AbortSignal,
    report: (percent: number) => void
) {
    while (urls.length < files.length) {
        const index = urls.length;
        const file = compress ? await compressArticleImage(files[index]) : files[index];
        if (signal.aborted) return;
        const body = new FormData();
        body.append("imgFile", file);
        const config: AxiosRequestConfig & { showError: boolean } = {
            signal,
            showError: false,
            onUploadProgress: ({ loaded, total }) => {
                if (total && !signal.aborted && urls.length === index)
                    report(Math.min(99, Math.round(((index + loaded / total) / files.length) * 100)));
            },
        };
        const { data } = await client.post("/api/admin/upload?dir=image", body, config);
        if (signal.aborted) return;
        const url = data?.data?.url;
        if (data?.error || typeof url !== "string" || !/^(?:https?:\/\/|\/)[^\s<>]+$/i.test(url))
            throw new Error("Invalid image upload response");
        urls.push(url);
    }
}

export function imageMarkdown(urls: string[]) {
    return urls
        .map((url) => "![](" + url.replace(/[()\\]/g, (c) => "%" + c.charCodeAt(0).toString(16)) + ")")
        .join("\n");
}
