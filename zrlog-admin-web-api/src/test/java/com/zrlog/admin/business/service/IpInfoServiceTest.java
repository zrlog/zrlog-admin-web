package com.zrlog.admin.business.service;

import static org.junit.Assert.*;

import com.zrlog.common.exception.ArgsException;
import java.io.IOException;
import java.util.Map;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.Test;

public class IpInfoServiceTest {
    @Test
    public void localAndInvalidNeverLeaveServer() {
        var service =
                new IpInfoService(
                        ip -> {
                            throw new AssertionError(ip);
                        });
        for (String s :
                new String[] {
                    "",
                    "127.0.0.1",
                    "::1",
                    "::ffff:127.0.0.1",
                    "fc00::1",
                    "fe80::1",
                    "10.0.0.2",
                    "192.168.0.1",
                    "100.64.0.1",
                    "169.254.169.254",
                    "2001:db8::1",
                    "192.0.2.1",
                    "8.8.8.8&x=1",
                    "localhost",
                    "1.2.3.999",
                    "8.8.8.8:80"
                }) {
            assertThrows(ArgsException.class, () -> service.lookup(s));
        }
    }

    @Test
    public void cachesOnlySuccessAndNormalizes() {
        var count = new AtomicInteger();
        var service =
                new IpInfoService(
                        ip ->
                                count.incrementAndGet() == 1
                                        ? Map.of("error", "quota")
                                        : Map.of("ip", ip));
        assertEquals("quota", service.lookup("2606:4700:4700::1111").get("error"));
        assertEquals(
                service.lookup("2606:4700:4700::1111"), service.lookup("2606:4700:4700:0::1111"));
        assertEquals(2, count.get());
    }

    @Test
    public void filtersResponse() throws Exception {
        assertEquals(
                Map.of("ip", "8.8.8.8", "city", "Example"),
                IpInfoService.parseResponse(
                        "8.8.8.8", "{\"ip\":\"8.8.8.8\",\"city\":\"Example\",\"lat\":12}"));
        assertThrows(
                IOException.class,
                () ->
                        IpInfoService.parseResponse(
                                "8.8.8.8", "{\"ip\":\"1.1.1.1\",\"city\":\"Example\"}"));
    }
}
