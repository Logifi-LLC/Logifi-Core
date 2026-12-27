#!/usr/bin/env node
/**
 * Verifies PR security tooling against synthetic fixtures (no real secrets).
 * Requires gitleaks and osv-scanner on PATH (same versions as CI).
 */
import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const repoRoot = join(__dirname, '..', '..')

function run(cmd, args, opts = {}) {
  try {
    execFileSync(cmd, args, { stdio: 'pipe', encoding: 'utf8', ...opts })
    return { ok: true, code: 0, stdout: '', stderr: '' }
  } catch (err) {
    return {
      ok: false,
      code: err.status ?? 1,
      stdout: err.stdout?.toString() ?? '',
      stderr: err.stderr?.toString() ?? '',
    }
  }
}

function toolPath(envName, fallbackName) {
  if (process.env[envName]) return process.env[envName]
  const which = run('bash', ['-lc', `command -v ${fallbackName}`], { env: process.env })
  const resolved = which.stdout.trim()
  if (!which.ok || !resolved) {
    console.error(`Missing ${fallbackName} on PATH (set ${envName} or install the CI tool).`)
    process.exit(2)
  }
  return resolved
}

const gitleaksBin = toolPath('GITLEAKS_BIN', 'gitleaks')
const osvScannerBin = toolPath('OSV_SCANNER_BIN', 'osv-scanner')

const gitleaksConfig = join(repoRoot, '.gitleaks.toml')

function b64urlJson(value) {
  return Buffer.from(JSON.stringify(value)).toString('base64url').replace(/=+$/u, '')
}

/** Synthetic unsigned JWT shapes for scanner verification only (not valid Supabase keys). */
function syntheticServiceRoleEnvLine() {
  const header = b64urlJson({ alg: 'HS256', typ: 'JWT' })
  const payload = b64urlJson({
    iss: 'supabase',
    ref: 'xxx',
    role: 'service' + '_role',
    iat: 1,
  })
  return `${'SUPABASE'}_${'SERVICE'}_${'ROLE'}_${'KEY'}=${header}.${payload}.c3ludGhldGlj`
}

function syntheticAnonPublicEnvLine() {
  const header = b64urlJson({ alg: 'HS256', typ: 'JWT' })
  // Shape includes the base64 role:anon marker used in .gitleaks.toml for public keys.
  const payload = b64urlJson({
    iss: 'supabase',
    ref: 'xxx',
    role: 'anon',
    iat: 1_616_239_022,
  })
  return `${'NUXT'}_${'PUBLIC'}_${'SUPABASE'}_${'ANON'}_${'KEY'}=${header}.${payload}.c3ludGhldGlj`
}

/** Service_role-shaped JWT on a public client env var name (must not be allowlisted). */
function syntheticServiceRoleOnPublicAnonVarLine() {
  const header = b64urlJson({ alg: 'HS256', typ: 'JWT' })
  const payload = b64urlJson({
    iss: 'supabase',
    ref: 'xxx',
    role: 'service' + '_role',
    iat: 1,
  })
  return `${'NUXT'}_${'PUBLIC'}_${'SUPABASE'}_${'ANON'}_${'KEY'}=${header}.${payload}.c3ludGhldGlj`
}

const SENTRY_SCRUB_FAKE_JWT = `${b64urlJson({ alg: 'none' })}.${b64urlJson({ sub: 'test' })}.c2lnbmF0dXJl`

function gitleaksDetectDir(sourceDir, expectPass) {
  const result = run(gitleaksBin, [
    'detect',
    '--no-git',
    '--source',
    sourceDir,
    '--config',
    gitleaksConfig,
    '--redact',
    '--exit-code',
    '1',
  ])
  if (expectPass && !result.ok) {
    return {
      ok: false,
      message: `expected gitleaks to pass on ${sourceDir}`,
      detail: result.stderr || result.stdout,
    }
  }
  if (!expectPass && result.ok) {
    return { ok: false, message: `expected gitleaks to fail on ${sourceDir}` }
  }
  return { ok: true }
}

