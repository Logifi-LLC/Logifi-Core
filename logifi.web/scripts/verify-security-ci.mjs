#!/usr/bin/env node
/**
 * Verifies PR security tooling against synthetic fixtures (no real secrets).
 * Requires gitleaks and osv-scanner on PATH (same versions as CI).
 */
import { execFileSync } from 'node:child_process'
import { appendFileSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const repoRoot = join(__dirname, '..', '..')
const scriptPath = fileURLToPath(import.meta.url)

const REPO_LOCKFILES = [
  'pnpm-lock.yaml',
  'logifi.web/pnpm-lock.yaml',
  'package-lock.json',
]

function run(cmd, args, opts = {}) {
  try {
    const stdout = execFileSync(cmd, args, { encoding: 'utf8', ...opts })
    return { ok: true, code: 0, stdout: stdout ?? '', stderr: '' }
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

const repoDependencyScanOnly = process.argv.includes('--repo-dependency-scan-only')

const osvScannerBin = toolPath('OSV_SCANNER_BIN', 'osv-scanner')

if (repoDependencyScanOnly) {
  runRepoDependencyScan()
  process.exit(0)
}

const gitleaksBin = toolPath('GITLEAKS_BIN', 'gitleaks')

const gitleaksConfig = join(repoRoot, '.gitleaks.toml')

/** @typedef {{ id: string, package: string, version: string, lockfile: string, level: string }} OsvFinding */

function normalizeOsvSeverityLabel(label) {
  const u = String(label ?? '').toUpperCase()
  if (u.includes('CRITICAL') || u === 'CRIT') return 'CRITICAL'
  if (u.includes('HIGH')) return 'HIGH'
  if (u.includes('MODERATE') || u.includes('MEDIUM')) return 'MEDIUM'
  if (u.includes('LOW')) return 'LOW'
  return 'UNKNOWN'
}

function cvssScoreToLevel(scoreStr) {
  const n = Number.parseFloat(String(scoreStr))
  if (Number.isNaN(n)) return null
  if (n >= 9) return 'CRITICAL'
  if (n >= 7) return 'HIGH'
  if (n >= 4) return 'MEDIUM'
  if (n > 0) return 'LOW'
  return 'UNKNOWN'
}

/** @returns {string} */
function severityForVuln(vuln, packageGroups = []) {
  const database = vuln.database_specific?.severity
  if (database) return normalizeOsvSeverityLabel(database)
  const vulnId = vuln.id
  for (const group of packageGroups) {
    if (vulnId && !group.ids?.includes(vulnId)) continue
    const raw = group.max_severity ?? group.severity
    if (raw == null) continue
    const fromScore = cvssScoreToLevel(raw)
    if (fromScore) return fromScore
    return normalizeOsvSeverityLabel(raw)
  }
  return 'UNKNOWN'
}

/** @param {unknown} data @returns {OsvFinding[]} */
function findingsFromOsvJson(data, lockfileLabel) {
  /** @type {OsvFinding[]} */
  const findings = []
  const results = data?.results ?? []
  for (const result of results) {
    const source =
      typeof result?.source?.path === 'string' ? result.source.path : lockfileLabel
    for (const pkg of result?.packages ?? []) {
      const packageName = pkg?.package?.name ?? 'unknown'
      const version = pkg?.package?.version ?? 'unknown'
      const packageGroups = pkg?.groups ?? []
      for (const vuln of pkg?.vulnerabilities ?? []) {
        findings.push({
          id: vuln.id ?? 'unknown',
          package: packageName,
          version,
          lockfile: source,
          level: severityForVuln(vuln, packageGroups),
        })
      }
    }
  }
  return findings
}

function runOsvJsonScan(lockfilePaths) {
  const args = ['scan', '-f', 'json']
  for (const lockfile of lockfilePaths) {
    args.push('-L', lockfile)
  }
  const result = run(osvScannerBin, args, { cwd: repoRoot })
  let payload = null
  try {
    payload = JSON.parse(result.stdout || '{}')
  } catch {
    return {
      ok: false,
      message: 'osv-scanner did not return valid JSON',
      detail: result.stderr || result.stdout,
    }
  }
  const findings = findingsFromOsvJson(payload)
  return { ok: true, findings, stderr: result.stderr, code: result.code }
}

/**
 * Fails only on CRITICAL/HIGH; MEDIUM/LOW/UNKNOWN are warnings (annotations + summary).
 * @param {string[]} lockfilePaths paths relative to repoRoot
 */
function evaluateOsvDependencyPolicy(lockfilePaths) {
  const absolute = lockfilePaths.map((p) =>
    p.startsWith('/') ? p : join(repoRoot, p),
  )
  const scan = runOsvJsonScan(absolute)
  if (!scan.ok) {
    return { pass: false, blocking: [], warnings: [], error: scan.message, detail: scan.detail }
  }

  const blocking = scan.findings.filter(
    (f) => f.level === 'CRITICAL' || f.level === 'HIGH',
  )
  const warnings = scan.findings.filter(
    (f) => f.level === 'MEDIUM' || f.level === 'LOW' || f.level === 'UNKNOWN',
  )

  if (process.env.GITHUB_ACTIONS === 'true') {
    for (const w of warnings) {
      const rel = w.lockfile.startsWith(repoRoot)
        ? w.lockfile.slice(repoRoot.length + 1)
        : w.lockfile
      console.log(
        `::warning file=${rel}::OSV ${w.level} ${w.id} — ${w.package}@${w.version}`,
      )
    }
    if (process.env.GITHUB_STEP_SUMMARY) {
      const lines = [
        '### Dependency scan (OSV) — non-blocking findings',
        '',
        warnings.length === 0
          ? '_No medium/low/unknown vulnerabilities._'
          : '| Severity | Package | Version | ID | Lockfile |',
      ]
      if (warnings.length > 0) {
        lines.push('| --- | --- | --- | --- | --- |')
        for (const w of warnings) {
          const rel = w.lockfile.startsWith(repoRoot)
            ? w.lockfile.slice(repoRoot.length + 1)
            : w.lockfile
          lines.push(`| ${w.level} | ${w.package} | ${w.version} | ${w.id} | ${rel} |`)
        }
      }
      lines.push('')
      if (blocking.length > 0) {
        lines.push(
          `**${blocking.length} critical/high** finding(s) — job fails until remediated.`,
        )
      } else {
        lines.push('**0 critical/high** — job passes.')
      }
      appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${lines.join('\n')}\n`)
    }
  } else {
    for (const w of warnings) {
      console.warn(`OSV warning ${w.level} ${w.id} ${w.package}@${w.version} (${w.lockfile})`)
    }
  }

  return { pass: blocking.length === 0, blocking, warnings }
}

function runRepoDependencyScan() {
  const policy = evaluateOsvDependencyPolicy(
    REPO_LOCKFILES.map((p) => join(repoRoot, p)),
  )
  if (policy.error) {
    console.error(policy.error, policy.detail ?? '')
    process.exit(1)
  }
  const { blocking, warnings } = policy
  console.log(
    `OSV policy: ${blocking.length} blocking (critical/high), ${warnings.length} warning (medium/low/unknown)`,
  )
  if (!policy.pass) {
    for (const b of blocking) {
      console.error(`BLOCKING ${b.level} ${b.id} ${b.package}@${b.version} (${b.lockfile})`)
    }
    process.exit(1)
  }
  console.log('OK repository dependency scan (critical/high policy)')
}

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

  if (
    severityForVuln({ database_specific: { severity: 'MODERATE' } }) !== 'MEDIUM' ||
    severityForVuln({ database_specific: { severity: 'HIGH' } }) !== 'HIGH'
  ) {
    console.error('osv severity mapping regression')
    process.exit(1)
  }
  console.log('OK osv severity label mapping')

  const highDir = join(tmp, 'vuln-high')
  mkdirSync(highDir)
  writeFileSync(
    join(highDir, 'package-lock.json'),
    JSON.stringify(
      {
        name: 'synthetic-high-fixture',
        lockfileVersion: 3,
        requires: true,
        packages: {
          '': { name: 'synthetic-high-fixture', version: '1.0.0' },
          'node_modules/lodash': {
            version: '4.17.4',
            resolved: 'https://registry.npmjs.org/lodash/-/lodash-4.17.4.tgz',
            integrity: 'sha512-ccc==',
          },
        },
      },
      null,
      2,
    ),
    'utf8',
  )
  const highPolicy = evaluateOsvDependencyPolicy([join(highDir, 'package-lock.json')])
  if (highPolicy.pass) {
    console.error('expected critical/high synthetic lockfile to fail policy')
    process.exit(1)
  }
  console.log('OK osv policy fails on critical/high synthetic lockfile')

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

  const scanOnlyEntry = run(process.execPath, [scriptPath, '--repo-dependency-scan-only'], {
    cwd: repoRoot,
    env: { ...process.env, OSV_SCANNER_BIN: osvScannerBin },
  })
  if (!scanOnlyEntry.ok || !scanOnlyEntry.stdout.includes('OK repository dependency scan')) {
    console.error('expected --repo-dependency-scan-only entry path to succeed')
    console.error(scanOnlyEntry.stderr || scanOnlyEntry.stdout)
    process.exit(1)
  }
  console.log('OK --repo-dependency-scan-only entry path')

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

if (process.argv.includes('--repo-dependency-scan')) {
  runRepoDependencyScan()
}