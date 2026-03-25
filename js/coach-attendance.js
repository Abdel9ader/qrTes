/**
 * coach-attendance.js — Coach Attendance System
 * QR-based check-in / check-out with duplicate guard, stats, table, export.
 */

'use strict';

// ═══════════════════════════════════════════════════════════════════
//  STATE
// ═══════════════════════════════════════════════════════════════════
let _qrCode = null;
let _scannerRunning = false;
let _scanCooldown = false;
let _editCoachId = null; // null = add mode, string = edit mode

// ═══════════════════════════════════════════════════════════════════
//  INIT
// ═══════════════════════════════════════════════════════════════════
document.addEventListener('DOMContentLoaded', () => {
    initCoachAttendance();
});

function initCoachAttendance() {
    renderStats();
    renderTable();
    setupFilters();

    // Set today's date as default date filter
    const dateFilter = document.getElementById('ca-date-filter');
    if (dateFilter) {
        dateFilter.value = new Date().toISOString().split('T')[0];
        dateFilter.addEventListener('change', renderTable);
    }

    const coachFilter = document.getElementById('ca-coach-filter');
    if (coachFilter) {
        populateCoachFilter();
        coachFilter.addEventListener('change', renderTable);
    }

    const statusFilter = document.getElementById('ca-status-filter');
    if (statusFilter) statusFilter.addEventListener('change', renderTable);

    // Live clock for stats refresh every 60s
    setInterval(() => { renderStats(); }, 60000);
}

// ═══════════════════════════════════════════════════════════════════
//  STATS CARDS
// ═══════════════════════════════════════════════════════════════════
function renderStats() {
    const coaches = DB.getCoaches();
    const todayLogs = DB.getTodayCoachAttendance();

    const total = coaches.length;
    const presentIds = todayLogs.map(a => a.coachId);
    const present = presentIds.length;
    const checkedOut = todayLogs.filter(a => a.checkOut).length;
    const stillIn = present - checkedOut;
    const absent = total - present;

    setValue('stat-total-coaches', total);
    setValue('stat-present-today', present);
    setValue('stat-checked-out', checkedOut);
    setValue('stat-absent', absent);
    setValue('stat-still-in', stillIn);
}

function setValue(id, v) {
    const el = document.getElementById(id);
    if (el) el.textContent = v;
}

// ═══════════════════════════════════════════════════════════════════
//  QR SCANNER
// ═══════════════════════════════════════════════════════════════════
function startQrScanner() {
    if (_scannerRunning) return;
    _qrCode = new Html5Qrcode('coach-qr-reader');
    const config = { fps: 10, qrbox: { width: 260, height: 260 } };

    _qrCode.start({ facingMode: 'environment' }, config,
        (decoded) => {
            if (_scanCooldown) return;
            _scanCooldown = true;
            setTimeout(() => { _scanCooldown = false; }, 2500);
            processScan(decoded.trim());
        },
        () => { }
    ).then(() => {
        _scannerRunning = true;
        setScannerStatus('ready');
        document.getElementById('btn-start-scanner').style.display = 'none';
        document.getElementById('btn-stop-scanner').style.display = 'inline-flex';
    }).catch(() => {
        setScannerStatus('error');
        showScanResult('error', null, 'تعذّر فتح الكاميرا — تأكد من منح الإذن');
        _qrCode = null;
    });
}

function stopQrScanner() {
    if (_qrCode && _scannerRunning) {
        _qrCode.stop().then(() => { _qrCode.clear(); _qrCode = null; }).catch(() => { _qrCode = null; });
    } else { _qrCode = null; }
    _scannerRunning = false;
    _scanCooldown = false;
    setScannerStatus('idle');
    document.getElementById('btn-start-scanner').style.display = 'inline-flex';
    document.getElementById('btn-stop-scanner').style.display = 'none';
    const reader = document.getElementById('coach-qr-reader');
    if (reader) reader.innerHTML = '';
}

