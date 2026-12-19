package com.zrlog.admin.business.exception;

public class ArticleMarkdownRenderException extends AbstractAdminBusinessException {

    public ArticleMarkdownRenderException() {
        super(AdminErrorCode.ARTICLE_MARKDOWN_RENDER_FAILED);
    }
}
