import {afterEach, expect, it, jest} from "@jest/globals";
import * as offline from "./offline-copy";

const initial = {record: {id: "1.2", modified: 100}, text: {title: "Diary", markdown: "First"}} as offline.OpenCopy;
const settle = async () => {
    for (let i = 0; i < 10; i++) await Promise.resolve();
};
const click = (name: string) => {
    const button = Array.from(document.querySelectorAll("button")).find(item => item.textContent === name);
    if (!button) throw Error("Missing button " + name);
    button.click();
};
const guarded = () => !window.dispatchEvent(new Event("beforeunload", {cancelable: true}));
const edit = (text: string) => {
    const body = document.querySelector("textarea")!;
    body.value = text;
    body.dispatchEvent(new Event("input"));
    return body;
};

afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
    document.body.replaceChildren();
});

it("does not autosave an empty string or prompt on leaving after lock", async () => {
    jest.useFakeTimers();
    jest.spyOn(offline, "listCopies").mockResolvedValue([initial.record]);
    jest.spyOn(offline, "unlock").mockResolvedValue(initial);
    const updateCopy = jest.spyOn(offline, "updateCopy").mockImplementation(async (copy, markdown) =>
        ({...copy, text: {...copy.text, markdown}}));
    await import("./writer");
    await settle();
    click("Unlock");
    await settle();
    edit("Later");
    expect(guarded()).toBe(true);
    click("Lock");
    await settle();
    expect(document.querySelector("textarea")).toBeNull();
    expect(document.body.textContent).not.toContain("Diary");
    expect(guarded()).toBe(false);
    document.dispatchEvent(new Event("visibilitychange"));
    jest.advanceTimersByTime(1000);
    expect(updateCopy).toHaveBeenCalledTimes(1);
    expect(updateCopy).toHaveBeenCalledWith(initial, "Later");

    click("Unlock");
    await settle();
    const body = edit("Third");
    updateCopy.mockRejectedValueOnce(new DOMException("full", "QuotaExceededError"));
    click("Return to editor");
    await settle();
    expect(document.querySelector("output")?.textContent).toContain("Storage is full");
    expect(body.readOnly).toBe(false);
    expect(body.value).toBe("Third");
    expect(guarded()).toBe(true);
    click("Lock");
    await settle();
    expect(updateCopy).toHaveBeenLastCalledWith(initial, "Third");
    expect(guarded()).toBe(false);
    expect(document.querySelector("textarea")).toBeNull();
});
