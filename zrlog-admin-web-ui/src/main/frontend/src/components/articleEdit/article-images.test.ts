import { expect, jest, test } from "@jest/globals";
import type { AxiosInstance } from "axios";
import { compressArticleImage, imageMarkdown, uploadArticleImages } from "./article-images";

const image = new File(["example"], "image.gif", { type: "image/gif" });
const files = [image, new File(["photo"], "photo.gif", { type: "image/gif" })];
const response = (url: string) => ({ data: { error: 0, data: { url } } });

test("retries from the first unconfirmed image and inserts the batch in order", async () => {
    const post = jest
        .fn<Promise<ReturnType<typeof response>>, [string, FormData]>()
        .mockResolvedValueOnce(response("/a.png"))
        .mockRejectedValueOnce(new Error("offline"))
        .mockResolvedValueOnce(response("/b(2).png"));
    const urls: string[] = [];
    const upload = () =>
        uploadArticleImages(
            { post } as unknown as AxiosInstance,
            files,
            true,
            urls,
            new AbortController().signal,
            jest.fn()
        );
    await expect(upload()).rejects.toThrow("offline");
    expect(urls).toEqual(["/a.png"]);
    await upload();
    expect(post.mock.calls.map(([, body]) => (body.get("imgFile") as File).name)).toEqual([
        "image.gif",
        "photo.gif",
        "photo.gif",
    ]);
    expect(imageMarkdown(urls)).toBe("![](/a.png)\n![](/b%282%29.png)");
});

test("cancellation ignores late progress and responses and stops the batch", async () => {
    const controller = new AbortController();
    const progress = jest.fn();
    const post = jest.fn(
        (
            _path: string,
            _body: FormData,
            config: { onUploadProgress: (event: { loaded: number; total: number }) => void }
        ) => {
            config.onUploadProgress({ loaded: 1, total: 2 });
            controller.abort();
            config.onUploadProgress({ loaded: 2, total: 2 });
            return response("/ignored.png");
        }
    );
    const urls: string[] = [];
    await uploadArticleImages({ post } as unknown as AxiosInstance, files, false, urls, controller.signal, progress);
    expect(progress.mock.calls).toEqual([[25]]);
    expect(urls).toEqual([]);
    expect(post).toHaveBeenCalledTimes(1);
});

test.each(["", "x\n![a](/a.png)", "javascript:alert(1)"])("rejects invalid image URL %s", async (url) => {
    const client = { post: async () => response(url) } as unknown as AxiosInstance;
    await expect(
        uploadArticleImages(client, files, false, [], new AbortController().signal, jest.fn())
    ).rejects.toThrow();
});

test("preserves animated formats instead of exporting the first frame", async () => {
    const bitmap = window.createImageBitmap;
    window.createImageBitmap = jest.fn<Promise<ImageBitmap>, []>();
    try {
        const apng = new File([], "image.png", { type: "image/png" });
        const bytes = new Uint8Array(16);
        bytes.set([97, 99, 84, 76], 12);
        apng.slice = () => ({ arrayBuffer: async () => bytes.buffer } as Blob);
        expect(await compressArticleImage(apng)).toBe(apng);
        expect(await compressArticleImage(image)).toBe(image);
        expect(window.createImageBitmap).not.toHaveBeenCalled();
    } finally {
        window.createImageBitmap = bitmap;
    }
});