function gitleaksGitFixture(repoDir, expectPass) {
  run('git', ['init'], { cwd: repoDir })
  run('git', ['config', 'user.email', 'security-ci@example.com'], { cwd: repoDir })
  run('git', ['config', 'user.name', 'security-ci'], { cwd: repoDir })
  run('git', ['add', '-A'], { cwd: repoDir })
  const commit = run('git', ['commit', '-m', 'security-ci fixture'], { cwd: repoDir })
  if (!commit.ok) {
    return {
      ok: false,
      message: `failed to commit gitleaks fixture in ${repoDir}`,
      detail: commit.stderr || commit.stdout,
    }
  }
  const result = run(
    gitleaksBin,
    [
      'git',
      '--config',
      gitleaksConfig,
      '--redact',
      '--exit-code',
      '1',
      '--log-opts',
      '-n 1',
    ],
    { cwd: repoDir },
  )
  if (expectPass && !result.ok) {
    return {
      ok: false,
      message: `expected gitleaks git to pass in ${repoDir}`,
      detail: result.stderr || result.stdout,
    }
  }
  if (!expectPass && result.ok) {
    return { ok: false, message: `expected gitleaks git to fail in ${repoDir}` }
  }
  return { ok: true }
}

function writeEnvExampleTree(root, contents) {
  const dir = join(root, 'logifi.web')
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'env.example'), contents, 'utf8')
  return join(root)
}

function writeSentryScrubTestTree(root, contents) {
  const dir = join(root, 'logifi.web', 'shared', '__tests__')
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'sentryScrub.test.ts'), contents, 'utf8')
  return join(root)
}

