/**
 * Forbid snake_case object-literal keys; wire field names go through named
 * constants used as computed keys.
 *
 * @author      Ben Carey <bdmc@sinemacula.co.uk>
 * @copyright   2026 Sine Macula Limited
 */

// biome-ignore-all lint/style/useNamingConvention: ESLint AST visitor keys

import { createRule, isTestPath, projectPath, propertyName } from './lib.js';

const SNAKE_CASE = /^[a-z][a-z0-9]*(?:_[a-z0-9]+)+$/;

// Stryker disable all: declarative rule metadata
export default createRule({
    name: 'no-snake-case-keys',
    meta: {
        type: 'problem',
        docs: {
            description:
                'Forbid snake_case keys in object-literal construction; map wire fields through named computed keys.',
        },
        schema: [],
        messages: {
            snake: "Object key '{{key}}' is snake_case; map wire fields at the gateway or mapper through a named constant as a computed key, or suppress this rule with a reason where a third-party API requires the key.",
        },
    },
    defaultOptions: [],
    // Stryker restore all
    create(context) {
        if (isTestPath(projectPath(context))) {
            return {};
        }

        return {
            Property(node) {
                if (node.parent.type !== 'ObjectExpression') {
                    return;
                }

                const name = propertyName(node);

                if (name !== null && SNAKE_CASE.test(name)) {
                    context.report({ node: node.key, messageId: 'snake', data: { key: name } });
                }
            },
        };
    },
});
