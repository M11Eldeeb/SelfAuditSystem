import "server-only";
import { getMailStatus, sendMail } from "@/lib/gmail";
import { cxDocLabel, fmtWhen, type CxRequest } from "./constants";

// The complaint e-mails: to the advisor when a case is sent or returned (the team member in Cc), to the team member when
// the advisor answers. Each has a button that opens the case in the portal. A mail problem never breaks the action.

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

type CaseInfo = { case_no: string; title: string | null; vin: string | null; plate: string | null; model: string | null; due_at: string; requests: CxRequest[]; branchName: string | null };

function html(o: { heading: string; intro: string; c: CaseInfo; note?: string | null; noteTitle?: string; button: string; link: string; signer: string }) {
  const rows = [
    ["Complaint no.", o.c.case_no],
    ["Subject", o.c.title ?? ""],
    ["Branch", o.c.branchName ?? ""],
    ["Vehicle", [o.c.model, o.c.plate, o.c.vin].filter(Boolean).join(" · ")],
    ["Answer by", fmtWhen(o.c.due_at)],
  ].filter(([, v]) => v);
  const reqs = o.c.requests
    .map((r) => `<tr><td style="padding:6px 10px;border-top:1px solid #eee;font-weight:700;white-space:nowrap">WIP ${esc(r.wip)}</td><td style="padding:6px 10px;border-top:1px solid #eee">${r.fix && Object.keys(r.fix).length ? Object.entries(r.fix).map(([d, f]) => `<b style="color:#c4121a">To correct - ${esc(cxDocLabel(d))}:</b> ${esc(f.reason)}`).join("<br>") : `${esc(r.docs.map(cxDocLabel).join(", ") || "-")}${r.note ? `<br><span style="color:#6e6e73">${esc(r.note)}</span>` : ""}`}</td></tr>`)
    .join("");
  return `<div style="background:#f5f5f7;padding:24px 12px;font-family:Segoe UI,Arial,sans-serif;color:#1d1d1f">
<table role="presentation" width="100%" style="max-width:600px;margin:0 auto;background:#fff;border-radius:14px;overflow:hidden;border-collapse:collapse">
<tr><td style="background:#1d1d1f;color:#fff;padding:18px 24px;font-size:18px;font-weight:700">${esc(o.heading)}</td></tr>
<tr><td style="padding:20px 24px 8px;font-size:14px;line-height:1.55">${o.intro}</td></tr>
<tr><td style="padding:4px 24px"><table role="presentation" width="100%" style="border-collapse:collapse;font-size:13px">${rows.map(([k, v]) => `<tr><td style="padding:4px 0;color:#6e6e73;width:120px">${esc(k)}</td><td style="padding:4px 0;font-weight:600">${esc(v)}</td></tr>`).join("")}</table></td></tr>
${reqs ? `<tr><td style="padding:12px 24px 4px"><div style="font-size:13px;font-weight:700;margin-bottom:4px">Documents needed</div><table role="presentation" width="100%" style="border-collapse:collapse;font-size:13px;background:#fafafa;border-radius:8px">${reqs}</table></td></tr>` : ""}
${o.note ? `<tr><td style="padding:12px 24px 4px;font-size:13px"><div style="font-weight:700;margin-bottom:4px">${esc(o.noteTitle ?? "Note")}</div><div style="white-space:pre-wrap;background:#fff8e6;border-radius:8px;padding:10px 12px">${esc(o.note)}</div></td></tr>` : ""}
<tr><td style="padding:20px 24px"><a href="${esc(o.link)}" style="display:inline-block;background:#c4121a;color:#fff;text-decoration:none;font-weight:700;padding:12px 22px;border-radius:10px">${esc(o.button)}</a></td></tr>
<tr><td style="padding:0 24px 22px;font-size:13px;color:#3a3a3c">Best regards,<br><b>${esc(o.signer)}</b><br>MG Complaints Team</td></tr>
</table></div>`;
}

async function send(kind: string, to: string[], cc: string[], subject: string, text: string, body: string, sentBy: string | null) {
  try {
    if (!to.length || !(await getMailStatus())) return;
    const r = await sendMail({ kind, to, cc: cc.filter((e) => !to.includes(e)), subject, text, html: body, sentBy });
    if (!r.ok) console.error(`Complaint mail (${kind}) failed:`, r.error);
  } catch (e) {
    console.error(`Complaint mail (${kind}) failed:`, e instanceof Error ? e.message : e);
  }
}

/** To the advisor (team member in Cc): a new case, or a case returned for more. */
export async function mailAdvisor(o: { returned: boolean; c: CaseInfo; to: string; advisorName: string; cc: string[]; note: string | null; link: string; by: string; userId: string }) {
  const first = o.advisorName.trim().split(/\s+/)[0] || "colleague";
  const subject = `${o.returned ? "Returned - " : ""}Customer complaint ${o.c.case_no}${o.c.plate ? ` - ${o.c.plate}` : ""} - documents needed`;
  const intro = o.returned
    ? `Dear ${esc(first)},<br>The complaint below was <b>returned</b> to you. Please read the note, add what is missing and submit it again in the portal.`
    : `Dear ${esc(first)},<br>We received the customer complaint below. Please open it in the portal, attach the documents requested for each WIP (photos with the camera or files) and write your reply.`;
  const text = `${o.returned ? "Returned complaint" : "New customer complaint"} ${o.c.case_no}\nAnswer by: ${fmtWhen(o.c.due_at)}\n${o.c.requests.map((r) => (r.fix && Object.keys(r.fix).length ? Object.entries(r.fix).map(([d, f]) => `WIP ${r.wip} - correct ${cxDocLabel(d)}: ${f.reason}`).join("\n") : `WIP ${r.wip}: ${r.docs.map(cxDocLabel).join(", ")}`)).join("\n")}\n${o.note ? `\nNote: ${o.note}\n` : ""}\nOpen in the portal: ${o.link}\n\n${o.by}\nMG Complaints Team`;
  await send(o.returned ? "complaint-returned" : "complaint-new", [o.to], o.cc, subject, text, html({ heading: o.returned ? "Complaint returned to you" : "New customer complaint", intro, c: o.c, note: o.note, noteTitle: o.returned ? "Why it was returned" : "From the complaints team", button: "Open the complaint", link: o.link, signer: o.by }), o.userId);
}

/** To the team member who opened the case: the advisor answered. */
export async function mailTeam(o: { c: CaseInfo; to: string; advisorName: string; files: number; note: string | null; link: string; userId: string }) {
  const subject = `Answered - customer complaint ${o.c.case_no}${o.c.plate ? ` - ${o.c.plate}` : ""}`;
  const intro = `${esc(o.advisorName)} answered the complaint below with <b>${o.files} file${o.files === 1 ? "" : "s"}</b>. Open it to review, download the evidence, then close or return it.`;
  const text = `${o.advisorName} answered complaint ${o.c.case_no} (${o.files} files).\n${o.note ? `Reply: ${o.note}\n` : ""}\nOpen: ${o.link}`;
  await send("complaint-answered", [o.to], [], subject, text, html({ heading: "Complaint answered", intro, c: o.c, note: o.note, noteTitle: "The advisor's reply", button: "Review the complaint", link: o.link, signer: "MG Warranty portal" }), o.userId);
}