const tmp = mkdtempSync(join(tmpdir(), 'logifi-security-verify-'))
try {
  const syntheticServiceRoleLine = syntheticServiceRoleEnvLine()
  writeFileSync(join(tmp, 'leak.env'), `${syntheticServiceRoleLine}\n`, 'utf8')

  const badSecrets = run(gitleaksBin, [
    'detect',
    '--no-git',
    '--source',
    tmp,
    '--config',
    gitleaksConfig,
    '--redact',
    '--verbose',
    '--exit-code',
    '1',
  ])
  if (badSecrets.ok) {
    console.error('expected gitleaks to fail on synthetic service role fixture')
    process.exit(1)
  }
  const secretOutput = `${badSecrets.stdout}\n${badSecrets.stderr}`
  if (!secretOutput.includes('REDACTED') && secretOutput.includes('eyJhbGciOiJub25lIn0')) {
    console.error('gitleaks output may include unredacted secret material')
    process.exit(1)
  }
  console.log('OK gitleaks fails on synthetic service role leak')

  const cleanDir = join(tmp, 'clean')
  mkdirSync(cleanDir)
  writeFileSync(join(cleanDir, 'public.env'), `${syntheticAnonPublicEnvLine()}\n`, 'utf8')
  const goodSecrets = run(gitleaksBin, [
    'detect',
    '--no-git',
    '--source',
    cleanDir,
    '--config',
    gitleaksConfig,
    '--redact',
    '--exit-code',
    '1',
  ])
  if (!goodSecrets.ok) {
    console.error('expected gitleaks to pass on synthetic anon public key fixture')
    console.error(goodSecrets.stderr)
    process.exit(1)
  }
  console.log('OK gitleaks passes on synthetic anon public key fixture')

  const envPlaceholderRoot = join(tmp, 'env-placeholder-ok')
  writeEnvExampleTree(
    envPlaceholderRoot,
    [
      'NUXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co',
      'NUXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key',
      '',
    ].join('\n'),
  )
  let check = gitleaksGitFixture(envPlaceholderRoot, true /* pass */)
  if (!check.ok) {
    console.error(check.message, check.detail ?? '')
    process.exit(1)
  }
  console.log('OK gitleaks passes on env.example placeholder lines only')

  const envBadRoot = join(tmp, 'env-placeholder-bad')
  writeEnvExampleTree(
    envBadRoot,
    [
      'NUXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key',
      syntheticServiceRoleEnvLine(),
      '',
    ].join('\n'),
  )
  check = gitleaksGitFixture(envBadRoot, false /* fail */)
  if (!check.ok) {
    console.error(check.message, check.detail ?? '')
    process.exit(1)
  }
  console.log('OK gitleaks fails on realistic secret in env.example')

  const publicVarBad = join(tmp, 'public-var-bad')
  mkdirSync(publicVarBad)
  writeFileSync(join(publicVarBad, 'leak.env'), `${syntheticServiceRoleOnPublicAnonVarLine()}\n`, 'utf8')
  check = gitleaksDetectDir(publicVarBad, false /* fail */)
  if (!check.ok) {
    console.error(check.message, check.detail ?? '')
    process.exit(1)
  }
  console.log('OK gitleaks fails on service_role JWT under public anon env var name')

  const sentryOkRoot = join(tmp, 'sentry-ok')
  writeSentryScrubTestTree(
    sentryOkRoot,
    `const FAKE_JWT = '${SENTRY_SCRUB_FAKE_JWT}'\n`,
  )
  check = gitleaksGitFixture(sentryOkRoot, true /* pass */)
  if (!check.ok) {
    console.error(check.message, check.detail ?? '')
    process.exit(1)
  }
  console.log('OK gitleaks passes on sentry scrub FAKE_JWT constant only')

  const sentryBadRoot = join(tmp, 'sentry-bad')
  writeSentryScrubTestTree(
    sentryBadRoot,
    [
      `const FAKE_JWT = '${SENTRY_SCRUB_FAKE_JWT}'`,
      syntheticServiceRoleEnvLine(),
      '',
    ].join('\n'),
  )
  check = gitleaksGitFixture(sentryBadRoot, false /* fail */)
  if (!check.ok) {
    console.error(check.message, check.detail ?? '')
    process.exit(1)
  }
  console.log('OK gitleaks fails on realistic secret in sentryScrub.test.ts path')

  const vulnDir = join(tmp, 'vuln')
  mkdirSync(vulnDir)
  writeFileSync(
    join(vulnDir, 'package-lock.json'),
    JSON.stringify(
      {
        name: 'synthetic-vuln-fixture',
        lockfileVersion: 3,
        requires: true,
        packages: {
          '': { name: 'synthetic-vuln-fixture', version: '1.0.0' },
          'node_modules/minimist': {
            version: '0.0.8',
            resolved: 'https://registry.npmjs.org/minimist/-/minimist-0.0.8.tgz',
            integrity: 'sha512-ccc==',
          },
        },
      },
      null,
      2,
    ),
    'utf8',
  )

  const badDeps = run(osvScannerBin, ['scan', '-L', join(vulnDir, 'package-lock.json')])
  if (badDeps.ok) {
    console.error('expected osv-scanner to fail on synthetic vulnerable lockfile')
    process.exit(1)
  }
  console.log('OK osv-scanner fails on synthetic vulnerable lockfile')

  const goodLock = join(
    repoRoot,
    'logifi.web',
    'tests',
    'fixtures',
    'security-ci',
    'clean',
    'package-lock.json',
  )
  const goodDeps = run(osvScannerBin, ['scan', '-L', goodLock])
  if (!goodDeps.ok) {
    console.error('expected osv-scanner to pass on clean fixture lockfile')
    console.error(goodDeps.stderr)
    process.exit(1)
  }
  console.log('OK osv-scanner passes on clean fixture lockfile')

  const logOpts = process.env.SECURITY_VERIFY_LOG_OPTS ?? '-n 1'
  const repoSecrets = run(
    gitleaksBin,
    [
      'git',
      '--config',
      gitleaksConfig,
      '--redact',
      '--verbose',
      '--log-opts',
      logOpts,
      '--exit-code',
      '1',
    ],
    { cwd: repoRoot },
  )
  if (!repoSecrets.ok) {
    console.error('gitleaks reported leaks in the repository (values redacted in CI logs):')
    console.error(repoSecrets.stderr || repoSecrets.stdout)
    process.exit(1)
  }
  console.log(`OK gitleaks passes on repository git scan (log-opts=${logOpts})`)
} finally {
  rmSync(tmp, { recursive: true, force: true })
}

console.log('security CI verification passed')