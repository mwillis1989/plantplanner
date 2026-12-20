import type { AuthBindings } from "./auth";

export type NewsletterRecipient = {
  email: string;
  name?: string | null;
};

export type NewsletterProvider = "auto" | "resend" | "gmail_relay";

export type NewsletterSendRequest = {
  subject: string;
  preheader?: string;
  html: string;
  replyTo?: string;
  provider?: NewsletterProvider;
  relayUrl?: string;
  recipients: NewsletterRecipient[];
};

export type RecipientSendResult = {
  email: string;
  name: string;
  status: "sent" | "failed";
  provider: "resend" | "gmail_relay";
  id?: string;
  error?: string;
};

export type NewsletterSendResponse = {
  ok: boolean;
  providerUsed: "resend" | "gmail_relay" | "none";
  fallbackReason?: string;
  sentCount: number;
  failedCount: number;
  results: RecipientSendResult[];
  error?: string;
};

const SITE_URL = "https://www.plantproject.ca";
const DEFAULT_REPLY_TO = "willismdr@gmail.com";
const RESEND_FROM = "West Coast Plant Project <newsletter@plantproject.ca>";

function escapeAttr(val: string): string {
  return val
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export function personalizeTemplate(
  template: string,
  recipient: NewsletterRecipient,
): string {
  const fullName = (recipient.name || "Gardener").trim() || "Gardener";
  const firstName = fullName.split(/\s+/)[0] || "Gardener";
  const email = (recipient.email || "").trim();

  return template
    .replace(/\{\{\s*first_name\s*\}\}/gi, firstName)
    .replace(/\{\{\s*name\s*\}\}/gi, fullName)
    .replace(/\{\{\s*email\s*\}\}/gi, email);
}

export function buildBrandedEmailHtml(params: {
  subject: string;
  preheader?: string;
  bodyHtml: string;
  recipientEmail: string;
  referralCode?: string;
}): string {
  const { subject, preheader = "", bodyHtml, recipientEmail, referralCode } = params;
  const unsubUrl = `${SITE_URL}/dashboard/profile?unsubscribe=1&email=${encodeURIComponent(recipientEmail)}`;
  const referralUrl =
    referralCode && referralCode.trim()
      ? `${SITE_URL}/?ref=${encodeURIComponent(referralCode.trim())}`
      : `${SITE_URL}/settings/billing#referrals`;
  const safePreheader = escapeAttr(preheader);
  const safeSubject = escapeAttr(subject);

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${safeSubject}</title>
</head>
<body style="margin:0;padding:0;background-color:#f4f7f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1f2937;">
  ${
    safePreheader
      ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;mso-hide:all;">${safePreheader}</div>`
      : ""
  }
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f4f7f5;padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellspacing="0" cellpadding="0" style="max-width:600px;width:100%;background-color:#ffffff;border-radius:12px;overflow:hidden;border:1px solid #d8e5dd;">
          <tr>
            <td style="background-color:#1b4332;padding:24px 28px;color:#ecfdf5;">
              <div style="font-size:20px;font-weight:700;letter-spacing:-0.01em;color:#ecfdf5;">West Coast Plant Project</div>
              <div style="font-size:13px;color:#b7e4c7;margin-top:4px;">Surrey &amp; BC Native Plants &bull; Ecological Gardening</div>
            </td>
          </tr>
          <tr>
            <td style="padding:28px;font-size:15px;line-height:1.65;color:#1f2937;">
              ${bodyHtml}
            </td>
          </tr>
          <tr>
            <td style="background-color:#f0f7f3;padding:20px 28px;border-top:1px solid #d8f3dc;font-size:12px;line-height:1.6;color:#4b5563;">
              <div style="margin-bottom:10px;">
                <a href="${SITE_URL}" style="color:#1b4332;font-weight:600;text-decoration:none;">Home</a> &nbsp;&bull;&nbsp;
                <a href="${SITE_URL}/plant-planner.html" style="color:#1b4332;font-weight:600;text-decoration:none;">Native Explorer</a> &nbsp;&bull;&nbsp;
                <a href="${SITE_URL}/garden.html" style="color:#1b4332;font-weight:600;text-decoration:none;">Garden Bed Planner</a> &nbsp;&bull;&nbsp;
                <a href="${SITE_URL}/orders.html" style="color:#1b4332;font-weight:600;text-decoration:none;">Live Orders</a>
              </div>
              <div style="margin-bottom:10px;padding:10px 12px;background-color:#ffffff;border:1px solid #d8f3dc;border-radius:8px;color:#374151;">
                P.S. Know a fellow gardener who'd love Plant Project Pro? <a href="${referralUrl}" style="color:#1b4332;font-weight:700;text-decoration:underline;">Share your referral link</a> for $3 CAD off a month (50% off) when they subscribe—stack two for a free month, or bank it toward your next annual renewal.
              </div>
              <div>
                You are receiving this email because you subscribed to updates from West Coast Plant Project (Surrey, BC).
                <br />
                <a href="${unsubUrl}" style="color:#2d6a4f;text-decoration:underline;">1-Click Unsubscribe</a>
              </div>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

async function sendViaResend(params: {
  apiKey: string;
  subject: string;
  preheader: string;
  html: string;
  replyTo: string;
  recipients: NewsletterRecipient[];
}): Promise<{ ok: boolean; results: RecipientSendResult[]; error?: string }> {
  const { apiKey, subject, preheader, html, replyTo, recipients } = params;

  const messages = recipients.map((r) => {
    const personalizedSubject = personalizeTemplate(subject, r);
    const personalizedBody = personalizeTemplate(html, r);
    const wrappedHtml = buildBrandedEmailHtml({
      subject: personalizedSubject,
      preheader,
      bodyHtml: personalizedBody,
      recipientEmail: r.email,
    });
    return {
      from: RESEND_FROM,
      to: [r.email],
      reply_to: replyTo,
      subject: personalizedSubject,
      html: wrappedHtml,
    };
  });

  if (messages.length === 1) {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(messages[0]),
    });
    const data = (await res.json().catch(() => ({}))) as {
      id?: string;
      message?: string;
      error?: string;
    };
    if (!res.ok) {
      const errMsg = data.message || data.error || `Resend HTTP ${res.status}`;
      return {
        ok: false,
        error: errMsg,
        results: [
          {
            email: recipients[0].email,
            name: recipients[0].name || "Gardener",
            status: "failed",
            provider: "resend",
            error: errMsg,
          },
        ],
      };
    }
    return {
      ok: true,
      results: [
        {
          email: recipients[0].email,
          name: recipients[0].name || "Gardener",
          status: "sent",
          provider: "resend",
          id: data.id,
        },
      ],
    };
  }

  // Batch send (Resend supports up to 100 per batch)
  const results: RecipientSendResult[] = [];
  for (let i = 0; i < messages.length; i += 100) {
    const chunk = messages.slice(i, i + 100);
    const chunkRecipients = recipients.slice(i, i + 100);
    const res = await fetch("https://api.resend.com/emails/batch", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(chunk),
    });
    const data = (await res.json().catch(() => ({}))) as {
      data?: Array<{ id?: string }>;
      message?: string;
      error?: string;
    };
    if (!res.ok) {
      const errMsg = data.message || data.error || `Resend batch HTTP ${res.status}`;
      for (const r of chunkRecipients) {
        results.push({
          email: r.email,
          name: r.name || "Gardener",
          status: "failed",
          provider: "resend",
          error: errMsg,
        });
      }
      return { ok: false, error: errMsg, results };
    }
    chunkRecipients.forEach((r, idx) => {
      results.push({
        email: r.email,
        name: r.name || "Gardener",
        status: "sent",
        provider: "resend",
        id: data.data?.[idx]?.id,
      });
    });
  }

  return { ok: true, results };
}

