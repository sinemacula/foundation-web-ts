<!--
    Application root: router outlet inside the page boundary, navigation
    feedback and notification hosts.

    @author Ben Carey <bdmc@sinemacula.co.uk>
    @copyright 2026 Sine Macula Limited
-->

<script setup lang="ts">
import { useNavigationError } from '@sinemacula/foundation-web/composables/use-navigation-error';
import { watch } from 'vue';
import { useI18n } from 'vue-i18n';

import ConfirmHost from '@/components/confirm-host.vue';
import NavigationProgress from '@/components/navigation-progress.vue';
import PageBoundary from '@/components/page-boundary.vue';
import ToastHost from '@/components/toast-host.vue';
import { toasts } from '@/services/toast';

const { t } = useI18n();
const navigation = useNavigationError();

watch(navigation.latest, error => {
    if (error !== null) {
        toasts().error(
            error.reference === null
                ? t('errors.navigation.message')
                : t('errors.navigation.referenced', { reference: error.reference }),
        );
        navigation.dismiss();
    }
});
</script>

<template>
    <NavigationProgress />
    <PageBoundary />
    <ToastHost />
    <ConfirmHost />
</template>
