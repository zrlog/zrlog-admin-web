package com.zrlog.admin.business.ai.service;

import com.hibegin.common.dao.ResultBeanUtils;
import com.hibegin.common.util.BeanUtil;
import com.hibegin.common.util.StringUtils;
import com.zrlog.admin.business.ai.model.AIProviderType;
import com.zrlog.admin.business.audit.AdminAuditContext;
import com.zrlog.admin.business.rest.base.AIWebSiteInfo;
import com.zrlog.admin.business.rest.request.AIConnectionRequest;
import com.zrlog.admin.business.rest.request.AIGlobalSettingsRequest;
import com.zrlog.admin.business.rest.request.AISettingsRequest;
import com.zrlog.admin.business.rest.response.AIWebSiteInfoResponse;
import com.zrlog.admin.business.service.WebSiteSettingsService;
import com.zrlog.common.exception.ArgsException;
import com.zrlog.data.repository.WebSiteRepository;
import com.zrlog.data.service.DistributedLock;
import com.zrlog.util.I18nUtil;
import jakarta.inject.Inject;
import java.sql.SQLException;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.concurrent.TimeUnit;
import java.util.stream.Collectors;

public class AIConfigService {
    static final String AI_ENABLED_KEY = "ai_enabled";
    public static final String AI_REASONING_ENABLED_KEY = "ai_reasoning_enabled";
    static final List<String> AI_WEBSITE_INFO_KEYS =
            Arrays.asList(
                    AI_ENABLED_KEY,
                    "ai_provider",
                    "ai_model",
                    "ai_base_url",
                    "ai_api_key",
                    "ai_prompt",
                    "ai_max_completion_tokens",
                    AI_REASONING_ENABLED_KEY,
                    "ai_image_provider",
                    "ai_image_model",
                    "ai_image_base_url",
                    "ai_image_api_key");
    private final jakarta.inject.Provider<WebSiteRepository> webSiteProvider;

    @Inject
    public AIConfigService(jakarta.inject.Provider<WebSiteRepository> webSiteProvider) {
        this.webSiteProvider = webSiteProvider;
    }

    static <T extends AIWebSiteInfo> T normalizeAIWebSiteInfo(T info) {
        if (info.getAi_enabled() == null) info.setAi_enabled(Boolean.TRUE);
        if (info.getAi_reasoning_enabled() == null) {
            info.setAi_reasoning_enabled(Boolean.TRUE);
        }
        return info;
    }

    // Settings retain the active connections. Runtime consumers receive no usable endpoint when
    // off.
    static <T extends AIWebSiteInfo> T runtimeSettings(T info) {
        normalizeAIWebSiteInfo(info);
        if (Boolean.FALSE.equals(info.getAi_enabled())) {
            info.setAi_provider(null);
            info.setAi_model(null);
            info.setAi_api_key(null);
            info.setAi_base_url(null);
            info.setAi_image_provider(null);
            info.setAi_image_model(null);
            info.setAi_image_api_key(null);
            info.setAi_image_base_url(null);
        }
        return info;
    }

    public AIWebSiteInfo ai() {
        return runtimeSettings(queryToMap(AI_WEBSITE_INFO_KEYS, AIWebSiteInfo.class));
    }

    void requireEnabled() {
        AIWebSiteInfo current = queryToMap(List.of(AI_ENABLED_KEY), AIWebSiteInfo.class);
        if (Boolean.FALSE.equals(current.getAi_enabled())) {
            throw new ArgsException(AI_ENABLED_KEY);
        }
    }

    <T> T queryToMap(List<String> names, Class<T> clazz) {
        Map<String, Object> webSiteByNameIn = this.webSiteProvider.get().getWebSiteByNameIn(names);
        return ResultBeanUtils.convert(webSiteByNameIn, clazz);
    }

    public void updateAi(
            AISettingsRequest settings,
            AdminAuditContext audit,
            WebSiteSettingsService settingsService)
            throws SQLException {
        settings.doValid();
        updateStore(
                store -> {
                    mergeRetainedApiKeys(settings, store.retainedSettings(settings));
                    store.save(settings);
                });
        settingsService.recordUpdate(settings, audit);
    }

    public void updateConnection(
            AIConnectionRequest settings,
            AdminAuditContext audit,
            WebSiteSettingsService settingsService)
            throws SQLException {
        settings.doValid();
        updateStore(store -> store.updateConnection(settings));
        settingsService.recordUpdate(
                audit, I18nUtil.getAdminBackendStringFromRes("admin.website.ai.manage"));
    }

