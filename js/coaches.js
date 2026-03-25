/**
 * coaches.js — Coaches Management CRUD + Profile
 */

document.addEventListener('DOMContentLoaded', () => {
    if (document.getElementById('coaches-tbody')) renderCoachesTable();
    if (document.getElementById('add-coach-form'))  initAddCoachForm();
    if (document.getElementById('coach-profile-section')) initCoachProfile();
});

// ══════════════════════════════════════════════════════════════════
//  COACHES LIST
// ══════════════════════════════════════════════════════════════════
function renderCoachesTable(filter = '', statusFilter = '') {
    const tbody = document.getElementById('coaches-tbody');
    if (!tbody) return;

    let coaches = DB.getCoaches();
    if (filter) {
        const q = filter.toLowerCase();
        coaches = coaches.filter(c =>
            c.name.toLowerCase().includes(q) ||
            c.id.toLowerCase().includes(q) ||
            (c.phone || '').includes(q) ||
            (c.specialty || '').toLowerCase().includes(q)
        );
    }
    if (statusFilter) coaches = coaches.filter(c => c.status === statusFilter);

    if (!coaches.length) {
        tbody.innerHTML = `<tr><td colspan="6" style="text-align:center;padding:40px;color:#94a3b8;">
            <i class='bx bx-user-x' style="font-size:32px;display:block;margin-bottom:8px;"></i>
            لا يوجد مدربون مطابقون للبحث
        </td></tr>`;
        return;
    }

    tbody.innerHTML = coaches.map(c => {
        const avatar = c.photo
            ? `<img src="${c.photo}" style="width:38px;height:38px;border-radius:50%;border:2px solid var(--gold-primary);object-fit:cover;">`
            : `<div style="width:38px;height:38px;border-radius:50%;background:linear-gradient(135deg,var(--gold-primary),#B8860B);display:flex;align-items:center;justify-content:center;font-weight:700;font-size:15px;color:#000;">${c.name.charAt(0)}</div>`;

        const statusHtml = c.status === 'active'
            ? `<span class="status-badge status-active">نشط</span>`
            : `<span class="status-badge status-expired">غير نشط</span>`;

        // Today attendance
        const todayRec = DB.getCoachTodayRecord(c.id);
        let today = `<span style="color:#94a3b8;font-size:12px;">غائب</span>`;
        if (todayRec && !todayRec.checkOut) today = `<span style="color:var(--success);font-size:12px;"><i class='bx bx-check-circle'></i> في الصالة</span>`;
        else if (todayRec && todayRec.checkOut) today = `<span style="color:#60a5fa;font-size:12px;"><i class='bx bx-log-out'></i> غادر</span>`;

        return `<tr>
            <td data-label="المدرب">
                <div style="display:flex;align-items:center;gap:10px;">
                    ${avatar}
                    <div>
                        <div style="font-weight:700;">${c.name}</div>
                        <div style="font-size:11px;color:#64748b;">${c.id}</div>
                    </div>
                </div>
            </td>
            <td data-label="التخصص">${c.specialty || '-'}</td>
            <td data-label="الهاتف" dir="ltr">${c.phone || '-'}</td>
            <td data-label="الحالة">${statusHtml}</td>
            <td data-label="اليوم">${today}</td>
            <td data-label="إجراءات">
                <div class="action-btns">
                    <button class="btn-icon" title="الملف الشخصي" onclick="viewCoach('${c.id}')"><i class='bx bx-show'></i></button>
                    <button class="btn-icon" title="QR Code" onclick="showCoachQRModal('${c.id}')" style="color:var(--gold-primary);"><i class='bx bx-qr'></i></button>
                    <button class="btn-icon text-blue" title="تعديل" onclick="editCoachNav('${c.id}')"><i class='bx bx-edit-alt'></i></button>
                    <button class="btn-icon text-red" title="حذف" onclick="deleteCoachAction('${c.id}')"><i class='bx bx-trash'></i></button>
                </div>
            </td>
        </tr>`;
    }).join('');
}

function viewCoach(id) {
    sessionStorage.setItem('viewCoachId', id);
    window.location.href = 'coach-profile.html';
}

function editCoachNav(id) {
    sessionStorage.setItem('editCoachId', id);
    window.location.href = 'add-coach.html';
}

function deleteCoachAction(id) {
    const c = DB.getCoach(id);
    if (!c) return;
    confirmDelete(`هل تريد حذف المدرب "${c.name}"؟`, () => {
        DB.deleteCoach(id);
        renderCoachesTable();
        showToast('تم حذف المدرب', 'error');
    });
}

