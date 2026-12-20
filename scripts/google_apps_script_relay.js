/**
 * West Coast Plant Project (plantproject.ca) — Unified Google Apps Script Relay
 * ==============================================================================
 * Handles BOTH:
 *   1. Newsletter Delivery Relay (`action: "send_newsletter"`) via Gmail (`willismdr@gmail.com`)
 *      with rich HTML formatting, `{{name}}` merge tags, and automatic unsubscribe footer.
 *   2. Live Plant Orders & Pre-Orders Webhook (`action: "create_order"` or default POST)
 *      with strict 10-column alignment so partial pre-orders never shift columns in the
 *      `Orders` tab of `Orders & Live Plant Inventory - Plant Project`.
 *
 * HOW TO DEPLOY (2 Minutes, $0 Cost):
 *   1. Open your Google Sheet:
 *      https://docs.google.com/spreadsheets/d/12S16fvsWjiFUpMcNTCKxtb3L1iVf_pIdgHeBHiZn-4g/edit
 *   2. Click Extensions -> Apps Script.
 *   3. Paste this entire file into `Code.gs` and click Save.
 *   4. Click Deploy -> New deployment -> Select type: Web app.
 *      - Execute as: Me (willismdr@gmail.com)
 *      - Who has access: Anyone
 *   5. Copy the Web App URL (`https://script.google.com/macros/s/.../exec`) and set it as
 *      `GMAIL_RELAY_WEBHOOK_URL` in Cloudflare Pages / Workers (or paste it into the
 *      Admin Newsletter Studio settings on `plantproject.ca/admin/users`).
 */

const SPREADSHEET_ID = '12S16fvsWjiFUpMcNTCKxtb3L1iVf_pIdgHeBHiZn-4g';
const SENDER_NAME = 'West Coast Plant Project';
const REPLY_TO_EMAIL = 'willismdr@gmail.com';
const SITE_URL = 'https://www.plantproject.ca';

// Optional shared secret: if you set `RELAY_SECRET` in Cloudflare env vars, set it here too.
const RELAY_SECRET = '209c644f2161167ce93fc4c2e7842f78';

function doPost(e) {
  try {
    const rawBody = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    const payload = JSON.parse(rawBody);

    if (RELAY_SECRET && payload.secret !== RELAY_SECRET) {
      return jsonResponse({ ok: false, error: 'Unauthorized relay secret' }, 401);
    }

    const action = (payload.action || 'create_order').toLowerCase();

    if (action === 'send_newsletter') {
      return handleSendNewsletter(payload);
    }

    return handleCreateOrder(payload);
  } catch (err) {
    return jsonResponse({ ok: false, error: String(err) });
  }
}

function doGet(e) {
  const action = (e && e.parameter && e.parameter.action) ? e.parameter.action : 'health';
  if (action === 'inventory') {
    return handleGetInventory();
  }
  return jsonResponse({
    ok: true,
    service: 'West Coast Plant Project Apps Script Relay (Newsletter + Orders)',
    remainingDailyQuota: MailApp.getRemainingDailyQuota()
  });
}

/**
 * 1. NEWSLETTER DELIVERY RELAY (Rich HTML + Merge Tags + Unsubscribe Footer)
 */
function handleSendNewsletter(payload) {
  const subject = String(payload.subject || '').trim();
  const preheader = String(payload.preheader || '').trim();
  const htmlContent = String(payload.html || payload.body || '').trim();
  const recipients = Array.isArray(payload.recipients) ? payload.recipients : [];

  if (!subject || !htmlContent) {
    return jsonResponse({ ok: false, error: 'Missing subject or HTML body' });
  }
  if (recipients.length === 0) {
    return jsonResponse({ ok: false, error: 'No recipients provided' });
  }

  let sentCount = 0;
  const errors = [];

  for (let i = 0; i < recipients.length; i++) {
    const r = recipients[i];
    const email = String((typeof r === 'string' ? r : r.email) || '').trim();
    const fullName = String((typeof r === 'object' && r.name ? r.name : 'Gardener') || 'Gardener').trim();
    const firstName = fullName.split(' ')[0] || 'Gardener';

    if (!email || email.indexOf('@') === -1) {
      continue;
    }

    // Personalize {{name}} and {{first_name}} tokens
    const personalizedSubject = subject
      .replace(/\{\{\s*first_name\s*\}\}/gi, firstName)
      .replace(/\{\{\s*name\s*\}\}/gi, fullName);

    const personalizedBody = htmlContent
      .replace(/\{\{\s*first_name\s*\}\}/gi, firstName)
      .replace(/\{\{\s*name\s*\}\}/gi, fullName)
      .replace(/\{\{\s*email\s*\}\}/gi, email);

    const wrappedHtml = buildBrandedEmailHtml(personalizedSubject, preheader, personalizedBody, email);
    const plainText = wrappedHtml
      .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/p>/gi, '\n\n')
      .replace(/<[^>]+>/g, '')
      .replace(/\n{3,}/g, '\n\n')
      .trim();

    try {
      GmailApp.sendEmail(email, personalizedSubject, plainText, {
        name: SENDER_NAME,
        replyTo: payload.replyTo || REPLY_TO_EMAIL,
        htmlBody: wrappedHtml
      });
      sentCount++;
    } catch (sendErr) {
      errors.push({ email: email, error: String(sendErr) });
    }
  }

  return jsonResponse({
    ok: true,
    provider: 'gmail_apps_script_relay',
    sentCount: sentCount,
    totalRequested: recipients.length,
    remainingDailyQuota: MailApp.getRemainingDailyQuota(),
    errors: errors
  });
}

