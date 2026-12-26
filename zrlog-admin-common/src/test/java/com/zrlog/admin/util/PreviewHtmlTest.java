package com.zrlog.admin.util;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.jsoup.Jsoup;
import org.junit.Test;

public class PreviewHtmlTest {
    private static final String PICKER =
            "<header><details><summary class='theme-menu-trigger'>"
                    + "<span class='theme-mode-icon theme-mode-auto'></span>"
                    + "</summary></details></header><script src='auto-theme.js'></script>";

    @Test
    public void articlePreviewShowsInitialIconWithoutEnablingScripts() {
        var article = Jsoup.parse(PreviewHtml.sanitize(PICKER));
        assertEquals("auto", article.selectFirst("html").attr("data-theme-preference"));
        assertTrue(article.select("script").isEmpty());
    }

    @Test
    public void preservesExistingPreferencesAndLeavesOtherThemesAndHomepagesAlone() {
        String dark = "<html data-theme-preference='dark'>" + PICKER + "</html>";
        assertEquals(
                "dark",
                Jsoup.parse(PreviewHtml.sanitize(dark))
                        .selectFirst("html")
                        .attr("data-theme-preference"));
        assertFalse(
                PreviewHtml.sanitize("<header>Other</header>").contains("data-theme-preference"));
        String home = PreviewHtml.themeHomepage(PICKER);
        assertTrue(home.contains("auto-theme.js"));
        assertFalse(home.contains("data-theme-preference"));
    }
}
