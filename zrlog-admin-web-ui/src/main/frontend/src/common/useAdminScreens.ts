import { Grid, theme } from "antd";

// Grid subscribes in a layout effect. Use the same theme breakpoints on the initial render.
export function useAdminScreens(): ReturnType<typeof Grid.useBreakpoint> {
    const screens = Grid.useBreakpoint();
    const { token } = theme.useToken();
    if (screens.sm !== undefined || typeof window === "undefined" || !window.matchMedia) return screens;
    const matches = (width: number) => window.matchMedia(`(min-width: ${width}px)`).matches;
    return {
        xs: !matches(token.screenSM),
        sm: matches(token.screenSM),
        md: matches(token.screenMD),
        lg: matches(token.screenLG),
        xl: matches(token.screenXL),
        xxl: matches(token.screenXXL),
    };
}
