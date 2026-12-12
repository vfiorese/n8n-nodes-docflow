import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from 'crypto';
import type { IDataObject, IExecuteFunctions, IHttpRequestMethods } from 'n8n-workflow';
import { NodeApiError } from 'n8n-workflow';

/**
 * DocFlow is end-to-end encrypted: the API only ever receives ciphertext.
 * This node therefore encrypts the document locally (inside your n8n
 * instance) with a fresh AES-256-GCM key per process. The key is never
 * sent to DocFlow — it rides in the signing link's URL fragment, and this
 * node returns it in the output so your workflow can store it (you need it
 * later to decrypt the signed PDF).
 */

export interface EncryptedDocument {
	cipherText: string; // base64
	cipherIv: string; // base64
	keyB64Url: string; // link fragment only
	keyCheck: string; // first 16 hex of SHA-256(raw key)
}

export function encryptDocumentPayload(payloadJson: string): EncryptedDocument {
	const key = randomBytes(32);
	const iv = randomBytes(12);
	const cipher = createCipheriv('aes-256-gcm', key, iv);
	const encrypted = Buffer.concat([cipher.update(payloadJson, 'utf8'), cipher.final()]);
	const tag = cipher.getAuthTag();
	// WebCrypto AES-GCM appends the 16-byte tag to the ciphertext; match that.
	const cipherText = Buffer.concat([encrypted, tag]).toString('base64');
	return {
		cipherText,
		cipherIv: iv.toString('base64'),
		keyB64Url: key.toString('base64url'),
		keyCheck: createHash('sha256').update(key).digest('hex').slice(0, 16),
	};
}

export function decryptDocumentBytes(cipherTextB64: string, cipherIvB64: string, keyB64Url: string): Buffer {
	const key = Buffer.from(keyB64Url, 'base64url');
	const data = Buffer.from(cipherTextB64, 'base64');
	const tag = data.subarray(data.length - 16);
	const encrypted = data.subarray(0, data.length - 16);
	const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(cipherIvB64, 'base64'));
	decipher.setAuthTag(tag);
	return Buffer.concat([decipher.update(encrypted), decipher.final()]);
}

export function decryptDocumentPayload(cipherTextB64: string, cipherIvB64: string, keyB64Url: string): string {
	return decryptDocumentBytes(cipherTextB64, cipherIvB64, keyB64Url).toString('utf8');
}

/** Rough PDF page count (counts /Type /Page objects) for field placement. */
export function countPdfPages(pdf: Buffer): number {
	const text = pdf.toString('latin1');
	const matches = text.match(/\/Type\s*\/Page(?![a-zA-Z])/g);
	return Math.max(1, matches ? matches.length : 1);
}

export interface SignerInput {
	name: string;
	email?: string;
	phone?: string;
	role?: 'signer' | 'approver' | 'copy';
}

/** Default signature + date fields stacked at the bottom of the last page. */
export function defaultSignatureFields(signers: SignerInput[], pageCount: number): IDataObject[] {
	const fields: IDataObject[] = [];
	signers.forEach((signer, index) => {
		if ((signer.role ?? 'signer') !== 'signer') return;
		const y = Math.max(0.02, 0.88 - index * 0.09);
		fields.push({
			id: `sig-${index}`,
			type: 'signature',
			assignee: index,
			required: true,
			label: 'Signature',
			page: pageCount - 1,
			x: 0.08,
			y,
			w: 0.34,
			h: 0.055,
		});
		fields.push({
			id: `date-${index}`,
			type: 'sign_date',
			assignee: index,
			required: true,
			label: 'Date of signing',
			page: pageCount - 1,
			x: 0.55,
			y,
			w: 0.2,
			h: 0.055,
		});
	});
	return fields;
}

export async function docFlowApiRequest(
	this: IExecuteFunctions,
	method: IHttpRequestMethods,
	endpoint: string,
	body?: IDataObject,
	headers?: IDataObject,
): Promise<IDataObject> {
	const credentials = await this.getCredentials('docFlowApi');
	const baseUrl = String(credentials.baseUrl || 'https://getdocflow.eu/api/v1').replace(/\/$/, '');
	try {
		return (await this.helpers.httpRequestWithAuthentication.call(this, 'docFlowApi', {
			method,
			url: `${baseUrl}${endpoint}`,
			body,
			headers: { 'Content-Type': 'application/json', ...(headers ?? {}) },
			json: true,
		})) as IDataObject;
	} catch (error) {
		throw new NodeApiError(this.getNode(), error as never);
	}
}

/** Verify a DocFlow webhook delivery: x-docflow-signature = sha256=HMAC(body). */
export function verifyWebhookSignature(rawBody: string, signatureHeader: string, secret: string): boolean {
	if (!secret || !signatureHeader) return false;
	const expected = 'sha256=' + createHmac('sha256', secret).update(rawBody, 'utf8').digest('hex');
	const a = Buffer.from(expected);
	const b = Buffer.from(signatureHeader.trim());
	return a.length === b.length && timingSafeEqual(a, b);
}
