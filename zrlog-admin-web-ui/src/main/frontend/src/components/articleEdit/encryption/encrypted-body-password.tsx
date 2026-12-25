import {Alert, Button, Form, Input, Space, Typography} from "antd";
import {useEffect, useId, useRef, useState} from "react";
import {useTheme} from "antd-style";
import type {CSSProperties} from "react";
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
    const theme = useTheme();
    const [password, setPassword] = useState("");
    const [confirm, setConfirm] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [fieldError, setFieldError] = useState<"password" | "confirm">();
    const passwordId = useId();
    const confirmId = useId();
    const pending = useRef(false);
    const active = useRef(false);
    const secure = !!globalThis.crypto?.subtle;
    useEffect(() => {
        active.current = true;
        return () => {active.current = false;};
    }, []);

    const submit = async () => {
        if (!secure || pending.current) return;
        if (setup && password.length < 10) {
            setFieldError("password");
            setError(res.passwordMinimum);
            return;
        }
        if (setup && password !== confirm) {
            setFieldError("confirm");
            setError(res.passwordMismatch);
            return;
        }
        pending.current = true;
        setBusy(true);
        setFieldError(undefined);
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
                setFieldError(setup ? undefined : "password");
                setError(setup ? res.operationFailed : res.wrongPassword);
            }
        } finally {
            pending.current = false;
            if (active.current) setBusy(false);
        }
    };

    return <div className="encrypted-body-access" data-encrypted-body="locked" style={{"--encrypted-body-padding": theme.paddingLG + "px", "--encrypted-body-gap": theme.marginSM + "px"} as CSSProperties}>
        <div className="encrypted-body-form">
            <Space direction="vertical" size="middle" style={{width: "100%"}}>
                <div className="encrypted-body-heading">
                    <LockIcon size={26}/>
                    <Typography.Title level={4} style={{margin: 0}}>{setup ? res.setPrompt : res.unlockPrompt}</Typography.Title>
                </div>
                {setup && <Typography.Text type="secondary">{res.passwordHint}</Typography.Text>}
                {setup && !!article.logId && <Alert type="warning" showIcon message={res.convertWarning}/>}
                {!secure && <Alert type="error" showIcon message={res.secureContext}/>}
                {error && !fieldError && <Alert role="alert" type="error" showIcon message={error}/>}
                <Form layout="vertical" requiredMark={false} onFinish={submit}>
                    <Form.Item label={res.password} htmlFor={passwordId}
                        validateStatus={fieldError === "password" ? "error" : undefined}
                        help={fieldError === "password" ? <span id={passwordId + "-error"} role="alert">{error}</span> : setup ? <span id={passwordId + "-hint"}>{res.passwordMinimum}</span> : undefined}>
                        <Input.Password id={passwordId} aria-invalid={fieldError === "password"}
                            aria-describedby={fieldError === "password" ? passwordId + "-error" : setup ? passwordId + "-hint" : undefined}
                            autoComplete="off" value={password} disabled={busy}
                            onChange={e => {setPassword(e.target.value); setFieldError(undefined); setError("");}}/>
                    </Form.Item>
                    {setup && <Form.Item label={res.confirmPassword} htmlFor={confirmId}
                        validateStatus={fieldError === "confirm" ? "error" : undefined}
                        help={fieldError === "confirm" ? <span id={confirmId + "-error"} role="alert">{error}</span> : undefined}>
                        <Input.Password id={confirmId} aria-invalid={fieldError === "confirm"}
                            aria-describedby={fieldError === "confirm" ? confirmId + "-error" : undefined}
                            autoComplete="off" value={confirm} disabled={busy}
                            onChange={e => {setConfirm(e.target.value); setFieldError(undefined); setError("");}}/>
                    </Form.Item>}
                    <Space wrap>
                        <Button type="primary" disabled={!secure || busy || !password} loading={busy} htmlType="submit">{setup ? res.setPassword : res.unlock}</Button>
                        {setup && onCancel && <Button disabled={busy} onClick={onCancel}>{getRes().common.cancel}</Button>}
                    </Space>
                </Form>
            </Space>
        </div>
    </div>;
}
