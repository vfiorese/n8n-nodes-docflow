import { randomUUID } from 'crypto';
import type {
	IDataObject,
	IExecuteFunctions,
	INodeExecutionData,
	INodeType,
	INodeTypeDescription,
} from 'n8n-workflow';
import { NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';
import {
	countPdfPages,
	decryptDocumentBytes,
	defaultSignatureFields,
	docFlowApiRequest,
	encryptDocumentPayload,
	type SignerInput,
} from './GenericFunctions';

export class DocFlow implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'DocFlow',
		name: 'docFlow',
		icon: 'file:docflow.svg',
		group: ['transform'],
		version: 1,
		usableAsTool: true,
		subtitle: '={{$parameter["operation"]}}',
		description:
			'Send documents for e-signature with DocFlow — end-to-end encrypted, pay only per successfully signed document',
		defaults: { name: 'DocFlow' },
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		credentials: [{ name: 'docFlowApi', required: true }],
		properties: [
			{
				displayName: 'Resource',
				name: 'resource',
				type: 'options',
				noDataExpression: true,
				options: [{ name: 'Signing Process', value: 'process' }],
				default: 'process',
			},
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				options: [
					{
						name: 'Cancel',
						value: 'cancel',
						description: 'Cancel an in-flight process (wipes ciphertext immediately)',
						action: 'Cancel a signing process',
					},
					{
						name: 'Create',
						value: 'create',
						description: 'Encrypt a PDF locally and send it for signature',
						action: 'Create a signing process',
					},
					{
						name: 'Download Signed PDF',
						value: 'download',
						description: 'Decrypt and return the delivered signed PDF as binary',
						action: 'Download the signed PDF',
					},
					{
						name: 'Get',
						value: 'get',
						description: 'Get status, signers and hashes of one process',
						action: 'Get a signing process',
					},
					{
						name: 'Get Evidence',
						value: 'evidence',
						description: 'Return the proof record: hashes, signers, timestamps, billing',
						action: 'Get the evidence record',
					},
					{
						name: 'Get Many',
						value: 'getMany',
						description: 'List processes (metadata only)',
						action: 'List signing processes',
					},
					{
						name: 'Remind Signer',
						value: 'remind',
						description: 'Record and send a reminder to a participant',
						action: 'Remind a signer',
					},
					{
						name: 'Replace Signer',
						value: 'replace',
						description: 'Replace a participant who has not acted yet',
						action: 'Replace a signer',
					},
				],
				default: 'create',
			},
			// ---- Create ----
			{
				displayName: 'Title',
				name: 'title',
				type: 'string',
				required: true,
				default: '',
				placeholder: 'NDA — Acme',
				displayOptions: { show: { operation: ['create'] } },
			},
			{
				displayName: 'Input Binary Field',
				name: 'binaryPropertyName',
				type: 'string',
				required: true,
				default: 'data',
				description: 'Binary field holding the PDF to send. It is encrypted inside this n8n instance; DocFlow only receives ciphertext.',
				displayOptions: { show: { operation: ['create'] } },
			},
			{
				displayName: 'Signers (JSON)',
				name: 'signers',
				type: 'json',
				required: true,
				default: '[{"name": "Ana Silva", "email": "ana@example.com"}]',
				description:
					'Array of participants in signing order. Each takes name plus email or phone (international format). Optional role: signer (default), approver, or copy.',
				displayOptions: { show: { operation: ['create'] } },
			},
			{
				displayName: 'Additional Fields',
				name: 'additionalFields',
				type: 'collection',
				placeholder: 'Add Field',
				default: {},
				displayOptions: { show: { operation: ['create'] } },
				options: [
					{
						displayName: 'Add Signature Fields',
						name: 'addSignatureFields',
						type: 'boolean',
						default: true,
						description:
							'Whether to place a signature and date field for each signer at the bottom of the last page',
					},
					{
						displayName: 'Allow AI Summary for Signers',
						name: 'allowAiSummary',
						type: 'boolean',
						default: true,
						description:
							'Whether signers may opt in to the consent-gated AI summary on the signing page (nothing stored)',
					},
					{
						displayName: 'Expires At',
						name: 'expiresAt',
						type: 'dateTime',
						default: '',
						description: 'Deadline; signing links stop working after it',
					},
					{
						displayName: 'Idempotency Key',
						name: 'idempotencyKey',
						type: 'string',
						default: '',
						description:
							'One UUID per logical send. Retrying with the same key returns the original process instead of double-sending. Leave empty to generate one per execution.',
					},
					{
						displayName: 'Language',
						name: 'language',
						type: 'options',
						options: [
							{ name: 'English', value: 'en' },
							{ name: 'Português', value: 'pt' },
							{ name: 'Español', value: 'es' },
						],
						default: 'en',
						description: 'Signing-page language',
					},
					{
						displayName: 'Message',
						name: 'message',
						type: 'string',
						typeOptions: { rows: 3 },
						default: '',
						description: 'General note shown to every participant',
					},
					{
						displayName: 'Reminder Days',
						name: 'reminderDays',
						type: 'number',
						typeOptions: { minValue: 0, maxValue: 30 },
						default: 3,
						description: 'Automatic reminder cadence in idle days (0 = off)',
					},
					{
						displayName: 'Signing Mode',
						name: 'signingMode',
						type: 'options',
						options: [
							{ name: 'Sequential (One at a Time)', value: 'sequential' },
							{ name: 'Parallel (Any Order)', value: 'parallel' },
						],
						default: 'sequential',
					},
				],
			},
			// ---- Get / download / evidence / cancel ----
			{
				displayName: 'Process ID',
				name: 'processId',
				type: 'string',
				required: true,
				default: '',
				placeholder: 'proc_...',
				displayOptions: { show: { operation: ['get', 'download', 'evidence', 'cancel', 'remind', 'replace'] } },
			},
			{
				displayName: 'Document Key',
				name: 'documentKey',
				type: 'string',
				typeOptions: { password: true },
				required: true,
				default: '',
				description:
					'The document_key returned by Create. Needed to decrypt the signed PDF locally — DocFlow cannot read it.',
				displayOptions: { show: { operation: ['download'] } },
			},
			{
				displayName: 'Participant Position',
				name: 'position',
				type: 'number',
				typeOptions: { minValue: 0 },
				required: true,
				default: 0,
				description: '0-based position of the participant in the signing order',
				displayOptions: { show: { operation: ['remind', 'replace'] } },
			},
			{
				displayName: 'New Name',
				name: 'newName',
				type: 'string',
				required: true,
				default: '',
				displayOptions: { show: { operation: ['replace'] } },
			},
			{
				displayName: 'New Email',
				name: 'newEmail',
				type: 'string',
				default: '',
				placeholder: 'name@example.com',
				displayOptions: { show: { operation: ['replace'] } },
			},
			{
				displayName: 'New Phone',
				name: 'newPhone',
				type: 'string',
				default: '',
				placeholder: '+12145550123',
				description: 'International format. Provide email or phone.',
				displayOptions: { show: { operation: ['replace'] } },
			},
		],
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const returnData: INodeExecutionData[] = [];
		const operation = this.getNodeParameter('operation', 0) as string;

		for (let i = 0; i < items.length; i++) {
			try {
				let response: IDataObject;
				if (operation === 'create') {
					const title = this.getNodeParameter('title', i) as string;
					const binaryPropertyName = this.getNodeParameter('binaryPropertyName', i) as string;
					const signersRaw = this.getNodeParameter('signers', i) as string;
					const additional = this.getNodeParameter('additionalFields', i) as IDataObject;
					let signers: SignerInput[];
					try {
						signers = JSON.parse(signersRaw) as SignerInput[];
					} catch {
						throw new NodeOperationError(this.getNode(), 'Signers must be a valid JSON array', { itemIndex: i });
					}
					if (!Array.isArray(signers) || signers.length === 0) {
						throw new NodeOperationError(this.getNode(), 'At least one signer is required', { itemIndex: i });
					}
					const binary = items[i].binary?.[binaryPropertyName];
					if (!binary) {
						throw new NodeOperationError(
							this.getNode(),
							`No binary data in field "${binaryPropertyName}". Feed this node a PDF (for example from Read Binary File or an HTTP Request).`,
							{ itemIndex: i },
						);
					}
					const pdfBuffer = await this.helpers.getBinaryDataBuffer(i, binaryPropertyName);
					const fileName = binary.fileName || 'document.pdf';
					const payload: IDataObject = {
						kind: 'pdf',
						fileName,
						dataB64: pdfBuffer.toString('base64'),
					};
					if (additional.addSignatureFields !== false) {
						payload.fields = defaultSignatureFields(signers, countPdfPages(pdfBuffer));
					}
					const encrypted = encryptDocumentPayload(JSON.stringify(payload));
					const idempotencyKey = String(additional.idempotencyKey || randomUUID());
					const body: IDataObject = {
						title,
						source_type: 'upload',
						file_name: fileName,
						cipher_text: encrypted.cipherText,
						cipher_iv: encrypted.cipherIv,
						key_check: encrypted.keyCheck,
						signers: signers as unknown as IDataObject[],
					};
					if (additional.signingMode) body.signing_mode = additional.signingMode;
					if (additional.language) body.language = additional.language;
					if (additional.message) body.message = additional.message;
					if (additional.expiresAt) body.expires_at = additional.expiresAt;
					if (additional.reminderDays !== undefined) body.reminder_days = additional.reminderDays;
					if (additional.allowAiSummary !== undefined) body.allow_ai_summary = additional.allowAiSummary;
					response = await docFlowApiRequest.call(this, 'POST', '/processes', body, {
						'Idempotency-Key': idempotencyKey,
					});
					// Append the decryption key to each signing link fragment and
					// return it so the workflow can store it. It never goes to DocFlow.
					const links = (response.links as IDataObject[] | undefined) ?? [];
					for (const link of links) {
						if (typeof link.url === 'string' && !link.url.includes('#')) {
							link.url = `${link.url}#k=${encrypted.keyB64Url}`;
						} else if (typeof link.url === 'string' && !link.url.includes('k=')) {
							link.url = `${link.url}?k=${encrypted.keyB64Url}`;
						}
					}
					response.document_key = encrypted.keyB64Url;
					response.idempotency_key = idempotencyKey;
					response._note =
						'Store document_key: it decrypts the signed PDF and DocFlow does not have it. Signing links already carry it in the fragment.';
				} else if (operation === 'getMany') {
					response = await docFlowApiRequest.call(this, 'GET', '/processes');
				} else {
					const processId = encodeURIComponent(this.getNodeParameter('processId', i) as string);
					if (operation === 'get') {
						response = await docFlowApiRequest.call(this, 'GET', `/processes/${processId}`);
					} else if (operation === 'evidence') {
						const full = await docFlowApiRequest.call(this, 'GET', `/processes/${processId}`);
						const proc = (full.proc ?? {}) as IDataObject;
						response = {
							process_id: proc.id,
							title: proc.title,
							status: proc.status,
							environment: proc.environment,
							document_sha256: proc.document_sha256 ?? null,
							content_fingerprint: proc.content_fingerprint ?? null,
							signers: proc.signers ?? [],
							created_at: proc.created_at,
							delivered_at: proc.delivered_at ?? null,
							purge_after: proc.purge_after ?? null,
							billing: full.billing ?? null,
							verify_url: 'https://getdocflow.eu/trust',
						};
					} else if (operation === 'download') {
						const documentKey = this.getNodeParameter('documentKey', i) as string;
						const full = await docFlowApiRequest.call(this, 'GET', `/processes/${processId}`);
						const proc = (full.proc ?? {}) as IDataObject;
						const finalCipher = proc.final_cipher_text as string | undefined;
						const finalIv = proc.final_cipher_iv as string | undefined;
						if (!finalCipher || !finalIv) {
							throw new NodeOperationError(
								this.getNode(),
								`Signed PDF not available (status: ${String(proc.status ?? 'unknown')}). It exists after delivery and for 7 days after; then the ciphertext is purged by design.`,
								{ itemIndex: i },
							);
						}
						const pdfBuffer = decryptDocumentBytes(finalCipher, finalIv, documentKey);
						const binaryData = await this.helpers.prepareBinaryData(
							pdfBuffer,
							`${String(proc.title ?? 'signed')}.pdf`,
							'application/pdf',
						);
						returnData.push({
							json: { process_id: proc.id, status: proc.status, document_sha256: proc.document_sha256 ?? null },
							binary: { data: binaryData },
							pairedItem: { item: i },
						});
						continue;
					} else if (operation === 'cancel') {
						response = await docFlowApiRequest.call(this, 'DELETE', `/processes/${processId}`);
					} else if (operation === 'remind') {
						response = await docFlowApiRequest.call(this, 'POST', `/processes/${processId}/remind`, {
							position: this.getNodeParameter('position', i) as number,
						});
					} else if (operation === 'replace') {
						const signer: IDataObject = { name: this.getNodeParameter('newName', i) as string };
						const email = this.getNodeParameter('newEmail', i) as string;
						const phone = this.getNodeParameter('newPhone', i) as string;
						if (email) signer.email = email;
						if (phone) signer.phone = phone;
						response = await docFlowApiRequest.call(this, 'POST', `/processes/${processId}/replace`, {
							position: this.getNodeParameter('position', i) as number,
							signer,
						});
					} else {
						throw new NodeOperationError(this.getNode(), `Unknown operation: ${operation}`, { itemIndex: i });
					}
				}
				returnData.push({ json: response, pairedItem: { item: i } });
			} catch (error) {
				if (this.continueOnFail()) {
					returnData.push({ json: { error: (error as Error).message }, pairedItem: { item: i } });
					continue;
				}
				throw new NodeOperationError(this.getNode(), error as Error, { itemIndex: i });
			}
		}
		return [returnData];
	}
}
