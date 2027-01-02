/**
 * A root component the kernel can re-create with everything below it.
 *
 * @author      Ben Carey <bdmc@sinemacula.co.uk>
 * @copyright   2026 Sine Macula Limited
 */

import type { Component } from 'vue';
import { defineComponent, h, shallowRef } from 'vue';

/**
 * The wrapped root and the control that re-creates it.
 */
export interface RemountableRoot {
    /** The component to create the application from. */
    readonly component: Component;

    /**
     * Unmount the application's root and mount a fresh one in its place on the
     * next render.
     */
    remount(): void;
}

/**
 * Wrap `root` so the whole component tree can be re-created in place, dropping
 * every component's state.
 */
export function createRemountableRoot(root: Component): RemountableRoot {
    const generation = shallowRef(0);

    return {
        component: defineComponent({
            name: 'FoundationWebRoot',
            setup: () => () => h(root, { key: generation.value }),
        }),
        remount: () => {
            generation.value += 1;
        },
    };
}
