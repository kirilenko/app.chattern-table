import path from 'node:path'

/**
 * Modules live in `src/modules/<name>/` and expose their public API via `index`.
 * Any import that resolves into another module must target the module root
 * (`@/modules/<name>` or a relative path to it) or its `index` file.
 * Inside its own module, code imports relatively; `@/modules/<own>` is a self-import through the public API.
 */

const INDEX_RE = /^\/index(\.(ts|tsx|js|jsx))?$/

/** Root `src` directory of the file (the last `/src/` segment, so it works inside monorepo packages too). */
const findSrcRoot = (filename) => {
  const marker = `${path.sep}src${path.sep}`
  const at = filename.lastIndexOf(marker)
  return at === -1 ? null : filename.slice(0, at + marker.length - 1)
}

/** Splits an absolute path inside `<src>/modules/` into module name and the rest (`''`, `/index.ts`, `/ops/merge`). */
const parseModulePath = (srcRoot, absolute) => {
  const modulesDir = path.join(srcRoot, 'modules') + path.sep
  if (!absolute.startsWith(modulesDir)) return null
  const relative = absolute.slice(modulesDir.length).split(path.sep).join('/')
  const slash = relative.indexOf('/')
  return slash === -1
    ? { name: relative, rest: '' }
    : { name: relative.slice(0, slash), rest: relative.slice(slash) }
}

const resolveSource = (srcRoot, filename, source) => {
  if (source.startsWith('@/')) return path.join(srcRoot, source.slice(2))
  if (
    source === '.' ||
    source === '..' ||
    source.startsWith('./') ||
    source.startsWith('../')
  ) {
    return path.resolve(path.dirname(filename), source)
  }
  return null
}

/** @type {import('eslint').Rule.RuleModule} */
const moduleBoundaries = {
  create(context) {
    const filename = context.filename
    const srcRoot = findSrcRoot(filename)
    if (!srcRoot) return {}

    const own = parseModulePath(srcRoot, filename)

    const check = (node) => {
      if (!node?.source || typeof node.source.value !== 'string') return
      const source = node.source.value
      const absolute = resolveSource(srcRoot, filename, source)
      if (!absolute) return
      const target = parseModulePath(srcRoot, absolute)
      if (!target || !target.name) return

      if (own && target.name === own.name) {
        if (source.startsWith('@/')) {
          context.report({
            data: { name: own.name },
            messageId: 'selfAlias',
            node: node.source,
          })
        }
        return
      }

      if (
        target.rest === '' ||
        target.rest === '/' ||
        INDEX_RE.test(target.rest)
      )
        return

      context.report({
        data: { name: target.name, source },
        messageId: 'deepImport',
        node: node.source,
      })
    }

    return {
      ExportAllDeclaration: check,
      ExportNamedDeclaration: check,
      ImportDeclaration: check,
      ImportExpression: check,
    }
  },
  meta: {
    docs: {
      description: 'Import other modules only through their public index',
    },
    messages: {
      deepImport:
        "'{{source}}' reaches inside module '{{name}}'. Import its public API instead: '@/modules/{{name}}'.",
      selfAlias:
        "Module '{{name}}' imports itself through '@/modules/{{name}}'. Use a relative import inside the module.",
    },
    schema: [],
    type: 'problem',
  },
}

export default {
  meta: { name: 'local' },
  rules: { 'module-boundaries': moduleBoundaries },
}
