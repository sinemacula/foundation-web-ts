/**
 * Unit tests for remountable-root.
 *
 * @author      Ben Carey <bdmc@sinemacula.co.uk>
 * @copyright   2026 Sine Macula Limited
 */

import { describe, expect, it } from 'vitest';
import { createApp, defineComponent, h, nextTick, ref } from 'vue';

import { createRemountableRoot } from './remountable-root';

describe('createRemountableRoot', () => {
    it('renders the root and re-creates it, dropping its state, on remount', async () => {
        const setups: number[] = [];
        const root = defineComponent({
            setup() {
                const count = ref(setups.length);

                setups.push(count.value);

                return () => h('p', `root ${String(count.value)}`);
            },
        });
        const remountable = createRemountableRoot(root);
        const host = document.createElement('div');
        const app = createApp(remountable.component);

        app.mount(host);

        expect(host.textContent).toBe('root 0');

        remountable.remount();
        await nextTick();

        expect(setups).toEqual([0, 1]);
        expect(host.textContent).toBe('root 1');

        app.unmount();
    });
});
