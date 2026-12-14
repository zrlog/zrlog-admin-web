# 文章发布 SSE

`POST /api/admin/article/create` 与 `POST /api/admin/article/update` 支持流式公开发布。请求体仍是原有 JSON，在
`rubbish=false`、`privacy=false` 时设置 `transparentPublish=true`，并发送 `Accept: text/event-stream, application/json`
。权限、文章归属与版本校验沿用普通保存接口，OAuth/PAT 仍通过 `Authorization: Bearer` 传入。

服务端通过请求体决定是否使用 SSE；草稿、私密文章和 `transparentPublish=false` 返回普通 JSON。调用方按实际响应
`Content-Type` 解析，鉴权或请求校验失败也可能返回 JSON 错误。JSON
成功响应只确认保存结果：涉及公开内容时先刷新博客数据缓存，插件与静态页面在后台同步，不阻塞编辑器继续保存。不能据此确认静态同步完成；需要确认公开发布完成时使用
SSE。

4.1 公开文章的 `data.article.canonicalUrl` 为分享地址，使用站点主机、文章别名或 ID 和当前静态页后缀。原字段
`previewUrl` 在此地址上附加 `?v=<版本>`，用于发布后立即访问。旧版客户端仍可使用该字段。草稿、私密文章没有
`canonicalUrl`，其 `previewUrl` 保留后台禁止访问提示。

发布请求可额外提供 `publishAt`（Unix 毫秒）。晚于当前时间时，文章先保存为草稿，随后创建或更新同账号、同文章的助手发布计划；请求仍使用 `rubbish=false`、`privacy=false` 表达发布意图。
该分支始终返回 JSON，`data.publicationSchedule.state=scheduled` 表示排期成功，并返回计划 ID、revision、时间和本次确认的文章版本。
`state=failed` 表示草稿已保存但排期失败，必须使用 `data.article` 返回的 ID/version 继续处理，不能重新创建文章或报告发布成功。
文章修改后原计划不会发布新内容，需重新提交未来时间来更新计划；未填写时间或时间已到时沿用即时发布，并暂停同账号之前的待执行计划。
只能为草稿或新文章排期，未来时间不能隐式撤下已公开的文章。排期与执行均检查现有账号权限，不另设授权表单。

SSE 响应为 `text/event-stream;charset=UTF-8`，每个事件由 `event:` 和 JSON `data:` 行组成，以空行结束。客户端应支持分块
UTF-8、LF/CRLF、多行 data 和注释心跳，并忽略未来新增的未知事件。

| 事件                                                           | 数据与含义                                                                          |
|--------------------------------------------------------------|--------------------------------------------------------------------------------|
| `publish-start`                                              | `{ "message": "..." }`，保存已完成，开始后续发布流程                                          |
| `article`                                                    | `ArticleSaveResponse`，完整保存响应，文章位于 `data.article`；仍需检查 `error`                  |
| `static-sync-start`、`static-progress`、`static-sync-complete` | 同步快照：`total`、`handled`、`handing`、`pending`、`retrying`、`siteTypes`              |
| `static-sync-skipped`                                        | 同步快照，静态站插件未启用                                                                  |
| `publish-check-start`、`publish-check-complete`               | 可选的发布检查进度，完成数据可包含检查结果及 AI 消息                                                   |
| `publish-check-error`                                        | `{ "message": "..." }`，发布检查失败提示，允许继续到发布完成                                      |
| `publish-complete`                                           | `{ "message": "..." }`，发布流程的成功终止事件                                             |
| `publish-error`、`static-error`、`sse-error`                   | `{ "message": "...", "error"?: number }`，发布流程失败；业务错误保留与 JSON 相同的数字错误码，不得继续报告成功 |

4.1 发布检查从任务启动时计算 60 秒等待时间，与静态同步并行。超时后不再开始写入检查消息，已提交的结果仍保留。
超时或取消会发出 `publish-check-error` 并继续普通发布。此时限不约束静态同步、已开始的数据库提交和网络传输。

`article` 之前收到 `publish-error` 且 `error=9094` 表示版本校验拒绝了写入。客户端应保留本地修改，读取最新文章，与编辑基线作三方比较；不冲突的改动可以合并后按最新
version 提交，重叠改动须由用户解决。不能只替换 version 后重发旧正文。旧服务端若未返回 error 字段，应按普通发布失败处理，不通过本地化
message 猜测错误码。

