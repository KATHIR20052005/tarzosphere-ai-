import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();

test('netlify.toml defines security headers, webhook redirect, and never omits secret keys', () => {
  const toml = fs.readFileSync(path.join(ROOT, 'netlify.toml'), 'utf8');
  assert.match(toml, /Content-Security-Policy/);
  assert.match(toml, /Strict-Transport-Security/);
  assert.match(toml, /X-Content-Type-Options\s*=\s*"nosniff"/);
  assert.match(toml, /Referrer-Policy/);
  assert.match(toml, /Permissions-Policy/);
  assert.match(toml, /frame-ancestors 'none'/);
  assert.match(toml, /from\s*=\s*"\/api\/payment\/webhook"/);
  assert.match(toml, /to\s*=\s*"\/\.netlify\/functions\/webhook"/);

  const omitLine = toml.match(/SECRETS_SCAN_OMIT_KEYS\s*=\s*"([^"]*)"/);
  assert.ok(omitLine, 'SECRETS_SCAN_OMIT_KEYS must be present for public key IDs');
  assert.equal(omitLine[1].includes('SECRET'), false, 'Never omit secret variables');
});

test('public/robots.txt and public/sitemap.xml exist and protect private routes', () => {
  const robots = fs.readFileSync(path.join(ROOT, 'public/robots.txt'), 'utf8');
  assert.match(robots, /Disallow:\s*\/admin/);
  assert.match(robots, /Disallow:\s*\/checkout/);
  assert.match(robots, /Sitemap:\s*https:\/\/tarzoshub\.netlify\.app\/sitemap\.xml/);

  const sitemap = fs.readFileSync(path.join(ROOT, 'public/sitemap.xml'), 'utf8');
  assert.match(sitemap, /https:\/\/tarzoshub\.netlify\.app\/privacy-policy/);
  assert.match(sitemap, /https:\/\/tarzoshub\.netlify\.app\/terms-and-conditions/);
  assert.equal(sitemap.includes('/admin'), false);
  assert.equal(sitemap.includes('/checkout'), false);
});

test('.env.example contains no real Razorpay secret values', () => {
  const envEx = fs.readFileSync(path.join(ROOT, '.env.example'), 'utf8');
  assert.equal(/rzp_live_[A-Za-z0-9]+/.test(envEx), false);
  assert.equal(/rzp_test_[A-Za-z0-9]{10,}/.test(envEx), false);
  assert.match(envEx, /RAZORPAY_KEY_SECRET=/);
  assert.match(envEx, /RAZORPAY_WEBHOOK_SECRET=/);
  assert.match(envEx, /VITE_RAZORPAY_KEY_ID=/);
});
