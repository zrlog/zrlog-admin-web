import {Button, Space} from "antd";
import {useEffect, useState} from "react";
import LockIcon from "@zrlog/ui/icons/lock";
import {getRes} from "../../utils/constants";
import type {ArticleEntry} from "../articleEdit/index.types";
import EncryptedBodyPassword from "../articleEdit/encryption/encrypted-body-password";
import SafeArticlePreview from "../articleEdit/encryption/safe-article-preview";

// Mounted only while the drawer is open. No password, session, or plaintext is
// handed back to the list, its cache, PDF action, or the ordinary preview renderer.
export default function EncryptedPreviewBody({article}: {article: ArticleEntry}) {
    const [html, setHtml] = useState<string>();
    const res = getRes().articleEdit.encryption;
    const locked = html === undefined;
    useEffect(() => {
        if (locked) return;
        const timer = window.setTimeout(() => setHtml(undefined), 15 * 60 * 1000);
        return () => window.clearTimeout(timer);
    }, [locked]);
    return locked ? <EncryptedBodyPassword article={article} onReady={(_session, bodies) => setHtml(bodies.content)}/>
        : <>
            <Space style={{display: "flex", justifyContent: "flex-end"}}>
                <Button size="small" type="text" icon={<LockIcon/>} onClick={() => setHtml(undefined)}>{res.lock}</Button>
            </Space>
            <SafeArticlePreview html={html}/>
        </>;
}
