package com.zrlog.admin.util;

import org.jsoup.Jsoup;

/** Prepare HTML only for the sandboxed admin preview, never for the parent DOM. */
public final class PreviewHtml {
    private PreviewHtml() {}

    public static String sanitize(String html) {
        return prepare(html, false);
    }

    public static String themeHomepage(String html) {
        return prepare(html, true);
    }

    private static String prepare(String html, boolean themeHomepage) {
        var document = Jsoup.parse(html);
        document.outputSettings().prettyPrint(false);
        document.select("base,meta[http-equiv],iframe,object,embed,link:not([rel=stylesheet])")
                .remove();
        if (!themeHomepage) {
            document.select("script").remove();
            // The bundled theme normally selects its initial icon in auto-theme.js.
            var root = document.selectFirst("html:not([data-theme-preference])");
            if (root != null
                    && document.selectFirst("header .theme-menu-trigger .theme-mode-auto")
                            != null) {
                root.attr("data-theme-preference", "auto");
            }
        }
        document.select("a,area").removeAttr("href").removeAttr("ping");
        document.select("form").removeAttr("action");
        return document.outerHtml();
    }
}
