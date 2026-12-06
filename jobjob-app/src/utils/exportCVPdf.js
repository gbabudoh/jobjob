import { Platform } from 'react-native';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';

const esc = (v) =>
  String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const asArray = (v) => {
  if (Array.isArray(v)) return v;
  if (typeof v === 'string') {
    try {
      const parsed = JSON.parse(v);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
};

function entryBlock(e) {
  const heading = [e.role || e.title || e.qualification, e.company || e.institution]
    .filter(Boolean)
    .map(esc)
    .join(' — ');
  const dates = [e.start, e.end].filter(Boolean).map(esc).join(' – ');
  return `
    <div class="entry">
      <div class="entry-head">
        <strong>${heading || 'Role'}</strong>
        ${dates ? `<span class="dates">${dates}</span>` : ''}
      </div>
      ${e.detail || e.description ? `<p>${esc(e.detail || e.description)}</p>` : ''}
    </div>`;
}

function buildHtml(cv) {
  const experience = asArray(cv.experience);
  const education = asArray(cv.education);
  const skills = asArray(cv.skills);

  return `<!DOCTYPE html>
<html><head><meta charset="utf-8" />
<style>
  * { box-sizing: border-box; }
  body { font-family: -apple-system, 'Helvetica Neue', Arial, sans-serif; color:#0F172A; margin:0; padding:40px 44px; }
  .brand { font-size:11px; letter-spacing:2px; color:#64748B; font-weight:700; }
  .brand b { color:#2563EB; }
  h1 { font-size:27px; margin:6px 0 2px; }
  .contact { color:#475569; font-size:12.5px; }
  hr { border:0; border-top:2px solid #0F172A; margin:18px 0; }
  h2 { font-size:12px; letter-spacing:1.4px; text-transform:uppercase; color:#2563EB; margin:22px 0 8px; }
  p { font-size:12.5px; line-height:1.55; margin:0 0 6px; color:#334155; }
  .entry { margin-bottom:11px; }
  .entry-head { display:flex; justify-content:space-between; font-size:13px; }
  .dates { color:#64748B; font-size:11.5px; white-space:nowrap; padding-left:12px; }
  .skills span { display:inline-block; background:#EFF6FF; color:#1D4ED8; font-size:11.5px;
                 padding:3px 9px; border-radius:99px; margin:0 5px 5px 0; }
  footer { margin-top:34px; border-top:1px solid #E2E8F0; padding-top:9px; font-size:10px; color:#94A3B8; }
</style></head>
<body>
  <div class="brand">JOB<b>JOB</b> CANDIDATE CV</div>
  <h1>${esc(cv.candidate_name || cv.full_name || 'Candidate')}</h1>
  <div class="contact">
    ${[cv.candidate_email || cv.email, cv.phone, cv.location].filter(Boolean).map(esc).join(' &nbsp;•&nbsp; ')}
  </div>
  <hr />

  ${cv.summary ? `<h2>Profile</h2><p>${esc(cv.summary)}</p>` : ''}
  ${experience.length ? `<h2>Experience</h2>${experience.map(entryBlock).join('')}` : ''}
  ${education.length ? `<h2>Education</h2>${education.map(entryBlock).join('')}` : ''}
  ${skills.length ? `<h2>Skills</h2><div class="skills">${skills.map((s) => `<span>${esc(s)}</span>`).join('')}</div>` : ''}

  <footer>
    Exported from JOBJOB on ${new Date().toLocaleDateString()}
    ${cv.job_title ? ` • Applied for: ${esc(cv.job_title)}` : ''}
  </footer>
</body></html>`;
}

/**
 * Renders a candidate CV to PDF and opens the native share sheet.
 * Falls back to the print dialog when sharing is unavailable.
 * @returns {Promise<string>} the generated file URI
 */
export default async function exportCVPdf(cv) {
  const html = buildHtml(cv || {});

  // printToFileAsync has no web implementation: in the browser we hand the
  // document straight to the print dialog, where "Save as PDF" is built in.
  if (Platform.OS === 'web') {
    await Print.printAsync({ html });
    return null;
  }

  const { uri } = await Print.printToFileAsync({ html, base64: false });

  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(uri, {
      mimeType: 'application/pdf',
      UTI: 'com.adobe.pdf',
      dialogTitle: `${cv?.candidate_name || 'Candidate'} — CV`,
    });
  } else {
    await Print.printAsync({ html });
  }
  return uri;
}
