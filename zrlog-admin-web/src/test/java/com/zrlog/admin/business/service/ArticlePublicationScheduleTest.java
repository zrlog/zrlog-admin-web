package com.zrlog.admin.business.service;

import static org.junit.Assert.*;

import com.zrlog.admin.business.audit.AdminAuditContext;
import com.zrlog.admin.business.automation.AutomationEngine;
import com.zrlog.admin.business.automation.AutomationNotificationService;
import com.zrlog.admin.business.automation.TaskAuthority;
import com.zrlog.admin.business.content.ArticlePublicationScheduler;
import com.zrlog.admin.business.exception.PermissionErrorException;
import com.zrlog.admin.business.rest.request.CreateArticleRequest;
import com.zrlog.admin.business.rest.request.ScheduleArticleDraftRequest;
import com.zrlog.admin.business.rest.request.UpdateArticleRequest;
import com.zrlog.admin.support.ApplicationServicesFixture;
import com.zrlog.admin.support.InMemoryZrLogDatabase;
import com.zrlog.admin.web.di.automation.AutomationComponent;
import com.zrlog.admin.web.di.content.ContentComponent;
import com.zrlog.data.repository.LogRepository;
import com.zrlog.data.repository.UserRepository;
import com.zrlog.data.security.AccountAccess;
import java.util.*;
import org.junit.*;
import org.junit.runner.RunWith;
import org.junit.runners.Parameterized;

@RunWith(Parameterized.class)
public class ArticlePublicationScheduleTest {
    @Parameterized.Parameters(name = "{0}")
    public static Collection<Object[]> databases() {
        return Arrays.asList(
                new Object[] {"h2"}, new Object[] {"sqlite"}, new Object[] {"web-api"});
    }

    private final String backend;

    public ArticlePublicationScheduleTest(String backend) {
        this.backend = backend;
    }

    private InMemoryZrLogDatabase db;
    private ContentComponent content;
    private AutomationComponent automations;
    private AccountAccess actor;
    private AdminAuditContext audit;
    private long later;

    @Before
    public void open() throws Exception {
        db =
                backend.equals("sqlite")
                        ? InMemoryZrLogDatabase.openSqlite()
                        : backend.equals("web-api")
                                ? InMemoryZrLogDatabase.openWebApi()
                                : InMemoryZrLogDatabase.open();
        db.execute(
                "insert into type(typeId,typeName,alias) values(?,?,?)",
                301,
                "Writing",
                "writing-301");
        db.loadAdminWebModules();
        content = db.component(ContentComponent.class);
        automations = db.component(AutomationComponent.class);
        actor = AccountAccess.from(new UserRepository(db.dataSource()).loadById(1L));
        audit = new AdminAuditContext(1, "127.0.0.1", "/api/admin/article/create", "test");
        later = System.currentTimeMillis() + 3600000;
    }

    @After
    public void close() throws Exception {
        if (db != null) db.close();
    }

    private <T extends CreateArticleRequest> T body(T request) {
        request.setTitle("Scheduled through publication");
        request.setTypeId(301L);
        request.setContent("<p>Reviewed text</p>");
        request.setEditorType("html");
        return request;
    }

    private CreateArticleRequest scheduled() {
        var request = body(new CreateArticleRequest());
        request.setPublishAt(later);
        return request;
    }

    private UpdateArticleRequest update(long id, int version) {
        var request = body(new UpdateArticleRequest());
        request.setLogId((int) id);
        request.setVersion(version);
        return request;
    }

    private TaskAuthority authority() {
        return new TaskAuthority(
                new AccountIdentityService(
                        () ->
                                new com.zrlog.admin.data.repository.AccountIdentityRepository(
                                        db.dataSource())),
                () ->
                        new com.zrlog.admin.data.repository.AccountIdentityRepository(
                                db.dataSource()));
    }

    private AutomationEngine engine() {
        return new AutomationEngine(
                automations.store(), authority(), automations.registry(), () -> later + 1000);
    }