// Search & filter
document.addEventListener('DOMContentLoaded', () => {
    const si = document.querySelector('.coach-search-input');
    const sf = document.querySelector('.coach-filter-select');
    if (si) si.addEventListener('input', () => renderCoachesTable(si.value, sf?.value || ''));
    if (sf) sf.addEventListener('change', () => renderCoachesTable(si?.value || '', sf.value));
});

// ══════════════════════════════════════════════════════════════════
//  QR MODAL
// ══════════════════════════════════════════════════════════════════
function showCoachQRModal(coachId) {
    const coach = DB.getCoach(coachId);
    if (!coach) return;

    // Remove any existing
    document.getElementById('coach-qr-overlay')?.remove();

    const overlay = document.createElement('div');
    overlay.id = 'coach-qr-overlay';
    overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.7);z-index:9999;display:flex;align-items:center;justify-content:center;backdrop-filter:blur(6px);padding:20px;';
    overlay.innerHTML = `
        <div style="background:#1a2540;border-radius:20px;padding:35px;max-width:380px;width:100%;text-align:center;border:1px solid rgba(212,175,55,0.3);box-shadow:0 0 40px rgba(212,175,55,0.2);">
            <h3 style="color:var(--gold-primary);margin-bottom:4px;font-family:Cairo,sans-serif;">${coach.name}</h3>
            <p style="color:#94a3b8;font-size:13px;margin-bottom:16px;font-family:Cairo,sans-serif;">${coach.specialty || ''} · ${coach.id}</p>
            <div id="modal-qr-container" style="display:flex;justify-content:center;margin-bottom:14px;"></div>
            <p style="color:#94a3b8;font-size:12px;margin-bottom:18px;font-family:Cairo,sans-serif;">امسح الكود لتسجيل الحضور</p>
            <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;">
                <button onclick="printCoachQRFromModal('${coach.id}')" style="background:linear-gradient(135deg,var(--gold-primary),#B8860B);color:#000;border:none;padding:11px 22px;border-radius:10px;cursor:pointer;font-family:Cairo,sans-serif;font-size:14px;font-weight:700;display:flex;align-items:center;gap:6px;">
                    <i class='bx bx-printer'></i> طباعة
                </button>
                <button onclick="document.getElementById('coach-qr-overlay').remove()" style="background:rgba(255,255,255,0.08);color:#f8fafc;border:none;padding:11px 22px;border-radius:10px;cursor:pointer;font-family:Cairo,sans-serif;font-size:14px;">
                    إغلاق
                </button>
            </div>
        </div>`;
    document.body.appendChild(overlay);
    overlay.addEventListener('click', e => { if (e.target === overlay) overlay.remove(); });

    // Generate QR
    setTimeout(() => {
        const container = document.getElementById('modal-qr-container');
        if (container && typeof QRCode !== 'undefined') {
            new QRCode(container, {
                text: coach.id,
                width: 180, height: 180,
                colorDark: '#D4AF37', colorLight: '#0B1120',
                correctLevel: QRCode.CorrectLevel.H,
            });
        }
    }, 50);
}

function printCoachQRFromModal(coachId) {
    const coach = DB.getCoach(coachId);
    if (!coach) return;
    const container = document.getElementById('modal-qr-container');
    const canvas = container?.querySelector('canvas');
    const img    = container?.querySelector('img');
    const src = canvas ? canvas.toDataURL() : (img ? img.src : '');
    if (!src) { showToast('لم يتم توليد الكود بعد', 'warn'); return; }

    const win = window.open('', '_blank');
    win.document.write(`<!DOCTYPE html><html dir="rtl"><head>
        <title>QR — ${coach.name}</title>
        <link href="https://fonts.googleapis.com/css2?family=Cairo:wght@600;700&display=swap" rel="stylesheet">
        <style>body{margin:0;display:flex;flex-direction:column;align-items:center;justify-content:center;min-height:100vh;background:#fff;font-family:Cairo,sans-serif;}
        .card{border:2px solid #D4AF37;border-radius:16px;padding:30px;text-align:center;box-shadow:0 4px 20px rgba(0,0,0,0.1);}
        h2{color:#000;margin:0 0 4px;} img{display:block;} p{color:#555;font-size:13px;margin-top:8px;}</style>
    </head><body>
    <div class="card">
        <h2>🏋️ Royal Gym</h2>
        <div style="font-size:16px;font-weight:700;margin:8px 0;">${coach.name}</div>
        <div style="font-size:13px;color:#888;margin-bottom:12px;">${coach.specialty || ''}</div>
        <img src="${src}" width="200" height="200">
        <p>امسح الكود لتسجيل الحضور</p>
    </div>
    <script>window.onload=()=>{window.print();}<\/script>
    </body></html>`);
    win.document.close();
}

