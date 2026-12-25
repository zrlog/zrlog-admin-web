import {describe, expect, it, jest} from "@jest/globals";
import {safePreview} from "./safe-article-preview";

jest.mock("antd", () => ({Empty: () => null}));
jest.mock("./encrypted-body-styles", () => ({useEncryptedBodyStyles: () => ({styles: {}})}));
jest.mock("../../../utils/constants", () => ({getRes: () => ({})}));

describe("encrypted article local preview", () => {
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
