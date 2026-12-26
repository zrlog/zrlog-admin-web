import { expect, it, jest } from "@jest/globals";
import { act, ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { Location, MemoryRouter, useLocation } from "react-router-dom";
import { AIProviderType } from "../../../type";
import EncryptedEditor from "./encrypted-editor";

const mockSealed = { markdown: "sealed:markdown", content: "sealed:html", encryption: "metadata" };
const mockSaved = {
    article: { ...mockSealed, logId: 18, title: "Private", version: 0, typeId: 1, rubbish: false, privacy: true },
};
const mockPost = jest.fn<Promise<unknown>, unknown[]>();

jest.mock("../../../base/AppBase", () => ({ useAxiosBaseInstance: () => ({ post: mockPost }) }));
jest.mock("../../../utils/account-access", () => ({ hasAction: () => true }));
jest.mock("../../../utils/article-cache", () => ({ removeLocalArticleCache: () => undefined }));
jest.mock("../../../utils/article-draft-storage", () => ({}));
jest.mock("../../../utils/cache", () => ({}));
jest.mock("../../../utils/helpers", () => ({ disableExitTips: () => undefined }));
jest.mock("../../../utils/constants", () => ({
    createUri: "/create",
    getRealRouteUrl: (url: string) => url,
    getRes: () => ({ articleEdit: { encryption: {}, version: { fields: {} } } }),
}));
jest.mock("@zrlog/editor/dist/editor/utils/marked-utils", () => ({
    markdownToHtml: async () => "<p>private body</p>",
}));
jest.mock("@zrlog/ui/feedback", () => ({ useUiApp: () => ({}) }));
jest.mock("@zrlog/ui/antd/Tag", () => () => null);
jest.mock("antd", () => ({ Divider: () => null, Alert: ({ message }: { message: string }) => <div>{message}</div> }));
jest.mock("../article-edit-frame", () => ({ ArticleEditFrame: ({ children }: { children: ReactNode }) => children }));
jest.mock("../article-edit-header", () => ({
    ArticleEditHeaderLayout: ({ actions }: { actions: ReactNode }) => actions,
}));
jest.mock("../article-edit-setting-button", () => () => null);
jest.mock("../article-editor-footer", () => () => null);
jest.mock("../article-version-drawer", () => () => null);
jest.mock("../article-edit-action-bar", () => () => null);
jest.mock("../article-edit-more-actions", () => ({
    ArticleEditMoreMenu: ({ items }: { items: Array<{ key: string; onClick: () => void }> }) => (
        <button id="lock" onClick={items.find((item) => item.key === "lock")!.onClick} />
    ),
}));
jest.mock("./encrypted-body-styles", () => ({ useEncryptedBodyStyles: () => ({ styles: {} }) }));
jest.mock("./article-crypto", () => ({
    SEALED_PREFIX: "sealed:",
    encryptedArticle: (article: { encryption?: string }) => !!article.encryption,
    sealArticle: async () => mockSealed,
}));
type PasswordProps = {
    onReady: (session: { metadata: string }, bodies: { markdown: string }) => void;
    setup: boolean;
};
jest.mock("./encrypted-body-password", () => ({ onReady, setup }: PasswordProps) => (
    <button id="password" onClick={() => onReady({ metadata: "metadata" }, { markdown: "private body" })}>
        {setup ? "Set password" : "Unlock"}
    </button>
));
jest.mock("./protected-body-editor", () => ({ value }: { value: string }) => <textarea readOnly value={value} />);

it("keeps only the current editor unlocked when the first encrypted save replaces the draft URL", async () => {
    const env = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
    env.IS_REACT_ACT_ENVIRONMENT = true;
    const container = document.createElement("div");
    const root = createRoot(container);
    const updateCache = jest.fn();
    mockPost.mockResolvedValue({ data: { error: 0, data: mockSaved } });
    let location!: Location;
    const Editor = () => {
        location = useLocation();
        const article = location.search
            ? mockSaved.article
            : {
                  title: "Private",
                  version: -1,
                  typeId: 1,
                  rubbish: true,
                  privacy: true,
              };
        return (
            <EncryptedEditor
                data={{ article, tags: [], types: [], aiMessages: [], aiProvider: AIProviderType.OPEN_AI }}
                updateCache={updateCache}
                offline={false}
                offlineData={false}
                fullScreen={false}
                onFullScreen={() => undefined}
                onExitFullScreen={() => undefined}
                cancelNew={() => undefined}
            />
        );
    };
    const render = (instance: number) => (
        <MemoryRouter initialEntries={["/article-edit"]}>
            <Editor key={instance} />
        </MemoryRouter>
    );
    const click = async (selector: string) =>
        act(async () => container.querySelector<HTMLButtonElement>(selector)!.click());
    try {
        await act(async () => root.render(render(1)));
        const originalKey = location.key;
        await click("#password");
        expect(mockPost).toHaveBeenCalledWith("/create", mockSealed, expect.anything());
        expect(updateCache).toHaveBeenCalledWith(mockSaved, "/article-edit?id=18");
        expect(location.search).toBe("?id=18");
        expect(location.state).toEqual({ articleCreatedFrom: originalKey });
        expect(container.querySelector("textarea")?.value).toBe("private body");

        await click("#lock");
        expect(container.textContent).toBe("Unlock");
        await click("#password");
        expect(container.querySelector("textarea")?.value).toBe("private body");
        await act(async () => root.render(render(2)));
        expect(container.textContent).toBe("Unlock");
        expect(mockPost).toHaveBeenCalledTimes(1);
    } finally {
        act(() => root.unmount());
        delete env.IS_REACT_ACT_ENVIRONMENT;
    }
});
