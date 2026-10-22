type Config = Record<string, string | undefined>;

/**
 * Plain-text internal notification to the brokerage mailbox over Zoho Mail.
 * Recipient is server-configured only (CONSUMER_NOTICE_AGENT_EMAIL /
 * ADMIN_EMAIL) — callers can never choose it. Mirrors the hardened flow in
 * lib/consumer-notice-delivery.ts; errors never include provider payloads.
 */
export async function sendAgentNotification(
    input: { subject: string; lines: string[] },
    config: Config = process.env,
    request: typeof fetch = fetch
) {
    const required = ['ZOHO_CLIENT_ID', 'ZOHO_CLIENT_SECRET', 'ZOHO_REFRESH_TOKEN', 'ZOHO_ACCOUNT_ID'];
    if (required.some(key => !config[key])) throw new Error('Notification mail connection is unavailable');
    const recipient = config.CONSUMER_NOTICE_AGENT_EMAIL || config.ADMIN_EMAIL || 'ben@housingpa.com';
    const sender = config.ZOHO_FROM_ADDRESS || 'ben@housingpa.com';
    if (!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(recipient)) throw new Error('Invalid agent mailbox configuration');

    const jsonRequest = async (url: string, options: RequestInit) => {
        const response = await request(url, { ...options, signal: AbortSignal.timeout(15000) });
        const result = await response.json();
        if (!response.ok || result.error || (result.status && Number(result.status.code) !== 200)) {
            throw new Error(`Notification mail service failed (HTTP ${response.status})`);
        }
        return result;
    };

    const auth = await jsonRequest('https://accounts.zoho.com/oauth/v2/token', {
        method: 'POST',
        body: new URLSearchParams({
            grant_type: 'refresh_token',
            client_id: config.ZOHO_CLIENT_ID!,
            client_secret: config.ZOHO_CLIENT_SECRET!,
            refresh_token: config.ZOHO_REFRESH_TOKEN!
        })
    });
    if (!auth.access_token) throw new Error('Notification mail authentication failed');

    const result = await jsonRequest(
        `https://mail.zoho.com/api/accounts/${encodeURIComponent(config.ZOHO_ACCOUNT_ID!)}/messages`,
        {
            method: 'POST',
            headers: { Authorization: `Zoho-oauthtoken ${auth.access_token}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({
                fromAddress: `SellerAI <${sender}>`,
                toAddress: recipient,
                subject: input.subject.replace(/[\r\n]/g, ' ').slice(0, 200),
                mailFormat: 'plaintext',
                content: input.lines.join('\n')
            })
        }
    );
    if (!result.data?.messageId) throw new Error('Notification mail acceptance could not be confirmed');
    return { messageId: String(result.data.messageId), recipient };
}
