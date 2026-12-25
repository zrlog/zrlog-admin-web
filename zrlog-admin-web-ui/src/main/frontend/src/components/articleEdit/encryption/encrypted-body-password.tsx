import {Alert, Button, Input, Space, Typography} from "antd";
import {useEffect, useRef, useState} from "react";
import LockIcon from "@zrlog/ui/icons/lock";
import {getRes} from "../../../utils/constants";
import type {ArticleEntry} from "../index.types";
import {ArticleSession, createArticleSession, openArticleBodies, unlockArticle} from "./article-crypto";
import "./encrypted-body.css";

export type UnlockedBodies = {content: string; markdown: string};

// No password or decrypted body crosses this component's network/storage boundary.
// The editor and the article-list preview share the identical password and error UX.
export default function EncryptedBodyPassword({article, setup = false, onReady, onCancel}: {
    article: ArticleEntry;
    setup?: boolean;
    onReady: (session: ArticleSession, bodies: UnlockedBodies) => void;
    onCancel?: () => void;
}) {
    const res = getRes().articleEdit.encryption;
    const [password, setPassword] = useState("");
    const [confirm, setConfirm] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const pending = useRef(false);
    const active = useRef(false);
    const secure = !!globalThis.crypto?.subtle;
    useEffect(() => {
        active.current = true;
        return () => {active.current = false;};
    }, []);

    const submit = async () => {
        if (!secure || pending.current) return;
        if (setup && (password.length < 10 || password !== confirm)) {
            setError(res.passwordMismatch);
            return;
        }
        pending.current = true;
        setBusy(true);
        setError("");
        try {
            const session = setup ? await createArticleSession(password) : await unlockArticle(article.encryption || "", password);
            const bodies = setup ? {content: article.content || "", markdown: article.markdown || ""} : await openArticleBodies(session, article);
            if (!active.current) return;
            setPassword("");
            setConfirm("");
            onReady(session, bodies);
        } catch {
            if (active.current) {
                setPassword("");
                setConfirm("");
                setError(setup ? res.operationFailed : res.wrongPassword);
            }
        } finally {
            pending.current = false;
            if (active.current) setBusy(false);
        }
    };

    return <div className="encrypted-body-access" data-encrypted-body="locked">
        <div className="encrypted-body-form">
            <Space direction="vertical" size="middle" style={{width: "100%"}}>
                <div className="encrypted-body-heading">
                    <LockIcon size={26}/>
                    <Typography.Title level={4} style={{margin: 0}}>{setup ? res.setPrompt : res.unlockPrompt}</Typography.Title>
                </div>
                <Typography.Text type="secondary">{res.passwordHint}</Typography.Text>
                {setup && !!article.logId && <Alert type="warning" showIcon message={res.convertWarning}/>}
                {!secure && <Alert type="error" showIcon message={res.secureContext}/>}
                {error && <Alert role="alert" type="error" showIcon message={error}/>}
                <label className="encrypted-body-field">
                    <Typography.Text>{res.password}</Typography.Text>
                    <Input.Password aria-label={res.password} placeholder={res.password} autoComplete="off"
                        value={password} disabled={busy} onChange={e => setPassword(e.target.value)} onPressEnter={submit}/>
                </label>
                {setup && <label className="encrypted-body-field">
                    <Typography.Text>{res.confirmPassword}</Typography.Text>
                    <Input.Password aria-label={res.confirmPassword} placeholder={res.confirmPassword} autoComplete="off"
                        value={confirm} disabled={busy} onChange={e => setConfirm(e.target.value)} onPressEnter={submit}/>
                    <Typography.Text type="secondary">{res.passwordMinimum}</Typography.Text>
                </label>}
                <Space>
                    <Button type="primary" disabled={!secure || busy || !password} loading={busy} onClick={submit}>{setup ? res.setPassword : res.unlock}</Button>
                    {setup && onCancel && <Button disabled={busy} onClick={onCancel}>{getRes().common.cancel}</Button>}
                </Space>
            </Space>
        </div>
    </div>;
}
