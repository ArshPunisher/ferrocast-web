import { readFileSync, realpathSync, statSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { dirname, extname, join, resolve as resolvePath } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import ts from 'typescript'

const TS_EXTS = new Set(['.ts', '.tsx', '.mts', '.cts'])

function isFile(filePath) {
  try {
    return statSync(filePath).isFile()
  } catch {
    return false
  }
}

function resolveCandidate(basePath) {
  if (isFile(basePath)) return basePath

  const ext = extname(basePath)
  if (ext === '.js' || ext === '.mjs' || ext === '.cjs') {
    const stem = basePath.slice(0, -ext.length)
    const replacements =
      ext === '.mjs' ? ['.mts', '.ts'] : ext === '.cjs' ? ['.cts', '.ts'] : ['.ts', '.tsx']
    for (const nextExt of replacements) {
      if (isFile(stem + nextExt)) return stem + nextExt
    }
  }

  for (const nextExt of ['.ts', '.tsx', '.mts']) {
    if (isFile(basePath + nextExt)) return basePath + nextExt
  }

  for (const indexFile of ['index.ts', 'index.tsx', 'index.mts', 'index.js', 'index.mjs']) {
    const candidate = join(basePath, indexFile)
    if (isFile(candidate)) return candidate
  }

  return null
}

function pickExportTarget(entry) {
  if (typeof entry === 'string') return entry
  if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
    for (const key of ['import', 'node', 'default']) {
      const picked = pickExportTarget(entry[key])
      if (picked) return picked
    }
  }
  return null
}

function parsePackageSpecifier(specifier) {
  if (specifier.startsWith('@')) {
    const parts = specifier.split('/')
    if (parts.length < 2) return null
    const pkgName = `${parts[0]}/${parts[1]}`
    const subpath = parts.length > 2 ? `./${parts.slice(2).join('/')}` : '.'
    return { pkgName, subpath }
  }
  const slash = specifier.indexOf('/')
  if (slash === -1) return { pkgName: specifier, subpath: '.' }
  return { pkgName: specifier.slice(0, slash), subpath: `./${specifier.slice(slash + 1)}` }
}

function resolveWorkspaceTsTarget(specifier, parentDir) {
  const parsed = parsePackageSpecifier(specifier)
  if (!parsed) return null

  let current = parentDir
  while (true) {
    const pkgDir = join(current, 'node_modules', parsed.pkgName)
    const pkgJson = join(pkgDir, 'package.json')
    if (isFile(pkgJson)) {
      const realPkgDir = realpathSync(pkgDir)
      const pkg = JSON.parse(readFileSync(join(realPkgDir, 'package.json'), 'utf8'))
      const exportEntry =
        pkg.exports && typeof pkg.exports === 'object' ? pkg.exports[parsed.subpath] : null
      const target =
        pickExportTarget(exportEntry) ??
        (parsed.subpath === '.' && typeof pkg.main === 'string' ? pkg.main : null)
      if (!target) return null
      const hit = resolveCandidate(resolvePath(realPkgDir, target))
      if (hit && TS_EXTS.has(extname(hit))) return realpathSync(hit)
      return null
    }
    const parent = dirname(current)
    if (parent === current) return null
    current = parent
  }
}

export async function resolve(specifier, context, nextResolve) {
  if (specifier.startsWith('node:')) {
    return nextResolve(specifier, context)
  }

  if (specifier.startsWith('file:')) {
    const filePath = fileURLToPath(new URL(specifier))
    if (TS_EXTS.has(extname(filePath))) {
      return {
        url: pathToFileURL(realpathSync(filePath)).href,
        format: 'module',
        shortCircuit: true,
      }
    }
    return nextResolve(specifier, context)
  }

  const parentDir = context.parentURL?.startsWith('file:')
    ? dirname(fileURLToPath(new URL(context.parentURL)))
    : null

  if ((specifier.startsWith('./') || specifier.startsWith('../')) && parentDir) {
    const hit = resolveCandidate(resolvePath(parentDir, specifier))
    if (hit) {
      const real = realpathSync(hit)
      if (TS_EXTS.has(extname(real))) {
        return { url: pathToFileURL(real).href, format: 'module', shortCircuit: true }
      }
      if (extname(real) === '.json') {
        return { url: pathToFileURL(real).href, format: 'json', shortCircuit: true }
      }
      return nextResolve(pathToFileURL(real).href, context)
    }
  }

  if (parentDir) {
    const workspaceTs = resolveWorkspaceTsTarget(specifier, parentDir)
    if (workspaceTs) {
      return { url: pathToFileURL(workspaceTs).href, format: 'module', shortCircuit: true }
    }
  }

  const res = await nextResolve(specifier, context)
  if (res.url.startsWith('file:')) {
    const resolvedPath = fileURLToPath(new URL(res.url))
    if (TS_EXTS.has(extname(resolvedPath))) {
      return {
        url: pathToFileURL(realpathSync(resolvedPath)).href,
        format: 'module',
        shortCircuit: true,
      }
    }
  }
  return res
}

export async function load(url, context, nextLoad) {
  if (url.startsWith('file:')) {
    const filePath = fileURLToPath(new URL(url))
    if (TS_EXTS.has(extname(filePath))) {
      const source = await readFile(filePath, 'utf8')
      const out = ts.transpileModule(source, {
        fileName: filePath,
        compilerOptions: {
          target: ts.ScriptTarget.ES2022,
          module: ts.ModuleKind.ESNext,
          moduleResolution: ts.ModuleResolutionKind.Bundler,
          esModuleInterop: true,
          verbatimModuleSyntax: false,
          sourceMap: false,
        },
      })
      return {
        format: 'module',
        shortCircuit: true,
        source: out.outputText,
      }
    }
  }
  return nextLoad(url, context)
}