// ══════════════════════════════════════════════════════════════════
//  ADD / EDIT COACH FORM
// ══════════════════════════════════════════════════════════════════
function initAddCoachForm() {
    const startInput = document.getElementById('coachJoinDate');
    if (startInput && !startInput.value) startInput.value = new Date().toISOString().split('T')[0];

    const editId = sessionStorage.getItem('editCoachId');
    if (editId) {
        const c = DB.getCoach(editId);
        if (c) prefillCoachForm(c);
        const btn = document.getElementById('coach-submit-btn');
        if (btn) btn.textContent = 'حفظ التعديلات';
        const title = document.querySelector('.page-header h2');
        if (title) title.textContent = 'تعديل بيانات المدرب';
    }

    // Photo preview
    const photoInput = document.getElementById('coachPhotoInput');
    if (photoInput) {
        photoInput.addEventListener('change', e => {
            const file = e.target.files[0];
            if (!file) return;
            const reader = new FileReader();
            reader.onload = ev => { document.getElementById('coach-photo-preview').src = ev.target.result; };
            reader.readAsDataURL(file);
        });
    }
}

function prefillCoachForm(c) {
    const set = (id, val) => { const el = document.getElementById(id); if (el) el.value = val || ''; };
    set('coachName', c.name);
    set('coachPhone', c.phone);
    set('coachSpecialty', c.specialty);
    set('coachNotes', c.notes);
    set('coachStatus', c.status || 'active');
    set('coachJoinDate', c.joinDate);
    if (c.photo) {
        const prev = document.getElementById('coach-photo-preview');
        if (prev) prev.src = c.photo;
    }
}

function handleCoachSubmit(e) {
    e.preventDefault();
    if (window._coachSubmitting) return;
    window._coachSubmitting = true;

    const name      = document.getElementById('coachName').value.trim();
    const phone     = document.getElementById('coachPhone').value.trim();
    const specialty = document.getElementById('coachSpecialty').value.trim();
    const notes     = document.getElementById('coachNotes')?.value || '';
    const status    = document.getElementById('coachStatus').value;
    const joinDate  = document.getElementById('coachJoinDate').value;

    const photoPreview = document.getElementById('coach-photo-preview');
    const photoSrc = photoPreview ? photoPreview.src : '';
    const photo = photoSrc.startsWith('data:') ? photoSrc : '';

    if (!name) {
        showToast('اسم المدرب مطلوب', 'error');
        window._coachSubmitting = false;
        return;
    }

    const data = { name, phone, specialty, notes, status, joinDate, photo };

    const editId = sessionStorage.getItem('editCoachId');
    if (editId) {
        DB.updateCoach(editId, data);
        sessionStorage.removeItem('editCoachId');
        showToast('تم تحديث بيانات المدرب ✅');
        window._coachSubmitting = false;
        setTimeout(() => window.location.href = 'coaches.html', 1200);
    } else {
        const newCoach = DB.addCoach(data);
        window._coachSubmitting = false;
        showCoachSuccessCard(newCoach);
    }
}

