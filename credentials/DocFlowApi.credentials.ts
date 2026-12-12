import type {
	IAuthenticateGeneric,
	ICredentialTestRequest,
	ICredentialType,
	INodeProperties,
} from 'n8n-workflow';

export class DocFlowApi implements ICredentialType {
	name = 'docFlowApi';

	displayName = 'DocFlow API';

	icon = 'file:docflow.svg' as const;

	documentationUrl = 'https://getdocflow.eu/agents';

	properties: INodeProperties[] = [
		{
			displayName: 'API Key',
			name: 'apiKey',
			type: 'string',
			typeOptions: { password: true },
			default: '',
			required: true,
			placeholder: 'df_test_... or df_live_...',
			description:
				'A df_test_ key runs in the test environment ($0, separate data); a df_live_ key sends real documents. No key yet? Self-serve signup, no human needed: POST https://getdocflow.eu/api/v1/signup with {"email": "you@example.com", "agent_name": "my-workflow"} returns a df_test_ key immediately. Human accounts create keys in Settings → API at getdocflow.eu.',
		},
		{
			displayName: 'Base URL',
			name: 'baseUrl',
			type: 'string',
			default: 'https://getdocflow.eu/api/v1',
			description: 'DocFlow API base URL. Leave as-is unless DocFlow tells you otherwise.',
		},
	];

	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: {
			headers: {
				Authorization: '=Bearer {{$credentials.apiKey}}',
			},
		},
	};

	test: ICredentialTestRequest = {
		request: {
			baseURL: '={{$credentials.baseUrl}}',
			url: '/processes',
			method: 'GET',
		},
	};
}