    public void updateGlobal(
            AIGlobalSettingsRequest settings,
            AdminAuditContext audit,
            WebSiteSettingsService settingsService)
            throws SQLException {
        settings.doValid();
        updateStore(store -> store.saveGlobal(settings));
        settingsService.recordUpdate(
                audit, I18nUtil.getAdminBackendStringFromRes("admin.website.ai.manage"));
    }

    private void updateStore(StoreUpdate update) throws SQLException {
        try (DistributedLock lock = new DistributedLock(webSiteProvider, "ai_settings")) {
            if (!lock.tryLock(10, TimeUnit.SECONDS)) {
                throw new SQLException("AI settings are being updated");
            }
            update.apply(new AIConnectionStore(webSiteProvider.get()));
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
            throw new SQLException("AI settings update interrupted", interrupted);
        }
    }

    @FunctionalInterface
    private interface StoreUpdate {
        void apply(AIConnectionStore store) throws SQLException;
    }

    public AIWebSiteInfoResponse aiResponse() {
        AIConnectionStore store = new AIConnectionStore(webSiteProvider.get());
        AIWebSiteInfo ai = store.current;
        AIWebSiteInfoResponse response = BeanUtil.convert(ai, AIWebSiteInfoResponse.class);
        store.fillResponse(response);
        response.setHasAiApiKey(StringUtils.isNotEmpty(ai.getAi_api_key()));
        response.setHasAiImageApiKey(StringUtils.isNotEmpty(ai.getAi_image_api_key()));
        response.setAi_api_key("");
        response.setAi_image_api_key("");
        response.setAllProviders(
                Arrays.stream(AIProviderType.values())
                        .map(provider -> toProvider(provider, false))
                        .collect(Collectors.toList()));
        response.setAllImageProviders(
                Arrays.stream(AIProviderType.values())
                        .filter(provider -> !provider.getImageModels().isEmpty())
                        .map(provider -> toProvider(provider, true))
                        .collect(Collectors.toList()));
        return response;
    }

    void mergeRetainedApiKeys(AIWebSiteInfo settings, AIWebSiteInfo current) {
        if (StringUtils.isEmpty(settings.getAi_api_key())) {
            boolean sameEndpoint =
                    Objects.equals(settings.getAi_provider(), current.getAi_provider())
                            && Objects.equals(
                                    AIWebSiteInfo.normalizeBaseUrl(settings.getAi_base_url()),
                                    AIWebSiteInfo.normalizeBaseUrl(current.getAi_base_url()));
            if (sameEndpoint && StringUtils.isNotEmpty(current.getAi_api_key())) {
                settings.setAi_api_key(current.getAi_api_key());
            } else if (StringUtils.isEmpty(settings.getAi_base_url())) {
                throw new ArgsException("ai_api_key");
            }
        }
        if (settings.getAi_image_provider() == null) {
            settings.setAi_image_api_key(current.getAi_image_api_key());
            return;
        }
        if (StringUtils.isNotEmpty(settings.getAi_image_api_key())) {
            return;
        }
        boolean sameImageEndpoint =
                Objects.equals(settings.getAi_image_provider(), current.getAi_image_provider())
                        && Objects.equals(
                                AIWebSiteInfo.normalizeImageBaseUrl(
                                        settings.getAi_image_base_url()),
                                AIWebSiteInfo.normalizeImageBaseUrl(
                                        current.getAi_image_base_url()));
        boolean sameAsTextEndpoint =
                Objects.equals(settings.getAi_image_provider(), settings.getAi_provider())
                        && Objects.equals(
                                AIWebSiteInfo.normalizeImageBaseUrl(
                                        settings.getAi_image_base_url()),
                                AIWebSiteInfo.normalizeBaseUrl(settings.getAi_base_url()));
        if (sameImageEndpoint && StringUtils.isNotEmpty(current.getAi_image_api_key())) {
            settings.setAi_image_api_key(current.getAi_image_api_key());
        } else if (sameAsTextEndpoint && StringUtils.isNotEmpty(settings.getAi_api_key())) {
            settings.setAi_image_api_key(settings.getAi_api_key());
        } else if (StringUtils.isEmpty(settings.getAi_image_base_url())) {
            throw new ArgsException("ai_image_api_key");
        }
    }

    private AIWebSiteInfoResponse.AIProvider toProvider(AIProviderType provider, boolean image) {
        AIWebSiteInfoResponse.AIProvider result = new AIWebSiteInfoResponse.AIProvider();
        result.setName(provider);
        result.setBaseUrl(provider.getBaseUrl());
        result.setModels(image ? provider.getImageModels() : provider.getModels());
        result.setModelEntries(provider.getModelEntries());
        return result;
    }
}
