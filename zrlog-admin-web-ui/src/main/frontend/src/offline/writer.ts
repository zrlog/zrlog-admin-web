import {CopyConflict, isQuotaError, listCopies, OpenCopy, unlock, updateCopy} from "./offline-copy";

const zh = navigator.language.toLowerCase().startsWith("zh");
const t = (cn: string, en: string) => zh ? cn : en;
const title = t("离线续写", "Offline writing");
document.title = title + " · ZrLog";
document.documentElement.lang = zh ? "zh-CN" : "en";

const element = <K extends keyof HTMLElementTagNameMap>(tag: K, parent: HTMLElement, text?: string) => {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    parent.appendChild(node);
    return node;
};

element("style", document.head, `
:root{font:16px/1.55 system-ui,sans-serif;color:#172339;background:#fffdf9;color-scheme:light}
*{box-sizing:border-box}
body{max-width:820px;margin:auto;min-height:100vh;padding:18px 20px}
header,footer{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
header{border-bottom:1px solid #cec9c1;padding-bottom:14px}
strong{font-size:18px}
h1{font-size:22px;overflow-wrap:anywhere;margin:24px 0 12px}
main{max-width:420px;margin:12vh auto 0}
input,select,textarea,button{font:inherit;color:inherit;border:1px solid #aaa69d;background:transparent;border-radius:5px}
input,select,textarea{width:100%;margin:6px 0 16px;display:block;padding:10px}
button{min-height:44px;padding:6px 16px;cursor:pointer}
button:disabled{opacity:.55}
.primary{background:#192842;color:#fff;border-color:#192842}
label,footer,output{font-size:14px}
textarea{resize:vertical;height:54vh;height:54dvh;font:17px/1.8 system-ui,sans-serif;padding:12px;background:#fff}
output{display:block;margin-top:14px;color:#236052}
output.error{color:#aa321c}
@media(prefers-color-scheme:dark){
:root{background:#171b21;color:#f5f4ef;color-scheme:dark}
textarea{background:#1c2129}
.primary{background:#d7e2fa;border-color:#d7e2fa;color:#182035}
output{color:#8bdfc5}
output.error{color:#ffbca8}}
`);

const header = element("header", document.body);
element("strong", header, "ZrLog · " + title);
const back = element("button", header, t("返回后台", "Return to admin"));
const status = element("output", document.body);
status.setAttribute("role","status");
const show = (message: string, error = false) => {
    status.textContent = message;
    status.className = error ? "error" : "";
};
const saved = t("已加密保存到本机", "Encrypted copy saved on this device");
const id = Number(new URL(location.href).searchParams.get("id"));

function write(initial: OpenCopy, panel: HTMLElement) {
    panel.remove();
    const area = document.createElement("section");
    document.body.insertBefore(area, status);
    element("h1", area, initial.text.title || title);
    const body = element("textarea", area);
    body.setAttribute("aria-label", t("正文", "Article body"));
    body.value = initial.text.markdown;
    const footer = element("footer", area);
    const lock = element("button", footer, t("锁定", "Lock"));
    const save = element("button", footer, t("保存到本机", "Save on device"));
    save.className = "primary";
    let copy = initial;
    let pending: Promise<boolean> | undefined;
    let timer: number;
    const dirty = () => body.value !== copy.text.markdown;
    async function flush() {
        try {
            while (dirty()) {
                show(t("正在保存…", "Saving…"));
                copy = await updateCopy(copy, body.value);
            }
            show(saved);
            return true;
        } catch (error) {
            if (error instanceof CopyConflict) {
                show(t("另一页已更改副本。请先复制当前输入。", "This copy changed elsewhere. Copy your current text before leaving."), true);
            } else if (isQuotaError(error)) {
                show(t("本机空间不足，新内容尚未保存。请先复制正文，保留此页，腾出空间后再点「保存到本机」。请勿清除此站点的数据。",
                    "Storage is full. Copy your unsaved text and keep this page open. Free up space without clearing this site's data, then choose Save on device."), true);
            } else {
                show(t("未能保存。请保留当前页面并重试。", "Save failed. Keep this page open and retry."), true);
            }
            return false;
        }
    }
    const persist = () => {
        clearTimeout(timer);
        if (!pending) pending = flush().finally(() => { pending = undefined; });
        return pending;
    };
    body.oninput = () => {
        clearTimeout(timer);
        show(t("尚未保存", "Unsaved changes"));
        timer = window.setTimeout(persist, 300);
    };
    const onVisibilityChange = () => {
        if (document.hidden && dirty()) void persist();
    };
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
        if (dirty() || pending) {
            event.preventDefault();
            event.returnValue = true;
        }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("beforeunload", onBeforeUnload);
    save.onclick = () => void persist();
    const leave = async (online: boolean) => {
        if (body.readOnly) return;
        body.readOnly = true;
        save.disabled = lock.disabled = back.disabled = true;
        if (!await persist()) {
            body.readOnly = false;
            save.disabled = lock.disabled = back.disabled = false;
            return;
        }
        // Clearing the unlocked view is not an edit. Stop its autosave before hiding it.
        document.removeEventListener("visibilitychange", onVisibilityChange);
        window.removeEventListener("beforeunload", onBeforeUnload);
        body.value = "";
        area.remove();
        reset();
        if (online) location.replace("article-edit?id=" + copy.text.article);
    };
    lock.onclick = () => void leave(false);
    back.textContent = t("返回编辑器", "Return to editor");
    back.onclick = () => void leave(true);
    show(saved);
    body.focus();
}

async function start() {
    const copies = await listCopies();
    if (!copies.length) {
        show(t("此设备上没有加密副本。", "No encrypted copies on this device."));
        return;
    }
    const panel = document.createElement("main");
    document.body.insertBefore(panel, status);
    element("h1", panel, t("解锁本机副本", "Unlock a local copy"));
    const choice = element("select", element("label", panel, t("上次保存时间", "Last saved")));
    copies.forEach((copy, i) => {
        const option = element("option", choice, new Date(copy.modified).toLocaleString());
        option.value = String(i);
        if (copy.id.endsWith("." + id)) option.selected = true;
    });
    const secret = element("input", element("label", panel, t("离线口令", "Offline passphrase")));
    secret.type = "password";
    secret.autocomplete = "off";
    const open = element("button", panel, t("解锁", "Unlock"));
    open.className = "primary";
    secret.onkeydown = event => {
        if (event.key === "Enter" && !event.isComposing) open.click();
    };
    open.onclick = async () => {
        open.disabled = true;
        choice.disabled = true;
        try {
            const copy = await unlock(copies[choice.selectedIndex], secret.value);
            secret.value = "";
            write(copy, panel);
        } catch {
            show(t("口令不正确或副本损坏。", "Incorrect passphrase or damaged copy."), true);
            secret.select();
        } finally {
            open.disabled = false;
            choice.disabled = false;
        }
    };
}
function reset() {
    show("");
    back.disabled = false;
    back.textContent = t("返回后台", "Return to admin");
    back.onclick = () => location.reload();
    void start().catch(() => show(t("无法访问本机存储。", "Device storage unavailable."), true));
}
reset();
