package com.zrlog.admin.business.service;

import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import com.zrlog.common.exception.ArgsException;
import com.zrlog.util.NetworkProxy;
import jakarta.inject.Inject;
import jakarta.inject.Singleton;
import java.io.IOException;
import java.net.InetAddress;
import java.net.URI;
import java.net.UnknownHostException;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.regex.Pattern;

@Singleton
public final class IpInfoService {
    private static final Pattern V4 =
            Pattern.compile("(?:0|[1-9][0-9]{0,2})(?:[.](?:0|[1-9][0-9]{0,2})){3}");
    private static final Pattern V6 = Pattern.compile("[0-9A-Fa-f:]+");
    private static final Duration TTL = Duration.ofMinutes(10);
    private final Map<String, Entry> cache = new LinkedHashMap<>();
    private final Provider provider;

    private static final class Entry {
        final long created = System.nanoTime();
        final Map<String, String> details;

        Entry(Map<String, String> details) {
            this.details = details;
        }
    }

    interface Provider {
        Map<String, String> query(String ip) throws IOException, InterruptedException;
    }

    @Inject
    public IpInfoService() {
        this(IpInfoService::queryProvider);
    }

    IpInfoService(Provider provider) {
        this.provider = provider;
    }

    private static final class Client {
        static final HttpClient HTTP =
                HttpClient.newBuilder()
                        .proxy(NetworkProxy.initialize().proxySelector())
                        .connectTimeout(Duration.ofSeconds(3))
                        .followRedirects(HttpClient.Redirect.NEVER)
                        .build();
    }

    // Only numeric literals reach the parser. Never resolve a user-supplied hostname.
    static String publicAddress(String input) {
        if (input == null || input.length() > 45) return null;
        boolean ipv6 = input.contains(":");
        if (!(ipv6 ? V6 : V4).matcher(input).matches()) return null;
        try {
            InetAddress address = InetAddress.getByName(input);
            byte[] b = address.getAddress();
            int a = b[0] & 255, c = b[1] & 255, d = b[2] & 255;
            if (b.length == 4) {
                if (ipv6
                        || a == 0
                        || a >= 224
                        || a == 10
                        || a == 127
                        || (a == 100 && c >= 64 && c <= 127)
                        || (a == 169 && c == 254)
                        || (a == 172 && c >= 16 && c <= 31)
                        || (a == 192
                                && (c == 168
                                        || (c == 0 && (d == 0 || d == 2))
                                        || (c == 88 && d == 99)))
                        || (a == 198 && (c == 18 || c == 19 || (c == 51 && d == 100)))
                        || (a == 203 && c == 0 && d == 113)) return null;
            } else if ((a & 224) != 32
                    || (a == 32
                            && (c == 2 || (c == 1 && (d < 2 || (d == 13 && (b[3] & 255) == 184)))))
                    || (a == 63 && c == 255 && d < 16)) return null;
            return address.getHostAddress();
        } catch (UnknownHostException invalid) {
            return null;
        }
    }

    public Map<String, String> lookup(String input) {
        String ip = publicAddress(input);
        if (ip == null) throw new ArgsException("ip");
        synchronized (cache) {
            Entry hit = cache.get(ip);
            if (hit != null && System.nanoTime() - hit.created < TTL.toNanos()) return hit.details;
        }
        try {
            Map<String, String> result = provider.query(ip);
            if (result.containsKey("ip")) {
                synchronized (cache) {
                    if (cache.size() >= 64) cache.remove(cache.keySet().iterator().next());
                    cache.put(ip, new Entry(result));
                }
            }
            return result;
        } catch (InterruptedException error) {
            Thread.currentThread().interrupt();
        } catch (IOException | RuntimeException error) {
            // Keep provider errors and response bodies out of the admin response.
        }
        return Map.of("error", "unavailable");
    }

    private static Map<String, String> queryProvider(String ip)
            throws IOException, InterruptedException {
        HttpRequest request =
                HttpRequest.newBuilder(URI.create("https://api.ipapi.is/?q=" + ip))
                        .timeout(Duration.ofSeconds(5))
                        .GET()
                        .build();
        HttpResponse<String> response =
                Client.HTTP.send(request, HttpResponse.BodyHandlers.ofString());
        if (response.statusCode() == 429) return Map.of("error", "quota");
        if (response.statusCode() != 200) throw new IOException();
        return parseResponse(ip, response.body());
    }

    static Map<String, String> parseResponse(String ip, String body) throws IOException {
        JsonObject data = JsonParser.parseString(body).getAsJsonObject();
        if (!data.has("ip")
                || !ip.equals(publicAddress(data.get("ip").getAsString()))
                || data.has("error")
                || (data.has("is_bogon") && data.get("is_bogon").getAsBoolean()))
            throw new IOException();
        Map<String, String> result = new LinkedHashMap<>();
        for (String field :
                new String[] {
                    "country", "region", "city", "company", "asn", "timezone", "hostname"
                }) {
            var item = data.get(field);
            if (item != null && item.isJsonPrimitive() && item.getAsJsonPrimitive().isString()) {
                String value = item.getAsString().trim();
                if (!value.isEmpty() && value.length() <= 255) result.put(field, value);
            }
        }
        if (result.isEmpty()) throw new IOException();
        result.put("ip", ip);
        return Map.copyOf(result);
    }
}
