// Use only with the local H2 instance started by bash shell/memory-run.sh.
// With Playwright and Chromium installed, run node scripts/test-memory-article-draft.cjs [port] [--longform|--ai-tabs|--ai-toggle|--disconnect|--media].
// Each scenario creates an article. Screenshots are kept outside the working tree.
// Add --without-ai when the memory instance was started with DISABLE_MODULES=admin-ai.
// --theme requires the local blog module. Start with -Dzrlog.dev.blog=true on the test classpath.
// --links and --series use the same blog module and simulate the frontend's model availability flag.
// --resume closes an offline tab and restores its conflict decisions from the dashboard.
// Add --restart to exit Chrome between steps and reopen its disposable profile.
// --disconnect --restart requires -Dzrlog.test.failInteractiveRefresh=true for the retry button.
// Add --revision with the blog module to publish a saved modification and check history after restart.
// --draft-ack drops the response after the server has committed the draft.
// --cold opens the encrypted offline writer after restarting the browser without a network.
// --draft-storage opens a copy of the editor with inherited sessionStorage and fills the disposable localStorage.
// Add --grove after test-memory-themes.cjs to check both public navigation directions.
// --proofread injects a fixed suggestion for the published version into the conversation.
// Add --local-model on the disposable SQLite preview to use its loopback fixture and real conversation.
// --style --switch-user checks sample access after another tab switches to a new author.
// --rejection requires -Dzrlog.test.rewrite=true and a fresh memory instance.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const { mkdtempSync, rmSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { configMsg: auth, contextPath } = require("../conf/memory-install.json");
const port = Number(process.argv[2] || 17080);
assert.ok(Number.isInteger(port) && port > 0 && port <= 65535);
const base = "http://127.0.0.1:" + port + contextPath + "/";
const directory = mkdtempSync(join(tmpdir(), "zrlog-draft-"));
const localModel = process.argv.includes("--local-model");

async function simulateConfiguredModel(context) {
    if (localModel) return;
    await context.route(/\/admin\/article-edit(?:\?|$)/, async route => {
        const response = await route.fetch();
        const body = (await response.text()).replaceAll('"aiConfigured":false', '"aiConfigured":true');
        await route.fulfill({ response, body });
    });
}

