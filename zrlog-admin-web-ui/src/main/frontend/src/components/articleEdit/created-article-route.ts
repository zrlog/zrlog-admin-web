import type { Location, NavigateFunction } from "react-router";

// Let the dashboard adopt this editor's saved response. Only the previous
// history entry key belongs in navigation state, never the editor contents.
export const replaceCreatedArticleRoute = (navigate: NavigateFunction, location: Location, target: string) =>
    navigate(target, { replace: true, state: { articleCreatedFrom: location.key } });