function setScannerStatus(state) {
    const dot = document.getElementById('scan-status-dot');
    const txt = document.getElementById('scan-status-text');
    if (!dot || !txt) return;
    const map = {
        idle:     { color: '#94a3b8',            label: 'في انتظار المسح' },
        ready:    { color: 'var(--gold-primary)', label: '🟡 الكاميرا جاهزة...' },
        scanning: { color: 'var(--info)',          label: '🔵 جارٍ المعالجة...' },
        success:  { color: 'var(--success)',       label: '✅ تم بنجاح' },
        error:    { color: 'var(--danger)',         label: '❌ فشل التسجيل' },
        warn:     { color: 'var(--warning)',        label: '⚠️ تنبيه' },
    };
    const s = map[state] || map.idle;
    dot.style.background = s.color;
    dot.style.boxShadow = state !== 'idle' ? `0 0 8px ${s.color}` : 'none';
    txt.textContent = s.label;
    txt.style.color = s.color;
}

// ═══════════════════════════════════════════════════════════════════
//  CORE SCAN / CHECK-IN-OUT LOGIC
// ═══════════════════════════════════════════════════════════════════
function processScan(rawId) {
    setScannerStatus('scanning');
    const coachId = rawId.replace(/^#/, '');
    const coach = DB.getCoach(coachId);

    if (!coach) {
        playSound('error');
        showScanResult('error', null, `⚠️ لم يتم العثور على مدرب بالرمز: ${rawId}`);
        setScannerStatus('error');
        return;
    }
    if (coach.status !== 'active') {
        playSound('error');
        showScanResult('error', coach, `عضوية المدرب "${coach.name}" غير نشطة`);
        setScannerStatus('error');
        return;
    }

    doCheckInOrOut(coach, 'qr');
}

function doCheckInOrOut(coach, method) {
    const record = DB.getCoachTodayRecord(coach.id);

    if (!record) {
        // First scan today → Check-in
        DB.coachCheckIn(coach.id, coach.name, method);
        playSound('success');
        showScanResult('success', coach, `مرحباً ${coach.name}! تم تسجيل الدخول ✅`);
        setScannerStatus('success');

    } else if (!record.checkOut) {
        // Second scan today → Check-out
        DB.coachCheckOut(coach.id);
        playSound('success');
        showScanResult('checkout', coach, `مع السلامة ${coach.name}! تم تسجيل الخروج 👋`);
        setScannerStatus('success');

    } else {
        // Already checked out
        playSound('error');
        showScanResult('warn', coach, `"${coach.name}" سبق تسجيل دخوله وخروجه اليوم`);
        setScannerStatus('warn');
        return;
    }

    renderStats();
    renderTable();

    clearTimeout(window._scanStatusTimer);
    window._scanStatusTimer = setTimeout(() => {
        if (_scannerRunning) setScannerStatus('ready');
    }, 4000);
}

function showScanResult(type, coach, message) {
    const card = document.getElementById('scan-result-card');
    if (!card) return;
    card.style.display = 'block';
    card.style.animation = 'none';
    void card.offsetWidth;
    card.style.animation = 'fadeIn 0.3s ease';

    const iconEl = document.getElementById('scan-result-icon');
    const nameEl = document.getElementById('scan-result-name');
    const msgEl  = document.getElementById('scan-result-msg');
    const typeEl = document.getElementById('scan-result-type');

    const configs = {
        success:  { icon: 'bx-log-in-circle',  color: 'var(--success)', label: 'تسجيل دخول', bg: 'rgba(16,185,129,0.12)', border: 'rgba(16,185,129,0.3)' },
        checkout: { icon: 'bx-log-out-circle',  color: '#60a5fa',        label: 'تسجيل خروج', bg: 'rgba(96,165,250,0.12)', border: 'rgba(96,165,250,0.3)' },
        warn:     { icon: 'bx-error',           color: 'var(--warning)', label: 'تنبيه',       bg: 'rgba(245,158,11,0.12)', border: 'rgba(245,158,11,0.3)' },
        error:    { icon: 'bx-x-circle',        color: 'var(--danger)',  label: 'خطأ',         bg: 'rgba(239,68,68,0.12)',  border: 'rgba(239,68,68,0.3)' },
    };
    const cfg = configs[type] || configs.error;

    card.style.background = cfg.bg;
    card.style.borderColor = cfg.border;
    if (iconEl) { iconEl.className = `bx ${cfg.icon}`; iconEl.style.color = cfg.color; }
    if (nameEl) nameEl.textContent = coach ? coach.name : '';
    if (msgEl)  msgEl.textContent  = message;
    if (typeEl) { typeEl.textContent = cfg.label; typeEl.style.background = cfg.bg; typeEl.style.color = cfg.color; typeEl.style.border = `1px solid ${cfg.border}`; }

    clearTimeout(window._scanResultTimer);
    window._scanResultTimer = setTimeout(() => { card.style.display = 'none'; }, 6000);
}

// ═══════════════════════════════════════════════════════════════════
//  MANUAL CHECK-IN
// ═══════════════════════════════════════════════════════════════════
function manualCheckin() {
    const input = document.getElementById('manual-coach-id');
    if (!input) return;
    const id = input.value.trim().replace(/^#/, '');
    if (!id) { showToast('يرجى إدخال رمز المدرب', 'error'); return; }

    const coach = DB.getCoach(id);
    if (!coach) { showToast(`لم يتم العثور على مدرب بالرمز: ${id}`, 'error'); return; }

    const record = DB.getCoachTodayRecord(coach.id);
    if (!record) {
        DB.coachCheckIn(coach.id, coach.name, 'manual');
        showToast(`✅ تم تسجيل دخول ${coach.name}`);
    } else if (!record.checkOut) {
        DB.coachCheckOut(coach.id);
        showToast(`👋 تم تسجيل خروج ${coach.name}`, 'warn');
    } else {
        showToast(`"${coach.name}" سبق تسجيل دخوله وخروجه اليوم`, 'warn');
        return;
    }

    input.value = '';
    renderStats();
    renderTable();
    playSound('success');
}

// ═══════════════════════════════════════════════════════════════════
//  TABLE
// ═══════════════════════════════════════════════════════════════════
function setupFilters() { }

function populateCoachFilter() {
    const sel = document.getElementById('ca-coach-filter');
    if (!sel) return;
    const coaches = DB.getCoaches();
    sel.innerHTML = `<option value="">كل المدربين</option>` +
        coaches.map(c => `<option value="${c.id}">${c.name}</option>`).join('');
}

function renderTable() {
    const tbody = document.getElementById('ca-tbody');
    if (!tbody) return;

    const dateVal   = document.getElementById('ca-date-filter')?.value   || '';
    const coachVal  = document.getElementById('ca-coach-filter')?.value  || '';
    const statusVal = document.getElementById('ca-status-filter')?.value || '';

    let logs = DB.getCoachAttendance();
    if (dateVal)   logs = logs.filter(a => a.date === dateVal);
    if (coachVal)  logs = logs.filter(a => a.coachId === coachVal);
    if (statusVal === 'present')  logs = logs.filter(a => !a.checkOut);
    if (statusVal === 'checkedout') logs = logs.filter(a => !!a.checkOut);

    if (!logs.length) {
        tbody.innerHTML = `<tr><td colspan="7" style="text-align:center;padding:40px;color:#94a3b8;">
            <i class='bx bx-calendar-x' style="font-size:32px;display:block;margin-bottom:8px;"></i>
            لا توجد سجلات حضور للفترة المحددة
        </td></tr>`;
        updateSummaryBar(logs);
        return;
    }

    tbody.innerHTML = logs.map(a => {
        const coach = DB.getCoach(a.coachId);
        const specialty = coach ? coach.specialty : '';
        const avatar = coach?.photo
            ? `<img src="${coach.photo}" style="width:34px;height:34px;border-radius:50%;border:2px solid var(--gold-primary);object-fit:cover;">`
            : `<div style="width:34px;height:34px;border-radius:50%;background:linear-gradient(135deg,var(--gold-primary),#B8860B);display:flex;align-items:center;justify-content:center;font-weight:700;font-size:13px;color:#000;">${a.coachName.charAt(0)}</div>`;

        const statusHtml = a.checkOut
            ? `<span class="ca-badge ca-badge-out"><i class='bx bx-log-out'></i> غادر</span>`
            : `<span class="ca-badge ca-badge-in"><i class='bx bx-pulse'></i> حاضر</span>`;

        const dur = a.durationMin != null
            ? `<span style="color:#94a3b8;font-size:12px;">${formatDuration(a.durationMin)}</span>`
            : `<span style="color:#94a3b8;">-</span>`;

        return `<tr>
            <td data-label="المدرب">
                <div style="display:flex;align-items:center;gap:10px;">
                    ${avatar}
                    <div>
                        <div style="font-weight:700;">${a.coachName}</div>
                        <div style="font-size:12px;color:#94a3b8;">${specialty}</div>
                    </div>
                </div>
            </td>
            <td data-label="التاريخ">${a.date}</td>
            <td data-label="وقت الدخول" style="color:var(--success);font-weight:600;">${a.checkIn || '-'}</td>
            <td data-label="وقت الخروج" style="color:#60a5fa;font-weight:600;">${a.checkOut || '<span style="color:#94a3b8;">في الصالة</span>'}</td>
            <td data-label="المدة">${dur}</td>
            <td data-label="الحالة">${statusHtml}</td>
            <td data-label="طريقة التسجيل">
                <span class="badge ${a.method === 'qr' ? 'bg-green-light text-green' : 'bg-blue-light text-blue'}">
                    <i class="bx ${a.method === 'qr' ? 'bx-qr-scan' : 'bx-edit'}"></i>
                    ${a.method === 'qr' ? 'QR' : 'يدوي'}
                </span>
            </td>
        </tr>`;
    }).join('');

    updateSummaryBar(logs);
}

function updateSummaryBar(logs) {
    const el = document.getElementById('ca-summary-bar');
    if (!el) return;
    const total = logs.length;
    const checkedOut = logs.filter(a => a.checkOut).length;
    const present = total - checkedOut;
    el.innerHTML = `<i class='bx bx-info-circle text-gold'></i>
        إجمالي السجلات: <strong>${total}</strong> &nbsp;|&nbsp;
        حاضر الآن: <strong style="color:var(--success);">${present}</strong> &nbsp;|&nbsp;
        غادر: <strong style="color:#60a5fa;">${checkedOut}</strong>`;
}

function formatDuration(min) {
    if (!min && min !== 0) return '-';
    const h = Math.floor(min / 60);
    const m = min % 60;
    if (h > 0) return `${h}س ${m}د`;
    return `${m} دقيقة`;
}

// ═══════════════════════════════════════════════════════════════════
//  EXPORT CSV
// ═══════════════════════════════════════════════════════════════════
function exportCSV() {
    const logs = DB.getCoachAttendance();
    if (!logs.length) { showToast('لا توجد بيانات للتصدير', 'warn'); return; }

    const headers = ['اسم المدرب', 'رمز المدرب', 'التاريخ', 'وقت الدخول', 'وقت الخروج', 'المدة (دقيقة)', 'طريقة التسجيل', 'الحالة'];
    const rows = logs.map(a => [
        a.coachName,
        a.coachId,
        a.date,
        a.checkIn || '',
        a.checkOut || '',
        a.durationMin ?? '',
        a.method === 'qr' ? 'QR Code' : 'يدوي',
        a.checkOut ? 'غادر' : 'حاضر',
    ]);

    const bom = '\uFEFF';
    const csv = bom + [headers, ...rows].map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `coach-attendance-${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('تم تصدير الملف بنجاح ✅');
}

// ═══════════════════════════════════════════════════════════════════
//  MANAGE COACHES MODAL
// ═══════════════════════════════════════════════════════════════════
function openManageCoaches() {
    _editCoachId = null;
    renderCoachesList();
    resetCoachForm();
    document.getElementById('manage-coaches-modal').style.display = 'flex';
}

function closeManageCoaches() {
    document.getElementById('manage-coaches-modal').style.display = 'none';
    stopQrScanner();
}

function renderCoachesList() {
    const container = document.getElementById('coaches-list');
    if (!container) return;
    const coaches = DB.getCoaches();

    if (!coaches.length) {
        container.innerHTML = `<p style="text-align:center;color:#94a3b8;padding:20px;">لا يوجد مدربون مضافون بعد.</p>`;
        return;
    }

    container.innerHTML = coaches.map(c => `
        <div class="coach-card" id="coach-card-${c.id}">
            <div style="display:flex;align-items:center;gap:12px;flex:1;">
                <div style="width:42px;height:42px;border-radius:50%;background:linear-gradient(135deg,var(--gold-primary),#B8860B);display:flex;align-items:center;justify-content:center;font-size:16px;font-weight:700;color:#000;flex-shrink:0;">${c.name.charAt(0)}</div>
                <div>
                    <div style="font-weight:700;font-size:14px;">${c.name}</div>
                    <div style="font-size:12px;color:#94a3b8;">${c.specialty} · ${c.phone || '-'}</div>
                    <div style="font-size:11px;color:#64748b;margin-top:2px;">رمز: ${c.id}</div>
                </div>
            </div>
            <div style="display:flex;gap:8px;align-items:center;flex-shrink:0;">
                <button class="btn-icon" title="عرض QR" onclick="showCoachQR('${c.id}')" style="color:var(--gold-primary);"><i class='bx bx-qr'></i></button>
                <button class="btn-icon" title="تعديل" onclick="editCoach('${c.id}')"><i class='bx bx-edit'></i></button>
                <button class="btn-icon" title="حذف" onclick="deleteCoachConfirm('${c.id}')" style="color:var(--danger);"><i class='bx bx-trash'></i></button>
            </div>
        </div>`).join('');
}

function resetCoachForm() {
    _editCoachId = null;
    document.getElementById('coach-form-title').textContent = 'إضافة مدرب جديد';
    document.getElementById('coach-name-input').value = '';
    document.getElementById('coach-phone-input').value = '';
    document.getElementById('coach-specialty-input').value = '';
    document.getElementById('coach-status-input').value = 'active';
    document.getElementById('btn-save-coach').textContent = 'حفظ المدرب';
    document.getElementById('qr-display-area').style.display = 'none';
}

function editCoach(id) {
    const coach = DB.getCoach(id);
    if (!coach) return;
    _editCoachId = id;
    document.getElementById('coach-form-title').textContent = 'تعديل بيانات المدرب';
    document.getElementById('coach-name-input').value = coach.name;
    document.getElementById('coach-phone-input').value = coach.phone || '';
    document.getElementById('coach-specialty-input').value = coach.specialty || '';
    document.getElementById('coach-status-input').value = coach.status || 'active';
    document.getElementById('btn-save-coach').textContent = 'حفظ التعديلات';
    document.getElementById('qr-display-area').style.display = 'none';
    document.getElementById('coach-name-input').focus();
}

function saveCoach() {
    const name     = document.getElementById('coach-name-input').value.trim();
    const phone    = document.getElementById('coach-phone-input').value.trim();
    const specialty= document.getElementById('coach-specialty-input').value.trim();
    const status   = document.getElementById('coach-status-input').value;

    if (!name) { showToast('اسم المدرب مطلوب', 'error'); return; }

    if (_editCoachId) {
        DB.updateCoach(_editCoachId, { name, phone, specialty, status });
        showToast(`تم تحديث بيانات ${name} ✅`);
    } else {
        DB.addCoach({ name, phone, specialty, status });
        showToast(`تم إضافة المدرب ${name} ✅`);
    }

    renderCoachesList();
    populateCoachFilter();
    renderStats();
    resetCoachForm();
}

function deleteCoachConfirm(id) {
    const coach = DB.getCoach(id);
    if (!coach) return;
    confirmDelete(`حذف المدرب "${coach.name}"؟`, () => {
        DB.deleteCoach(id);
        showToast(`تم حذف المدرب ${coach.name}`);
        renderCoachesList();
        populateCoachFilter();
        renderStats();
        renderTable();
    });
}

// ═══════════════════════════════════════════════════════════════════
//  QR CODE DISPLAY (per coach)
// ═══════════════════════════════════════════════════════════════════
function showCoachQR(coachId) {
    const coach = DB.getCoach(coachId);
    if (!coach) return;

    const area = document.getElementById('qr-display-area');
    const nameEl = document.getElementById('qr-coach-name');
    const container = document.getElementById('qr-code-container');

    area.style.display = 'block';
    if (nameEl) nameEl.textContent = `QR Code — ${coach.name}`;
    if (container) {
        container.innerHTML = ''; // Clear previous
        new QRCode(container, {
            text: coach.id,
            width: 180,
            height: 180,
            colorDark: '#D4AF37',
            colorLight: '#0B1120',
            correctLevel: QRCode.CorrectLevel.H,
        });
    }
    area.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function printCoachQR() {
    const area = document.getElementById('qr-display-area');
    if (!area) return;
    const nameEl = document.getElementById('qr-coach-name');
    const name = nameEl ? nameEl.textContent : 'QR Code';
    const canvas = area.querySelector('canvas');
    const img = area.querySelector('img');
    const src = canvas ? canvas.toDataURL() : (img ? img.src : '');
    if (!src) { showToast('لم يتم توليد الكود بعد', 'warn'); return; }

    const win = window.open('', '_blank');
    win.document.write(`<!DOCTYPE html><html dir="rtl"><head>
        <title>${name}</title>
        <link href="https://fonts.googleapis.com/css2?family=Cairo:wght@600;700&display=swap" rel="stylesheet">
        <style>body{margin:0;display:flex;flex-direction:column;align-items:center;justify-content:center;min-height:100vh;background:#fff;font-family:Cairo,sans-serif;}
        .card{border:2px solid #D4AF37;border-radius:16px;padding:30px;text-align:center;box-shadow:0 4px 20px rgba(0,0,0,0.1);}
        h2{color:#000;margin:0 0 12px;font-size:20px;} img{display:block;} p{color:#555;font-size:13px;margin-top:10px;}</style>
    </head><body>
    <div class="card">
        <h2>🏋️ Royal Gym</h2>
        <div style="font-size:16px;font-weight:700;margin-bottom:12px;">${name}</div>
        <img src="${src}" width="200" height="200">
        <p>امسح الكود لتسجيل الحضور</p>
    </div>
    <script>window.onload=()=>{window.print();}<\/script>
    </body></html>`);
    win.document.close();
}

// ═══════════════════════════════════════════════════════════════════
//  SOUND
// ═══════════════════════════════════════════════════════════════════
function playSound(type) {
    const id = type === 'success' ? 'success-sound' : 'error-sound';
    const audio = document.getElementById(id);
    if (audio && !audio.error) {
        audio.currentTime = 0;
        audio.play().catch(() => _playTone(type));
    } else {
        _playTone(type);
    }
}

function _playTone(type) {
    try {
        const ctx = new (window.AudioContext || window.webkitAudioContext)();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain); gain.connect(ctx.destination);
        if (type === 'success') {
            osc.frequency.setValueAtTime(880, ctx.currentTime);
            osc.frequency.setValueAtTime(1100, ctx.currentTime + 0.1);
            gain.gain.setValueAtTime(0.3, ctx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.4);
            osc.start(); osc.stop(ctx.currentTime + 0.4);
        } else {
            osc.type = 'sawtooth';
            osc.frequency.setValueAtTime(280, ctx.currentTime);
            gain.gain.setValueAtTime(0.25, ctx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
            osc.start(); osc.stop(ctx.currentTime + 0.35);
        }
    } catch (e) { }
}

// ═══════════════════════════════════════════════════════════════════
//  QUICK ACTIONS
// ═══════════════════════════════════════════════════════════════════
function clearTodayFilter() {
    const d = document.getElementById('ca-date-filter');
    if (d) { d.value = ''; }
    renderTable();
}
