import "server-only";

type Mail = { to: string; subject: string; text: string; html: string };

/**
 * Sends through Resend when RESEND_API_KEY is set. Without it (local dev), the message is logged
 * and the caller still gets the link to share another way, e.g. WhatsApp.
 */
export async function sendEmail(mail: Mail): Promise<boolean> {
  const key = process.env.RESEND_API_KEY;
  if (!key) {
    console.info(`[email not sent: no RESEND_API_KEY] to=${mail.to} subject="${mail.subject}"\n${mail.text}`);
    return false;
  }
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: process.env.EMAIL_FROM ?? "Eventflix <onboarding@resend.dev>", ...mail }),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) console.error(`Resend error ${res.status}: ${await res.text()}`);
  return res.ok;
}

const shell = (title: string, body: string, cta: string, href: string) => `
<div style="background:#0e0e12;padding:32px 16px;font-family:Inter,Arial,sans-serif;color:#f5f5f7">
  <div style="max-width:480px;margin:0 auto;background:#17171e;border-radius:8px;padding:32px">
    <div style="font-family:'Bebas Neue',Impact,sans-serif;font-size:32px;letter-spacing:2px;color:#e9b949">EVENTFLIX</div>
    <div style="height:2px;background:#e9b949;margin:4px 0 1px"></div><div style="height:1px;background:#c9184a"></div>
    <h1 style="font-size:22px;margin:24px 0 8px">${title}</h1>
    <p style="color:#a1a1aa;line-height:1.5">${body}</p>
    <a href="${href}" style="display:inline-block;margin-top:16px;background:#c9184a;color:#f5f5f7;padding:12px 20px;border-radius:4px;font-weight:600;text-decoration:none">${cta}</a>
  </div>
</div>`;

export function inviteEmail(to: string, inviterName: string, link: string): Mail {
  const body = `${inviterName} invited you to Eventflix, our family's home for wedding and function photos and videos. The link works once and expires in 7 days.`;
  return {
    to,
    subject: `${inviterName} invited you to Eventflix`,
    text: `${body}\n\nSet up your account: ${link}`,
    html: shell("You're invited", body, "Set up my account", link),
  };
}

export function resetEmail(to: string, link: string): Mail {
  const body =
    "Someone asked to reset your Eventflix password. If it was you, use the button below within 1 hour. If not, you can ignore this email.";
  return {
    to,
    subject: "Reset your Eventflix password",
    text: `${body}\n\n${link}`,
    html: shell("Reset your password", body, "Choose a new password", link),
  };
}
