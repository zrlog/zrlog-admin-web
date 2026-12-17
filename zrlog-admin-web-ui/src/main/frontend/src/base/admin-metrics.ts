import type { ThemeConfig } from "antd";

// Text roles for admin chrome. Article content and embedded pages own their typography.
export const adminType = {
    page: { fontSize: 20, fontWeight: 600, lineHeight: 1.4 },
    title: { fontSize: 18, fontWeight: 600, lineHeight: 1.45 },
    section: { fontSize: 16, fontWeight: 600, lineHeight: 1.5 },
    body: { fontSize: 14, lineHeight: 1.6 },
    note: { fontSize: 13, fontWeight: 400, lineHeight: 1.55 },
} as const;

export const adminGutter = (mobile: boolean, compact: boolean) => mobile ? (compact ? 12 : 16) : (compact ? 16 : 24);

// Merge only the host's type and spacing rules so theme colors, shapes and algorithms survive.
export function adminTheme(theme: ThemeConfig = {}, compact: boolean): ThemeConfig {
    const components = theme.components;
    const inset = compact ? 12 : 16;
    return {
        ...theme,
        components: {
            ...components,
            Card: {
                ...components?.Card,
                headerFontSize: adminType.section.fontSize,
                headerFontSizeSM: adminType.body.fontSize,
                headerPadding: inset,
                bodyPadding: inset,
                headerHeight: compact ? 44 : 52,
                fontWeightStrong: adminType.section.fontWeight,
            },
            Modal: {
                ...components?.Modal,
                titleFontSize: adminType.title.fontSize,
                titleLineHeight: adminType.title.lineHeight,
                fontWeightStrong: adminType.title.fontWeight,
            },
            Drawer: { ...components?.Drawer, fontSizeLG: adminType.title.fontSize, fontWeightStrong: 600 },
            Table: {
                ...components?.Table,
                cellFontSize: adminType.body.fontSize,
                cellPaddingBlock: compact ? 8 : 12,
                cellPaddingInline: inset,
                fontWeightStrong: 600,
            },
            Form: { ...components?.Form, labelFontSize: adminType.body.fontSize, itemMarginBottom: inset },
            Tabs: { ...components?.Tabs, titleFontSize: adminType.body.fontSize, horizontalItemGutter: compact ? 16 : 24 },
        },
    };
}
