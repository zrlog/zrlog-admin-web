package com.zrlog.admin.data.repository;

import com.hibegin.common.dao.CustomQueryRunner;
import com.hibegin.common.dao.DataSourceWrapper;
import com.hibegin.common.dao.DatabaseConnectPoolInfo;
import java.io.PrintWriter;
import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.SQLFeatureNotSupportedException;
import java.time.LocalDateTime;
import java.util.Map;
import java.util.Properties;
import java.util.logging.Logger;
import org.apache.commons.dbutils.BasicRowProcessor;
import org.apache.commons.dbutils.QueryRunner;
import org.apache.commons.dbutils.ResultSetHandler;
import org.apache.commons.dbutils.handlers.MapHandler;
import org.apache.commons.dbutils.handlers.MapListHandler;

/**
 * MySQL task dates are instants written via setTimestamp. Read them through the same connection's
 * timestamp conversion, including for lease checks and summary projections. Changing the connection
 * option globally would reinterpret other tables' historical wall times.
 */
final class AssistantTimeSource implements DataSourceWrapper {
    private final DataSourceWrapper source;
    private final QueryRunner runner;

    static boolean isMySql(DataSourceWrapper source) {
        return source.getDataSourceProperties()
                .getProperty("jdbcUrl", "")
                .startsWith("jdbc:mysql:");
    }

    static DataSourceWrapper forTasks(DataSourceWrapper source) {
        return isMySql(source) ? new AssistantTimeSource(source) : source;
    }

    private AssistantTimeSource(DataSourceWrapper source) {
        this.source = source;
        runner =
                new CustomQueryRunner(source, true) {
                    @Override
                    public <T> T query(String sql, ResultSetHandler<T> handler, Object... params)
                            throws SQLException {
                        return source.getQueryRunner()
                                .query(sql, timestampHandler(handler), params);
                    }
                };
    }

    private static final BasicRowProcessor ROWS =
            new BasicRowProcessor() {
                @Override
                public Map<String, Object> toMap(ResultSet rs) throws SQLException {
                    Map<String, Object> values = super.toMap(rs);
                    for (var entry : values.entrySet()) {
                        if (entry.getValue() instanceof LocalDateTime) {
                            entry.setValue(rs.getTimestamp(entry.getKey()));
                        }
                    }
                    return values;
                }
            };

    // Only the two standard map handlers used by entity and projection reads need conversion.
    @SuppressWarnings("unchecked")
    static <T> ResultSetHandler<T> timestampHandler(ResultSetHandler<T> handler) {
        if (handler.getClass() == MapHandler.class) {
            return (ResultSetHandler<T>) new MapHandler(ROWS);
        }
        if (handler.getClass() == MapListHandler.class) {
            return (ResultSetHandler<T>) new MapListHandler(ROWS);
        }
        return handler;
    }

    @Override
    public QueryRunner getQueryRunner() {
        return runner;
    }

    @Override
    public void close() {
        // The application owns the shared connection pool.
    }

    @Override
    public Properties getDataSourceProperties() {
        return source.getDataSourceProperties();
    }

    @Override
    public boolean isWebApi() {
        return source.isWebApi();
    }

    @Override
    public boolean isDev() {
        return source.isDev();
    }

    @Override
    public String getDbInfo() {
        return source.getDbInfo();
    }

    @Override
    public DatabaseConnectPoolInfo getDatabaseConnectPoolInfo() {
        return source.getDatabaseConnectPoolInfo();
    }

    @Override
    public void testConnection() throws SQLException {
        source.testConnection();
    }

    @Override
    public Connection getConnection() throws SQLException {
        return source.getConnection();
    }

    @Override
    public Connection getConnection(String user, String password) throws SQLException {
        return source.getConnection(user, password);
    }

    @Override
    public PrintWriter getLogWriter() throws SQLException {
        return source.getLogWriter();
    }

    @Override
    public void setLogWriter(PrintWriter out) throws SQLException {
        source.setLogWriter(out);
    }

    @Override
    public void setLoginTimeout(int seconds) throws SQLException {
        source.setLoginTimeout(seconds);
    }

    @Override
    public int getLoginTimeout() throws SQLException {
        return source.getLoginTimeout();
    }

    @Override
    public Logger getParentLogger() throws SQLFeatureNotSupportedException {
        return source.getParentLogger();
    }

    @Override
    public <T> T unwrap(Class<T> type) throws SQLException {
        return source.unwrap(type);
    }

    @Override
    public boolean isWrapperFor(Class<?> type) throws SQLException {
        return source.isWrapperFor(type);
    }
}