function showCoachSuccessCard(coach) {
    const overlay = document.createElement('div');
    overlay.id = 'coach-success-overlay';
    overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.7);z-index:9999;display:flex;align-items:center;justify-content:center;backdrop-filter:blur(6px);padding:20px;';
    overlay.innerHTML = `
        <div style="background:#1e293b;border-radius:20px;padding:35px;max-width:420px;width:100%;text-align:center;border:1px solid rgba(212,175,55,0.3);box-shadow:0 0 40px rgba(212,175,55,0.2);">
            <div style="width:64px;height:64px;background:rgba(16,185,129,0.15);border-radius:50%;display:flex;align-items:center;justify-content:center;margin:0 auto 15px;">
                <i class="bx bx-check-circle" style="font-size:36px;color:#10B981;"></i>
            </div>
            <h2 style="color:#F8FAFC;margin-bottom:5px;font-family:Cairo,sans-serif;">تم إضافة المدرب! 🎉</h2>
            <p style="color:#94a3b8;font-size:14px;margin-bottom:20px;font-family:Cairo,sans-serif;">
                ${coach.name} — <strong style="color:#D4AF37;">${coach.id}</strong>
            </p>
            <div id="success-qr-container" style="display:flex;justify-content:center;margin-bottom:12px;"></div>
            <p style="color:#94a3b8;font-size:13px;margin-bottom:18px;font-family:Cairo,sans-serif;">QR Code للحضور</p>
            <div style="display:flex;flex-direction:column;gap:10px;">
                <button onclick="printCoachQRSuccess('${coach.id}')" style="background:linear-gradient(135deg,#D4AF37,#B8860B);color:#000;border:none;padding:12px 20px;border-radius:12px;font-family:Cairo,sans-serif;font-size:15px;font-weight:700;cursor:pointer;">
                    <i class='bx bx-printer'></i> طباعة QR Code
                </button>
                <button onclick="window.location.href='coaches.html'" style="background:rgba(255,255,255,0.08);color:#F8FAFC;border:none;padding:12px 20px;border-radius:12px;font-family:Cairo,sans-serif;font-size:14px;cursor:pointer;">
                    <i class='bx bx-list-ul'></i> العودة لقائمة المدربين
                </button>
                <button onclick="document.getElementById('coach-success-overlay').remove();location.reload();" style="background:transparent;color:#94a3b8;border:none;padding:8px;font-family:Cairo,sans-serif;font-size:13px;cursor:pointer;">
                    إضافة مدرب آخر
                </button>
            </div>
        </div>`;
    document.body.appendChild(overlay);

    // Generate QR in card
    setTimeout(() => {
        const container = document.getElementById('success-qr-container');
        if (container && typeof QRCode !== 'undefined') {
            new QRCode(container, {
                text: coach.id, width: 160, height: 160,
                colorDark: '#D4AF37', colorLight: '#1e293b',
                correctLevel: QRCode.CorrectLevel.H,
            });
        }
    }, 100);

    window._successCoachId = coach.id;
}

function printCoachQRSuccess(coachId) {
    const coach = DB.getCoach(coachId);
    const container = document.getElementById('success-qr-container');
    const canvas = container?.querySelector('canvas');
    const img = container?.querySelector('img');
    const src = canvas ? canvas.toDataURL() : (img ? img.src : '');
    if (!src || !coach) { showToast('لم يتم توليد الكود بعد', 'warn'); return; }
    const win = window.open('', '_blank');
    win.document.write(`<!DOCTYPE html><html dir="rtl"><head>
        <title>QR — ${coach.name}</title>
        <link href="https://fonts.googleapis.com/css2?family=Cairo:wght@600;700&display=swap" rel="stylesheet">
        <style>body{margin:0;display:flex;align-items:center;justify-content:center;min-height:100vh;background:#fff;font-family:Cairo,sans-serif;}
        .card{border:2px solid #D4AF37;border-radius:16px;padding:28px;text-align:center;}</style>
    </head><body>
    <div class="card">
        <h2 style="margin:0 0 4px;">🏋️ Royal Gym</h2>
        <div style="font-size:16px;font-weight:700;">${coach.name}</div>
        <div style="font-size:13px;color:#888;margin-bottom:10px;">${coach.specialty || 'مدرب'}</div>
        <img src="${src}" width="180" height="180">
        <p style="color:#555;font-size:12px;margin-top:8px;">امسح الكود لتسجيل الحضور</p>
    </div>
    <script>window.onload=()=>{window.print();}<\/script>
    </body></html>`);
    win.document.close();
}