    @Test
    public void futurePublicationSavesADraftAndRunsTheSameVersionBoundAssistantPlan()
            throws Exception {
        var request = scheduled();
        request.setTransparentPublish(true);
        assertFalse(content.publishing().shouldUseTransparentPublishStream(request));
        var saved = content.publishing().create(actor, request, audit);
        assertTrue(saved.getRubbish());
        assertFalse(saved.isPublicCacheRefreshRequired());
        assertEquals("scheduled", saved.getPublicationSchedule().state);
        var task = automations.store().task(saved.getPublicationSchedule().taskId).value;
        assertEquals("article.publish", task.type);
        assertEquals(Long.valueOf(later), task.schedule.at);
        assertEquals(saved.getVersion(), task.parameters.get("version").getAsInt());
        assertEquals(saved.getLogId().longValue(), task.parameters.get("articleId").getAsLong());
        assertEquals(1, engine().tick("external", 60000).executed);
        assertFalse(
                AccountAccess.truth(
                        new LogRepository(db.dataSource())
                                .loadById((long) (saved.getLogId()))
                                .getRubbish()));
        assertEquals(0, engine().tick("external", 60000).executed);
    }

    @Test
    public void reschedulingUpdatesOnePlanAndImmediatePublicationPausesIt() throws Exception {
        var saved = content.publishing().create(actor, scheduled(), audit);
        var request = update(saved.getLogId(), saved.getVersion());
        request.setPublishAt(later + 60000);
        var changed = content.publishing().update(actor, request, audit);
        assertEquals(
                saved.getPublicationSchedule().taskId, changed.getPublicationSchedule().taskId);
        assertEquals(1, automations.store().taskCount(actor.getUserId()));
        var task = automations.store().task(changed.getPublicationSchedule().taskId).value;
        assertEquals(changed.getVersion(), task.parameters.get("version").getAsInt());
        assertEquals(Long.valueOf(later + 60000), task.schedule.at);
        var immediate = update(changed.getLogId(), changed.getVersion());
        immediate.setPublishAt(System.currentTimeMillis() - 1);
        var published = content.publishing().update(actor, immediate, audit);
        assertFalse(published.getRubbish());
        assertNull(published.getPublicationSchedule());
        assertFalse(automations.store().task(task.id).value.enabled);
    }

    @Test
    public void existingDraftCanBeScheduledAndPublishesTheSavedVersion() throws Exception {
        String title = "桂林3天2晚🛶照片像壁纸，鞋一直是湿的";
        var draft = body(new CreateArticleRequest());
        draft.setRubbish(true);
        draft.setTitle(title);
        var saved = content.publishing().create(actor, draft, audit);
        var request = update(saved.getLogId(), saved.getVersion());
        request.setPublishAt(later);
        request.setTitle(title);
        var scheduled = content.publishing().update(actor, request, audit);
        assertEquals(saved.getLogId(), scheduled.getLogId());
        assertTrue(scheduled.getRubbish());
        assertEquals("scheduled", scheduled.getPublicationSchedule().state);
        var task = automations.store().task(scheduled.getPublicationSchedule().taskId).value;
        assertEquals(title, task.name);
        assertEquals(title, task.parameters.get("title").getAsString());
        assertEquals(scheduled.getVersion(), task.parameters.get("version").getAsInt());
        assertEquals(1, engine().tick("external", 60000).executed);
        assertFalse(
                AccountAccess.truth(
                        new LogRepository(db.dataSource())
                                .loadById((long) (saved.getLogId()))
                                .getRubbish()));
        var run = automations.tasks().runs(actor, task.id, 10, 0).get(0);
        assertEquals("success", run.status);
        assertEquals(title, run.taskName);
        assertEquals(title, run.result.text);
    }

    @Test
    public void scheduledRevisionConsumesOnlyTheConfirmedDraft() throws Exception {
        var live = content.publishing().create(actor, body(new CreateArticleRequest()), audit);
        var edit = update(live.getLogId(), live.getVersion());
        edit.setTitle("Reviewed revision");
        edit.setContent("Revised body");
        var draft = content.drafts().save(actor, edit).article;
        var request = revisionRequest(draft);
        var scheduled = content.drafts().schedule(actor, request, audit);
        var plan = automations.store().task(scheduled.taskId).value;
        assertEquals(draft.getDraftId().longValue(), plan.parameters.get("draftId").getAsLong());
        assertEquals(
                draft.getDraftVersion().longValue(),
                plan.parameters.get("draftVersion").getAsLong());
        assertFalse(plan.parameters.has("content"));
        assertEquals(
                "<p>Reviewed text</p>",
                db.scalar(
                        "select content from log where logId=? and version=0 and rubbish=false",
                        live.getLogId()));
        assertEquals(1, engine().tick("external", 60000).executed);
        var run = automations.tasks().runs(actor, plan.id, 10, 0).get(0);
        assertEquals("success", run.status);
        assertEquals("Reviewed revision", run.result.text);
        assertEquals(
                "Revised body",
                db.scalar(
                        "select content from log where logId=? and version=1 and rubbish=false",
                        live.getLogId()));
        assertNull(content.drafts().load(actor, draft.getLogId()).article);
        assertEquals(0, engine().tick("external", 60000).executed);
    }