成功路径先收到 `article`，再收到 `publish-complete`。`article`、`static-sync-complete` 和流关闭都不能单独作为发布完成依据。客户端收到完整的
`publish-complete` 事件后可以关闭连接，无需等待服务器关闭 HTTP 响应；需要内容校验时再回读文章。

文章写入与静态同步不是一个事务。收到 `article` 后再发生同步错误或断流，文章已保存；在 `article`
之前断流也不能断定没有写入。客户端必须设置包含整个流读取过程的超时，出现超时、断流或错误时先检查远端文章状态，不能自动重连并重放创建/更新请求。SSE
的 `retry` 或 `id` 字段不构成写入请求的重试或续传契约。

## 4.1 断线回查

即时公开发布可在请求体中提供新的小写 UUID `publishId`。每次发布使用不同的标识。服务端按账号隔离，
将回执写入 SQL 35 的 `log_publication` 表。重启后及连接同一数据库的其他实例均可查询。
同一账号下已登记的标识不能再次提交。账号下次带标识发布时，清理最近一次尝试开始时间超过 7 天的回执。
文章删除后回执不可查询，标识在清理前仍不可复用。旧客户端不传标识时保留原有行为。

JSON 保存响应及 SSE 的 `article` 事件均在 `data.publication` 返回本次保存信息。断线时可调用
`GET /api/admin/article/publication?publishId=<UUID>` 读取同一结构，响应在 `data` 中。仅当 `current=true`
时才可按 `articleId` 重新读取文章，并核对 `version`。版本已变、无权读取或标识失效时保留本地修改，避免自动重发。

| staticStatus | 含义 |
| --- | --- |
| saving | 还未确认保存结果。进程中断或远程数据库回执写入异常也可能留下此状态 |
| rejected | 发布已被拒绝，可能是保存异常或管理员确认原写入停止后解除了写锁。重试前核对文章记录 |
| running | 文章已保存，正在同步 |
| success | 静态页面已生成并同步 |
| not-required | 未启用静态站或没有相应站点 |
| failed | 已保存，后续刷新失败 |

当前公开版本同步失败或 `running` 已超过 2 小时时，可调用 `POST /api/admin/article/retryPublication?publishId=<UUID>` 重新刷新。
可选字段 `retryable` 由服务端按当前公开版本、同步结果和运行时间计算。重试仍要求文章读取、更新及发布权限，
仅刷新缓存与静态页面。同一轮重试由一个请求认领。
超时不保证原插件已停止。即使原任务稍后返回，其结果也不能覆盖新一轮回执。
JDBC 在同一事务中写入正文、历史、修改稿消费结果和文章版本回执。WebAPI 分步写入，
写入正文后若绑定回执失败，刷新结束时再尝试补写一次。持续故障时应人工核对正文和历史。
后台编辑器对带发布标识的首次保存确认最多等待 30 秒，断流后的只读回查共用这段时间。
到期后浏览器停止等待并保留发布标识，结果显示为待确认。服务端可能仍在处理请求。
请先核对回执和文章版本，避免重复发布。收到文章保存确认后，静态生成和发布检查继续使用各自的等待规则。

已发布文章的 JDBC 修订在持锁期间记录对应的发布回执标识。管理员核实原写入已经停止后，
可在开发设置按单篇文章解除原持有者的锁。解除和回执更新在同一个事务内执行，更新失败时保留锁。
只有该次尚未绑定文章的 `saving` 回执会转为 `rejected`，已经提交的回执保持原状态。
旧版无关联标识的锁、WebAPI、整批清锁和新文章创建不执行这项回执处理。

后台编辑器在发送请求前按站点和账号将发布标识、文章编号和开始时间保存在此浏览器中。
重新打开文章列表可核对未确认的请求。关闭提醒只清除本机对应的标识，不删除文章或服务端回执。
浏览器会清理超过 7 天的记录。存储空间不足或禁用本地存储时，关闭页面后需在列表中人工核对。

`zrlogctl` 对公开发布和已发布文章的修订使用此协议，收到完成事件后继续校验内容与版本。进度写入 stderr，最终结果写入
stdout；JSON 输出模式将进度编码为每行一个 `{ "event": "...", "data": ... }` 对象。
