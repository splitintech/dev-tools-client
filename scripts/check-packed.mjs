import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build as esbuild } from 'esbuild';
import { chromium } from 'playwright';
import { build as vite } from 'vite';
import { startHost } from './fixtures/host.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const fixture = join(root, 'scripts', 'fixtures', 'consumer');
const temp = realpathSync(mkdtempSync(join(tmpdir(), 'dev-tools-consumer-')));
const reactVersions = ['18.3.1', '19.2.8'];
const sdk = '@splitin/verification-adapter-sdk';
const publicSdkVersion = '0.1.0-beta.0';
const client = '@splitin/dev-tools-client';
const packagePath = name => join('node_modules', name);
const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'));
const pkg = readJson(join(root, 'package.json'));
const sdkTarball = process.env.DEV_TOOLS_HOST_SDK_TARBALL;
const browserPackage = name => [sdk, '@splitin/verification-web', '@splitin/verification-react'].includes(name);
const serverPackages = pkg.bundleDependencies.filter(name => !browserPackage(name));

function npm(args, cwd) {
  const result = spawnSync('npm', args, { cwd, encoding: 'utf8' });
  if (result.error) throw result.error;
  assert.equal(result.status, 0, 'npm ' + args[0] + '\n' + result.stdout + result.stderr);
  return result.stdout;
}

function packClient() {
  const [pack] = JSON.parse(npm(['pack', '--json', '--pack-destination', temp], root));
  for (const name of pkg.bundleDependencies) {
    const manifest = join(packagePath(name), 'package.json');
    assert(pack.files.some(file => file.path === manifest), 'Missing bundled dependency: ' + name);
  }
  const app = readFileSync(join(fixture, 'app.tsx'), 'utf8');
  for (const subpath of Object.keys(pkg.exports)) {
    assert(app.includes("'" + client + subpath.slice(1) + "'"), 'Unexercised export: ' + subpath);
  }
  return { path: join(temp, pack.filename), integrity: pack.integrity };
}

function installConsumer(artifact, reactVersion) {
  const consumer = join(temp, 'react-' + reactVersion);
  mkdirSync(consumer);
  cpSync(fixture, consumer, { recursive: true });
  writeFileSync(join(consumer, 'package.json'), JSON.stringify({ name: 'packed-consumer', private: true, type: 'module' }));
  npm([
    'install', '--strict-peer-deps', '--no-audit', '--no-fund', '--save-exact',
    artifact.path, 'react@' + reactVersion, 'react-dom@' + reactVersion,
    sdkTarball ? sdk + '@file:' + resolve(sdkTarball) : sdk + '@' + publicSdkVersion,
  ], consumer);
  npm(['ls', '--all'], consumer);

  const installed = readJson(join(consumer, 'package-lock.json')).packages;
  const clientPath = packagePath(client);
  const installedClient = installed[clientPath];
  assert.equal(installedClient.integrity, artifact.integrity);
  for (const name of pkg.bundleDependencies) {
    const bundledPackage = installed[join(clientPath, packagePath(name))];
    assert.equal(bundledPackage.version, pkg.dependencies[name]);
    assert.equal(bundledPackage.inBundle, true);
  }
  const hostSdkVersion = installed[packagePath(sdk)].version;
  if (!sdkTarball) assert.equal(hostSdkVersion, publicSdkVersion);
  assert.notEqual(hostSdkVersion, pkg.dependencies[sdk]);
  assert.equal(installed['node_modules/react'].version, reactVersion);
  assert.equal(installed['node_modules/react-dom'].version, reactVersion);

  const hostRequire = createRequire(join(consumer, 'app.tsx'));
  const facadeRequire = createRequire(hostRequire.resolve(client + '/launcher'));
  const viewRequire = createRequire(facadeRequire.resolve('@splitin/verification-react/launcher'));
  assert.notEqual(hostRequire.resolve(sdk), facadeRequire.resolve(sdk));
  assert.equal(viewRequire.resolve(sdk), facadeRequire.resolve(sdk));
  for (const peer of ['react', 'react/jsx-runtime', 'react-dom']) {
    assert.equal(viewRequire.resolve(peer), hostRequire.resolve(peer));
  }
  console.log('Clean packed install with React ' + reactVersion + ' and host SDK ' + hostSdkVersion);
  return consumer;
}

