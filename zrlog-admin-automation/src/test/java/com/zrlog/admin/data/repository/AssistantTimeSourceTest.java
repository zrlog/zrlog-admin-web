package com.zrlog.admin.data.repository;

import static org.junit.Assert.*;

import com.hibegin.common.dao.DataSourceWrapperImpl;
import java.lang.reflect.Proxy;
import java.sql.ResultSet;
import java.sql.ResultSetMetaData;
import java.sql.Timestamp;
import java.time.LocalDateTime;
import java.util.Properties;
import java.util.concurrent.atomic.AtomicBoolean;
import org.apache.commons.dbutils.handlers.MapHandler;
import org.apache.commons.dbutils.handlers.MapListHandler;
import org.apache.commons.dbutils.handlers.ScalarHandler;
import org.junit.Test;

public class AssistantTimeSourceTest {
    private static final long INSTANT = 1797241413401L;

    // Connector/J can expose DATETIME as local fields while getTimestamp uses the JDBC zone.
    private ResultSet row() {
        var seen = new AtomicBoolean();
        var loader = getClass().getClassLoader();
        var fields = new String[] {"id", "leaseUntil", "lastRunAt", "updatedAt"};
        var values =
                new Object[] {
                    "task",
                    LocalDateTime.parse("2026-12-14T09:43:33.401"),
                    null,
                    new Timestamp(INSTANT + 1)
                };
        var metadata =
                Proxy.newProxyInstance(
                        loader,
                        new Class<?>[] {ResultSetMetaData.class},
                        (proxy, method, args) -> {
                            switch (method.getName()) {
                                case "getColumnCount":
                                    return fields.length;
                                case "getColumnLabel":
                                case "getColumnName":
                                    return fields[(int) args[0] - 1];
                                default:
                                    throw new AssertionError(method);
                            }
                        });
        return (ResultSet)
                Proxy.newProxyInstance(
                        loader,
                        new Class<?>[] {ResultSet.class},
                        (proxy, method, args) -> {
                            switch (method.getName()) {
                                case "next":
                                    return !seen.getAndSet(true);
                                case "getMetaData":
                                    return metadata;
                                case "getObject":
                                    return values[(int) args[0] - 1];
                                case "getTimestamp":
                                    assertEquals("leaseUntil", args[0]);
                                    return new Timestamp(INSTANT);
                                default:
                                    throw new AssertionError(method);
                            }
                        });
    }

    @Test
    public void readsLeaseAndRunMapsWithDriverTimestampAndPreservesOtherFields()
            throws Exception {
        var single = AssistantTimeSource.timestampHandler(new MapHandler()).handle(row());
        var many = AssistantTimeSource.timestampHandler(new MapListHandler()).handle(row());
        assertEquals(1, many.size());
        assertEquals(single, many.get(0));
        assertEquals("task", single.get("id"));
        assertEquals(new Timestamp(INSTANT), single.get("leaseUntil"));
        assertEquals(new Timestamp(INSTANT + 1), single.get("updatedAt"));
        assertNull(single.get("lastRunAt"));
        var scalar = new ScalarHandler<>();
        assertSame(scalar, AssistantTimeSource.timestampHandler(scalar));
    }

    @Test
    public void onlyMysqlUsesTimestampCursorAndTaskSpecificReaders() {
        var properties = new Properties();
        properties.setProperty("jdbcUrl", "jdbc:mysql://localhost/site?serverTimezone=GMT");
        try (var mysql = new DataSourceWrapperImpl(properties, false)) {
            var tasks = AssistantTimeSource.forTasks(mysql);
            assertNotSame(mysql, tasks);
            assertNotSame(mysql.getQueryRunner(), tasks.getQueryRunner());
            assertEquals(
                    new Timestamp(INSTANT),
                    new AssistantTaskRunRepository(mysql).dateParameter(INSTANT));
        }
        properties.setProperty("jdbcUrl", "jdbc:sqlite::memory:");
        try (var sqlite = new DataSourceWrapperImpl(properties, false)) {
            assertSame(sqlite, AssistantTimeSource.forTasks(sqlite));
            var runs = new AssistantTaskRunRepository(sqlite);
            assertEquals(new Timestamp(INSTANT).toString(), runs.dateParameter(INSTANT));
            assertFalse(runs.dateParameter(0).toString().endsWith(".0"));
        }
    }
}