// ══════════════════════════════════════════════════════════════════
//  COACH PROFILE
// ══════════════════════════════════════════════════════════════════
function initCoachProfile() {
    const id = sessionStorage.getItem('viewCoachId');
    if (!id) { window.location.href = 'coaches.html'; return; }
    const c = DB.getCoach(id);
    if (!c) { window.location.href = 'coaches.html'; return; }

    // Basic info
    document.getElementById('cp-name').textContent     = c.name;
    document.getElementById('cp-id').textContent       = 'ID: ' + c.id;
    document.getElementById('cp-specialty').textContent = c.specialty || '-';
    document.getElementById('cp-phone').textContent    = c.phone || '-';
    document.getElementById('cp-join').textContent     = c.joinDate || '-';
    document.getElementById('cp-notes').textContent    = c.notes || 'لا توجد ملاحظات';
    document.getElementById('cp-status').innerHTML     = c.status === 'active'
        ? `<span class="status-badge status-active">نشط</span>`
        : `<span class="status-badge status-expired">غير نشط</span>`;

    // Avatar
    const avatar = document.getElementById('cp-avatar');
    if (avatar) avatar.src = c.photo || `https://ui-avatars.com/api/?name=${encodeURIComponent(c.name)}&background=1e293b&color=D4AF37&size=120`;

    // QR Code
    const qrContainer = document.getElementById('cp-qr-container');
    if (qrContainer && typeof QRCode !== 'undefined') {
        new QRCode(qrContainer, {
            text: c.id, width: 150, height: 150,
            colorDark: '#D4AF37', colorLight: '#0B1120',
            correctLevel: QRCode.CorrectLevel.H,
        });
    }

    // Render attendance history
    const allLogs = DB.getCoachAttendance().filter(a => a.coachId === id);
    document.getElementById('cp-attend-count').textContent = allLogs.length;
    const totalMin = allLogs.reduce((s, a) => s + (a.durationMin || 0), 0);
    document.getElementById('cp-total-hours').textContent = totalMin >= 60
        ? `${Math.floor(totalMin / 60)}س ${totalMin % 60}د`
        : `${totalMin} دقيقة`;

    const logTbody = document.getElementById('cp-log-tbody');
    if (logTbody) {
        logTbody.innerHTML = allLogs.length
            ? allLogs.slice(0, 20).map(a => `<tr>
                <td data-label="التاريخ">${a.date}</td>
                <td data-label="دخول" style="color:var(--success);">${a.checkIn || '-'}</td>
                <td data-label="خروج" style="color:#60a5fa;">${a.checkOut || '<span style="color:#94a3b8;">-</span>'}</td>
                <td data-label="المدة">${a.durationMin != null ? formatDurCP(a.durationMin) : '-'}</td>
                <td data-label="طريقة">
                    <span class="badge ${a.method === 'qr' ? 'bg-green-light text-green' : 'bg-blue-light text-blue'}">
                        ${a.method === 'qr' ? 'QR' : 'يدوي'}
                    </span>
                </td>
            </tr>`).join('')
            : `<tr><td colspan="5" style="text-align:center;color:#94a3b8;padding:24px;">لا يوجد سجل حضور</td></tr>`;
    }

    // Buttons
    document.getElementById('cp-edit-btn')?.addEventListener('click', () => {
        sessionStorage.setItem('editCoachId', id);
        window.location.href = 'add-coach.html';
    });
    document.getElementById('cp-print-btn')?.addEventListener('click', () => window.print());
    document.getElementById('cp-qr-print-btn')?.addEventListener('click', () => printCoachQRFromProfile(c));
}

function formatDurCP(min) {
    if (!min && min !== 0) return '-';
    const h = Math.floor(min / 60), m = min % 60;
    return h > 0 ? `${h}س ${m}د` : `${m} دقيقة`;
}

function printCoachQRFromProfile(coach) {
    const container = document.getElementById('cp-qr-container');
    const canvas = container?.querySelector('canvas');
    const img = container?.querySelector('img');
    const src = canvas ? canvas.toDataURL() : (img ? img.src : '');
    if (!src) return;
    const win = window.open('', '_blank');
    win.document.write(`<!DOCTYPE html><html dir="rtl"><head>
        <title>QR — ${coach.name}</title>
        <link href="https://fonts.googleapis.com/css2?family=Cairo:wght@600;700&display=swap" rel="stylesheet">
        <style>body{margin:0;display:flex;align-items:center;justify-content:center;min-height:100vh;background:#fff;font-family:Cairo,sans-serif;}
        .card{border:2px solid #D4AF37;border-radius:16px;padding:28px;text-align:center;}</style>
    </head><body>
    <div class="card">
        <h2 style="margin:0 0 4px;">🏋️ Royal Gym</h2>
        <div style="font-size:16px;font-weight:700;">${coach.name}</div>
        <div style="font-size:13px;color:#888;margin-bottom:10px;">${coach.specialty || 'مدرب'}</div>
        <img src="${src}" width="180" height="180">
        <p style="color:#555;font-size:12px;margin-top:8px;">امسح الكود لتسجيل الحضور</p>
    </div>
    <script>window.onload=()=>{window.print();}<\/script>
    </body></html>`);
    win.document.close();
}