async function sendViaGmailRelay(params: {
  relayUrl: string;
  secret?: string;
  subject: string;
  preheader: string;
  html: string;
  replyTo: string;
  recipients: NewsletterRecipient[];
}): Promise<{ ok: boolean; results: RecipientSendResult[]; error?: string }> {
  const { relayUrl, secret, subject, preheader, html, replyTo, recipients } = params;

  const res = await fetch(relayUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      action: "send_newsletter",
      secret: secret || "",
      subject,
      preheader,
      html,
      replyTo,
      recipients: recipients.map((r) => ({
        email: r.email,
        name: r.name || "Gardener",
      })),
    }),
  });

  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    error?: string;
    sentCount?: number;
    errors?: Array<{ email?: string; error?: string }>;
  };

  if (!res.ok || data.ok === false) {
    const errMsg = data.error || `Gmail Relay HTTP ${res.status}`;
    return {
      ok: false,
      error: errMsg,
      results: recipients.map((r) => ({
        email: r.email,
        name: r.name || "Gardener",
        status: "failed",
        provider: "gmail_relay",
        error: errMsg,
      })),
    };
  }

  const errorMap = new Map<string, string>();
  if (Array.isArray(data.errors)) {
    for (const e of data.errors) {
      if (e.email) errorMap.set(e.email.toLowerCase(), e.error || "Send failed");
    }
  }

  const results: RecipientSendResult[] = recipients.map((r) => {
    const err = errorMap.get(r.email.toLowerCase());
    if (err) {
      return {
        email: r.email,
        name: r.name || "Gardener",
        status: "failed",
        provider: "gmail_relay",
        error: err,
      };
    }
    return {
      email: r.email,
      name: r.name || "Gardener",
      status: "sent",
      provider: "gmail_relay",
    };
  });

  return { ok: true, results };
}

