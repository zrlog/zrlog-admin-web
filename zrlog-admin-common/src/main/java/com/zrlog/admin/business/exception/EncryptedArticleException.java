package com.zrlog.admin.business.exception;

public class EncryptedArticleException extends AbstractAdminBusinessException {

    public EncryptedArticleException(AdminErrorCode errorCode) {
        super(errorCode);
    }
}