    private ScheduleArticleDraftRequest revisionRequest(UpdateArticleRequest draft) {
        var request = new ScheduleArticleDraftRequest();
        request.logId = draft.getLogId();
        request.version = draft.getVersion();
        request.draftId = draft.getDraftId();
        request.draftVersion = draft.getDraftVersion();
        request.publishAt = later;
        return request;
    }

    @Test
    public void staleRevisionSchedulesStopAndPreserveEdits() throws Exception {
        var notices =
                new AutomationNotificationService(
                        automations.store(), authority(), automations.tasks());
        for (boolean publicChanged : List.of(false, true)) {
            var live = content.publishing().create(actor, body(new CreateArticleRequest()), audit);
            var draft =
                    content.drafts()
                            .save(actor, update(live.getLogId(), live.getVersion()))
                            .article;
            var request = revisionRequest(draft);
            var plan = content.drafts().schedule(actor, request, audit);
            if (publicChanged) {
                db.execute(
                        "update log set version=version+1,title='Other author' where logId=?",
                        live.getLogId());
            } else {
                draft.setTitle("Later revision");
                content.drafts().save(actor, draft);
            }
            assertEquals(1, engine().tick("external", 60000).needsAttention);
            assertFalse(automations.store().task(plan.taskId).value.enabled);
            var run = automations.tasks().runs(actor, plan.taskId, 10, 0).get(0);
            assertEquals("admin.assistant.error.articleChanged", run.result.messageKey);
            assertEquals(0, engine().tick("external", 60000).executed);
            var unread = notices.list(actor);
            assertEquals(1, unread.size());
            var notice = unread.get(0);
            assertEquals("warning", notice.getStatus());
            assertEquals(run.id, notice.getReferenceId());
            assertEquals(AutomationNotificationService.PREFIX + run.id, notice.getTaskKey());
            assertTrue(notices.markRead(actor, notice.getTaskKey(), run.id));
            assertTrue(notices.list(actor).isEmpty());
            assertEquals(
                    publicChanged ? "Other author" : "Scheduled through publication",
                    db.scalar(
                            "select title from log where logId=? and rubbish=false",
                            live.getLogId()));
            assertEquals(
                    draft.getTitle(),
                    content.drafts().load(actor, request.logId).article.getTitle());
        }
    }

    @Test
    public void replacingADiscardedRevisionCannotReviveItsAppointment() throws Exception {
        var live = content.publishing().create(actor, body(new CreateArticleRequest()), audit);
        var draft =
                content.drafts().save(actor, update(live.getLogId(), live.getVersion())).article;
        var request = revisionRequest(draft);
        var appointment = content.drafts().schedule(actor, request, audit);
        var discard = new com.zrlog.admin.business.rest.request.DiscardArticleDraftRequest();
        discard.logId = request.logId;
        discard.draftId = request.draftId;
        discard.draftVersion = request.draftVersion;
        content.drafts().discard(actor, discard);
        var replacement = update(live.getLogId(), live.getVersion());
        replacement.setTitle("Never approved");
        var created = content.drafts().save(actor, replacement).article;
        assertNotEquals(request.draftId, created.getDraftId());
        assertEquals(request.draftVersion, created.getDraftVersion());
        assertEquals(1, engine().tick("external", 60000).needsAttention);
        var run = automations.tasks().runs(actor, appointment.taskId, 10, 0).get(0);
        assertEquals("needs_attention", run.status);
        assertEquals("admin.assistant.error.articleChanged", run.result.messageKey);
        assertEquals(
                "Never approved", content.drafts().load(actor, request.logId).article.getTitle());
        assertEquals(
                0,
                ((Number) db.scalar("select version from log where logId=?", request.logId))
                        .intValue());
    }

