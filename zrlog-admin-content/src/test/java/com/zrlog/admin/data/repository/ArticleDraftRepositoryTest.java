package com.zrlog.admin.data.repository;

import static org.junit.Assert.*;

import com.zrlog.admin.support.InMemoryZrLogDatabase;
import java.util.List;
import org.junit.Test;

public class ArticleDraftRepositoryTest {
    @Test
    public void h2() throws Exception {
        try (var db = InMemoryZrLogDatabase.open()) {
            verifyEdits(db);
        }
    }

    @Test
    public void sqlite() throws Exception {
        try (var db = InMemoryZrLogDatabase.openSqlite()) {
            verifyEdits(db);
        }
    }

    @Test
    public void localWebApi() throws Exception {
        try (var db = InMemoryZrLogDatabase.openWebApi()) {
            verifyEdits(db);
        }
    }

    private static void verifyEdits(InMemoryZrLogDatabase db) throws Exception {
        db.execute(
                "insert into log(logId,title,version,rubbish,privacy) values(42,'Public',7,false,false)");
        var drafts = new ArticleDraftRepository(db.dataSource());
        assertTrue(drafts.create(42, 1, 6, "{}").isEmpty());
        assertTrue(drafts.create(43, 1, 7, "{}").isEmpty());
        var first = drafts.create(42, 1, 7, "{}").orElseThrow();
        long id = first.getId();
        assertEquals(Long.valueOf(0), first.getVersion());
        assertTrue(drafts.find(42, 2).isEmpty());
        drafts.create(42, 2, 7, "{}").orElseThrow();
        String snapshot = "{\"title\":\"Revised\"}";
        assertFalse(drafts.replace(42, 2, id, 0, 7, snapshot));
        assertFalse(drafts.discard(42, 2, id, 0));
        assertTrue(drafts.replace(42, 1, id, 0, 7, snapshot));
        assertFalse(drafts.replace(42, 1, id, 0, 7, "{}"));
        assertFalse(drafts.discard(42, 1, id, 0));
        var saved = drafts.find(42, 1).orElseThrow();
        assertEquals(snapshot, saved.getDraftJson());
        assertEquals(7, saved.getBaseVersion());
        assertEquals(Long.valueOf(1), saved.getVersion());
        assertEquals(
                "Public",
                db.scalar("select title from log where logId=42 and version=7 and rubbish=false"));
        db.execute("update log set version=8 where logId=42");
        assertFalse(drafts.replace(42, 1, id, 1, 7, "{}"));
        assertEquals(snapshot, drafts.find(42, 1).orElseThrow().getDraftJson());
        assertTrue(drafts.discard(42, 1, id, 1));
        assertTrue(drafts.find(42, 1).isEmpty());
        var replacement = drafts.create(42, 1, 8, "{}").orElseThrow();
        assertNotEquals(first.getId(), replacement.getId());
        assertFalse(drafts.discard(42, 1, id, 0));
        for (int userId : List.of(1, 2)) {
            assertEquals("{}", drafts.find(42, userId).orElseThrow().getDraftJson());
        }
    }
}
