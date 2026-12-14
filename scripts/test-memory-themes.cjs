// Run against a fresh MemoryApplication with -Dzrlog.dev.blog=true.
// Pass the port and the toolkit's target/preview-check directory.
const {chromium} = require("playwright");
const assert = require("node:assert/strict");
const {readFileSync, mkdtempSync} = require("node:fs");
const {join} = require("node:path");
const {tmpdir} = require("node:os");
const {createHash} = require("node:crypto");
const {execFileSync} = require("node:child_process");
const {configMsg, contextPath} = require("../conf/memory-install.json");
const [port, folder] = process.argv.slice(2);
assert.ok(/^\d+$/.test(port) && +port >= 1024 && +port <= 65535 && folder);
const base = "http://localhost:" + port + contextPath + "/";
const api = base + "api/admin/template/";
const output = mkdtempSync(join(tmpdir(), "zrlog-themes-"));

// Use a private, in-memory upgrade fixture. Do not change the candidate source or distribution ZIP.
const upgradeFixture = buffer => execFileSync("python3", ["-c", `
import io, json, sys, zipfile
out = io.BytesIO()
with zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read())) as src, zipfile.ZipFile(out, "w") as dest:
    for entry in src.infolist():
        data = src.read(entry)
        if entry.filename.endswith("setting/config-form.json"):
            fields = json.loads(data)
            fields["introText"]["value"] = "Replaced default"
            fields["newField"] = {"label":"New field", "type":"text", "htmlElementType":"input", "value":"New default"}
            data = json.dumps(fields).encode()
        elif entry.filename.endswith("template.properties"):
            data += b"\\nversion=0.2.0-test\\n"
        elif entry.filename.endswith("page.ftl"):
            data += b"<p>\${_res.newField!'missing default'}</p>"
        dest.writestr(entry, data)
sys.stdout.buffer.write(out.getvalue())
`], {input:buffer});

