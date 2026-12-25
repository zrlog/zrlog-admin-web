import {describe, expect, it, jest} from "@jest/globals";
import {act} from "react";
import {createRoot} from "react-dom/client";
import SafeArticlePreview, {safePreview} from "./safe-article-preview";

jest.mock("antd", () => ({Empty: () => null}));
jest.mock("@zrlog/editor/core/editor/html-preview-panel", () => ({
    __esModule: true,
    default: ({htmlContent, dark}: {htmlContent: string; dark: boolean}) => <div className="markdown-body"
        data-dark={dark} dangerouslySetInnerHTML={{__html: htmlContent}}/>,
}));
jest.mock("../../../base/ConfigProviderApp", () => ({getAppState: () => ({dark: true})}));
jest.mock("../../../utils/constants", () => ({getRes: () => ({})}));

describe("encrypted article local preview", () => {
    it("renders sanitized decrypted content with the shared Markdown preview and current theme", () => {
        const container = document.createElement("div");
        const root = createRoot(container);
        const environment = globalThis as typeof globalThis & {IS_REACT_ACT_ENVIRONMENT?: boolean};
        environment.IS_REACT_ACT_ENVIRONMENT = true;
        try {
            act(() => root.render(<SafeArticlePreview html={'\n<h2>Heading</h2>\n<p style="color: red">Text</p>' +
                '<pre><code class="hljs extra"><span class="hljs-string extra">line 1</span>\nline 2</code></pre><img src="https://example.invalid/resource">'} />));
            const preview = container.querySelector('[data-encrypted-body="unlocked"] .markdown-body');
            expect(preview?.getAttribute("data-dark")).toBe("true");
            expect(preview?.querySelector("h2")?.textContent).toBe("Heading");
            expect(preview?.querySelector("p")?.hasAttribute("style")).toBe(false);
            expect(preview?.querySelector("pre code")?.textContent).toBe("line 1\nline 2");
            expect(preview?.querySelector("pre code")?.className).toBe("hljs");
            expect(preview?.querySelector("pre code span")?.className).toBe("hljs-string");
            expect(preview?.querySelector("img")).toBeNull();
        } finally {
            act(() => root.unmount());
            delete environment.IS_REACT_ACT_ENVIRONMENT;
        }
    });

    it("preserves formatting without remote resources or active attributes", () => {
        const output = safePreview('<h2>Title</h2><p class="note">Body <strong>bold</strong></p>' +
            '<a href="https://example.invalid/fixture">Link text</a><img src="https://example.invalid/resource" />' +
            '<style>hidden fixture</style><script>hidden fixture</script>');
        expect(output).toContain('<h2>Title</h2>');
        expect(output).toContain('<p>Body <strong>bold</strong></p>');
        expect(output).toContain('Link text');
        expect(output).not.toContain('example.invalid');
        expect(output).not.toContain('hidden fixture');
        expect(output).not.toContain('<img');
    });
});
