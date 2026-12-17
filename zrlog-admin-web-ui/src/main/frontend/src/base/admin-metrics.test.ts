import { expect, it } from "@jest/globals";
import { adminGutter, adminTheme, adminType } from "./admin-metrics";

it("keeps component colors and unrelated theme choices across densities", () => {
    const base = { components: { Card: { headerBg: "#fff" }, Button: { borderRadius: 3 } } };
    for (const compact of [true, false]) {
        const components = adminTheme(base, compact).components!;
        expect(components.Card?.headerBg).toBe("#fff");
        expect(components.Button).toEqual(base.components.Button);
        expect(components.Card?.headerFontSize).toBe(adminType.section.fontSize);
        expect(components.Card?.headerPadding).toBe(components.Card?.bodyPadding);
        expect(components.Card?.bodyPadding).toBe(compact ? 12 : 16);
        expect(adminGutter(true, compact)).toBeLessThan(adminGutter(false, compact));
    }
    expect(base.components.Card).toEqual({ headerBg: "#fff" });
});