async function check(browser) {
    console.log(browser.version(), output);
    const admin = await browser.newContext({locale:"zh-CN"});
    const page = await admin.newPage();
    page.setDefaultTimeout(8000);
    await page.goto(base + "admin/login");
    await page.locator("#userName").fill(configMsg.username);
    await page.locator("#password").fill(configMsg.password);
    await page.locator("button[type=submit]").click();
    await page.waitForURL("**/admin/index*");
    const visitor = await browser.newContext();
    const liveTheme = async (ctx) => {
        const response = await ctx.request.get(base);
        assert.equal(response.status(), 200);
        const html = await response.text();
        assert.ok(html.includes(configMsg.title));
        return html.match(/\/include\/templates\/([\w.-]+)\//)?.[1];
    };
    const active = await liveTheme(visitor);
    assert.ok(active && !active.startsWith("template-grove"));
    for (const id of ["margin","trace","folio","exposure","grove"]) {
        const name = "template-" + id;
        const query = "?shortTemplate=" + name;
        const buffer = readFileSync(join(folder, name, name + ".zip"));
        const upload = async (data, overwrite) => {
            const response = await admin.request.post(api+"upload"+query+"&overwrite="+overwrite,
                {multipart:{file:{name:name+".zip",mimeType:"application/zip",buffer:data}}});
            assert.equal(response.status(), 200);
            return response.json();
        };
        const installed = await upload(buffer, false);
        assert.equal(installed.error, 0, JSON.stringify(installed));
        assert.equal(installed.data.shortTemplate, name);
        const post = async (op, data) => {
            const res = await admin.request.post(api + op + query,{data});
            const body = await res.json();
            assert.equal(body.error, 0, JSON.stringify(body));
        };
        await post("preview");
        assert.equal(await liveTheme(admin), name);
        assert.equal(await liveTheme(visitor), active);
        for (const width of [1440,390]) {
            await page.setViewportSize({width,height:width===390 ? 844 : 980});
            for (const path of ["","1"]) {
                const response = await page.goto(base + path, {waitUntil:"networkidle"});
                assert.equal(response.status(),200);
                assert.ok((await response.text()).includes("/include/templates/"+name+"/"));
                assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
                    name+" "+path+" "+width);
                assert.ok((await page.locator("main").innerText()).trim().length>8);
                if (id === "grove" && path) await page.locator(".isolated").waitFor();
                await page.screenshot({path:join(output,name+"-"+width+"-"+(path||"home")+".png")});
            }
        }
        console.log(name, createHash("sha256").update(buffer).digest("hex"),"preview OK");
        if (id !== "grove") continue;
        const introText = "Grove 4.1 " + Date.now();
        const proposed = {template:"/include/templates/"+name,introText};
        const preview = api+"previewConfig";
        const anonymous = await visitor.request.post(preview,{data:proposed});
        assert.ok([401,403].includes(anonymous.status()) || (await anonymous.json()).error);
        const temporary = await admin.request.post(preview,{data:proposed});
        assert.match(temporary.headers()["cache-control"],/no-store/);
        const rendered = await temporary.json();
        assert.equal(rendered.error,0,rendered.message);
        assert.ok(rendered.data.includes(introText));
        assert.doesNotMatch(rendered.data,/<script|<iframe/i);
        assert.ok(!(await (await admin.request.get(base)).text()).includes(introText));
        assert.equal(await liveTheme(visitor),active);
        const configUrl = base+"admin/template-config"+query;
        await page.goto(configUrl);
        await page.locator("textarea:visible").first().fill(introText);
        const show = page.getByRole("button",{name:"预览首页"});
        await show.click();
        const frame = page.frameLocator("iframe[sandbox]");
        await frame.getByText(introText,{exact:true}).waitFor();
        const settleDialog = async () => {
            const dialog = page.getByRole("dialog",{name:"预览首页"});
            await dialog.waitFor();
            await dialog.evaluate(async el=>{
                await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));
                const root = el.closest(".ant-modal-root") || el;
                const finite = root.getAnimations({subtree:true}).filter(a=>a.effect.getTiming().iterations!==Infinity);
                await Promise.allSettled(finite.map(a=>a.finished));
            });
        };
        await settleDialog();
        assert.equal(await frame.locator("html").evaluate(el=>el.clientWidth),390);
        await page.screenshot({path:join(output,"config-390.png")});
        await page.getByText("桌面",{exact:true}).last().click();
        await page.setViewportSize({width:1440,height:980});
        await settleDialog();
        assert.equal(await frame.locator("html").evaluate(el=>el.clientWidth),1280);
        await page.screenshot({path:join(output,"config-1280.png")});
        await page.keyboard.press("Escape");
        await page.locator("iframe[sandbox]").waitFor({state:"detached"});
        assert.equal(await page.locator("textarea:visible").first().inputValue(),introText);
        await page.reload();
        assert.notEqual(await page.locator("textarea:visible").first().inputValue(),introText);
        await post("config",{template:"/include/templates/"+name,introText});
        const checkIntro = async ctx => assert.ok((await (await ctx.request.get(base)).text()).includes(introText));
        await checkIntro(admin);
        assert.equal(await liveTheme(visitor), active);
        await post("apply");
        assert.equal(await liveTheme(visitor),name);
        await checkIntro(visitor);
        assert.equal((await upload(buffer,true)).data.overwritten,true);
        await checkIntro(visitor);
        const upgrade = await upload(upgradeFixture(buffer),true);
        assert.equal(upgrade.data.version,"0.2.0-test");
        await page.goto(configUrl);
        assert.equal(await page.locator("textarea:visible").first().inputValue(),introText);
        assert.ok(await page.locator("input").evaluateAll(fields => fields.some(f=>f.value==="New default")));
        const checkUpgrade = async () => {
            const html = await (await visitor.request.get(base)).text();
            return html.includes("New default") && html.includes(introText) && !html.includes("Replaced default");
        };
        // Allow the engine to recheck its file cache after an active theme replacement.
        for (let i = 0; i < 32 && !await checkUpgrade(); i++) await page.waitForTimeout(250);
        assert.ok(await checkUpgrade(),"New defaults and existing settings must be rendered together");
        assert.notEqual((await upload(Buffer.from("invalid"),true)).error,0);
        assert.ok(await checkUpgrade());
        assert.equal((await upload(buffer,true)).data.overwritten,true);
        await checkIntro(visitor);
        assert.equal(await liveTheme(visitor),name);
        console.log("Public configuration preserved on replacement and invalid ZIP");
    }
}
(async () => {
    const browser = await chromium.launch({channel:process.env.CHROME_CHANNEL||"chrome"});
    try { await check(browser); } finally { await browser.close(); }
})().catch(error=>{ console.error(error); process.exitCode=1; });
