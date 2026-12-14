package com.zrlog.model;

import static org.junit.Assert.*;

import com.hibegin.common.dao.ResultValueConvertUtils;
import com.zrlog.admin.data.repository.LogVersionRepository;
import com.zrlog.admin.support.InMemoryZrLogDatabase;
import com.zrlog.test.support.ZrLogTestDatabase;
import java.sql.DriverManager;
import java.sql.SQLException;
import java.util.Date;
import org.junit.Test;

public class LogVersionTest {
    @Test
    public void sqliteRevisionReservesWriterBeforeReadingTheArticle() throws Exception {
        try (var db = ZrLogTestDatabase.open(ZrLogTestDatabase.DatabaseType.SQLITE)) {
            db.update(
                    "insert into log(logId,userId,typeId,title,version,rubbish,privacy)"
                            + " values(7,9,1,'before',2,false,false)");
            String url;
            try (var connection = db.dataSource().getConnection()) {
                url = connection.getMetaData().getURL();
            }
            try (var other = DriverManager.getConnection(url);
                    var unrelated = other.createStatement()) {
                unrelated.execute("PRAGMA busy_timeout=0");
                try (var mode = unrelated.executeQuery("PRAGMA journal_mode=WAL")) {
                    assertTrue(mode.next());
                    assertEquals("wal", mode.getString(1));
                }
                String sql = "INSERT INTO website(name,value) VALUES('scheduler-test','1')";
                var versions = new LogVersionRepository(db.dataSource());
                versions.write(
                        write -> {
                            var article = write.articles().findById(7L).orElseThrow();
                            SQLException busy =
                                    assertThrows(
                                            SQLException.class, () -> unrelated.executeUpdate(sql));
                            assertEquals(5, busy.getErrorCode());
                            article.setTitle("after");
                            assertTrue(write.articles().update(article));
                            return null;
                        });
                assertEquals(1, unrelated.executeUpdate(sql));
                try (var row =
                        unrelated.executeQuery("SELECT title,version FROM log WHERE logId=7")) {
                    assertTrue(row.next());
                    assertEquals("after", row.getString(1));
                    assertEquals(3L, row.getLong(2));
                }
            }
        }
    }

    @Test
    public void storesHistoryTimeAndMetadataWithoutMixingArticleAndRowVersions() throws Exception {
        try (InMemoryZrLogDatabase db = InMemoryZrLogDatabase.open()) {
            LogVersionRepository repository = new LogVersionRepository(db.dataSource());
            Date time = new Date(1_000);
            db.execute(
                    "insert into log(logId,userId,typeId,title,version,rubbish,privacy) values(7,9,1,'title',2,false,false)");
            assertTrue(repository.savePatch(7, 3, "{\"diff\":true}", 9, "title", time, 2));
            assertTrue(repository.findVersionList(7).isEmpty());
            db.execute("update log set version=3 where logId=7 and version=2");
            var history = repository.findVersionList(7).get(0);
            assertEquals(3, ((Number) history.articleVersion).intValue());
            assertEquals(2, ((Number) history.fromVersion).intValue());
            assertEquals(1_000L, ResultValueConvertUtils.parseDate(history.createdAt).longValue());
            var row = repository.findById(1L).orElseThrow();
            assertEquals(Long.valueOf(0), row.getVersion());
            assertEquals(1_000L, row.getCreatedAt().getTime());
            assertEquals(1_000L, row.getUpdatedAt().getTime());
            assertThrows(
                    SQLException.class,
                    () -> repository.savePatch(7, 3, "{}", 9, "duplicate", time, 2));
            assertEquals(
                    "{\"diff\":true}",
                    repository.findReversePatchesGreaterThanVersion(7, 2).get(0).getPatchJson());
            assertTrue(repository.deleteByLogIdAndArticleVersion(7, 3));
            assertTrue(repository.findVersionList(7).isEmpty());
        }
    }
}
