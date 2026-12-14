package com.zrlog.admin.business.ai.service;

import static org.junit.Assert.*;

import com.sun.net.httpserver.HttpServer;
import com.zrlog.admin.business.ai.model.AIProviderRequests;
import com.zrlog.admin.business.ai.model.AIProviderType;
import com.zrlog.admin.business.rest.base.AIWebSiteInfo;
import com.zrlog.common.exception.ArgsException;
import com.zrlog.data.repository.WebSiteRepository;
import com.zrlog.data.security.AccountAccess;
import com.zrlog.test.support.ZrLogTestDatabase;
import com.zrlog.util.ExecutionDeadline;
import java.net.InetSocketAddress;
import java.net.http.HttpTimeoutException;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.Test;

public class AIChatModelDeadlineTest {
    private final AccountAccess actor =
            AccountAccess.fromRow(
                    Map.of("userId", 1, "role", "owner", "enabled", true, "authVersion", 0));

    @Test(timeout = 10000)
    public void continuationSharesTheBudgetAndAnIncompleteBodyCannotKeepTheRequestAlive()
            throws Exception {
        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        CountDownLatch release = new CountDownLatch(1);
        AtomicInteger requests = new AtomicInteger();
        server.createContext(
                "/chat/completions",
                exchange -> {
                    exchange.getRequestBody().readAllBytes();
                    int count = requests.incrementAndGet();
                    exchange.getResponseHeaders().add("Content-Type", "application/json");
                    if (count == 1) {
                        byte[] body =
                                "{\"choices\":[{\"finish_reason\":\"length\",\"message\":{\"content\":\"Partial\"}}]}"
                                        .getBytes(StandardCharsets.UTF_8);
                        exchange.sendResponseHeaders(200, body.length);
                        try (var out = exchange.getResponseBody()) {
                            out.write(body);
                        }
                        return;
                    }
                    exchange.sendResponseHeaders(200, 0);
                    try (var out = exchange.getResponseBody()) {
                        out.write('{');
                        out.flush();
                        try {
                            release.await(5, TimeUnit.SECONDS);
                        } catch (InterruptedException error) {
                            Thread.currentThread().interrupt();
                        }
                    }
                });
        server.start();
        try {
            long start = System.nanoTime();
            assertThrows(
                    HttpTimeoutException.class,
                    () ->
                            new AIChatModelClient(new AIFileService())
                                    .completeTurn(
                                            actor,
                                            info(server, AIProviderType.DEEP_SEEK),
                                            List.of(
                                                    new AIProviderRequests.Message(
                                                            "user", "Prepare a report")),
                                            List.of(),
                                            (type, text) -> {},
                                            ExecutionDeadline.afterMillis(1000)));
            assertEquals(2, requests.get());
            assertTrue(TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - start) < 3000);
        } finally {
            release.countDown();
            server.stop(0);
        }
    }

    @Test(timeout = 10000)
    public void retryCannotStartWhenItsBackoffWouldExceedTheRemainingBudget() throws Exception {
        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        AtomicInteger requests = new AtomicInteger();
        server.createContext(
                "/chat/completions",
                exchange -> {
                    exchange.getRequestBody().readAllBytes();
                    requests.incrementAndGet();
                    exchange.sendResponseHeaders(503, -1);
                    exchange.close();
                });
        server.start();
        try {
            assertThrows(
                    HttpTimeoutException.class,
                    () ->
                            new AIChatModelClient(new AIFileService())
                                    .completeTurn(
                                            actor,
                                            info(server, AIProviderType.DEEP_SEEK),
                                            List.of(
                                                    new AIProviderRequests.Message(
                                                            "user", "Prepare a report")),
                                            List.of(),
                                            (type, text) -> {},
                                            ExecutionDeadline.afterMillis(1000)));
            assertEquals(1, requests.get());
        } finally {
            server.stop(0);
        }
    }

    @Test(timeout = 10000)
    public void boundedOpenAiResponsesUsesTheExistingProtocolAdapter() throws Exception {
        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext(
                "/responses",
                exchange -> {
                    exchange.getRequestBody().readAllBytes();
                    byte[] body =
                            ("{\"status\":\"completed\",\"output\":[{\"type\":\"message\",\"role\":\"assistant\","
                                            + "\"content\":[{\"type\":\"output_text\",\"text\":\"A useful weekly report\"}]}]}")
                                    .getBytes(StandardCharsets.UTF_8);
                    exchange.getResponseHeaders().add("Content-Type", "application/json");
                    exchange.sendResponseHeaders(200, body.length);
                    try (var out = exchange.getResponseBody()) {
                        out.write(body);
                    }
                });
        server.start();
        try {
            var choice =
                    new AIChatModelClient(new AIFileService())
                            .completeTurn(
                                    actor,
                                    info(server, AIProviderType.OPEN_AI),
                                    List.of(
                                            new AIProviderRequests.Message(
                                                    "user", "Prepare a report")),
                                    List.of(),
                                    (type, text) -> {},
                                    ExecutionDeadline.afterMillis(3000));
            assertEquals("A useful weekly report", choice.getMessage().getContent());
            assertEquals("stop", choice.getFinishReason());
        } finally {
            server.stop(0);
        }
    }

    @Test(timeout = 15000)
    public void disablingWhileQueuedBlocksTheFirstRequestUntilReenabled() throws Exception {
        verifyDispatch(0);
    }

    @Test(timeout = 15000)
    public void disablingAfterUnavailableResponseBlocksRetry() throws Exception {
        verifyDispatch(503);
    }

    @Test(timeout = 15000)
    public void disablingAfterPartialResponseBlocksBoundedContinuation() throws Exception {
        verifyDispatch(200);
    }

    private void verifyDispatch(int firstStatus) throws Exception {
        try (ZrLogTestDatabase db = ZrLogTestDatabase.open()) {
            HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
            AtomicInteger requests = new AtomicInteger();
            server.createContext(
                    "/chat/completions",
                    exchange -> {
                        try {
                            exchange.getRequestBody().readAllBytes();
                            boolean first = requests.incrementAndGet() == 1 && firstStatus != 0;
                            if (first) {
                                try {
                                    db.putWebsite("ai_enabled", "false");
                                } catch (java.sql.SQLException error) {
                                    throw new java.io.IOException(error);
                                }
                                if (firstStatus == 503) {
                                    exchange.sendResponseHeaders(503, -1);
                                    return;
                                }
                            }
                            String finish = first ? "length" : "stop";
                            byte[] body =
                                    ("{\"choices\":[{\"finish_reason\":\""
                                                    + finish
                                                    + "\",\"message\":{\"content\":\"OK\"}}]}")
                                            .getBytes(StandardCharsets.UTF_8);
                            exchange.getResponseHeaders().add("Content-Type", "application/json");
                            exchange.sendResponseHeaders(200, body.length);
                            exchange.getResponseBody().write(body);
                        } finally {
                            exchange.close();
                        }
                    });
            server.start();
            try {
                db.putWebsite("ai_provider", "DEEP_SEEK");
                db.putWebsite("ai_model", "test-model");
                db.putWebsite("ai_base_url", "http://127.0.0.1:" + server.getAddress().getPort());
                var config = new AIConfigService(() -> new WebSiteRepository(db.dataSource()));
                var client = new AIChatModelClient(new AIFileService(), config);
                var snapshot = config.ai();
                var messages = List.of(new AIProviderRequests.Message("user", "Prepare a report"));
                if (firstStatus == 0) db.putWebsite("ai_enabled", "false");
                var deadline = firstStatus == 200 ? ExecutionDeadline.afterMillis(5000) : null;
                int expected = firstStatus == 0 ? 0 : 1;
                try {
                    assertThrows(
                            ArgsException.class,
                            () ->
                                    client.completeTurn(
                                            actor,
                                            snapshot,
                                            messages,
                                            List.of(),
                                            (type, text) -> {},
                                            deadline));
                } finally {
                    assertEquals("model requests", expected, requests.get());
                }
                db.putWebsite("ai_enabled", "true");
                assertEquals(
                        "OK",
                        client.completeTurn(
                                        actor, config.ai(), messages, List.of(), (type, text) -> {})
                                .getMessage()
                                .getContent());
                assertEquals(expected + 1, requests.get());
            } finally {
                server.stop(0);
            }
        }
    }

    private AIWebSiteInfo info(HttpServer server, AIProviderType provider) {
        var info = new AIWebSiteInfo();
        info.setAi_provider(provider);
        info.setAi_model("test-model");
        info.setAi_base_url("http://127.0.0.1:" + server.getAddress().getPort());
        return info;
    }
}
