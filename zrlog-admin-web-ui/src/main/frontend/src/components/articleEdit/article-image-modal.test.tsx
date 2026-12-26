import { expect, it, jest } from "@jest/globals";
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { AxiosInstance } from "axios";
import type { EditorView } from "@uiw/react-codemirror";
import ArticleImageModal from "./article-image-modal";

jest.mock("antd", () => {
    const Content = ({ children }: { children: React.ReactNode }) => children;
    return { Modal: Content, Space: Content, Typography: { Text: Content } };
});
jest.mock("../../utils/constants", () => ({
    getRes: () => ({ articleEdit: { upload: {} }, common: {} }),
}));

it("previews only local object URLs and releases them on replacement and close", () => {
    const container = document.createElement("div");
    const root = createRoot(container);
    const env = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
    const previousAct = env.IS_REACT_ACT_ENVIRONMENT;
    const create = URL.createObjectURL;
    const revoke = URL.revokeObjectURL;
    const revoked = jest.fn();
    const view = { state: { doc: {} } } as EditorView;
    const file = new File(["pixels"], "花 & 海.gif", { type: "image/gif" });
    const local = `blob:${window.location.origin}/preview`;
    const web = `${window.location.origin}/image.gif`;
    const other = "blob:https://other.example/preview";
    const render = (url: string) => {
        URL.createObjectURL = jest.fn(() => url);
        act(() =>
            root.render(
                <ArticleImageModal
                    selection={{ view, document: view.state.doc, position: 0, files: [file] }}
                    viewRef={{ current: view }}
                    containerRef={{ current: container }}
                    client={{} as AxiosInstance}
                    close={jest.fn()}
                />
            )
        );
        expect(URL.createObjectURL).toHaveBeenCalledWith(file);
        expect(container.textContent).toBe(file.name);
        return container.querySelector("img");
    };
    env.IS_REACT_ACT_ENVIRONMENT = true;
    URL.revokeObjectURL = revoked;
    try {
        const image = render(local);
        expect(image?.src).toBe(local);
        expect(image?.alt).toBe(file.name);
        expect(render(web)).toBeNull();
        expect(revoked).toHaveBeenCalledWith(local);
        expect(render(other)).toBeNull();
        expect(revoked).toHaveBeenCalledWith(web);
    } finally {
        act(() => root.unmount());
        env.IS_REACT_ACT_ENVIRONMENT = previousAct;
        URL.createObjectURL = create;
        URL.revokeObjectURL = revoke;
    }
    expect(revoked).toHaveBeenCalledWith(other);
});
