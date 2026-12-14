import type {AxiosInstance} from "axios";
import {afterEach, expect, it, jest} from "@jest/globals";
import {forgetPublication, pendingPublications, rememberPublication} from "./pending-publications";
import {checkPendingPublication} from "./publication-recovery";

const id = "16a15b98-f54c-49bd-ac9a-ffd5bf643901";
const other = "16a15b98-f54c-49bd-ac9a-ffd5bf643902";
const ok = (data: unknown) => ({data: {error:0,data}});
const user = ok({userId:1,key:"current"});
const row = {publishId:id,articleId:8,version:2,current:true,staticStatus:"failed"};
const pending = {publishId:id,articleId:8,startedAt:Date.now()};
const get = jest.fn<Promise<any>, any[]>();
const post = jest.fn<Promise<any>, any[]>();
const api = {get,post} as unknown as AxiosInstance;

afterEach(() => {
    localStorage.clear();
    jest.restoreAllMocks();
    get.mockReset();
    post.mockReset();
    jest.useRealTimers();
});

it("keeps independent attempts for each account and site without storing the document", () => {
    jest.useFakeTimers();
    rememberPublication(1,id);
    rememberPublication(1,other,8);
    rememberPublication(2,id,9);
    expect(pendingPublications(1)).toHaveLength(2);
    expect(pendingPublications(2)).toEqual([{publishId:id,articleId:9,startedAt:Date.now()}]);
    const base = document.createElement("base");
    base.href = "/other/";
    document.head.appendChild(base);
    try { expect(pendingPublications(1)).toEqual([]); } finally { base.remove(); }
    forgetPublication(1,other);
    expect(pendingPublications(1)[0].articleId).toBe(0);
    expect(pendingPublications(2)).toHaveLength(1);
    jest.advanceTimersByTime(7*24*60*60*1000+1);
    expect(pendingPublications(1)).toEqual([]);
});

it("ignores damaged storage and cannot block a write if browser storage is full", () => {
    rememberPublication(1,id,8);
    localStorage.setItem(Object.keys(localStorage)[0],"{oops");
    expect(pendingPublications(1)).toEqual([]);
    jest.spyOn(Storage.prototype,"setItem").mockImplementation(() => { throw Error("quota"); });
    expect(() => rememberPublication(1,other)).not.toThrow();
});

it("makes no write for an account change, a stale version, a mismatched target or automatic recovery", async () => {
    const attempt = (retry=true) => checkPendingPublication(api,pending,1,"current",()=>true,retry);
    get.mockResolvedValueOnce(ok({userId:2,key:"different"}));
    expect(await attempt()).toBeUndefined();
    expect(get).toHaveBeenCalledTimes(1);
    for (const change of [{current:false},{articleId:9},{staticStatus:"running"},{staticStatus:"rejected"}]) {
        get.mockResolvedValueOnce(user).mockResolvedValueOnce(ok({...row,...change}));
        await attempt();
    }
    get.mockResolvedValueOnce(user).mockResolvedValueOnce(ok(row));
    expect(await attempt(false)).toEqual(row);
    expect(post).not.toHaveBeenCalled();
});

it("retries only the refresh endpoint and ignores mismatched results",async () => {
    for (const version of [2,3]) {
        get.mockResolvedValueOnce(user).mockResolvedValueOnce(ok({...row,staticStatus:"running",retryable:true}));
        post.mockResolvedValueOnce(ok({...row,version,staticStatus:"success"}));
        const result = await checkPendingPublication(api,pending,1,"current",()=>true,true);
        expect(result?.staticStatus).toBe(version === 2 ? "success" : undefined);
        expect(post).toHaveBeenLastCalledWith("/api/admin/article/retryPublication",{},
            expect.objectContaining({params:{publishId:id}}));
    }
});
