/**
 * The editor as a versioned tarball for an app outside this workspace, as the kit is packed
 * (`packages/ui-kit/scripts/pack.ts`): the code as JavaScript, the workspace's own patch taken in
 * with it, since no registry has it; the libraries it stands on left to the host's install; its
 * declarations; its one sheet; and a manifest whose exports point at them. The kit's tokens the
 * host brings itself. Writes `out/localix-code-editor-<version>.tgz`; nothing of it is committed.
 *
 *   bun run pack        (in packages/editor)
 */
import { $ } from 'bun'
import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import manifest from '../package.json'

const root = join(import.meta.dir, '..')
const out = join(root, 'out')
const stage = join(out, 'stage')

/** What a host installs with it: every dependency but the workspace's own. */
const dependencies = Object.fromEntries(
  Object.entries(manifest.dependencies).filter(([, version]) => !version.startsWith('workspace:')),
)

rmSync(join(root, 'dist'), { recursive: true, force: true })
rmSync(stage, { recursive: true, force: true })
mkdirSync(stage, { recursive: true })

await $`bunx tsc -p ${join(root, 'tsconfig.build.json')}`
const built = await Bun.build({
  entrypoints: ['index.ts', 'language.ts'].map((file) => join(root, 'src', file)),
  outdir: join(stage, 'dist'),
  target: 'browser',
  splitting: true,
  jsx: { runtime: 'automatic', development: false },
  external: ['react', ...Object.keys(dependencies)].flatMap((name) => [name, `${name}/*`]),
})
if (!built.success) throw new AggregateError(built.logs, 'the editor did not build')

cpSync(join(root, 'dist', 'types', 'editor', 'src'), join(stage, 'dist'), { recursive: true })
cpSync(join(root, 'src', 'styles.css'), join(stage, 'styles.css'))

const packed = {
  name: manifest.name,
  version: manifest.version,
  description: manifest.description,
  license: 'MIT',
  type: 'module',
  sideEffects: ['*.css'],
  exports: {
    '.': { types: './dist/index.d.ts', default: './dist/index.js' },
    './language': { types: './dist/language.d.ts', default: './dist/language.js' },
    './styles.css': './styles.css',
  },
  files: ['dist', 'styles.css'],
  dependencies,
  peerDependencies: manifest.peerDependencies,
}
writeFileSync(join(stage, 'package.json'), `${JSON.stringify(packed, null, 2)}\n`)
await $`bun pm pack --destination ${out}`.cwd(stage)
rmSync(stage, { recursive: true, force: true })
