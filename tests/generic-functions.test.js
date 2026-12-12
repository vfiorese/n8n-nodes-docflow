const { test } = require('node:test');
const assert = require('node:assert');
const { createHmac, createHash } = require('crypto');
const {
	encryptDocumentPayload,
	decryptDocumentPayload,
	decryptDocumentBytes,
	countPdfPages,
	defaultSignatureFields,
	verifyWebhookSignature,
} = require('../dist/nodes/DocFlow/GenericFunctions.js');

test('encrypt/decrypt round-trip matches WebCrypto layout (tag appended)', async () => {
	const payload = JSON.stringify({ kind: 'pdf', fileName: 'nda.pdf', dataB64: 'JVBERi0=' });
	const enc = encryptDocumentPayload(payload);
	assert.strictEqual(decryptDocumentPayload(enc.cipherText, enc.cipherIv, enc.keyB64Url), payload);
	// Decrypt with WebCrypto exactly like the DocFlow signing page does.
	const keyRaw = Buffer.from(enc.keyB64Url, 'base64url');
	const key = await crypto.subtle.importKey('raw', keyRaw, { name: 'AES-GCM' }, false, ['decrypt']);
	const plain = await crypto.subtle.decrypt(
		{ name: 'AES-GCM', iv: Buffer.from(enc.cipherIv, 'base64') },
		key,
		Buffer.from(enc.cipherText, 'base64'),
	);
	assert.strictEqual(new TextDecoder().decode(plain), payload);
	// key_check = first 16 hex of SHA-256(raw key)
	assert.strictEqual(enc.keyCheck, createHash('sha256').update(keyRaw).digest('hex').slice(0, 16));
});

test('decryptDocumentBytes returns raw bytes (final signed PDF)', () => {
	const enc = encryptDocumentPayload('%PDF-1.4 fake');
	assert.strictEqual(decryptDocumentBytes(enc.cipherText, enc.cipherIv, enc.keyB64Url).toString(), '%PDF-1.4 fake');
});

test('countPdfPages and default fields', () => {
	const pdf = Buffer.from('%PDF /Type /Page /Type/Page /Type /Pages /Type /Page', 'latin1');
	assert.strictEqual(countPdfPages(pdf), 3);
	const fields = defaultSignatureFields(
		[{ name: 'Ana', email: 'a@x.com' }, { name: 'Boss', email: 'b@x.com', role: 'approver' }],
		3,
	);
	assert.strictEqual(fields.length, 2); // signer only: signature + date
	assert.strictEqual(fields[0].page, 2);
	assert.strictEqual(fields[0].assignee, 0);
});

test('webhook signature verification (transcript recipe)', () => {
	const secret = 'whsec_transcript_test_only';
	const body = '{"id":"evt_x","event":"process.signed"}';
	const sig = 'sha256=' + createHmac('sha256', secret).update(body).digest('hex');
	assert.ok(verifyWebhookSignature(body, sig, secret));
	assert.ok(!verifyWebhookSignature(body + ' ', sig, secret));
	assert.ok(!verifyWebhookSignature(body, sig, 'wrong'));
	assert.ok(!verifyWebhookSignature(body, '', secret));
});