function checkBundle(modules) {
  for (const id of modules) {
    assert(!serverPackages.some(name => id.includes('/' + name + '/')), 'Server package leaked into browser bundle: ' + id);
  }
}

async function buildConsumer(consumer, bundler) {
  const dist = join(consumer, bundler);
  if (bundler === 'esbuild') {
    const bundle = await esbuild({
      absWorkingDir: consumer,
      entryPoints: ['app.tsx'],
      outdir: dist,
      bundle: true,
      format: 'esm',
      platform: 'browser',
      define: { 'process.env.NODE_ENV': '"production"' },
      metafile: true,
    });
    checkBundle(Object.keys(bundle.metafile.inputs));
    const html = readFileSync(join(consumer, 'index.html'), 'utf8')
      .replace('/app.tsx', '/app.js')
      .replace('</head>', '<link rel="stylesheet" href="/app.css">\n  </head>');
    writeFileSync(join(dist, 'index.html'), html);
  } else {
    await vite({
      root: consumer,
      configFile: false,
      logLevel: 'warn',
      plugins: [{
        name: 'check-browser-boundary',
        generateBundle() { checkBundle([...this.getModuleIds()]); },
      }],
      build: { outDir: dist, reportCompressedSize: false },
    });
  }
  return dist;
}

async function signIn(page, fixtureHost, account) {
  await page.getByLabel('Account').fill(account);
  await page.getByLabel('Password').fill(fixtureHost.password(account));
  await page.getByRole('button', { name: 'Sign in' }).click();
}

async function showStatus(page, status) {
  await page.getByText('Status: ' + status, { exact: true }).waitFor();
}

