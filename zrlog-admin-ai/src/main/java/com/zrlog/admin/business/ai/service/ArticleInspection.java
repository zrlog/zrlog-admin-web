package com.zrlog.admin.business.ai.service;

import com.zrlog.data.dto.ArticleBasicDTO;
import java.net.URI;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Objects;
import org.jsoup.Jsoup;
import org.jsoup.nodes.Element;
import org.jsoup.parser.Parser;
import org.jsoup.parser.StreamParser;

/** Local checks on published markup. Evidence consists only of rule and element positions. */
final class ArticleInspection {
    private ArticleInspection() {}

    // Only check site attachments. Do not contact an external host or follow a symlink.
    static boolean missing(String source, URI site, Path attachments) {
        if (source == null || source.isBlank()) return false;
        try {
            URI uri = URI.create(source.trim());
            if (uri.getRawAuthority() != null || uri.isAbsolute()) {
                if (uri.getHost() == null
                        || uri.getUserInfo() != null
                        || !uri.getHost().equalsIgnoreCase(site.getHost())
                        || (uri.isAbsolute() && !uri.getScheme().equalsIgnoreCase(site.getScheme()))
                        || uri.getPort() != site.getPort()) return false;
            }
            String path = uri.getPath();
            String context = site.getPath().replaceFirst("/+$", "");
            if (path == null || path.contains("\\") || path.contains("//")) return false;
            if (!context.isEmpty() && path.startsWith(context + "/"))
                path = path.substring(context.length());
            if (!path.startsWith("/attached/") || path.endsWith("/")) return false;
            String[] parts = path.substring("/attached/".length()).split("/");
            if (parts.length > 32) return false;
            for (String part : parts) {
                if (part.isBlank() || part.startsWith(".") || part.contains(":")) return false;
            }
            Path file = attachments;
            if (Files.isSymbolicLink(file)) return false;
            for (String part : parts) {
                file = file.resolve(part);
                if (Files.isSymbolicLink(file)) return false;
            }
            return Files.notExists(file, LinkOption.NOFOLLOW_LINKS)
                    || Files.isDirectory(file, LinkOption.NOFOLLOW_LINKS);
        } catch (IllegalArgumentException | SecurityException ignored) {
            return false;
        }
    }

    static Map<String, Integer> inspect(ArticleBasicDTO article, URI site, Path attachments) {
        var issues = new LinkedHashMap<String, Integer>();
        String title = Objects.toString(article.getTitle(), "").trim();
        if (title.isEmpty() || title.codePointCount(0, title.length()) > 60) issues.put("title", 0);
        if (Jsoup.parseBodyFragment(Objects.toString(article.getDigest(), "")).text().isBlank())
            issues.put("digest", 0);
        String html = Objects.toString(article.getContent(), "");
        boolean partial = html.codePointCount(0, html.length()) > 256000;
        if (partial) {
            issues.put("partial", 0);
            html = html.substring(0, html.offsetByCodePoints(0, 256000));
        }
        if (missing(article.getThumbnail(), site, attachments)) issues.put("coverFile", 0);
        // Keep one parser across input buffers so a tag, entity or script can span a boundary.
        // Release completed elements and defer forward references until all targets are known.
        var targets = new HashSet<String>();
        var anchors = new LinkedHashMap<String, Integer>();
        int images = 0;
        int links = 0;
        int headings = 0;
        int previous = 1;
        try (var parser = new StreamParser(Parser.htmlParser())) {
            var elements = parser.parseFragment(html, new Element("body"), "").iterator();
            while (elements.hasNext()) {
                var element = elements.next();
                if (!partial) {
                    if (element.hasAttr("id")) targets.add(element.id());
                    if (element.hasAttr("name")) targets.add(element.attr("name"));
                }
                String tag = element.normalName();
                switch (tag) {
                    case "img":
                        {
                            images++;
                            String source = element.attr("data-src");
                            if (source.isBlank()) source = element.attr("src");
                            if (source.isBlank() && element.attr("srcset").isBlank())
                                issues.putIfAbsent("image", images);
                            if (!element.hasAttr("alt")
                                    && !"presentation".equals(element.attr("role")))
                                issues.putIfAbsent("alt", images);
                            if (!issues.containsKey("imageFile")
                                    && missing(source, site, attachments))
                                issues.put("imageFile", images);
                            break;
                        }
                    case "a":
                        {
                            if (element.hasAttr("href")) {
                                links++;
                                String target = element.attr("href").trim();
                                if (target.isEmpty()) issues.putIfAbsent("link", links);
                                if (!partial
                                        && target.startsWith("#")
                                        && target.length() > 1
                                        && !target.contains("%"))
                                    anchors.putIfAbsent(target.substring(1), links);
                            }
                            break;
                        }
                    case "h1":
                    case "h2":
                    case "h3":
                    case "h4":
                    case "h5":
                    case "h6":
                        {
                            headings++;
                            int level = tag.charAt(1) - '0';
                            if (level > previous + 1) issues.putIfAbsent("heading", headings);
                            previous = level;
                            break;
                        }
                }
                if (element.hasParent()) element.remove();
            }
        }
        for (var anchor : anchors.entrySet()) {
            if (!targets.contains(anchor.getKey())) {
                issues.put("anchor", anchor.getValue());
                break;
            }
        }
        return issues;
    }
}
