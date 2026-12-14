package com.zrlog.admin.util;

import org.jsoup.Jsoup;

/** Noninteractive document for the sandboxed admin preview. */
public final class PreviewHtml {
    private PreviewHtml() {}

    public static String sanitize(String html) {
        var document = Jsoup.parse(html);
        document.outputSettings().prettyPrint(false);
        document.select(
                        "base,meta[http-equiv],script,iframe,object,embed,link:not([rel=stylesheet])")
                .remove();
        document.select("a,area").removeAttr("href").removeAttr("ping");
        document.select("form").removeAttr("action");
        return document.outerHtml();
    }
}
