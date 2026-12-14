import type { AxiosInstance } from "axios";
import { afterEach, expect, it, jest } from "@jest/globals";
import { followStaticSync, Publication, recoverPublication } from "./publication-recovery";

const get = jest.fn<Promise<any>, any[]>();
const api = { get } as unknown as AxiosInstance;
const ok = (data: unknown) => ({ data: { error: 0, data } });
const receipt: Publication = { articleId: 8, version: 4, current: true, publishId: "saved", staticStatus: "running" };
afterEach(() => {
    get.mockReset();
    jest.useRealTimers();
});

it("reads a lost save result without repeating the write", async () => {
    const article = { logId: 8, version: 4, title: "Published" };
    get.mockResolvedValueOnce(ok(receipt)).mockResolvedValueOnce(ok({ article }));
    expect(await recoverPublication(api, "saved")).toMatchObject({ data: { article, publication: receipt } });
    expect(get.mock.calls.map(call => call[0])).toEqual(["/api/admin/article/publication", "/api/admin/article-edit"]);
});

it("refuses stale, wrong or now private content", async () => {
    get.mockResolvedValueOnce(ok(receipt));
    expect(await recoverPublication(api, "saved", 7)).toBeUndefined();
    get.mockResolvedValueOnce(ok({ ...receipt, current: false }));
    expect(await recoverPublication(api, "saved")).toBeUndefined();
    for (const change of [{ version: 5 }, { privacy: true }, { rubbish: true }]) {
        get.mockResolvedValueOnce(ok(receipt)).mockResolvedValueOnce(ok({ article: { logId: 8, version: 4, ...change } }));
        expect(await recoverPublication(api, "saved")).toBeUndefined();
    }
});

it("follows an asynchronous terminal result, ignoring stale responses and bounding timeouts", async () => {
    jest.useFakeTimers();
    for (const staticStatus of ["failed", "not-required", "success"]) {
        get.mockResolvedValueOnce(ok({ ...receipt, staticStatus }));
        const done = followStaticSync(api, receipt, () => true);
        jest.advanceTimersByTime(500);
        expect(await done).toBe(staticStatus);
    }
    get.mockResolvedValue(ok(receipt));
    const timeout = followStaticSync(api, receipt, () => true);
    jest.advanceTimersByTime(65000);
    expect(await timeout).toBeUndefined();
    expect(await followStaticSync(api, receipt, () => false)).toBeUndefined();
});