function buildBrandedEmailHtml(subject, preheader, innerHtml, recipientEmail) {
  const unsubUrl = SITE_URL + '/dashboard/settings?unsubscribe=' + encodeURIComponent(recipientEmail);
  const hiddenPreheader = preheader
    ? '<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">' + preheader + '</div>'
    : '';

  return (
    '<!DOCTYPE html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"></head>' +
    '<body style="margin:0;padding:24px 12px;background-color:#f4f7f4;font-family:-apple-system,BlinkMacSystemFont,\'Segoe UI\',Roboto,Helvetica,Arial,sans-serif;color:#1b2620;">' +
    hiddenPreheader +
    '<div style="max-width:640px;margin:0 auto;background:#ffffff;border-radius:14px;overflow:hidden;border:1px solid #d8e2dc;box-shadow:0 4px 14px rgba(0,0,0,0.05);">' +
      '<div style="background:#1b4332;color:#ecfdf5;padding:20px 28px;">' +
        '<a href="' + SITE_URL + '" style="color:#ecfdf5;text-decoration:none;font-size:20px;font-weight:700;">🌿 West Coast Plant Project</a>' +
        '<div style="font-size:12px;color:#a7f3d0;margin-top:4px;">BC Native Plants, Garden Planners &amp; Surrey Royal Heights Seed &amp; Book Library</div>' +
      '</div>' +
      '<div style="padding:28px;line-height:1.65;font-size:15px;color:#1b2620;">' +
        innerHtml +
      '</div>' +
      '<div style="background:#f8faf8;border-top:1px solid #e2e8e4;padding:18px 28px;font-size:12px;color:#526358;line-height:1.5;">' +
        '<div><strong>West Coast Plant Project</strong> • Royal Heights Seed &amp; Book Library (11531 97 Ave, Surrey, BC)</div>' +
        '<div style="margin-top:6px;">' +
          '<a href="' + SITE_URL + '" style="color:#1b4332;text-decoration:underline;">Visit Website</a> • ' +
          '<a href="' + SITE_URL + '/this-week.html" style="color:#1b4332;text-decoration:underline;">This Week in the Garden</a> • ' +
          '<a href="' + SITE_URL + '/orders.html" style="color:#1b4332;text-decoration:underline;">Live Plant Orders</a> • ' +
          '<a href="' + unsubUrl + '" style="color:#6b7280;text-decoration:underline;">Manage Newsletter Preferences / Unsubscribe</a>' +
        '</div>' +
      '</div>' +
    '</div></body></html>'
  );
}

/**
 * 2. LIVE PLANT ORDERS WEBHOOK (Strict 10-Column Alignment)
 * Columns A-J: Order_ID | Order_Date | Customer_Name | Contact | Item_Name | Qty | Total_CAD | Payment_Method | Status | Notes
 */
function handleCreateOrder(payload) {
  const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  const sheet = ss.getSheetByName('Orders');
  if (!sheet) {
    return jsonResponse({ ok: false, error: 'Orders sheet not found' });
  }

  const customerName = String(payload.Customer_Name || payload.customerName || payload.name || '').trim();
  const contact = String(payload.Contact || payload.contact || payload.email || payload.phone || '').trim();
  const itemName = String(payload.Item_Name || payload.itemName || payload.item || '').trim();
  const qty = Number(payload.Qty || payload.qty || payload.quantity || 1) || 1;
  const totalCad = Number(payload.Total_CAD || payload.totalCad || payload.total || 0) || 0;

  // Reject blank/empty ghost submissions so they never create shifted rows
  if (!customerName || !contact || !itemName) {
    return jsonResponse({
      ok: false,
      error: 'Customer_Name, Contact, and Item_Name are required.'
    });
  }

  const orderId = String(payload.Order_ID || payload.orderId || ('WCPP-' + Math.floor(10000 + Math.random() * 90000)));
  const orderDate = String(payload.Order_Date || payload.orderDate || Utilities.formatDate(new Date(), 'America/Vancouver', 'yyyy-MM-dd HH:mm'));
  const paymentMethod = String(payload.Payment_Method || payload.paymentMethod || 'Interac e-Transfer');
  const status = String(payload.Status || payload.status || 'Pending e-Transfer');
  const notes = String(payload.Notes || payload.notes || '');

  // Strictly append all 10 columns in exact A-J order
  sheet.appendRow([
    orderId,
    orderDate,
    customerName,
    contact,
    itemName,
    qty,
    totalCad,
    paymentMethod,
    status,
    notes
  ]);

  return jsonResponse({
    ok: true,
    orderId: orderId,
    appendedColumns: 10
  });
}

function handleGetInventory() {
  const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  const sheet = ss.getSheetByName('Inventory');
  if (!sheet) {
    return jsonResponse({ ok: false, error: 'Inventory sheet not found' });
  }
  const rows = sheet.getDataRange().getValues();
  const headers = rows[0];
  const items = [];
  for (let i = 1; i < rows.length; i++) {
    const obj = {};
    for (let j = 0; j < headers.length; j++) {
      obj[headers[j]] = rows[i][j];
    }
    items.push(obj);
  }
  return jsonResponse({ ok: true, items: items });
}

function jsonResponse(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}