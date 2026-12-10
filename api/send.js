// Vercel serverless function: receives the website's contact and transfer forms
// and emails them to the pharmacy through Resend (https://resend.com).
//
// Settings (Vercel > Project > Settings > Environment Variables):
//   RESEND_API_KEY  required. Your Resend API key. Never put it in the code.
//   FORM_TO         optional. Who receives the forms. Default: info@nyrxatralph.com
//   FORM_FROM       optional. Sender, on a domain verified in Resend.
//                   Default: "NYRX Website <website@nyrxatralph.com>"

const TO = process.env.FORM_TO || 'info@nyrxatralph.com';
const FROM = process.env.FORM_FROM || 'NYRX Website <website@nyrxatralph.com>';

const CONTACT_SUBJECTS = [
    'General question', 'Delivery', 'Vaccines', 'DMV eye test',
    'Healthcare tech projects', 'Other'
];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function clean(value, max) {
    return String(value == null ? '' : value).replace(/\r\n?/g, '\n').trim().slice(0, max);
}
function oneLine(value, max) {
    return clean(value, max).replace(/\s+/g, ' ');
}
function digits(value) {
    return String(value || '').replace(/\D/g, '');
}
function escapeHtml(value) {
    return String(value)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

// Turns [label, value] rows into a plain-text and an HTML email body.
function render(title, rows, footer) {
    const shown = rows.filter(function (r) { return r[1] !== ''; });
    const text = [title, ''].concat(shown.map(function (r) {
        return r[1].indexOf('\n') === -1 ? r[0] + ': ' + r[1] : r[0] + ':\n' + r[1];
    }));
    if (footer) text.push('', footer);
    const html =
        '<div style="font-family:Arial,sans-serif;font-size:15px;color:#222">' +
        '<h2 style="color:#071F78;margin:0 0 16px">' + escapeHtml(title) + '</h2>' +
        '<table cellpadding="8" style="border-collapse:collapse">' +
        shown.map(function (r) {
            return '<tr><td style="vertical-align:top;font-weight:bold;white-space:nowrap;border-bottom:1px solid #eee">' +
                escapeHtml(r[0]) + '</td><td style="border-bottom:1px solid #eee">' +
                escapeHtml(r[1]).replace(/\n/g, '<br>') + '</td></tr>';
        }).join('') +
        '</table>' +
        (footer ? '<p style="color:#666;font-size:13px;margin-top:16px">' + escapeHtml(footer) + '</p>' : '') +
        '</div>';
    return { text: text.join('\n'), html: html };
}

function buildContact(b) {
    const f = {
        name: oneLine(b.name, 100),
        email: oneLine(b.email, 200),
        phone: oneLine(b.phone, 40),
        subject: oneLine(b.subject, 60),
        message: clean(b.message, 5000)
    };
    if (!f.name || !EMAIL_RE.test(f.email) || CONTACT_SUBJECTS.indexOf(f.subject) === -1 || !f.message) {
        return { error: 'Please fill in all required fields with a valid email.' };
    }
    const body = render('New message from the website', [
        ['Name', f.name], ['Email', f.email], ['Phone', f.phone],
        ['Subject', f.subject], ['Message', f.message]
    ]);
    return {
        subject: 'Website: ' + f.subject + ' - ' + f.name,
        replyTo: f.email,
        text: body.text,
        html: body.html
    };
}

function buildTransfer(b) {
    const f = {
        first: oneLine(b.first, 60),
        last: oneLine(b.last, 60),
        phone: oneLine(b.phone, 40),
        dob: oneLine(b.dob, 10),
        email: oneLine(b.email, 200),
        pharmacy: oneLine(b.pharmacy, 120),
        pharmacyPhone: oneLine(b.pharmacyPhone, 40),
        transferAll: b.transferAll === true,
        meds: clean(b.meds, 3000),
        notes: clean(b.notes, 256),
        consent: b.consent === true
    };
    const dob = /^(\d{4})-(\d{2})-(\d{2})$/.exec(f.dob);
    const ok = f.first && f.last && digits(f.phone).length >= 10 && dob &&
        (f.email === '' || EMAIL_RE.test(f.email)) && f.pharmacy &&
        digits(f.pharmacyPhone).length >= 10 && (f.transferAll || f.meds) && f.consent;
    if (!ok) return { error: 'Please complete all required fields.' };

    const body = render('Prescription transfer request', [
        ['Patient', f.first + ' ' + f.last],
        ['Date of birth', dob[2] + '/' + dob[3] + '/' + dob[1]],
        ['Phone', f.phone],
        ['Email', f.email],
        ['Previous pharmacy', f.pharmacy],
        ['Previous pharmacy phone', f.pharmacyPhone],
        ['Prescriptions', f.transferAll ? 'Transfer all medications' : f.meds],
        ['Notes', f.notes]
    ], 'The patient authorized NYRX at Ralph LLC (DBA Ralph Prescriptions) to contact the previous pharmacy and transfer these prescriptions.');
    return {
        subject: 'Prescription transfer: ' + f.first + ' ' + f.last,
        replyTo: f.email || undefined,
        text: body.text,
        html: body.html
    };
}

module.exports = async function handler(req, res) {
    if (req.method !== 'POST') {
        res.setHeader('Allow', 'POST');
        return res.status(405).json({ ok: false, error: 'Method not allowed.' });
    }

    let b = req.body;
    if (typeof b === 'string') {
        try { b = JSON.parse(b); } catch (e) { b = null; }
    }
    if (!b || typeof b !== 'object') {
        return res.status(400).json({ ok: false, error: 'Invalid request.' });
    }

    // Spam trap: a hidden field that people never see or fill in.
    if (b.website) return res.status(200).json({ ok: true });

    const mail = b.form === 'transfer' ? buildTransfer(b)
        : b.form === 'contact' ? buildContact(b)
        : { error: 'Unknown form.' };
    if (mail.error) return res.status(400).json({ ok: false, error: mail.error });

    if (!process.env.RESEND_API_KEY) {
        console.error('RESEND_API_KEY is not set.');
        return res.status(500).json({ ok: false, error: 'The form is not set up yet.' });
    }

    try {
        const r = await fetch('https://api.resend.com/emails', {
            method: 'POST',
            headers: {
                'Authorization': 'Bearer ' + process.env.RESEND_API_KEY,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                from: FROM,
                to: [TO],
                reply_to: mail.replyTo,
                subject: mail.subject,
                text: mail.text,
                html: mail.html
            })
        });
        if (!r.ok) {
            console.error('Resend error', r.status, await r.text());
            return res.status(502).json({ ok: false, error: 'We could not send your message.' });
        }
        return res.status(200).json({ ok: true });
    } catch (err) {
        console.error('Resend request failed', err);
        return res.status(502).json({ ok: false, error: 'We could not send your message.' });
    }
};

// Exposed for local tests only.
module.exports.buildContact = buildContact;
module.exports.buildTransfer = buildTransfer;
