<!--
    Routed-page error boundary: replaces a page that breaks with an error panel
    showing the reference the failure was reported under.

    @author Ben Carey <bdmc@sinemacula.co.uk>
    @copyright 2026 Sine Macula Limited
-->

<script setup lang="ts">
import { useErrorBoundary } from '@sinemacula/foundation-web/composables/use-error-boundary';
import { nextTick, useTemplateRef, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { RouterView } from 'vue-router';

import SmButton from '@/components/ui/sm-button.vue';

const { t } = useI18n();
const { failure } = useErrorBoundary();
const heading = useTemplateRef<HTMLElement>('heading');

watch(
    failure,
    async current => {
        if (current !== null) {
            await nextTick();
            heading.value?.focus();
        }
    },
    { immediate: true },
);

const handleReload = (): void => location.reload();
</script>

<template>
    <section v-if="failure" class="page-failure">
        <h1 ref="heading" class="page-failure__heading" tabindex="-1">{{ t('errors.fatal.title') }}</h1>
        <p class="page-failure__message">{{ t('errors.fatal.message') }}</p>
        <p v-if="failure.reference" class="page-failure__message">
            {{ t('errors.fatal.reference') }}
            <code class="page-failure__reference">{{ failure.reference }}</code>
        </p>
        <SmButton @click="handleReload">{{ t('errors.fatal.action') }}</SmButton>
    </section>
    <RouterView v-else />
</template>

<style scoped>
.page-failure {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    justify-content: center;
    gap: var(--sm-space-4);
    max-width: 28rem;
    min-height: 100vh;
    margin-inline: auto;
    padding: var(--sm-space-8) var(--sm-space-4);
}

.page-failure__heading {
    color: var(--sm-text-strong);
    font-size: var(--sm-text-lg);
    font-weight: 600;
}

.page-failure__heading:focus {
    outline: none;
}

.page-failure__message {
    color: var(--sm-text-muted);
    font-size: var(--sm-text-sm);
}

.page-failure__reference {
    color: var(--sm-text-strong);
    font-weight: 600;
    user-select: all;
}
</style>