export async function sendNewsletter(
  env: AuthBindings,
  req: NewsletterSendRequest,
): Promise<NewsletterSendResponse> {
  const subject = (req.subject || "").trim();
  const preheader = (req.preheader || "").trim();
  const html = (req.html || "").trim();
  const replyTo = (req.replyTo || DEFAULT_REPLY_TO).trim() || DEFAULT_REPLY_TO;
  const provider: NewsletterProvider = req.provider || "auto";
  const relayUrl = (req.relayUrl || env.GMAIL_RELAY_WEBHOOK_URL || "").trim();

  const validRecipients = (req.recipients || [])
    .map((r) => ({
      email: (r.email || "").trim(),
      name: (r.name || "Gardener").trim() || "Gardener",
    }))
    .filter((r) => r.email.includes("@"));

  if (!subject || !html) {
    return {
      ok: false,
      providerUsed: "none",
      sentCount: 0,
      failedCount: validRecipients.length,
      results: [],
      error: "Subject and HTML body are required.",
    };
  }
  if (validRecipients.length === 0) {
    return {
      ok: false,
      providerUsed: "none",
      sentCount: 0,
      failedCount: 0,
      results: [],
      error: "At least one valid recipient is required.",
    };
  }

  const hasResendKey = Boolean(env.RESEND_API_KEY && env.RESEND_API_KEY.trim());
  let fallbackReason: string | undefined;

  if (provider === "resend" || (provider === "auto" && hasResendKey)) {
    if (!hasResendKey) {
      return {
        ok: false,
        providerUsed: "none",
        sentCount: 0,
        failedCount: validRecipients.length,
        results: [],
        error: "RESEND_API_KEY is not configured.",
      };
    }

    try {
      const resendRes = await sendViaResend({
        apiKey: env.RESEND_API_KEY!.trim(),
        subject,
        preheader,
        html,
        replyTo,
        recipients: validRecipients,
      });
      if (resendRes.ok) {
        const sentCount = resendRes.results.filter((r) => r.status === "sent").length;
        return {
          ok: true,
          providerUsed: "resend",
          sentCount,
          failedCount: resendRes.results.length - sentCount,
          results: resendRes.results,
        };
      }
      if (provider === "resend") {
        return {
          ok: false,
          providerUsed: "resend",
          sentCount: 0,
          failedCount: validRecipients.length,
          results: resendRes.results,
          error: resendRes.error,
        };
      }
      fallbackReason = `Resend failed (${resendRes.error}); fell back to Gmail Relay.`;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (provider === "resend") {
        return {
          ok: false,
          providerUsed: "resend",
          sentCount: 0,
          failedCount: validRecipients.length,
          results: validRecipients.map((r) => ({
            email: r.email,
            name: r.name,
            status: "failed",
            provider: "resend",
            error: msg,
          })),
          error: msg,
        };
      }
      fallbackReason = `Resend error (${msg}); fell back to Gmail Relay.`;
    }
  } else if (provider === "auto" && !hasResendKey) {
    fallbackReason = "RESEND_API_KEY not configured; using Gmail Relay.";
  }

  // Gmail Relay (direct or fallback)
  if (!relayUrl) {
    return {
      ok: false,
      providerUsed: "none",
      fallbackReason,
      sentCount: 0,
      failedCount: validRecipients.length,
      results: validRecipients.map((r) => ({
        email: r.email,
        name: r.name,
        status: "failed",
        provider: "gmail_relay",
        error: "Gmail Relay Webhook URL is not configured.",
      })),
      error:
        "No delivery provider is configured. Set RESEND_API_KEY or configure the Google Apps Script Gmail Relay URL in Delivery Config.",
    };
  }

  try {
    const relayRes = await sendViaGmailRelay({
      relayUrl,
      secret: env.RELAY_SECRET,
      subject,
      preheader,
      html,
      replyTo,
      recipients: validRecipients,
    });
    const sentCount = relayRes.results.filter((r) => r.status === "sent").length;
    return {
      ok: relayRes.ok,
      providerUsed: "gmail_relay",
      fallbackReason,
      sentCount,
      failedCount: relayRes.results.length - sentCount,
      results: relayRes.results,
      error: relayRes.error,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      providerUsed: "gmail_relay",
      fallbackReason,
      sentCount: 0,
      failedCount: validRecipients.length,
      results: validRecipients.map((r) => ({
        email: r.email,
        name: r.name,
        status: "failed",
        provider: "gmail_relay",
        error: msg,
      })),
      error: msg,
    };
  }
}
