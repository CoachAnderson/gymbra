#!/usr/bin/env node
// Gera o par de chaves VAPID usado nas notificações do Gymbra.
// Rode uma vez: node scripts/gerar-chaves-push.js
import crypto from 'node:crypto';

const par = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
const publica = par.publicKey.export({ type: 'spki', format: 'der' }).subarray(26);
const privada = par.privateKey.export({ type: 'pkcs8', format: 'der' }).subarray(36, 68);
const b64 = (b) => Buffer.from(b).toString('base64url');

console.log('\nGuarde estas duas chaves. A pública também vai no .env do site.\n');
console.log('VAPID_PUBLICA =', b64(publica));
console.log('VAPID_PRIVADA =', b64(privada));
console.log('\nNo Supabase:');
console.log('  supabase secrets set VAPID_PUBLICA=' + b64(publica) + ' VAPID_PRIVADA=' + b64(privada) + ' VAPID_CONTATO=mailto:seu@email.com');
console.log('\nNo arquivo .env.local do site:');
console.log('  VITE_VAPID_PUBLICA=' + b64(publica) + '\n');
