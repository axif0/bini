#!/usr/bin/env node
import { webcrypto } from 'node:crypto';

const password = process.argv[2];
if (!password || password.length < 6) {
  console.error('Usage: node scripts/hash-password.mjs "<your-admin-password>"');
  process.exit(1);
}

const salt = webcrypto.getRandomValues(new Uint8Array(16));
const iterations = 100_000;
const key = await webcrypto.subtle.importKey(
  'raw',
  new TextEncoder().encode(password),
  'PBKDF2',
  false,
  ['deriveBits']
);
const bits = await webcrypto.subtle.deriveBits(
  { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
  key,
  256
);

const toHex = (arr) => Array.from(arr).map((b) => b.toString(16).padStart(2, '0')).join('');
console.log(`pbkdf2_sha256$${iterations}$${toHex(salt)}$${toHex(new Uint8Array(bits))}`);

