import {Card} from "antd";
import type {CSSProperties, ReactNode, RefObject} from "react";
import {useTheme} from "antd-style";
import "./article-edit-header.css";

// Ordinary and encrypted articles use the same visual frame. Only their body
// controllers differ; the ordinary draft/AI/publication controller never sees decrypted text.
export function ArticleEditFrame({fullScreen, cardRef, children, className}: {
    fullScreen: boolean; cardRef?: RefObject<HTMLDivElement>; children: ReactNode; className?: string;
}) {
    return <Card title="" ref={cardRef} className={className} style={{
        overflow: "hidden", borderRadius: fullScreen ? 0 : undefined,
        height: fullScreen ? "100dvh" : "var(--admin-content-height)", boxSizing: "border-box",
    }} styles={{body: {
        padding: 0, height: "100%", boxSizing: "border-box", display: "flex", flexDirection: "column", overflow: "auto",
    }}}>{children}</Card>;
}

export function ArticleEditHeading({title, status, category, actions}: {
    title: ReactNode; status: ReactNode; category: ReactNode; actions: ReactNode;
}) {
    const theme = useTheme();
    return <div className="article-edit-header" style={{
        "--article-header-primary": theme.colorPrimary,
        "--article-header-line": theme.colorBorderSecondary,
        "--article-header-muted": theme.colorTextSecondary,
    } as CSSProperties}>
        <div className="article-edit-heading">
            <div className="article-edit-title">{title}<div className="article-edit-status">{status}</div></div>
            <div className="article-edit-controls">{category}<div className="article-edit-actions">{actions}</div></div>
        </div>
    </div>;
}
