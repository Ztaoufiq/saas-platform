import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import base from '@saas/config/eslint/base.mjs';

const MODULES_DIR = fileURLToPath(new URL('./src/modules', import.meta.url));

// Relative escape routes covered from a module file: one and two levels up.
// Modules are flat today (depth <= 1); extend this list if deeper nesting is
// ever introduced inside src/modules/<name>/.
const RELATIVE_ESCAPE_PREFIXES = ['../', '../../'];

const CROSS_MODULE_IMPORT_MESSAGE =
  'Cross-module imports are forbidden in the composition root. Modules must communicate through ports and use cases exposed in src/core/application.';

function listModuleNames() {
  try {
    return readdirSync(MODULES_DIR, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort();
  } catch {
    return [];
  }
}

function crossModuleImportGroup(moduleName, moduleNames) {
  return moduleNames
    .filter((name) => name !== moduleName)
    .flatMap((sibling) =>
      RELATIVE_ESCAPE_PREFIXES.flatMap((prefix) => [
        `${prefix}${sibling}`,
        `${prefix}${sibling}/**`,
      ]),
    );
}

const moduleNames = listModuleNames();

// One scoped block per detected module: forbid relative imports landing in a
// sibling module folder. Intra-module imports (./x, ../<self>/x) and imports
// of core/, infra/, common/, packages and libs stay allowed. The rule is only
// emitted when at least one sibling module exists (empty groups are rejected
// by ESLint's schema validation).
const moduleBoundaryConfigs = moduleNames.flatMap((moduleName) => {
  const group = crossModuleImportGroup(moduleName, moduleNames);
  if (group.length === 0) return [];
  return [
    {
      files: [`src/modules/${moduleName}/**/*.ts`],
      rules: {
        'no-restricted-imports': [
          'error',
          {
            patterns: [
              {
                group,
                message: CROSS_MODULE_IMPORT_MESSAGE,
              },
            ],
          },
        ],
      },
    },
  ];
});

export default [...base, ...moduleBoundaryConfigs];