async function runJourney(browser, dist) {
  const host = await startHost(dist);
  const owner = await browser.newContext();
  const other = await browser.newContext();
  owner.setDefaultTimeout(10_000);
  other.setDefaultTimeout(10_000);
  const errors = [];
  for (const context of [owner, other]) {
    context.on('page', page => page.on('pageerror', error => errors.push(error.message)));
  }
  const releaseRetries = host.holdRetries();

  try {
    const page = await owner.newPage();
    const basePath = '/api/cases/case-review';
    await page.goto(host.origin);
    await signIn(page, host, 'owner');
    await showStatus(page, 'manual review required');
    const [cookie] = await owner.cookies();
    assert.equal(cookie.httpOnly, true);
    assert.equal(cookie.sameSite, 'Strict');

    await page.getByRole('button', { name: 'Open verification' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.waitFor();
    assert(await dialog.getByRole('button', { name: 'Retry', exact: true }).isDisabled());
    assert.equal(await dialog.evaluate(element => getComputedStyle(element).paddingTop), '16px');
    assert.equal(await dialog.getByRole('button', { name: 'Check status' }).evaluate(
      element => getComputedStyle(element).minHeight,
    ), '44px');
    await dialog.getByRole('button', { name: 'Pause verification and close' }).click();
    await dialog.waitFor({ state: 'hidden' });
    await page.getByRole('button', { name: 'Open verification' }).click();

    host.decide('failed');
    await dialog.getByRole('button', { name: 'Check status' }).click();
    await showStatus(page, 'failed');

    const secondTab = await owner.newPage();
    await secondTab.goto(host.origin);
    await showStatus(secondTab, 'failed');

    const retry = dialog.getByRole('button', { name: 'Retry', exact: true });
    const firstRequest = host.nextRetry();
    const firstResponse = page.waitForResponse(response => response.url().endsWith(basePath + '/retry'));
    await retry.click();
    const [firstKey] = await firstRequest;
    assert(await retry.isDisabled());
    await retry.evaluate(button => button.click());
    assert(await dialog.getByRole('button', { name: 'Check status' }).isDisabled());

    const secondRequest = host.nextRetry();
    const secondResponse = secondTab.waitForResponse(response => response.url().endsWith(basePath + '/retry'));
    await secondTab.getByRole('button', { name: 'Retry verification' }).click();
    const [secondKey] = await secondRequest;
    assert.equal(firstKey, 'retry-attempt-review-1');
    assert.equal(secondKey, firstKey);
    releaseRetries();
    const [response, replay] = await Promise.all([firstResponse, secondResponse]);
    assert.equal(response.status(), 200);
    assert.equal(replay.status(), 200);
    const retried = await response.json();
    assert.deepEqual(await replay.json(), retried);
    assert.equal(retried.attemptId, 'attempt-review-2');
    assert.equal(host.retryDecisions(), 1);
    await showStatus(page, 'processing');
    await showStatus(secondTab, 'processing');
    assert(await retry.isDisabled());

    host.decide('verified');
    await dialog.getByRole('button', { name: 'Check status' }).click();
    await showStatus(page, 'verified');
    await page.reload();
    await showStatus(page, 'verified');
    const rejected = await owner.request.post(host.origin + basePath + '/retry', {
      headers: { 'Idempotency-Key': 'retry-after-terminal' },
    });
    assert.equal(rejected.status(), 409);
    assert.deepEqual(await rejected.json(), { error: 'retry_not_allowed' });
    assert.equal(host.retryDecisions(), 1);

    const otherPage = await other.newPage();
    await otherPage.goto(host.origin);
    await signIn(otherPage, host, 'other');
    await otherPage.getByRole('heading', { name: 'Case unavailable' }).waitFor();
    const denied = await other.request.get(host.origin + basePath);
    assert.equal(denied.status(), 404);
    assert.deepEqual(await denied.json(), { error: 'case_unavailable' });
    const deniedRetry = await other.request.post(host.origin + basePath + '/retry', {
      headers: { 'Idempotency-Key': firstKey },
    });
    assert.equal(deniedRetry.status(), 404);
    assert.deepEqual(await deniedRetry.json(), { error: 'case_unavailable' });
    assert.equal(await otherPage.getByRole('region', { name: 'Verification status' }).count(), 0);

    await page.getByRole('button', { name: 'Open verification' }).click();
    host.expireSession('owner');
    const expiredResponse = page.waitForResponse(response => response.url().endsWith(basePath));
    await dialog.getByRole('button', { name: 'Check status' }).click();
    assert.equal((await expiredResponse).status(), 401);
    await page.getByRole('heading', { name: 'Sign in to view verification' }).waitFor();
    await dialog.waitFor({ state: 'hidden' });
    assert.equal(await page.getByRole('region', { name: 'Verification status' }).count(), 0);
    await signIn(page, host, 'owner');
    await showStatus(page, 'verified');

    await page.goto(host.origin + '/?case=case-expiring');
    await showStatus(page, 'manual review required');
    host.advance(60_000);
    await page.reload();
    await showStatus(page, 'expired');
    assert(await page.getByRole('button', { name: 'Retry verification' }).isDisabled());
    assert.deepEqual(errors, [], 'Uncaught browser error');
  } catch (error) {
    for (const page of owner.pages()) console.error('Fixture page:', await page.locator('main').innerText());
    if (errors.length) console.error('Uncaught browser errors:', errors);
    throw error;
  } finally {
    releaseRetries();
    await Promise.all([owner.close(), other.close()]);
    await host.close();
  }
}

let browser;
try {
  const artifact = packClient();
  console.log('Packed artifact integrity ' + artifact.integrity);
  browser = await chromium.launch({ executablePath: process.env.DEV_TOOLS_CHROMIUM_PATH });
  for (const version of reactVersions) {
    const consumer = installConsumer(artifact, version);
    for (const bundler of ['esbuild', 'vite']) {
      const dist = await buildConsumer(consumer, bundler);
      await runJourney(browser, dist);
      console.log('Passed authenticated Chromium journey with React ' + version + ' and ' + bundler);
    }
  }
} finally {
  await browser?.close();
  rmSync(temp, { recursive: true, force: true });
}
