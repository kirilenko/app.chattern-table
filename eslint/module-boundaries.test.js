import { RuleTester } from 'eslint'
import tsEslint from 'typescript-eslint'
import { describe, it } from 'vitest'

import plugin from './module-boundaries.js'

RuleTester.describe = describe
RuleTester.it = it

const tester = new RuleTester({
  languageOptions: {
    ecmaVersion: 'latest',
    parser: tsEslint.parser,
    sourceType: 'module',
  },
})

const SRC = '/repo/src'
const inModule = (file) => `${SRC}/modules/${file}`

tester.run('module-boundaries', plugin.rules['module-boundaries'], {
  invalid: [
    {
      code: "import { merge } from '@/modules/table-model/ops/merge'",
      errors: [{ messageId: 'deepImport' }],
      filename: inModule('fabric-table/table.ts'),
    },
    {
      code: "import { merge } from '../table-model/ops/merge'",
      errors: [{ messageId: 'deepImport' }],
      filename: inModule('fabric-table/table.ts'),
    },
    {
      code: "import { merge } from '../../table-model/types'",
      errors: [{ messageId: 'deepImport' }],
      filename: inModule('fabric-table/controller/table-controller.ts'),
    },
    {
      code: "export * from '@/modules/table-model/types'",
      errors: [{ messageId: 'deepImport' }],
      filename: inModule('table-ui/index.ts'),
    },
    {
      code: "const m = import('@/modules/board/history')",
      errors: [{ messageId: 'deepImport' }],
      filename: `${SRC}/app/app.tsx`,
    },
    {
      code: "import { Board } from '../modules/board/board'",
      errors: [{ messageId: 'deepImport' }],
      filename: `${SRC}/app/app.tsx`,
    },
    {
      code: "import { insertRow } from '@/modules/table-model'",
      errors: [{ messageId: 'selfAlias' }],
      filename: inModule('table-model/ops/merge.ts'),
    },
  ],
  valid: [
    {
      code: "import { insertRow } from '@/modules/table-model'",
      filename: inModule('fabric-table/table.ts'),
    },
    {
      code: "import { insertRow } from '@/modules/table-model/index'",
      filename: inModule('fabric-table/table.ts'),
    },
    {
      code: "import { insertRow } from '../table-model'",
      filename: inModule('fabric-table/table.ts'),
    },
    {
      code: "import { insertRow } from '../../table-model/index.ts'",
      filename: inModule('fabric-table/controller/table-controller.ts'),
    },
    {
      code: "import { merge } from './ops/merge'",
      filename: inModule('table-model/index.ts'),
    },
    {
      code: "import type { Cell } from '../types'",
      filename: inModule('table-model/ops/merge.ts'),
    },
    {
      code: "import { clamp } from '@/lib/math'",
      filename: inModule('table-model/range.ts'),
    },
    {
      code: "import { Board } from '@/modules/board'",
      filename: `${SRC}/app/app.tsx`,
    },
    {
      code: "import { fabric } from 'fabric'",
      filename: inModule('fabric-table/table.ts'),
    },
    {
      code: "import { merge } from '../table-model/ops/merge'",
      filename: '/repo/scripts/tool.ts',
    },
  ],
})