async function checkWritingTabs(context, first) {
    const tabs = [first, await context.newPage()];
    const editorUrl = base + "admin/article-edit";
    const chat = base + "api/admin/assistant/chat";
    const composer = page => page.locator(".ant-drawer-open textarea[aria-label]:visible").last();
    const open = async page => {
        await page.locator(".cm-content[contenteditable=true]").first().waitFor();
        if (!await composer(page).isVisible())
            await page.getByRole("button", { name: "写作助手", exact: true }).first().click();
        await composer(page).waitFor();
    };
    const close = async page => {
        await page.locator(".ant-drawer-open .ant-drawer-close").last().click();
        await composer(page).waitFor({ state: "hidden" });
    };
    // Simulate a configured provider in the page and intercept generation. All storage stays real.
    await simulateConfiguredModel(context);
    const sent = new Map();
    await context.route(chat, async route => {
        const { input, sessionId } = route.request().postDataJSON();
        sent.set(input, sessionId);
        const answer = { type: "answer", content: "收到" + input, messages: [
            { role: "user", content: input, messageId: sessionId + ":question" },
            { role: "assistant", content: "收到" + input, messageId: sessionId + ":answer" },
        ] };
        await route.fulfill({ contentType: "text/event-stream", body:
            'data: ' + JSON.stringify(answer) + '\n\ndata: {"type":"done"}\n\n' });
    });
    const ids = await Promise.all(tabs.map(async (page, i) => {
        page.setDefaultTimeout(12000);
        await page.goto(editorUrl);
        await open(page);
        await composer(page).fill("请求" + i);
        const result = page.waitForResponse(r => r.url().startsWith(chat + "/draft?"));
        await composer(page).press("Enter");
        const response = await result;
        assert.ok(new URL(response.url()).searchParams.get("draftKey"));
        const id = (await response.json()).data.conversationId;
        await page.getByText("收到请求" + i, { exact: true }).first().waitFor();
        assert.equal(sent.get("请求" + i), id);
        return id;
    }));
    assert.notEqual(ids[0], ids[1]);
    console.log("Independent draft sessions");
    const saved = await Promise.all(tabs.map(async (page, i) => {
        const id = ids[i];
        const history = page.waitForResponse(r => r.url().startsWith(chat + "/conversation?")
            && new URL(r.url()).searchParams.get("sessionId") === id);
        if (i === 0) await page.reload();
        else await page.goto(editorUrl + "?assistantSession=" + id);
        assert.equal((await (await history).json()).data.temporaryDraft, true);
        await open(page);
        const unsent = "未发送" + i;
        await composer(page).fill(unsent);
        await close(page);
        const title = "标签页" + i + "-" + Date.now();
        await page.locator('input[placeholder*="标题"]').first().fill(title);
        await page.getByRole("combobox").first().press("ArrowDown");
        await page.locator(".ant-select-dropdown:visible .ant-select-item-option:visible").first().click();
        await page.locator(".cm-content[contenteditable=true]").first().fill("正文" + i);
        await open(page);
        assert.equal(await composer(page).inputValue(), unsent);
        await page.waitForURL(/article-edit\?[^#]*id=\d+/, { timeout: 25000 });
        const url = new URL(page.url());
        assert.equal(url.searchParams.get("assistantSession"), id);
        const articleId = url.searchParams.get("id");
        await composer(page).waitFor();
        assert.equal(await composer(page).inputValue(), unsent);
        const article = (await (await context.request.get(base + "api/admin/article-edit?id=" + articleId)).json()).data.article;
        assert.equal(article.title, title);
        assert.equal(article.markdown, "正文" + i);
        const old = await context.request.get(chat + "/conversation?id=0&sessionId=" + id);
        assert.equal((await old.json()).data.temporaryDraft, false);
        await page.screenshot({ path: join(directory, "saved-" + i + ".png") });
        return articleId;
    }));
    assert.notEqual(saved[0], saved[1]);
    assert.equal(sent.size, 2);
    console.log("Saved both drafts and retained independent unsent inputs", saved);
}

async function run(mobile, merge) {
    const mode = mobile ? "mobile" : "desktop";
    const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || undefined, headless: true });
    console.log(browser.version(), mode);
    const restart = (process.argv.includes("--resume") || process.argv.includes("--disconnect")) && process.argv.includes("--restart");
    const revisionRestart = process.argv.includes("--revision");
    if (revisionRestart) assert.ok(restart && process.argv.includes("--disconnect"), "--revision requires --restart --disconnect");
    const cold = process.argv.includes("--cold");
    let isolated = false;
    const http = require("node:http");
    const proxy = cold && http.createServer((req,res) => {
        if (isolated) return req.socket.destroy();
        const upstream = http.request({
            hostname:"127.0.0.1", port, path:req.url, headers:req.headers, method:req.method,
        }, response => {
            res.writeHead(response.statusCode, response.headers);
            response.pipe(res);
        });
        upstream.on("error", () => res.destroy());
        res.on("close", () => upstream.destroy());
        req.pipe(upstream);
    });
    if (proxy) await new Promise(resolve => proxy.listen(0, "127.0.0.1", resolve));
    const host = process.argv.includes("--switch-user") ? "localhost" : "127.0.0.1";
    const base = "http://" + host + ":" + (proxy ? proxy.address().port : port) + contextPath + "/";
    const profile = (restart || cold) && mkdtempSync(join(tmpdir(), "zrlog-resume-"));
    const options = {
        locale: "zh-CN",
        viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 980 },
        isMobile: mobile,
        hasTouch: mobile,
    };
    const openProfile = () => chromium.launchPersistentContext(profile, {
        ...options, channel: process.env.CHROME_CHANNEL || undefined, headless:true,
    });
    let context = profile ? await openProfile() : await browser.newContext(options);
    if (mobile && process.argv.includes("--switch-user")) {
        await context.addInitScript(() => {
            Object.defineProperty(window, "BroadcastChannel", { value: undefined });
        });
    }
    const page = await context.newPage();
    page.setDefaultTimeout(8500);
    const errors = [];
    const withoutAI = process.argv.includes("--without-ai");
    if (withoutAI) context.on("request", request => {
        const path = new URL(request.url()).pathname;
        if (/\/api\/admin\/(assistant\/chat|ai)(\/|$)/.test(path)) errors.push(path);
    });
    context.on("weberror", (e) => errors.push(e.error().message));
    page.on("response", (r) => {
        if (r.status() >= 400 || r.request().method() === "POST")
            console.log(r.status(), new URL(r.url()).pathname);
    });
    const shot = async (name) => {
        await page.waitForTimeout(450);
        await page.screenshot({ path: directory + "/" + mode + "-" + name + ".png", animations: "disabled" });
    };
    const editor = page.locator(".cm-content[contenteditable=true]").first();
    const title = page.locator('input[placeholder*="标题"], input[placeholder*="title"]').first();
    const review = page.getByRole("dialog", { name: /发布前确认|Pre-publish Review/ });
    const dismissStatus = async () => {
        const close = page.locator(".ant-drawer-open .ant-drawer-close");
        if (await close.isVisible()) await close.click();
        await page.locator(".ant-drawer-open").waitFor({ state: "hidden" });
    };
    const openReview = async () => {
        await dismissStatus();
        await page.locator('button[title*="发布"],button[title*="Publish"]').first().click();
        await review.waitFor();
    };
    const confirm = async () => {
        await review.locator(".ant-modal-footer button").last().click();
    };
    try {
        await page.goto(base + "admin/login");
        await page.locator("#userName").fill(auth.username);
        await page.locator("#password").fill(auth.password);
        await page.locator("button[type=submit]").click();
        await page.waitForURL("**/admin/index*");
        if (process.argv.includes("--rejection")) {
            const open = async (tab) => {
                await simulateConfiguredModel(tab.context());
                await tab.goto(base + "admin/article-edit?id=1");
                await tab.locator(".cm-content[contenteditable=true]").first().waitFor();
                await tab.getByRole("button", {name: "写作助手", exact: true}).first().click();
            };
            const read = async (client) => (await (await client.request.get(base + "api/admin/article-edit?id=1")).json()).data;
            const before = await read(context);
            await open(page);
            const reject = page.getByRole("button", {name: "拒绝候选", exact: true});
            await reject.waitFor();
            const [response] = await Promise.all([
                page.waitForResponse(r => r.url().includes("/assistant/chat/message?") && r.request().method() === "POST"),
                reject.click(),
            ]);
            assert.deepEqual(response.request().postDataJSON(), {
                messageId: "memory-rewrite", tool: "rewrite", payload: {discarded: true},
            });
            assert.equal((await response.json()).data, true);
            const rejected = "已拒绝候选，正文未更改";
            await page.getByText(rejected).first().waitFor();
            await shot("rejected");
            await context.close();
            const clean = await browser.newContext({ locale: "zh-CN", viewport: {width:390,height:844}, isMobile:true, hasTouch:true });
            const tab = await clean.newPage();
            tab.setDefaultTimeout(8500);
            await tab.goto(base + "admin/login");
            await tab.locator("#userName").fill(auth.username);
            await tab.locator("#password").fill(auth.password);
            await tab.locator("button[type=submit]").click();
            await tab.waitForURL("**/admin/index*");
            await open(tab);
            await tab.getByText(rejected).first().waitFor();
            assert.equal(await tab.getByRole("button", {name: "拒绝候选"}).count(), 0);
            const after = await read(clean);
            for (const field of ["markdown", "title", "content", "version"]) assert.equal(after.article[field], before.article[field]);
            assert.deepEqual(after.editingDraft, before.editingDraft);
            await tab.screenshot({ path: join(directory, "reopened.png") });
            await clean.close();
            console.log("Reopened the rejection in a fresh mobile login without changing the article");
            return;
        }
        if (process.argv.includes("--ai-toggle")) {
            await page.goto(base + "admin/website/ai");
            const toggle = page.getByRole("switch", { name: "启用 AI 助手" });
            await toggle.waitFor();
            assert.equal(await toggle.isChecked(), true);
            for (const enabled of [false, true]) {
                await toggle.click();
                const result = page.waitForResponse(r => r.url().includes("/website/ai/global"));
                await page.locator("form").filter({ has: toggle }).locator("button[type=submit]").last().click();
                const response = await result;
                assert.equal(response.request().postDataJSON().ai_enabled, enabled);
                const json = await response.json();
                assert.equal(json.error, 0);
                assert.equal(json.data.ai_enabled, enabled);
                await page.reload();
                await toggle.waitFor();
                assert.equal(await toggle.isChecked(), enabled);
                if (localModel) {
                    const detail = (await (await context.request.get(base + "api/admin/article-edit")).json()).data;
                    assert.equal(detail.aiConfigured, enabled);
                    if (enabled) assert.equal(detail.aiModel, "local-proofread");
                    else assert.ok(!detail.aiModel && !detail.aiProvider);
                }
                await toggle.scrollIntoViewIfNeeded();
                await shot(enabled ? "ai-on" : "ai-off");
            }
            assert.deepEqual(errors, []);
            console.log("AI switch saved and restored");
            return;
        }
        if (process.argv.includes("--ai-tabs")) {
            await checkWritingTabs(context, page);
            assert.deepEqual(errors, []);
            return;
        }
        const original = "湖畔手记 " + Date.now();
        const revisedText = "下午，湖面上的雾散了。 修订";
        let initial;
        if (revisionRestart) {
            const seed = await context.request.post(base+"api/admin/article/create",{data:{
                title:original,alias:"lake-"+Date.now(),typeId:1,markdown:"清晨，大雾。",
                content:"<p>清晨，大雾。</p>",editorType:"markdown",privacy:false,rubbish:false,
                publishId:require("node:crypto").randomUUID(),transparentPublish:false,
            }});
            const body = await seed.json();
            assert.equal(body.error,0,body.message);
            initial = body.data.article;
            assert.equal(initial.version,0);
            assert.ok(initial.logId>0);
        }
        await page.goto(base + "admin/article-edit" + (initial ? "?id="+initial.logId : ""));
        await editor.waitFor();
        if (withoutAI) {
            assert.equal(await page.getByRole("button", { name: "写作助手", exact: true }).count(), 0);
            const doc = (await (await context.request.get(base + "api/admin/article-edit")).json()).data;
            assert.equal(doc.aiConfigured, undefined);
            assert.equal(doc.aiMessages, undefined);
        }
        if (!initial) {
            await title.fill(original);
            await page.getByRole("combobox").first().press("ArrowDown");
            await page.locator(".ant-select-dropdown:visible .ant-select-item-option:visible").first().click();
        }
        const style = process.argv.includes("--style");
        const sampleText = ["出发时，湖面起了雾。","太阳升起来了，岸边也亮了。","我们沿小路慢慢走回去。"]
            .map(sentence=>sentence.repeat(6)).join("\n\n");
        const inspection = process.argv.includes("--inspection");
        if (initial) {
            assert.equal(await title.inputValue(),original);
            const synced = page.waitForResponse(r => r.url().includes("/article-draft/save")
                && r.request().postDataJSON().markdown===revisedText,{timeout:20000});
            await title.fill(original+" 修订");
            await editor.fill(revisedText);
            assert.equal((await (await synced).json()).error,0);
            const before = (await (await context.request.get(base+"api/admin/article-edit?id="+initial.logId)).json()).data;
            assert.equal(before.article.markdown,initial.markdown);
            assert.equal(before.article.version,0);
            assert.equal(before.editingDraft.article.markdown,revisedText);
            assert.ok(before.editingDraft.article.draftId>0);
        } else {
            await editor.fill(style ? sampleText : inspection ? "出发时，湖面起了雾。[目录](#absent)" : "出发时，湖面起了雾。");
        }
        const disconnect = process.argv.includes("--disconnect");
        const lost = disconnect && restart;
        let writes = 0;
        const checks = [];
        if (disconnect) {
            if (lost) await page.route("**/api/admin/article/publication?*", route => route.abort("internetdisconnected"));
            page.on("response", r => {
                if (r.url().includes("/article/publication?")) checks.push(r.json());
            });
            await page.route(/\/api\/admin\/article\/(create|update)(?:\?|$)/, async route => {
                writes++;
                const data = route.request().postDataJSON();
                assert.ok(data.publishId);
                if (initial) {
                    assert.equal(data.logId,initial.logId);
                    assert.ok(data.draftId>0);
                    assert.equal(data.markdown,revisedText);
                }
                const response = await route.fetch({ data: { ...data, transparentPublish: !mobile } });
                assert.equal(response.status(), 200);
                const text = await response.text();
                assert.ok(text.includes(data.publishId));
                assert.ok(text.includes(mobile ? '"publication"' : lost ? "event: static-error" : "event: publish-complete"));
                await route.abort("connectionclosed");
            });
        }
        await openReview();
        const checking = lost && page.waitForRequest(r=>r.url().includes("article/publication?"));
        await confirm();
        if (lost) {
            await checking;
            const pointers = await page.evaluate(() => Object.keys(localStorage).filter(k=>k.startsWith("zrlog.publication/")));
            assert.equal(pointers.length,1);
            await context.close();
            context = await openProfile();
            const restored = await context.newPage();
            restored.setDefaultTimeout(12000);
            restored.on("pageerror", error=>errors.push(error.message));
            restored.on("request", r=>{
                if (/\/article\/(create|update)(\?|$)/.test(r.url())) writes++;
            });
            await restored.goto(base+"admin/article");
            if (restored.url().includes("/login")) {
                await restored.locator("#userName").fill(auth.username);
                await restored.locator("#password").fill(auth.password);
                await restored.locator("button[type=submit]").click();
                await restored.waitForURL(/\/admin\/(index|article)/);
                await restored.goto(base+"admin/article");
            }
            const retry = restored.getByRole("button",{name:"重试静态同步"});
            const link = restored.getByRole("link",{name:/打开文章 #/});
            await retry.waitFor();
            const articleId = Number(new URL(await link.getAttribute("href"),base).searchParams.get("id"));
            assert.ok(articleId > 0);
            if (initial) assert.equal(articleId,initial.logId);
            await restored.screenshot({path:join(directory,mode+"-restart.png"),animations:"disabled"});
            assert.ok(await restored.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
            const [response] = await Promise.all([
                restored.waitForResponse(r=>r.url().includes("/article/retryPublication?")),
                retry.click(),
            ]);
            assert.equal(response.request().method(),"POST");
            assert.deepEqual(response.request().postDataJSON(),{});
            const result = await response.json();
            assert.equal(result.error,0);
            assert.equal(result.data.version,initial ? 1 : 0);
            assert.equal(result.data.articleId,articleId);
            assert.ok(pointers[0].endsWith(result.data.publishId));
            await retry.waitFor({state:"hidden"});
            await restored.getByRole("status").filter({hasText:"发布完成"}).waitFor();
            const terminal = (await (await context.request.get(base+"api/admin/article/publication?publishId="+result.data.publishId)).json()).data;
            assert.equal(terminal.staticStatus,"not-required");
            assert.equal(terminal.retryable,false);
            await restored.screenshot({path:join(directory,mode+"-confirmed.png"),animations:"disabled"});
            const detail = (await (await context.request.get(base+"api/admin/article-edit?id="+articleId)).json()).data;
            const saved = detail.article;
            assert.equal(saved.title,initial ? original+" 修订" : original);
            assert.equal(saved.version,initial ? 1 : 0);
            if (initial) {
                assert.equal(saved.markdown,revisedText);
                assert.ok(saved.digest.includes(revisedText));
                assert.equal(saved.canonicalUrl,initial.canonicalUrl);
                assert.ok(!detail.editingDraft?.article);
                const versions = await (await context.request.get(base+"api/admin/article-version?id="+articleId)).json();
                assert.deepEqual(versions.data.map(v=>v.version),[1,0]);
                const url = new URL(saved.canonicalUrl,base);
                assert.equal(url.port,String(port));
                assert.ok(["127.0.0.1","localhost"].includes(url.hostname));
                const visitor = await browser.newContext();
                try {
                    const response = await visitor.request.get(url.href);
                    assert.equal(response.status(),200);
                    const html = await response.text();
                    assert.ok(html.includes(revisedText) && !html.includes(initial.markdown));
                    assert.ok(html.includes('property="og:description" content="'+revisedText+'"'));
                } finally { await visitor.close(); }
            }
            await restored.getByRole("button",{name:"移除此设备上的提醒"}).click();
            assert.equal(await restored.evaluate(key=>localStorage.getItem(key),pointers[0]),null);
            assert.equal(writes,1);
            assert.deepEqual(errors,[]);
            console.log("Restart recovered",articleId,"version",saved.version,"writes",writes,"retry",terminal.staticStatus);
            return;
        }
        await page.waitForURL(/article-edit\?id=\d+/);
        const id = new URL(page.url()).searchParams.get("id");
        const read = async () =>
            (await (await context.request.get(base + "api/admin/article-edit?id=" + id)).json()).data;
        const live = (await read()).article;
        assert.equal(live.title, original);
        assert.equal(live.rubbish, false);
        console.log("published", id, live.version);
        if (process.argv.includes("--draft-storage")) {
            const baseline = process.argv.includes("--baseline");
            await dismissStatus();
            const drafts = () => page.evaluate(id => Object.keys(localStorage)
                .filter(k => k.includes("_article_drafts_") && k.endsWith(":local-article-cache-"+id))
                .map(k => JSON.parse(localStorage.getItem(k)).article.markdown).sort(), id);
            const next = page.waitForEvent("popup");
            await page.evaluate(() => { window.open(location.href); });
            const duplicate = await next;
            const peer = duplicate.locator(".cm-content[contenteditable=true]").first();
            await peer.waitFor();
            await page.waitForLoadState("networkidle");
            await duplicate.waitForLoadState("networkidle");
            await context.setOffline(true);
            await page.waitForFunction(() => !navigator.onLine);
            await editor.fill("A 原来的标签页");
            await page.waitForFunction(() => Object.keys(localStorage).some(k => k.includes("_article_drafts_") &&
                localStorage.getItem(k).includes("原来的标签页")));
            await peer.fill("B 后开的标签页");
            await duplicate.waitForFunction(() => Object.keys(localStorage).some(k => k.includes("_article_drafts_") &&
                localStorage.getItem(k).includes("后开的标签页")));
            const saved = await drafts();
            console.log("independent drafts", saved);
            assert.deepEqual(saved, baseline ? ["B 后开的标签页"] : ["A 原来的标签页","B 后开的标签页"]);
            await duplicate.close();
            const quota = await page.evaluate(() => {
                for (let i=0; i<512; i++) {
                    try { localStorage.setItem("space-probe-"+i, "x".repeat(32768)); }
                    catch (error) { return error.name; }
                }
            });
            assert.equal(quota,"QuotaExceededError");
            const longText = "写满空间后的新输入".repeat(10000);
            await editor.fill(longText);
            await page.waitForTimeout(700);
            const notice = page.getByText(/本机保存失败/);
            const pageGuard = () => page.evaluate(() => !dispatchEvent(new Event("beforeunload",{cancelable:true})));
            console.log("quota",quota,"warning",await notice.isVisible(),"unload guard",await pageGuard());
            if (baseline) assert.equal((await drafts()).length,1);
            else assert.deepEqual(await drafts(), saved);
            assert.equal(await notice.isVisible(),!baseline);
            assert.equal(await pageGuard(),!baseline);
            const interrupted = page.getByRole("dialog").filter({hasText:"请求未完成"});
            if (await interrupted.first().isVisible()) {
                await interrupted.first().getByRole("button", {name:"知道了"}).click();
                await interrupted.first().waitFor({state:"hidden"});
            }
            await shot("storage-full");
            if (baseline) return;
            await page.evaluate(() => Object.keys(localStorage).filter(k=>k.startsWith("space-probe-"))
                .forEach(k=>localStorage.removeItem(k)));
            await page.getByRole("button",{name:"重试本机保存"}).click();
            await notice.waitFor({state:"hidden"});
            assert.deepEqual(await drafts(),["B 后开的标签页",longText].sort());
            assert.equal(await pageGuard(),false);
            const posted = page.waitForResponse(r=>r.url().includes("/article-draft/save"),{timeout:25000});
            await context.setOffline(false);
            assert.equal((await (await posted).json()).error,0);
            assert.equal((await read()).editingDraft.article.markdown,longText);
            assert.equal((await read()).article.markdown,live.markdown);
            assert.deepEqual(await drafts(),["B 后开的标签页"]);
            assert.deepEqual(errors,[]);
            console.log("recovered after freeing space, retaining the other draft");
            return;
        }
        if (inspection) {
            const endpoint = base + "api/admin/assistant/";
            const post = async (op, data, expectError=false) => {
                const response = await context.request.post(endpoint + op,{data});
                const body = await response.json();
                if (expectError) assert.ok(body.error, JSON.stringify(body));
                else assert.equal(body.error,0,JSON.stringify(body));
                return body.data;
            };
            const plan = {name:"每周文章巡检",type:"assistant.inspection",enabled:true,
                schedule:{kind:"weekly",weekdays:[1],time:"09:00"},parameters:{ignore:""}};
            const task = await post("save",plan);
            const change = {id:task.id,revision:task.revision};
            await post("save",plan,true);
            const report = await post("run",change);
            assert.equal(report.status,"success",JSON.stringify(report));
            const code = id+".anchor";
            assert.ok(report.result.children.some(child=>child.actionPath==="/article-edit?id="+id && child.text.includes(code)),
                JSON.stringify(report.result));
            const notices = async () => {
                const response = await (await context.request.get(endpoint+"notices")).json();
                assert.equal(response.error,0);
                return response.data.filter(notice=>JSON.stringify(notice).includes(report.id));
            };
            assert.equal((await notices()).length,1);
            assert.equal((await notices()).length,1);
            await page.goto(base+"admin/assistant/history?runId="+report.id);
            const drawer = page.locator(".ant-drawer-open").last();
            await drawer.getByText("#"+id,{exact:true}).click();
            await drawer.getByText(new RegExp(code.replace(".","\\."))).first().waitFor();
            await shot("inspection");
            const revised = await post("save",{...plan,...change,parameters:{ignore:code}});
            const rechecked = await post("run",{id:task.id,revision:revised.revision});
            assert.equal(rechecked.status,"success");
            assert.ok(!JSON.stringify(rechecked.result).includes(code));
            assert.equal((await read()).article.version,live.version);
            assert.deepEqual(errors,[]);
            console.log("Verified inspection, one notification and recheck with exclusions");
            return;
        }
        if (process.argv.includes("--proofread")) {
            const snapshot = ["title","alias","markdown","digest","keywords","thumbnail"].map(k=>live[k] || "");
            const contextRevision = require("node:crypto").createHash("md5").update(JSON.stringify(snapshot)).digest("hex");
            const correction = {
                messageId: "example:skill:1:1", role: "assistant", messageType: "writingSkill",
                tool: "proofread", content: "校对建议",
                skillContract: {version:1, contextRevision, applicableFields:["markdown"]},
                payload: {summary:"一处用词建议", items:[{original:"起了雾",issue:"补充细节",suggestion:"起了雾，岸边模糊了"}]},
            };
            await simulateConfiguredModel(context);
            if (!localModel) await context.route(/\/api\/admin\/assistant\/chat\/conversation\?/, async route => {
                assert.equal(new URL(route.request().url()).searchParams.get("id"),id);
                await route.fulfill({json:{error:0,data:{aiMessages:[correction]}}});
            });
            await page.goto(base+"admin/article-edit?id="+id);
            await editor.waitFor();
            if (mobile) {
                await page.getByText("发布状态",{exact:true}).first().waitFor();
                await dismissStatus();
            }
            await page.getByRole("button", {name:"写作助手",exact:true}).first().click();
            if (localModel) {
                const detail = await read();
                assert.equal(detail.aiModel, "local-proofread");
                const composer = page.locator(".ant-drawer-open textarea[aria-label]:visible").last();
                await composer.fill("/proofread");
                await composer.press("Enter");
            }
            const accept = page.getByRole("button", {name:"采纳此处",exact:true});
            await accept.waitFor();
            assert.equal(await accept.isEnabled(),true);
            assert.ok(!(await read()).editingDraft?.article);
            await shot("correction");
            const saved = page.waitForResponse(r=>r.url().includes("article-draft/save") && r.request().method()==="POST",
                {timeout:20000});
            await accept.click();
            assert.equal((await (await saved).json()).error,0);
            const expected = live.markdown.replace("起了雾","起了雾，岸边模糊了");
            const after = await read();
            assert.equal(after.article.markdown,live.markdown);
            assert.equal(after.article.version,live.version);
            assert.equal(after.editingDraft.article.markdown,expected);
            const visitor = await browser.newContext();
            const html = await (await visitor.request.get(new URL(live.canonicalUrl,base).href)).text();
            assert.ok(html.includes("湖面起了雾。") && !html.includes("岸边模糊了"));
            await visitor.close();
            await page.reload();
            await editor.waitFor();
            assert.equal((await editor.innerText()).trim(),expected.trim());
            if (!await page.locator(".ant-drawer-open").isVisible()) {
                await page.getByRole("button",{name:"写作助手",exact:true}).first().click();
            }
            await page.getByText("一处用词建议").first().waitFor();
            assert.equal(await accept.count(),0);
            assert.deepEqual(errors,[]);
            console.log("Verified correction, unchanged public version, recovery and repeated suggestion");
            return;
        }
        if (style) {
            const publishSample = async (title, markdown) => {
                const result = await (await context.request.post(base+"api/admin/article/create",{data:{
                    title, markdown, content:"<p>"+markdown+"</p>",typeId:1,privacy:false,rubbish:false,
                    editorType:"markdown",alias:"sample-"+require("node:crypto").randomUUID()
                }})).json();
                assert.equal(result.error,0);
                return result.data.article;
            };
            const other = await publishSample("沿岸漫步 "+mode,("走在长满芦苇的湖岸边。".repeat(8)+"\n\n").repeat(4));
            const small = await publishSample("短篇 "+mode,"天色渐晚。");
            await simulateConfiguredModel(context);
            await page.goto(base+"admin/article-edit");
            await editor.waitFor();
            const text = ("路边的树木倒映在湖面上，远处的山刚刚显出轮廓，水面上还带着一点淡淡的金色，岸边的芦苇正在微风中轻轻摇动。\n\n").repeat(3);
            await editor.fill(text);
            const before = await editor.innerText();
            const open = async () => {
                await page.getByRole("button",{name:/更多|More actions/i}).last().click();
                const loaded = page.waitForResponse(r=>r.url().includes("chat/references?") && r.url().includes("purpose=style"));
                await page.getByText("写作风格对照",{exact:true}).last().click();
                const list = await loaded;
                assert.match(list.headers()["cache-control"],/no-store/);
                assert.equal(new URL(list.url()).searchParams.get("styleOwner"),"1");
                const rows = (await list.json()).data.articles;
                assert.ok(rows.some(item=>item.id===+id));
                assert.ok(rows.every(item=>!item.excerpt));
                return page.getByRole("dialog",{name:"写作风格对照"});
            };
            const dialog = await open();
            await dialog.locator(".ant-select").click();
            const sample = page.waitForResponse(r=>r.url().includes("chat/references?") && r.url().includes("target="+id));
            await page.locator(".ant-select-item-option:visible").filter({hasText:original}).first().click();
            assert.equal((await (await sample).json()).data.articles[0].excerpt.trim(),sampleText);
            await dialog.getByText(/这篇的句子比样文长/).waitFor();
            const pick = async title => {
                await dialog.locator(".ant-select").click();
                await page.locator(".ant-select-item-option:visible").filter({hasText:title}).first().click();
            };
            await pick(other.title);
            await dialog.getByText("样文中位数").waitFor();
            await pick(small.title);
            await dialog.getByText(/样文过短，未计入/).waitFor();
            await dialog.getByText("逐篇统计 (3)").click();
            await dialog.locator("details").getByText(other.title,{exact:true}).waitFor();
            await dialog.getByText(/这篇的句子比样文长/).waitFor();
            assert.ok(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
            assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
            await shot("style");
            const changed = await (await context.request.post(base+"api/admin/article/update",{
                data:{...other,privacy:true}
            })).json();
            assert.equal(changed.error,0);
            assert.equal(changed.data.article.privacy,true);
            await pick(small.title);
            await dialog.getByText(/无法读取样文/).waitFor();
            assert.equal(await dialog.locator("table, details").count(),0);
            await shot("style-revoked");
            await pick(other.title);
            await dialog.getByText(/这篇的句子比样文长/).waitFor();
            assert.equal(await dialog.getByText(/无法读取样文/).count(),0);
            await dialog.locator(".ant-modal-close").click();
            await dialog.waitFor({state:"hidden"});
            await open();
            assert.equal(await dialog.locator("table").count(),0);
            assert.equal(await editor.innerText(),before);
            assert.equal((await read()).article.version,live.version);
            if (process.argv.includes("--switch-user")) {
                const userName = "author"+require("node:crypto").randomBytes(4).toString("hex");
                const password = require("node:crypto").randomBytes(16).toString("hex")+"Aa1!";
                const created = await page.evaluate(async ({base,userName,password}) => {
                    const response = await fetch(base+"api/admin/members/create",{
                        method:"POST",headers:{"Content-Type":"application/json"},
                        body:JSON.stringify({userName,password,role:"author",enabled:true})
                    });
                    return response.json();
                },{base,userName,password});
                assert.equal(created.error,0,created.message);
                await pick(original);
                await dialog.getByText(/这篇的句子比样文长/).waitFor();
                const second = await context.newPage();
                second.setDefaultTimeout(10000);
                await second.goto(base+"admin/index");
                await second.locator(".ant-dropdown-trigger").filter({hasText:auth.username}).first().hover();
                const [logout] = await Promise.all([
                    second.waitForResponse(r=>r.url().includes("admin/logout")),
                    second.locator('a[href*="admin/logout"]').first().click()
                ]);
                assert.ok(logout.status()<400);
                await dialog.waitFor({state:"detached"});
                await second.goto(base+"admin/login");
                await second.locator("#userName").waitFor();
                await second.locator("#userName").fill(userName);
                await second.locator("#password").fill(password);
                await second.locator("button[type=submit]").click();
                await second.waitForURL(/\/admin\/(index|article)(?:\?|$)/);
                const active = await (await context.request.get(base+"api/admin/user/info")).json();
                assert.equal(active.data.userName,userName);
                const own = await publishSample("山间小路 "+mode, "小路向山顶延伸。".repeat(20));
                const listUrl=base+"api/admin/assistant/chat/references?purpose=style&target=0";
                const fresh = await (await context.request.get(listUrl)).json();
                assert.equal(fresh.error,0);
                assert.deepEqual(fresh.data.articles.map(row=>row.id),[own.logId]);
                const stale = await context.request.get(listUrl+"&styleOwner=1");
                assert.ok(!stale.ok() || (await stale.json()).error!==0);
                await page.bringToFront();
                await page.getByRole("button",{name:/更多|More actions/i}).last().click();
                await page.getByText("写作风格对照",{exact:true}).last().click();
                await dialog.getByText(/无法读取样文/).waitFor();
                assert.equal(await dialog.locator("table, details").count(),0);
                assert.ok(!(await dialog.innerText()).includes(original));
                assert.ok(!(await dialog.innerText()).includes(own.title));
                await dialog.getByText(/无法读取样文/).scrollIntoViewIfNeeded();
                await shot("style-switched");
                await second.close();
                console.log("Verified cross-tab sign-out, author isolation and stale editor refusal");
            }
            assert.deepEqual(errors,[]);
            console.log("Verified multi-sample style, short exclusion, privacy revocation, dismissal and reset");
            return;
        }
        if (process.argv.includes("--series")) {
            const startArticle = async (name, text) => {
                await page.goto(base + "admin/article-edit");
                await editor.waitFor();
                await title.fill(name);
                await page.getByRole("combobox").first().press("ArrowDown");
                await page.locator(".ant-select-dropdown:visible .ant-select-item-option:visible").first().click();
                await editor.fill(text);
            };
            const publishArticle = async () => {
                await openReview();
                await confirm();
                await review.waitFor({state:"hidden"});
                await page.waitForURL(/article-edit\?id=\d+/);
                return Number(new URL(page.url()).searchParams.get("id"));
            };
            const followup = original + " 续篇";
            await startArticle(followup, "回来的路上，雾散了。");
            const second = await publishArticle();
            await simulateConfiguredModel(context);
            const introduction = "从这里开始阅读。";
            await startArticle("湖畔专题 " + Date.now(), introduction);
            const before = await editor.innerText();
            await page.getByRole("button",{name:/更多|More actions/i}).last().click();
            const loaded = page.waitForResponse(r=>r.url().includes("chat/references?") && r.url().includes("purpose=links"));
            await page.getByText("整理专题",{exact:true}).last().click();
            const response = await loaded;
            assert.match(response.headers()["cache-control"], /no-store/);
            const rows = (await response.json()).data.articles.filter(row=>row.id===+id || row.id===second);
            assert.equal(rows.length,2);
            assert.ok(rows.every(row=>row.publishedAt && row.category && !row.excerpt), JSON.stringify(rows));
            const dialog = page.getByRole("dialog",{name:"整理专题"});
            await dialog.locator(".ant-select").click();
            await page.locator(".ant-select-item-option:visible").filter({hasText:"相似标题 · "+followup}).first().click();
            assert.equal(await dialog.getByRole("checkbox").count(),2);
            await dialog.getByRole("checkbox",{name:original,exact:true}).check();
            const insert = dialog.getByRole("button",{name:"插入目录"});
            assert.ok(await insert.isDisabled());
            await dialog.getByRole("checkbox",{name:followup,exact:true}).check();
            await dialog.getByRole("button",{name:"上移 "+followup,exact:true}).click();
            assert.equal(await dialog.locator("ol li").first().innerText(),followup);
            assert.equal(await editor.innerText(),before);
            assert.ok(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
            await shot("series");
            await insert.click();
            await dialog.waitFor({state:"hidden"});
            const markdown = async () => (await editor.locator(".cm-line").allTextContents()).join("\n").trimEnd();
            const result = await markdown();
            const path = key => new URL(rows.find(row=>row.id===key).url,base).pathname;
            assert.equal(result, introduction+"\n\n1. ["+followup+"]("+path(second)+")\n2. ["+original+"]("+path(+id)+")");
            await editor.press("Control+z");
            assert.equal(await editor.innerText(),before);
            await editor.press("Control+y");
            assert.equal(await markdown(),result);
            const third = await publishArticle();
            const saved = (await (await context.request.get(base+"api/admin/article-edit?id="+third)).json()).data.article;
            assert.equal(saved.markdown.trimEnd(),result);
            const visitor = await browser.newContext();
            const graph = await (await visitor.request.get(base+"api/article/links?id="+third)).json();
            assert.deepEqual(graph.data.outgoing.map(link=>link.logId).sort(),[second,+id].sort());
            for (const row of rows) {
                const target = await visitor.request.get(new URL(path(row.id), base).href);
                assert.ok(target.ok());
                assert.ok((await target.text()).includes(row.title));
            }
            await visitor.close();
            assert.equal((await read()).article.version,live.version);
            assert.deepEqual(errors,[]);
            console.log("Verified series grouping, order, undo, redo, publication and visitor links",third,second,id);
            return;
        }
        if (process.argv.includes("--links")) {
            await simulateConfiguredModel(context);
            await page.goto(base + "admin/article-edit");
            await editor.waitFor();
            await title.fill("相关游记 " + Date.now());
            await page.getByRole("combobox").first().press("ArrowDown");
            await page.locator(".ant-select-dropdown:visible .ant-select-item-option:visible").first().click();
            const paragraph = "详见" + original + "。";
            await editor.fill(paragraph);
            const before = await editor.innerText();
            const menu = async () => {
                await page.getByRole("button", {name:/更多|More actions/i}).last().click();
                await page.getByText("推荐内链", {exact:true}).last().click();
                return page.getByRole("dialog", {name:"推荐内链"});
            };
            const dialog = await menu();
            await dialog.getByText(original, {exact:true}).first().waitFor();
            assert.equal(await editor.innerText(), before);
            await shot("links");
            const insert = dialog.getByRole("button", {name:"插入链接"}).first();
            await insert.click();
            await dialog.waitFor({state:"hidden"});
            const expected = "详见[" + original + "](" + new URL(live.canonicalUrl, base).pathname + ")。";
            assert.equal(await editor.innerText(), expected);
            await editor.press("Control+z");
            assert.equal(await editor.innerText(), before);
            await editor.press("Control+y");
            assert.equal(await editor.innerText(), expected);
            await openReview();
            await confirm();
            await review.waitFor({state:"hidden"});
            await page.waitForURL(/article-edit\?id=\d+/);
            const second = new URL(page.url()).searchParams.get("id");
            const visitor = await browser.newContext();
            const graph = async key => (await (await visitor.request.get(base + "api/article/links?id=" + key)).json()).data;
            assert.ok((await graph(second)).outgoing.some(link => link.logId === +id));
            assert.ok((await graph(id)).backlinks.some(link => link.logId === +second));
            if (process.argv.includes("--grove")) {
                const reader = await visitor.newPage();
                reader.setDefaultTimeout(6500);
                await reader.setViewportSize(page.viewportSize());
                const canonical = new URL(live.canonicalUrl,base);
                await reader.goto(canonical.href);
                const backlink = reader.locator('[data-group="backlinks"] a').first();
                await backlink.waitFor();
                assert.ok((await backlink.innerText()).includes("相关游记"));
                await reader.screenshot({path:directory+"/"+mode+"-backlinks.png"});
                await backlink.click();
                const outgoing = reader.locator('[data-group="outgoing"] a').first();
                await outgoing.waitFor();
                assert.equal(await outgoing.innerText(), original);
                await reader.screenshot({path:directory+"/"+mode+"-outgoing.png"});
                await outgoing.click();
                await reader.waitForURL(canonical.href);
                assert.ok(await reader.evaluate(()=>document.documentElement.scrollWidth <= innerWidth+1));
                await backlink.waitFor();
            }
            await visitor.close();
            assert.deepEqual(errors, []);
            console.log("Verified editor and visitor links", second, id);
            return;
        }
        if (disconnect) {
            assert.equal(writes, 1);
            assert.ok(checks.length >= 1);
            const { data } = await checks[0];
            assert.equal(data.articleId, Number(id));
            assert.equal(data.version, live.version);
            assert.equal(data.current, true);
            assert.equal(live.previewUrl, live.canonicalUrl + "?v=" + live.version);
            assert.equal(live.markdown, "出发时，湖面起了雾。");
            await shot("recovered");
            assert.deepEqual(errors, []);
            console.log("Recovered", mobile ? "JSON" : "SSE", data.staticStatus, "writes", writes);
        }
        await page.reload();
        await editor.waitFor();
        await dismissStatus();
        if (process.argv.includes("--media")) {
            const lab = base + "api/admin/website/lab";
            const settings = (await (await context.request.get(lab)).json()).data;
            const enabled = await context.request.post(lab, {
                data: { ...settings, feature_resource_reference_enabled: true },
            });
            assert.equal((await enabled.json()).data.feature_resource_reference_enabled, true);
            const png = Buffer.from(await page.evaluate(articleId => {
                const canvas = document.createElement("canvas");
                canvas.width = 3200;
                canvas.height = 1800;
                const graphics = canvas.getContext("2d");
                graphics.fillStyle = "#387389";
                graphics.fillRect(0, 0, 3200, 1800);
                graphics.fillStyle = "#ffffff";
                graphics.font = "240px sans-serif";
                graphics.fillText(articleId, 400, 900);
                return canvas.toDataURL().split(",")[1];
            }, id), "base64");
            const imageModal = page.getByRole("dialog", { name: "插入图片" });
            const choose = async () => {
                if (mobile) {
                    await page.getByRole("button", { name: /更多|More actions/i }).last().click();
                    const picker = page.waitForEvent("filechooser");
                    await page.getByText("插入图片", { exact:true }).last().click();
                    await (await picker).setFiles({ name: "lake.png", mimeType: "image/png", buffer: png });
                } else {
                    await editor.evaluate((target, encoded) => {
                        const files = new DataTransfer();
                        files.items.add(new File([Uint8Array.from(atob(encoded), c => c.charCodeAt(0))], "lake.png", { type: "image/png" }));
                        target.dispatchEvent(new ClipboardEvent("paste", { clipboardData: files, bubbles: true, cancelable: true }));
                    }, png.toString("base64"));
                }
                await imageModal.waitFor();
                await imageModal.getByRole("checkbox").check();
            };
            const endpoint = base + "api/admin/upload?dir=image";
            const uploadButton = imageModal.locator(".ant-modal-footer button").last();
            let release;
            const held = new Promise(resolve => { release = resolve; });
            let attempts = 0;
            await page.route(endpoint, async route => {
                attempts++;
                if (attempts === 1) {
                    await held;
                    return route.fulfill({json:{ error:0, data:{ url:"/attached/late.png" } }}).catch(() => {});
                }
                if (attempts === 2) return route.abort("connectionfailed");
                await route.continue();
            });
            await choose();
            const started = page.waitForRequest(endpoint);
            await uploadButton.click();
            await started;
            await imageModal.getByRole("progressbar").waitFor();
            await imageModal.locator(".ant-modal-footer button").first().click();
            release();
            await imageModal.waitFor({state:"hidden"});
            await choose();
            await uploadButton.click();
            await imageModal.getByText(/上传失败/).waitFor();
            await shot("media-retry");
            assert.equal(await editor.innerText(), live.markdown);
            const completed = page.waitForResponse(endpoint);
            const saved = page.waitForResponse(r => r.url().includes("/article-draft/save"), { timeout: 20000 });
            await uploadButton.click();
            const result = await (await completed).json();
            assert.equal(result.error, 0);
            assert.equal(attempts, 3);
            const url = result.data.url;
            assert.match(url, /\.webp$/i);
            const dimensions = await page.evaluate(async src => {
                const response = await fetch(src);
                const blob = await response.blob();
                const bitmap = await createImageBitmap(blob);
                const measured = [bitmap.width, bitmap.height, blob.size];
                bitmap.close();
                return measured;
            }, url);
            assert.deepEqual(dimensions.slice(0, 2), [2560, 1440]);
            assert.ok(dimensions[2] > 0 && dimensions[2] < png.length);
            console.log("Image bytes", png.length, dimensions[2]);
            await imageModal.waitFor({state:"hidden"});
            await editor.getByText(/\.webp/).first().waitFor();
            const markdown = await editor.innerText();
            assert.equal(markdown.split(url).length, 2);
            assert.equal(markdown.replace("![](" + url + ")", ""), live.markdown);
            await editor.press("Control+z");
            assert.equal(await editor.innerText(), live.markdown);
            await editor.press("Control+Shift+z");
            assert.equal(await editor.innerText(), markdown);
            const path = new URL(url, base).pathname.replace(/^.*\/attached\//, "/attached/");
            assert.ok(path.startsWith("/attached/"));
            const file = path.split("/").pop();
            const folder = encodeURIComponent(path.slice(0, path.lastIndexOf("/")));
            assert.equal((await (await saved).json()).error, 0);
            const references = async () => {
                const response = await context.request.get(base + "api/admin/file-manager?path=" + folder);
                const entry = (await response.json()).data.entries.find(item => item.path === path);
                assert.equal(entry.referenceCount, 1);
                assert.equal(entry.references[0].draftKind, "revision");
                assert.equal(entry.references[0].logId, Number(id));
                assert.equal(entry.references[0].content, true);
            };
            await references();
            await page.goto(base + "admin/file-manager?path=" + folder);
            const option = page.getByRole("option").filter({ hasText: file });
            for (const action of ["rename", "delete"]) {
                await option.click();
                const panel = mobile ? page.locator(".ant-drawer-open") : page;
                await panel.getByRole("button", { name: action === "rename" ? /重命名/ : /删\s*除/ }).last().click();
                const modal = page.locator(".ant-modal:visible");
                await modal.getByText(/我的修改稿.*正文/).waitFor();
                await modal.getByText(original, { exact: true }).waitFor();
                await modal.getByText(action === "rename" ? /修改稿不会自动更新/ : /链接可能失效/).waitFor();
                await shot("media-" + action);
                await modal.locator(".ant-modal-footer button").first().click();
                await modal.waitFor({state:"hidden"});
            }
            await references();
            const after = await read();
            assert.equal(after.article.version, live.version);
            assert.equal(after.article.markdown, live.markdown);
            assert.equal(after.editingDraft.article.markdown, markdown);
            assert.deepEqual(errors, []);
            console.log("Verified image references and cancelled rename and delete", file);
            return;
        }
        if (process.argv.includes("--longform")) {
            page.setDefaultTimeout(20000);
            const image = await page.evaluate(() => {
                const canvas = document.createElement("canvas");
                canvas.width = 160;
                canvas.height = 90;
                const graphics = canvas.getContext("2d");
                graphics.fillStyle = "#387389";
                graphics.fillRect(0, 0, 160, 90);
                return canvas.toDataURL().split(",")[1];
            });
            await page.route("**/attached/longform.png", route =>
                route.fulfill({ contentType: "image/png", body: Buffer.from(image, "base64") }));
            const sample = ("## 同名章节\n\n" + "湖畔笔记。".repeat(200)
                + "\n\n- 甲\n  - 乙\n\n```md\n## 隐藏\n```\n\n").repeat(100)
                + "## 终章\n\n山水。\n\n![湖景](/attached/longform.png)";
            const saved = () => page.waitForResponse(r => r.url().includes("/article-draft/save"), { timeout: 35000 });
            const start = Date.now();
            const pending = saved();
            await editor.click();
            await page.keyboard.press("Control+a");
            await page.keyboard.insertText(sample);
            const inputMs = Date.now() - start;
            let previewMs;
            if (!mobile) {
                await page.locator(".markdown-body h2").filter({ hasText:"终章" }).waitFor();
                const illustration = page.locator('.markdown-body img[alt="湖景"]').last();
                await illustration.evaluate(image => image.decode());
                assert.equal(await illustration.evaluate(image => image.naturalWidth), 160);
                previewMs = Date.now() - start;
            }
            assert.equal((await (await pending).json()).error, 0);
            const saveMs = Date.now() - start;
            const check = async (markdown) => {
                const doc = await read();
                assert.equal(doc.article.markdown, live.markdown);
                assert.ok(doc.editingDraft.article.markdown === markdown, "Draft text or selection changed unexpectedly");
            };
            await check(sample);
            const open = async () => {
                await page.getByRole("button", { name: /更多|More actions/i }).last().click();
                await page.getByText("章节大纲", { exact:true }).last().click();
                const dialog = page.getByRole("dialog", { name:"章节大纲" });
                await dialog.waitFor();
                return dialog;
            };
            const opening = Date.now();
            const dialog = await open();
            const outlineMs = Date.now() - opening;
            assert.equal(await dialog.getByRole("button", { name:/同名章节/ }).count(), 100);
            assert.equal(await dialog.getByText("隐藏").count(), 0);
            await shot("outline");
            await dialog.getByPlaceholder("搜索标题").fill("终章");
            await dialog.getByRole("button", { name:/终章/ }).click();
            await dialog.waitFor({state:"hidden"});
            await page.waitForFunction(() => document.activeElement?.classList.contains("cm-content"));
            const afterJump = saved();
            await page.keyboard.press("End");
            const keystrokes = [];
            const typed = "revision41";
            for (const letter of typed) {
                const before = Date.now();
                await page.keyboard.press(letter);
                await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
                keystrokes.push(Date.now() - before);
            }
            await page.keyboard.insertText("修订");
            const lastInput = Date.now();
            if (!mobile) await page.locator(".markdown-body h2").filter({ hasText:"终章revision41修订" }).waitFor();
            const previewUpdateMs = mobile ? undefined : Date.now() - lastInput;
            assert.equal((await (await afterJump).json()).error, 0);
            await check(sample.replace("## 终章", "## 终章revision41修订"));
            await page.reload();
            await editor.waitFor();
            await dismissStatus();
            await (await open()).getByRole("button", { name:/终章revision41修订/ }).waitFor({state:"attached"});
            console.log(mode, {length:sample.length,inputMs,previewMs,saveMs,outlineMs,keystrokes,previewUpdateMs});
            assert.deepEqual(errors, []);
            return;
        }
        const revise = async (suffix) => {
            const saved = page.waitForResponse((r) => r.url().includes("/article-draft/save"), { timeout: 20000 });
            await title.fill(original + suffix);
            await editor.fill("下午，湖面上的雾散了。" + suffix);
            const response = await (await saved).json();
            assert.equal(response.error, 0, response.message);
            const doc = await read();
            assert.equal(doc.article.title, original);
            assert.equal(doc.article.markdown, live.markdown);
            assert.equal(doc.article.version, live.version);
            assert.equal(doc.article.rubbish, false);
            assert.equal(doc.editingDraft.article.title, original + suffix);
            console.log("revision saved", doc.editingDraft.article.draftId, doc.editingDraft.article.draftVersion);
        };
        await revise(" 修订");
        if (cold) {
            const url = page.url();
            const secret = require("node:crypto").randomBytes(15).toString("hex");
            const baseText = (await read()).editingDraft.article.markdown;
            const revised = baseText + "\n\n离线记下，第二天清晨又下起了雨。";
            const concurrent = mobile ? "桌面编辑，日落后湖面很平静。" : baseText;
            const combined = mobile ? concurrent + "\n\n" + revised : revised;
            const session = await context.cookies();
            const menu = async tab => {
                await tab.getByRole("button",{name:/更多|More actions/i}).last().click();
                await tab.getByText("离线续写",{exact:true}).last().click();
                const dialog = tab.getByRole("dialog",{name:"离线续写"});
                await dialog.locator('input[type="password"]').fill(secret);
                return dialog;
            };
            await page.waitForFunction(()=>navigator.serviceWorker?.controller != null, null, {timeout:30000});
            const create = await menu(page);
            await create.getByRole("button",{name:"创建加密副本"}).click();
            await create.getByText(/副本已加密保存/).waitFor();
            console.log("Created encrypted copy");
            await context.close();
            const offline = async () => {
                isolated = true;
                context = await openProfile();
                await context.setOffline(true);
                context.on("weberror", e => errors.push(e.error().message));
                const tab = await context.newPage();
                tab.setDefaultTimeout(10000);
                const response = await tab.goto(url);
                assert.ok(response.fromServiceWorker());
                assert.equal(response.headers()["cache-control"], "no-store");
                assert.equal(await tab.evaluate(()=>navigator.onLine), false);
                assert.ok(!(await tab.content()).includes(original));
                return tab;
            };
            const unlock = async tab => {
                await tab.locator("input").fill(secret);
                await tab.locator("input").press("Enter");
                await tab.locator("textarea").waitFor();
                return tab.locator("textarea");
            };
            const first = await offline();
            await first.locator("input").fill("invalid-secret");
            await first.locator("input").press("Enter");
            await first.getByText(/口令不正确/).waitFor();
            assert.equal(await first.locator("textarea").count(),0);
            const body = await unlock(first);
            assert.equal(await body.inputValue(),baseText);
            const peer = await context.newPage();
            peer.setDefaultTimeout(8000);
            await peer.goto(base + "admin/index");
            const other = await unlock(peer);
            await body.fill(revised);
            await first.getByText("已加密保存到本机",{exact:true}).waitFor();
            await other.fill("另一页的输入");
            await peer.getByText(/另一页已更改/).waitFor();
            assert.equal(await other.inputValue(),"另一页的输入");
            await peer.close();
            await context.close();
            const reopened = await offline();
            assert.equal(await (await unlock(reopened)).inputValue(),revised);
            await reopened.screenshot({path:directory+"/"+mode+"-cold.png"});
            assert.ok(await reopened.evaluate(()=>document.body.scrollWidth<=innerWidth));
            if (mobile) {
                const otherDevice = await browser.newContext({
                    locale:"zh-CN", storageState:{cookies:session, origins:[]},
                });
                const another = await otherDevice.newPage();
                await another.goto("http://127.0.0.1:"+port+contextPath+"/admin/article-edit?id="+id);
                const writing = another.locator(".cm-content[contenteditable=true]").first();
                await writing.waitFor();
                const changed = another.waitForResponse(r=>r.url().includes("/article-draft/save"), {timeout:20000});
                await writing.fill(concurrent);
                assert.equal((await (await changed).json()).error,0);
                await otherDevice.close();
                console.log("Desktop changed the same paragraph while mobile was disconnected");
            }
            isolated = false;
            await context.setOffline(false);
            await reopened.getByRole("button",{name:"返回编辑器"}).click();
            await reopened.locator(".cm-content[contenteditable=true]").first().waitFor();
            const compare = await menu(reopened);
            await compare.getByRole("button",{name:"解锁副本"}).click();
            const apply = compare.getByRole("button",{name:"应用到编辑器"});
            await apply.waitFor();
            const result = compare.locator("textarea").last();
            if (mobile) {
                await compare.getByText(/两边修改了相同段落/).waitFor();
                assert.ok(await apply.isDisabled());
                assert.equal(await compare.locator("textarea").first().inputValue(),concurrent);
                assert.equal(await compare.locator("textarea").nth(1).inputValue(),revised);
                await result.fill(combined);
            }
            assert.equal(await result.inputValue(),combined);
            assert.equal((await read()).editingDraft.article.markdown,concurrent);
            await reopened.screenshot({path:directory+"/"+mode+"-apply.png",animations:"disabled"});
            const posted = reopened.waitForResponse(r=>r.url().includes("/article-draft/save"),{timeout:20000});
            await apply.click();
            assert.equal((await (await posted).json()).error,0);
            const after = await read();
            assert.equal(after.editingDraft.article.markdown,combined);
            assert.equal(after.article.markdown,live.markdown);
            assert.equal(after.article.version,live.version);
            const again = await menu(reopened);
            await again.getByRole("button",{name:"解锁副本"}).click();
            if (!mobile) await again.getByText("两份正文相同。").waitFor();
            await again.getByRole("button",{name:"删除本机副本"}).click();
            await reopened.locator(".ant-popconfirm:visible button").last().click();
            await again.waitFor({state:"hidden"});
            const removed = await menu(reopened);
            await removed.getByRole("button",{name:"创建加密副本"}).waitFor();
            assert.deepEqual(errors, []);
            console.log("Verified encrypted cold start twice, wrong key, cross-tab race and confirmed import");
            return;
        }
        if (process.argv.includes("--draft-ack")) {
            const before = (await read()).editingDraft.article;
            const body = "这段已经保存在服务器上。";
            const finalTitle = mobile ? original + " 离线继续写" : before.title;
            let writes = 0;
            context.on("request", r => {
                if (r.url().includes("/article-draft/save")) writes++;
            });
            let release;
            const allowAbort = new Promise(resolve => { release = resolve; });
            const committed = new Promise((resolve, reject) => {
                void page.route("**/article-draft/save*", async route => {
                    try {
                        const result = await (await route.fetch()).json();
                        assert.equal(result.error,0);
                        assert.equal(result.data.article.markdown, body);
                        assert.equal(result.data.article.draftVersion, before.draftVersion+1);
                        resolve();
                        await allowAbort;
                        await route.abort("connectionclosed");
                    } catch (error) {
                        reject(error);
                    }
                }, {times:1}).catch(reject);
            });
            await editor.fill(body);
            await Promise.race([committed,page.waitForTimeout(20000).then(()=>{throw Error("draft save not observed");})]);
            const failed = page.waitForEvent("requestfailed", r => r.url().includes("/article-draft/save"));
            await context.setOffline(true);
            if (mobile) await title.fill(finalTitle);
            release();
            await failed;
            await shot("draft-ack");
            await page.close();
            await context.setOffline(false);
            const tab = await context.newPage();
            tab.setDefaultTimeout(14000);
            await tab.goto(base + "admin/index");
            const local = tab.locator('a[href*="localDraft="][href*="id=' + id + '&"]').first();
            await local.click();
            await tab.waitForURL(/article-edit/);
            const restored = tab.locator(".cm-content[contenteditable=true]").first();
            await restored.waitFor();
            await tab.waitForFunction(value => document.querySelector('input[placeholder*="标题"]')?.value === value, finalTitle);
            assert.equal(await restored.innerText(), body);
            await tab.waitForTimeout(6000);
            const result = await read();
            assert.equal(result.editingDraft.article.markdown,body);
            assert.equal(result.editingDraft.article.title, finalTitle);
            assert.equal(result.editingDraft.article.draftId, before.draftId);
            assert.equal(result.editingDraft.article.draftVersion, before.draftVersion + (mobile ? 2 : 1));
            assert.equal(result.article.version, live.version);
            assert.equal(result.article.markdown, live.markdown);
            assert.equal(writes,mobile ? 2 : 1);
            await tab.goto(base+"admin/index");
            await tab.locator(".dashboard-card").first().waitFor();
            assert.equal(await local.count(),0);
            assert.deepEqual(errors, []);
            console.log("Verified dropped draft response, writes", writes, "version",result.editingDraft.article.draftVersion);
            return;
        }
        if (process.argv.includes("--resume")) {
            await page.reload();
            await editor.waitFor();
            const other = await browser.newContext({
                locale: "zh-CN", storageState: { cookies: await context.cookies(), origins: [] },
            });
            const desktop = await other.newPage();
            await desktop.goto(page.url());
            const remote = desktop.locator(".cm-content[contenteditable=true]").first();
            await remote.waitFor();
            await context.setOffline(true);
            await page.waitForFunction(() => !navigator.onLine);
            const mine = "本地离线段落";
            const theirs = "另一设备写的段落";
            const merged = mine + "，" + theirs;
            await editor.fill(mine);
            await shot("resume-offline");
            await page.close();
            const saved = desktop.waitForResponse(r => r.url().includes("/article-draft/save"), {timeout:20000});
            await remote.fill(theirs);
            assert.equal((await (await saved).json()).error, 0);
            await context.setOffline(false);
            const resume = async () => {
                if (restart) {
                    await context.close();
                    context = await openProfile();
                    context.on("weberror", e => errors.push(e.error().message));
                    console.log("Restarted isolated Chrome profile");
                }
                const tab = await context.newPage();
                tab.setDefaultTimeout(10000);
                await tab.goto(base + "admin/index");
                if (new URL(tab.url()).pathname.endsWith("/login")) {
                    await tab.locator("#userName").fill(auth.username);
                    await tab.locator("#password").fill(auth.password);
                    await tab.locator("button[type=submit]").click();
                    await tab.waitForURL("**/admin/index*");
                    console.log("Reauthenticated");
                }
                const entry = tab.locator('a[href*="localDraft="][href*="id=' + id + '&"]').first();
                await entry.click();
                await tab.waitForURL(/article-edit/);
                return tab;
            };
            const conflict = async tab => {
                await tab.getByRole("button", { name: "处理冲突" }).click();
                const dialog = tab.getByRole("dialog", { name: "处理冲突" });
                assert.equal(await dialog.locator("textarea[readonly]").nth(0).inputValue(), mine);
                assert.equal(await dialog.locator("textarea[readonly]").nth(1).inputValue(), theirs);
                return dialog;
            };
            const first = await resume();
            const custom = dialog => dialog.locator("textarea[id^=merge-]").first();
            const draft = await conflict(first);
            await custom(draft).fill(merged);
            await first.reload();
            const refreshed = await conflict(first);
            assert.equal(await custom(refreshed).inputValue(), merged, "manual text lost on refresh");
            await refreshed.getByRole("button", { name: "确认这处合并" }).click();
            await first.close();
            const second = await resume();
            const restored = await conflict(second);
            assert.equal(await custom(restored).inputValue(), merged, "manual text lost on reopen");
            const submit = restored.getByRole("button", { name: "保存合并结果" });
            assert.ok(await submit.isEnabled(), "confirmed choice lost on reopen");
            await submit.click({trial:true});
            await second.waitForTimeout(450);
            await second.screenshot({path:directory+"/"+mode+"-resume-merge.png",animations:"disabled"});
            const final = second.waitForResponse(r => r.url().includes("/article-draft/save"), {timeout:20000});
            await submit.click();
            assert.equal((await (await final).json()).error, 0);
            await restored.waitFor({state:"hidden"});
            const document = await read();
            assert.equal(document.editingDraft.article.markdown, merged);
            assert.equal(document.article.markdown, live.markdown);
            assert.equal(document.article.version, live.version);
            await second.goto(base+"admin/index");
            await second.locator(".dashboard-card").first().waitFor();
            assert.equal(await second.locator('a[href*="localDraft="][href*="id=' + id + '&"]').count(),0);
            assert.deepEqual(errors, []);
            await other.close();
            console.log("Verified offline closure, conflict decisions across reload and new tab, cleanup and live version");
            return;
        }
        if (process.argv.includes("--theme")) {
            const visitor = await browser.newContext();
            const before = await read();
            const api = base + "api/admin/article/preview";
            const privateText = "下午，湖面上的雾散了。 修订";
            const anonymous = await visitor.request.post(api, {data: {logId: +id, typeId: live.typeId}});
            assert.ok(!anonymous.ok() || (await anonymous.json()).error > 0);
            await openReview();
            const response = page.waitForResponse(r => r.url().startsWith(api));
            const toggle = review.getByRole("switch", {name: "站点主题"});
            await toggle.click();
            const preview = await response;
            assert.equal(preview.request().method(), "POST");
            assert.match(preview.headers()["cache-control"] || "", /no-store/);
            const payload = await preview.json();
            assert.equal(payload.error, 0, payload.message);
            assert.ok(payload.data.includes(privateText));
            const frame = review.locator('iframe[title="站点主题"]');
            assert.equal(await frame.getAttribute("sandbox"), "");
            const body = frame.contentFrame().locator("body");
            await body.getByText(privateText, {exact: false}).first().waitFor();
            const width = () => body.evaluate(el => el.ownerDocument.defaultView.innerWidth);
            assert.equal(await width(), mobile ? 390 : 1280);
            await frame.scrollIntoViewIfNeeded();
            await shot("theme");
            const sheets = await body.evaluate(el => Array.from(el.ownerDocument.styleSheets, sheet => sheet.href).filter(Boolean));
            assert.ok(sheets.length > 0, "theme stylesheets should load");
            await review.getByText(mobile ? "桌面" : "移动", {exact: true}).click();
            assert.equal(await width(), mobile ? 1280 : 390);
            await shot("theme-switched");
            await toggle.click();
            await frame.waitFor({state: "detached"});
            const after = await read();
            assert.deepEqual(after.editingDraft, before.editingDraft);
            assert.equal(after.article.version, live.version);
            for (const link of [live.canonicalUrl, live.previewUrl]) {
                const url = new URL(link, base);
                assert.equal(url.port, String(port));
                assert.ok(["localhost", "127.0.0.1"].includes(url.hostname));
                const result = await visitor.request.get(url.href);
                assert.equal(result.status(), 200);
                const published = await result.text();
                assert.ok(published.includes(live.markdown));
                assert.ok(!published.includes(privateText));
            }
            await visitor.close();
            assert.deepEqual(errors, []);
            console.log("Private theme preview verified", sheets);
            return;
        }
        if (disconnect) {
            const previous = checks.length;
            const recovered = page.waitForResponse(r => r.url().includes("/article/publication?"));
            await openReview();
            await confirm();
            await recovered;
            await review.waitFor({ state: "hidden" });
            const current = await read();
            assert.equal(writes, 2);
            assert.ok(checks.length > previous);
            const { data } = await checks[previous];
            assert.equal(data.articleId, Number(id));
            assert.equal(data.version, live.version + 1);
            assert.equal(current.article.version, live.version + 1);
            assert.equal(current.article.canonicalUrl, live.canonicalUrl);
            assert.equal(current.article.previewUrl, live.canonicalUrl + "?v=" + data.version);
            assert.equal(current.article.title, original + " 修订");
            assert.equal(current.article.markdown, "下午，湖面上的雾散了。 修订");
            assert.ok(!current.editingDraft?.article);
            assert.deepEqual(errors, []);
            await shot("recovered-update");
            console.log("Recovered revision", data.version, "total writes", writes);
            return;
        }
        await page.reload();
        await editor.waitFor();
        assert.equal(await title.inputValue(), original + " 修订");
        if (merge) {
            await dismissStatus();
            const other = await browser.newContext({
                locale: "zh-CN",
                storageState: { cookies: await context.cookies(), origins: [] },
            });
            const second = await other.newPage();
            await second.goto(page.url());
            const remote = second.locator(".cm-content[contenteditable=true]").first();
            await remote.waitFor();
            const saveEvent = async (p) =>
                (
                    await p.waitForResponse((r) => r.url().includes("/article-draft/save"), { timeout: 18000 })
                ).json();
            if (mobile) {
                await context.setOffline(true);
                await page.waitForFunction(() => !navigator.onLine);
                await editor.fill("本地新段落");
                await shot("offline");
            }
            const first = saveEvent(second);
            await second.locator('input[placeholder*="标题"]').first().fill("另一设备的标题");
            assert.equal((await first).error, 0);
            const stale = saveEvent(page);
            if (mobile) await context.setOffline(false);
            else await editor.fill("本地新段落");
            const attempt = await stale;
            if (mobile && attempt.error === 0) {
                assert.equal(attempt.data.article.title, "另一设备的标题");
                assert.equal(attempt.data.article.markdown, "本地新段落");
                assert.equal(attempt.data.article.draftVersion, 2);
            } else assert.equal(attempt.error, 9094);
            await page.waitForFunction(
                () => document.querySelector('input[placeholder*="标题"]')?.value === "另一设备的标题"
            );
            const until = async (test) => {
                for (let i = 0; i < 40; i++) {
                    const doc = await read();
                    assert.equal(doc.article.title, original);
                    assert.equal(doc.article.markdown, live.markdown);
                    assert.equal(doc.article.version, live.version);
                    if (test(doc.editingDraft?.article)) return;
                    await page.waitForTimeout(175);
                }
                throw Error("draft not merged");
            };
            await until((doc) => doc?.title === "另一设备的标题" && doc.markdown === "本地新段落");
            console.log("nonoverlapping changes merged");
            if (mobile) {
                await page.reload();
                await editor.waitFor();
                await dismissStatus();
                assert.equal(await title.inputValue(), "另一设备的标题");
                assert.equal(await editor.innerText(), "本地新段落");
                await shot("reconnected");
            }
            await second.reload();
            await remote.waitFor();
            const next = saveEvent(second);
            await remote.fill("另一设备的段落");
            assert.equal((await next).error, 0);
            const again = saveEvent(page);
            await editor.fill("我的新段落");
            assert.equal((await again).error, 9094);
            await page.getByRole("button", { name: "处理冲突" }).click();
            const dialog = page.getByRole("dialog", { name: "处理冲突" });
            const custom = dialog.locator("textarea[id^=merge-]").first();
            await custom.waitFor();
            assert.ok((await dialog.innerText()).includes("公开文章仍为 v" + live.version));
            await shot("merge");
            assert.equal(await dialog.locator("textarea[readonly]").nth(0).inputValue(), "我的新段落");
            assert.equal(await dialog.locator("textarea[readonly]").nth(1).inputValue(), "另一设备的段落");
            await custom.fill("我的新段落，另一设备的段落");
            await dialog.getByRole("button", { name: "确认这处合并" }).click();
            await dialog.getByRole("button", { name: "保存合并结果" }).click();
            await until((doc) => doc?.title === "另一设备的标题" && doc.markdown === "我的新段落，另一设备的段落");
            assert.deepEqual(errors, []);
            console.log("manual merge verified");
            return;
        }
        await openReview();
        await review
            .locator(".ant-segmented")
            .getByText(/查看修改|Changes/)
            .click();
        await review.getByText(/^\+ 下午/).waitFor();
        await review.getByText(/^- 出发/).waitFor();
        const discard = review.getByRole("button", { name: /放弃修改|Discard changes/ });
        await discard.scrollIntoViewIfNeeded();
        await shot("compare");
        await discard.click();
        const popup = page.locator(".ant-popconfirm:visible");
        await popup.waitFor();
        await shot("discard");
        await popup.locator("button").first().click();
        await popup.waitFor({ state: "hidden" });
        assert.equal((await read()).editingDraft.article.title, original + " 修订");
        await discard.click();
        await popup.locator("button").last().click();
        await review.waitFor({ state: "hidden" });
        assert.equal(await title.inputValue(), original);
        assert.ok(!(await read()).editingDraft?.article);
        console.log("discarded");
        await revise(" 终稿");
        await openReview();
        await review.getByText("定时发布", { exact: true }).click();
        const time = new Date(Date.now() + 3600000);
        time.setSeconds(0, 0);
        const local = new Date(time.getTime() - time.getTimezoneOffset() * 60000);
        await review.locator('input[type="datetime-local"]').fill(local.toISOString().slice(0, 16));
        await shot("schedule");
        const appointment = page.waitForResponse((r) => r.url().includes("/article-draft/schedule"));
        await confirm();
        const schedule = await (await appointment).json();
        assert.equal(schedule.error, 0);
        assert.equal(schedule.data.state, "scheduled");
        assert.equal(schedule.data.publishAt, time.getTime());
        await review.waitFor({ state: "hidden" });
        const scheduled = await read();
        assert.equal(scheduled.article.version, live.version);
        assert.equal(scheduled.article.markdown, live.markdown);
        assert.equal(scheduled.editingDraft.article.title, original + " 终稿");
        const editorUrl = page.url();
        await page.goto(base + "admin/assistant?tasks=1");
        await page.getByRole("button", { name: "更多操作: " + original + " 终稿" }).click();
        await page.getByText("调整计划", { exact: true }).click();
        await page.getByRole("button", { name: "读取草稿" }).click();
        await page.getByText("下午，湖面上的雾散了。 终稿", { exact: true }).first().waitFor();
        await shot("edit-plan");
        const savedPlan = page.waitForResponse((r) => r.request().method() === "POST" && new URL(r.url()).pathname.endsWith("/save"));
        await page.getByRole("button", { name: "保存计划" }).click();
        const response = await savedPlan;
        const params = response.request().postDataJSON().parameters;
        assert.equal(params.draftId, scheduled.editingDraft.article.draftId);
        assert.equal(params.draftVersion, scheduled.editingDraft.article.draftVersion);
        assert.equal((await response.json()).error, 0);
        await page.goto(editorUrl);
        await editor.waitFor();
        await openReview();
        await confirm();
        await review.waitFor({ state: "hidden" });
        const result = await read();
        assert.equal(result.article.title, original + " 终稿");
        assert.equal(result.article.markdown, "下午，湖面上的雾散了。 终稿");
        assert.equal(result.article.rubbish, false);
        assert.equal(result.article.version, live.version + 1);
        assert.ok(!result.editingDraft?.article);
        await shot("republished");
        assert.deepEqual(errors, []);
        console.log("republished", result.article.version);
    } catch (e) {
        console.error("Failed on", page.url(), errors);
        if (!page.isClosed()) await shot("error");
        throw e;
    } finally {
        if (profile) {
            await context.close();
            rmSync(profile, {recursive:true,force:true});
        }
        if (proxy) {
            proxy.close();
            proxy.closeAllConnections();
        }
        await browser.close();
    }
}
async function main() {
    console.log("Evidence", directory);
    for (const mobile of [false, true]) {
        await run(mobile, false);
        if (process.argv.includes("--ai-tabs") || process.argv.includes("--rejection") || process.argv.includes("--inspection")) return;
        if (!process.argv.includes("--draft-storage") && !process.argv.includes("--cold") && !process.argv.includes("--longform") && !process.argv.includes("--disconnect")
            && !process.argv.includes("--ai-toggle") && !process.argv.includes("--media")
            && !process.argv.includes("--theme") && !process.argv.includes("--links")
            && !process.argv.includes("--series") && !process.argv.includes("--resume") && !process.argv.includes("--draft-ack")
            && !process.argv.includes("--proofread")
            && !process.argv.includes("--style")) await run(mobile, true);
    }
}
main().catch((e) => {
    console.error(e);
    process.exitCode = 1;
});
