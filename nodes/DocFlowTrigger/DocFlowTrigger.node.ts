import type {
	IDataObject,
	INodeType,
	INodeTypeDescription,
	IWebhookFunctions,
	IWebhookResponseData,
} from 'n8n-workflow';
import { NodeConnectionTypes } from 'n8n-workflow';
import { verifyWebhookSignature } from '../DocFlow/GenericFunctions';

const EVENTS = [
	'process.sent',
	'process.opened',
	'process.signed',
	'process.approved',
	'process.completed',
	'process.delivered',
	'process.declined',
	'process.expired',
	'process.cancelled',
	'process.purged',
	'process.reminder',
];

export class DocFlowTrigger implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'DocFlow Trigger',
		name: 'docFlowTrigger',
		icon: 'file:docflow.svg',
		group: ['trigger'],
		version: 1,
		subtitle: '={{$parameter["events"].join(", ")}}',
		description: 'Starts the workflow when a DocFlow signing process changes state (webhook)',
		defaults: { name: 'DocFlow Trigger' },
		inputs: [],
		outputs: [NodeConnectionTypes.Main],
		webhooks: [
			{
				name: 'default',
				httpMethod: 'POST',
				responseMode: 'onReceived',
				path: 'docflow',
			},
		],
		properties: [
			{
				displayName:
					'Copy this node\'s Production URL into DocFlow Settings → Webhooks at getdocflow.eu. Deliveries are HMAC-SHA256 signed, retried up to 6 times with the same deterministic event ID (dedupe on ID), and carry metadata + hashes only — never document content or keys.',
				name: 'notice',
				type: 'notice',
				default: '',
			},
			{
				displayName: 'Events',
				name: 'events',
				type: 'multiOptions',
				options: EVENTS.map((event) => ({ name: event, value: event })),
				default: ['process.delivered', 'process.declined', 'process.expired'],
				description: 'Which DocFlow events start this workflow. Empty = all events.',
			},
			{
				displayName: 'Webhook Secret',
				name: 'webhookSecret',
				type: 'string',
				typeOptions: { password: true },
				default: '',
				placeholder: 'whsec_...',
				description:
					'Your signing secret from DocFlow Settings → Webhooks. When set, deliveries with a bad x-docflow-signature are rejected. Strongly recommended.',
			},
		],
	};

	// DocFlow has no webhook-registration API: the user pastes this node's
	// Production URL into DocFlow Settings → Webhooks (see notice above).
	// Lifecycle methods are therefore intentional no-ops.
	webhookMethods = {
		default: {
			async checkExists(this: import('n8n-workflow').IHookFunctions): Promise<boolean> {
				return true;
			},
			async create(this: import('n8n-workflow').IHookFunctions): Promise<boolean> {
				return true;
			},
			async delete(this: import('n8n-workflow').IHookFunctions): Promise<boolean> {
				return true;
			},
		},
	};

	async webhook(this: IWebhookFunctions): Promise<IWebhookResponseData> {
		const body = this.getBodyData() as IDataObject;
		const headers = this.getHeaderData() as IDataObject;
		const secret = this.getNodeParameter('webhookSecret', '') as string;
		if (secret) {
			const request = this.getRequestObject() as unknown as { rawBody?: Buffer | string };
			const rawBody =
				typeof request.rawBody === 'string'
					? request.rawBody
					: Buffer.isBuffer(request.rawBody)
						? request.rawBody.toString('utf8')
						: JSON.stringify(body);
			const signature = String(headers['x-docflow-signature'] ?? '');
			if (!verifyWebhookSignature(rawBody, signature, secret)) {
				return { webhookResponse: { status: 401, body: 'Invalid signature' } };
			}
		}
		const events = this.getNodeParameter('events', []) as string[];
		const event = String(body.event ?? headers['x-docflow-event'] ?? '');
		if (events.length > 0 && event && !events.includes(event)) {
			return { webhookResponse: { status: 200, body: 'Ignored event' } };
		}
		return {
			workflowData: [
				[
					{
						json: {
							...body,
							event_id: String(headers['x-docflow-event-id'] ?? body.id ?? ''),
							attempt: Number(headers['x-docflow-attempt'] ?? 1),
						},
					},
				],
			],
		};
	}
}