    @Test
    public void revisionPublicationRechecksAccountAtExecution() throws Exception {
        var live = content.publishing().create(actor, body(new CreateArticleRequest()), audit);
        var draft =
                content.drafts().save(actor, update(live.getLogId(), live.getVersion())).article;
        var request = revisionRequest(draft);
        assertThrows(
                PermissionErrorException.class,
                () ->
                        content.drafts()
                                .schedule(
                                        actor.restrictActions(
                                                List.of("article.read", "article.update")),
                                        request,
                                        audit));
        content.drafts().schedule(actor, request, audit);
        db.execute("update user set enabled=false where userId=1");
        engine().tick("external", 60000);
        assertEquals(
                0,
                ((Number) db.scalar("select version from log where logId=?", live.getLogId()))
                        .intValue());
        assertEquals(
                1,
                ((Number) db.scalar("select count(*) from log_draft where id=?", request.draftId))
                        .intValue());
    }

    @Test
    public void laterDraftEditsInvalidateTheReviewedVersion() throws Exception {
        var saved = content.publishing().create(actor, scheduled(), audit);
        var edit = update(saved.getLogId(), saved.getVersion());
        edit.setRubbish(true);
        edit.setContent("Changed after scheduling");
        content.publishing().update(actor, edit, audit);
        assertEquals(1, engine().tick("external", 60000).needsAttention);
        assertTrue(
                AccountAccess.truth(
                        new LogRepository(db.dataSource())
                                .loadById((long) (saved.getLogId()))
                                .getRubbish()));
        assertFalse(automations.store().task(saved.getPublicationSchedule().taskId).value.enabled);
    }

    @Test
    public void articlePermissionsSufficeWithoutAnAdditionalAssistantGrant() throws Exception {
        var credential =
                actor.restrictActions(
                        List.of(
                                "article.create",
                                "article.read",
                                "article.update",
                                "article.publish"));
        var saved = content.publishing().create(credential, scheduled(), audit);
        assertEquals("scheduled", saved.getPublicationSchedule().state);
        assertTrue(saved.getRubbish());
    }

    @Test
    public void insufficientPermissionCannotCreateADraftOrPlanThroughTheFutureTimeField()
            throws Exception {
        long before = ((Number) db.scalar("select count(*) from log")).longValue();
        var restricted =
                actor.restrictActions(List.of("article.create", "article.read", "article.update"));
        assertThrows(
                PermissionErrorException.class,
                () -> content.publishing().create(restricted, scheduled(), audit));
        assertEquals(before, ((Number) db.scalar("select count(*) from log")).longValue());
        assertEquals(0, automations.store().taskCount(actor.getUserId()));
    }

    @Test
    public void schedulingFailureReturnsTheSavedDraftIdentityInsteadOfClaimingPublication()
            throws Exception {
        ArticlePublicationScheduler failing =
                new ArticlePublicationScheduler() {
                    public Schedule schedule(
                            AccountAccess actor,
                            long id,
                            int version,
                            String title,
                            long time,
                            AdminAuditContext audit) {
                        throw new IllegalStateException("controlled scheduling failure");
                    }

                    public void cancel(AccountAccess actor, long id, AdminAuditContext audit) {}
                };
        var publishing =
                new ArticlePublishingService(
                        content.articles(),
                        content.queries(),
                        null,
                        text -> text,
                        new AdminAuditService(
                                ApplicationServicesFixture.websiteKv(db.dataSource())),
                        null,
                        () -> failing,
                        new AccountPermissionService(() -> new LogRepository(db.dataSource())));
        var saved = publishing.create(actor, scheduled(), audit);
        assertTrue(saved.getRubbish());
        assertNotNull(saved.getLogId());
        assertEquals(0, saved.getVersion());
        assertEquals("failed", saved.getPublicationSchedule().state);
        assertNull(saved.getPublicationSchedule().taskId);
        assertTrue(
                AccountAccess.truth(
                        new LogRepository(db.dataSource())
                                .loadById((long) (saved.getLogId()))
                                .getRubbish()));
        assertEquals(0, automations.store().taskCount(actor.getUserId()));
    }

    @Test
    public void immediatePublicationStillWorksAndFutureSchedulingCannotUnpublishALiveArticle()
            throws Exception {
        var live = content.publishing().create(actor, body(new CreateArticleRequest()), audit);
        assertFalse(live.getRubbish());
        assertNull(live.getPublicationSchedule());
        var request = update(live.getLogId(), live.getVersion());
        request.setPublishAt(later);
        assertThrows(
                com.zrlog.common.exception.ArgsException.class,
                () -> content.publishing().update(actor, request, audit));
        assertFalse(
                AccountAccess.truth(
                        new LogRepository(db.dataSource())
                                .loadById((long) (live.getLogId()))
                                .getRubbish()));
        assertEquals(0, automations.store().taskCount(actor.getUserId()));
    }
}
