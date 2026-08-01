// NOTE: There is no API key here on purpose. The old code had a live
// Anthropic key hardcoded in this file — that is never safe, because
// anything in app.js ships straight to the browser and anyone can read
// it via "View Source" or devtools. Analysis calls go through your local
// Flask backend (http://127.0.0.1:5000/analyze), which is where a key
// (if needed) belongs — on the server, loaded from an environment
// variable, never in client-side JS.
// >>> If the key that was in this file is real, revoke/rotate it now
//     in the Anthropic console — it's already been exposed. <<<

// ---- State ----
const State = {
  currentPage: 'home',
  analysisResult: null,
  history: JSON.parse(localStorage.getItem('ra_history') || '[]'),
  uploadedFile: null,
  extractedFileText: '',   // holds the real extracted text from PDF/DOCX
  extracting: false,
  analyzing: false,
};


function toggleSidebar() {
  var open = document.getElementById('sidebar').classList.contains('open');
  if (open) { closeSidebar(); } else { openSidebar(); }
}

function openSidebar() {
  document.getElementById('sidebar').classList.add('open');
  document.getElementById('sb-backdrop').classList.add('active');
  document.body.style.overflow = 'hidden';
  renderSidebarProfile();
}

function closeSidebar() {
  document.getElementById('sidebar').classList.remove('open');
  document.getElementById('sb-backdrop').classList.remove('active');
  document.body.style.overflow = '';
}

document.addEventListener('keydown', function (e) {
  if (e.key === 'Escape') closeSidebar();
});


function authGetUsers() {
  try { return JSON.parse(localStorage.getItem('ra_users') || '{}'); } catch (e) { return {}; }
}
function authSaveUsers(u) { localStorage.setItem('ra_users', JSON.stringify(u)); }
function authGetSession() {
  try { return JSON.parse(localStorage.getItem('ra_session')); } catch (e) { return null; }
}
function authSaveSession(user) { localStorage.setItem('ra_session', JSON.stringify(user)); }
function authClearSession() { localStorage.removeItem('ra_session'); }

function authInitials(name) {
  return (name || '?').trim().split(/\s+/).map(w => w[0]).join('').toUpperCase().slice(0, 2);
}

function authShowErr(msg) {
  const el = document.getElementById('auth-err');
  if (!el) return;
  el.textContent = msg;
  el.style.display = 'block';
}
function authHideErr() {
  const el = document.getElementById('auth-err');
  if (el) el.style.display = 'none';
}

window.authSwitchTab = function (tab) {
  authHideErr();
  const si = tab === 'signin';
  document.getElementById('tab-si')?.classList.toggle('active', si);
  document.getElementById('tab-su')?.classList.toggle('active', !si);
  document.getElementById('form-signin').style.display = si ? 'flex' : 'none';
  document.getElementById('form-signup').style.display = si ? 'none' : 'flex';
};

function authShowWelcome(user, isNew) {
  document.getElementById('auth-wrap').style.display = 'none';
  const ws = document.getElementById('welcome-wrap');
  ws.style.display = 'flex';

  document.getElementById('w-initials').textContent = authInitials(user.name);
  document.getElementById('w-badge').textContent = isNew ? 'Account created ✦' : 'Signed in ✦';

  const first = (user.name || 'there').split(' ')[0];
  document.getElementById('w-name').textContent = isNew
    ? `Welcome, ${first}! 🎉`
    : `Welcome back, ${first}!`;
  document.getElementById('w-sub').textContent = isNew
    ? 'Your account is ready. Upload your resume and get a full AI-powered analysis in seconds.'
    : 'Your history and results are waiting. Ready to level up your resume?';

  renderSidebarProfile();
}

function authShowForms() {
  const wrap = document.getElementById('auth-wrap');
  const ws = document.getElementById('welcome-wrap');
  if (wrap) wrap.style.display = 'block';
  if (ws) ws.style.display = 'none';
  authHideErr();
  authSwitchTab('signin');
}

window.doSignIn = function () {
  authHideErr();
  const email = document.getElementById('si-email')?.value.trim();
  const pass = document.getElementById('si-pass')?.value;
  if (!email || !pass) { authShowErr('Enter your email and password.'); return; }
  const users = authGetUsers();
  if (!users[email]) { authShowErr('No account found. Create one first.'); return; }
  if (users[email].pass !== pass) { authShowErr('Incorrect password. Try again.'); return; }
  authSaveSession(users[email]);
  showToast(`Signed in as ${users[email].name} 👋`, 'success');
  navigate('profile'); // go straight to their profile with their real analysis history
};

window.doSignUp = function () {
  authHideErr();
  const name = document.getElementById('su-name')?.value.trim();
  const email = document.getElementById('su-email')?.value.trim();
  const pass = document.getElementById('su-pass')?.value;
  if (!name || !email || !pass) { authShowErr('Please fill in all fields.'); return; }
  if (!/\S+@\S+\.\S+/.test(email)) { authShowErr('Enter a valid email address.'); return; }
  if (pass.length < 8) { authShowErr('Password must be at least 8 characters.'); return; }
  const users = authGetUsers();
  if (users[email]) { authShowErr('An account with this email already exists.'); return; }
  const user = {
    name, email, pass,
    joinDate: new Date().toISOString(),
    totalAnalyses: 0,
    avgScore: null,
    photo: null,
  };
  users[email] = user;
  authSaveUsers(users);
  authSaveSession(user);
  showToast(`Account created! Welcome, ${name.split(' ')[0]} 🎉`, 'success');
  navigate('profile'); // new profile page appears right after account creation
};

window.doSignOut = function () {
  authClearSession();
  showToast('Signed out.', 'info');
  navigate('home');
  authShowForms();
  ['si-email', 'si-pass', 'su-name', 'su-email', 'su-pass'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
};

function authInit() {
  renderSidebarProfile();
}

const PROTECTED_PAGES = ['results', 'history', 'analyzer', 'profile'];
function requireAuth(page) {
  if (!PROTECTED_PAGES.includes(page)) return true;
  const session = authGetSession();
  if (session?.name) return true;
  showToast('Please sign in to access this page.', 'error');
  navigate('login');
  return false;
}


function navigate(page) {
  if (!requireAuth(page)) return;

  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.sb-item').forEach(l => l.classList.remove('active'));

  const pageEl = document.getElementById('page-' + page);
  if (pageEl) {
    pageEl.classList.add('active');
    State.currentPage = page;
  }

  const navItem = document.querySelector(`.sb-item[data-page="${page}"]`);
  if (navItem) navItem.classList.add('active');

  document.querySelectorAll('.strip-icon').forEach(btn => {
    btn.classList.remove('active');
    if (btn.dataset.page === page) btn.classList.add('active');
  });

  window.scrollTo({ top: 0, behavior: 'smooth' });

  renderSidebarProfile();

  if (page === 'history') renderHistory();
  if (page === 'profile') renderProfileDashboard();

  if (page === 'login') {
    const session = authGetSession();
    if (session?.name) {
      authShowWelcome(session, false);
    } else {
      authShowForms();
    }
  }
}

// ============================================================
//  SIDEBAR PROFILE + FULL PROFILE DASHBOARD
//  (both read the real session key, ra_session — not a mismatched
//  "resumeai_user" key that was never actually written anywhere)
// ============================================================

function getUserHistory(email) {
  if (!email) return [];
  return State.history.filter(h => h.owner === email);
}

function computeUserStats(email) {
  const entries = getUserHistory(email);
  const totalAnalyses = entries.length;
  const avgScore = totalAnalyses
    ? Math.round(entries.reduce((sum, h) => sum + (h.overallScore || 0), 0) / totalAnalyses)
    : null;
  return { entries, totalAnalyses, avgScore };
}

function renderSidebarProfile() {
  const session = authGetSession();
  const loggedInBox = document.getElementById('sb-profile-loggedin');
  const loggedOutBox = document.getElementById('sb-profile-loggedout');
  if (!loggedInBox || !loggedOutBox) return;

  if (!session) {
    loggedInBox.style.display = 'none';
    loggedOutBox.style.display = 'flex';
    resetStripAvatar();
    return;
  }

  loggedOutBox.style.display = 'none';
  loggedInBox.style.display = 'flex';

  const initials = authInitials(session.name);
  const avatarEl = document.getElementById('sb-profile-avatar');
  if (session.photo) {
    avatarEl.innerHTML = `<img src="${session.photo}" alt="${session.name}" />`;
  } else {
    avatarEl.textContent = initials || 'U';
  }
  document.getElementById('sb-profile-name').textContent = session.name || 'User';
  document.getElementById('sb-profile-email').textContent = session.email || '';

  if (session.joinDate) {
    const d = new Date(session.joinDate);
    const joined = isNaN(d) ? session.joinDate : d.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
    document.getElementById('sb-profile-joined').textContent = 'Member since ' + joined;
  } else {
    document.getElementById('sb-profile-joined').textContent = 'Member';
  }

  const { totalAnalyses, avgScore } = computeUserStats(session.email);
  document.getElementById('sb-profile-analyses').textContent = totalAnalyses;
  document.getElementById('sb-profile-avgscore').textContent = avgScore != null ? avgScore : '—';

  const stripBtn = document.getElementById('strip-avatar-btn');
  const stripInitials = document.getElementById('strip-avatar-initials');
  if (session.photo) {
    stripInitials.innerHTML = `<img src="${session.photo}" alt="${session.name}" />`;
  } else {
    stripInitials.textContent = initials || 'U';
  }
  stripBtn.classList.add('signed-in');
}

function resetStripAvatar() {
  const stripBtn = document.getElementById('strip-avatar-btn');
  const stripInitials = document.getElementById('strip-avatar-initials');
  if (!stripBtn || !stripInitials) return;
  stripInitials.innerHTML = '<i class="fa-regular fa-user"></i>';
  stripBtn.classList.remove('signed-in');
}

window.handleStripAvatarClick = function () {
  const session = authGetSession();
  navigate(session ? 'profile' : 'login');
};

window.handleProfilePhotoChange = function (event) {
  const file = event.target.files && event.target.files[0];
  if (!file) return;
  if (!file.type.startsWith('image/')) { alert('Please select an image file.'); return; }
  if (file.size > 2 * 1024 * 1024) { alert('Image too large — please pick one under 2MB.'); return; }

  const reader = new FileReader();
  reader.onload = (e) => {
    const session = authGetSession();
    if (!session) return; // must be signed in first
    session.photo = e.target.result; // base64 data URL
    authSaveSession(session);
    const users = authGetUsers();
    if (users[session.email]) {
      users[session.email].photo = session.photo;
      authSaveUsers(users);
    }
    renderSidebarProfile();
    if (document.getElementById('page-profile')?.classList.contains('active')) renderProfileDashboard();
  };
  reader.readAsDataURL(file);
};

function renderProfileDashboard() {
  const session = authGetSession();
  const name = session?.name || 'Guest User';
  const email = session?.email || 'Sign in to see your details';
  const initials = authInitials(name);

  const avatarEl = document.getElementById('pd-avatar');
  if (avatarEl) {
    if (session?.photo) {
      avatarEl.innerHTML = `<img src="${session.photo}" alt="${name}" />`;
    } else {
      avatarEl.textContent = initials || 'U';
    }
  }

  document.getElementById('pd-name').textContent = name;
  document.getElementById('pd-email').textContent = email;

  if (session?.joinDate) {
    const d = new Date(session.joinDate);
    const joined = isNaN(d) ? session.joinDate : d.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
    document.getElementById('pd-joined').textContent = 'Member since ' + joined;
  } else {
    document.getElementById('pd-joined').textContent = 'Member';
  }

  const { entries, totalAnalyses, avgScore } = computeUserStats(session?.email);
  document.getElementById('pd-analyses').textContent = totalAnalyses;
  document.getElementById('pd-avgscore').textContent = avgScore != null ? avgScore : '—';

  const latest = entries[0]?.result || null;
  const skills = latest?.technicalSkills?.map(s => s.name) || [];
  const jobs = latest?.jobRecommendations || [];

  const skillsWrap = document.getElementById('pd-skills-tags');
  skillsWrap.innerHTML = skills.length
    ? skills.map(s =>
      `<span class="skill-tag" style="background:rgba(79,70,229,0.12);color:var(--indigo-light);border-color:rgba(79,70,229,0.3);">${s}</span>`
    ).join('')
    : `<span style="color:var(--text-muted);font-size:.85rem;">Analyze a resume to see your detected skills here.</span>`;

  document.getElementById('pd-topmatch').textContent = jobs.length ? (jobs[0].matchScore + '%') : '—';

  const jobsWrap = document.getElementById('pd-jobs-list');
  jobsWrap.innerHTML = jobs.length
    ? jobs.slice(0, 5).map((j, i) => `
        <div class="job-card">
          <div class="job-rank">#${i + 1}</div>
          <div class="job-logo">${j.icon || '<i class="fa-solid fa-business-time"></i>'}</div>
          <div class="job-info">
            <div class="job-title">${j.title}</div>
            <div class="job-company-row"><span class="job-company"><i class="fa-brands fa-studiovinari"></i> ${j.company}</span></div>
            <div class="job-salary">${j.salaryRange || ''}</div>
          </div>
          <div class="job-match-col">
            <div class="job-match-pct text-gradient">${j.matchScore}%</div>
            <div class="job-match-label">Match</div>
          </div>
        </div>`).join('')
    : `<div style="color:var(--text-muted);font-size:.85rem;padding:12px 0;">No job matches yet — run an analysis first.</div>`;

  // Full list of this user's own analyses — the "shob document details" part
  const histWrap = document.getElementById('pd-history-list');
  if (histWrap) {
    histWrap.innerHTML = entries.length
      ? entries.map(h => {
        const color = scoreColor(h.overallScore);
        return `
          <div class="history-item" onclick="loadHistoryResult('${h.id}')">
            <div class="history-score-badge" style="border-color:${color};color:${color};">${h.overallScore}</div>
            <div class="history-info">
              <div class="history-name">${h.candidate}</div>
              <div class="history-meta">
                <span><i class="fa-solid fa-thumbtack"></i> ${h.targetRole}</span>
                <span><i class="fa-solid fa-trophy"></i> ${h.grade}</span>
                <span><i class="fa-regular fa-calendar-days"></i> ${h.date}</span>
              </div>
            </div>
          </div>`;
      }).join('')
      : `<div style="color:var(--text-muted);font-size:.85rem;padding:12px 0;">No analyses yet — head to <strong>Analyze</strong> to create your first one.</div>`;
  }
}

function showToast(msg, type = 'info') {
  const icons = { success: '<i class="fa-solid fa-check-double"></i>', error: '<i class="fa-solid fa-square-xmark"></i>', info: '<i class="fa-solid fa-circle-info"></i>' };
  const el = document.createElement('div');
  el.className = `toast toast-${type}`;
  el.innerHTML = `<span>${icons[type]}</span><span>${msg}</span>`;
  document.getElementById('toast-container').appendChild(el);
  setTimeout(() => el.remove(), 3200);
}


const STEPS = [
  'Parsing resume content…',
  'Extracting skills & keywords…',
  'Evaluating ATS compatibility…',
  'Scoring resume sections…',
  'Matching job opportunities…',
  'Generating improvement insights…',
];

function animateLoadingSteps() {
  const container = document.getElementById('loading-steps');
  container.innerHTML = '';
  STEPS.forEach((s, i) => {
    const el = document.createElement('div');
    el.className = 'loading-step';
    el.id = `step-${i}`;
    el.innerHTML = `<span class="loading-step-icon"><i class="fa-solid fa-spinner"></i></span><span>${s}</span>`;
    container.appendChild(el);
  });
  let i = 0;
  const tick = setInterval(() => {
    if (i > 0) {
      const prev = document.getElementById(`step-${i - 1}`);
      if (prev) {
        prev.classList.remove('active');
        prev.classList.add('done');
        prev.querySelector('.loading-step-icon').innerHTML = '<i class="fa-solid fa-check-double"></i>';
      }
    }
    if (i < STEPS.length) {
      const cur = document.getElementById(`step-${i}`);
      if (cur) {
        cur.classList.add('active');
        cur.querySelector('.loading-step-icon').innerHTML = '<i class="fa-solid fa-trophy"></i>';
      }
      i++;
    } else {
      clearInterval(tick);
    }
  }, 700);
  return tick;
}


// ============================================================
//  FILE UPLOAD  +  REAL TEXT EXTRACTION (this is the actual fix)
// ============================================================

function readFileAsText(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (ev) => resolve(ev.target.result);
    reader.onerror = () => reject(new Error('Could not read the file.'));
    reader.readAsText(file);
  });
}

// Extract real text from a PDF using pdf.js (loaded via CDN in index.html)
async function extractTextFromPDF(file) {
  if (typeof pdfjsLib === 'undefined') {
    throw new Error('PDF library did not load. Check your internet connection.');
  }
  const arrayBuffer = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;

  let fullText = '';
  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
    const page = await pdf.getPage(pageNum);
    const content = await page.getTextContent();
    const pageText = content.items.map(item => item.str).join(' ');
    fullText += pageText + '\n\n';
  }

  const trimmed = fullText.trim();
  if (!trimmed) {
    // Happens with scanned/image-only PDFs — there's no text layer to extract.
    throw new Error(
      'No selectable text found in this PDF (it may be a scanned image). ' +
      'Please paste the resume text manually, or upload a text-based PDF/DOCX.'
    );
  }
  return trimmed;
}

// Extract real text from a DOCX using mammoth.js (loaded via CDN in index.html)
async function extractTextFromDocx(file) {
  if (typeof mammoth === 'undefined') {
    throw new Error('DOCX library did not load. Check your internet connection.');
  }
  const arrayBuffer = await file.arrayBuffer();
  const result = await mammoth.extractRawText({ arrayBuffer });
  const trimmed = (result.value || '').trim();
  if (!trimmed) {
    throw new Error('No text could be extracted from this DOCX file.');
  }
  return trimmed;
}

function initUploadZone() {
  const zone = document.getElementById('upload-zone');
  const fileInput = document.getElementById('file-input');
  const fileInfo = document.getElementById('file-info');

  fileInput.addEventListener('change', (e) => handleFileSelect(e.target.files[0]));
  zone.addEventListener('dragover', (e) => { e.preventDefault(); zone.classList.add('drag-over'); });
  zone.addEventListener('dragleave', () => zone.classList.remove('drag-over'));
  zone.addEventListener('drop', (e) => {
    e.preventDefault(); zone.classList.remove('drag-over');
    const file = e.dataTransfer.files[0];
    if (file) handleFileSelect(file);
  });

  async function handleFileSelect(file) {
    if (!file) return;
    const ext = file.name.split('.').pop().toLowerCase();
    if (!['pdf', 'txt', 'doc', 'docx'].includes(ext)) {
      showToast('Unsupported file type. Use PDF, DOCX, or TXT.', 'error'); return;
    }
    if (ext === 'doc') {
      showToast('.doc (old Word format) can\u2019t be parsed in-browser. Please save as .docx or .pdf and re-upload.', 'error');
      return;
    }

    State.uploadedFile = file;
    State.extractedFileText = '';
    State.extracting = true;

    // Show a "reading…" state while extraction runs
    fileInfo.innerHTML = `
      <div style="display:flex;align-items:center;gap:10px;padding:10px 14px;
        background:rgba(79,70,229,0.1);border:1px solid rgba(79,70,229,0.25);
        border-radius:8px;margin-top:10px;">
        <span><i class="fa-solid fa-trophy"></i></span>
        <span style="font-size:.875rem;font-weight:600;">Reading ${file.name}…</span>
      </div>`;

    const resumeTextarea = document.getElementById('resume-text');
    resumeTextarea.value = '';
    resumeTextarea.placeholder = `Extracting text from ${file.name}…`;

    try {
      let extracted = '';
      if (ext === 'txt') {
        extracted = await readFileAsText(file);
      } else if (ext === 'pdf') {
        extracted = await extractTextFromPDF(file);
      } else if (ext === 'docx') {
        extracted = await extractTextFromDocx(file);
      }

      State.extractedFileText = extracted;
      resumeTextarea.value = extracted;
      resumeTextarea.placeholder = 'Paste your full resume content here…';

      fileInfo.innerHTML = `
        <div style="display:flex;align-items:center;gap:10px;padding:10px 14px;
          background:rgba(16,185,129,0.1);border:1px solid rgba(16,185,129,0.25);
          border-radius:8px;margin-top:10px;">
          <span><i class="fa-regular fa-file"></i></span>
          <span style="font-size:.875rem;font-weight:600;">${file.name}</span>
          <span style="font-size:.78rem;color:var(--text-muted);">${(file.size / 1024).toFixed(1)} KB · text extracted ✓</span>
          <button onclick="clearFile()" style="margin-left:auto;background:none;color:var(--rose);
            font-size:.8rem;border:none;cursor:pointer;">✕ Remove</button>
        </div>`;
      showToast(`${file.name} read successfully — text extracted.`, 'success');
    } catch (err) {
      console.error(err);
      State.uploadedFile = null;
      State.extractedFileText = '';
      resumeTextarea.placeholder = 'Paste your full resume content here…';
      fileInfo.innerHTML = `
        <div style="display:flex;align-items:center;gap:10px;padding:10px 14px;
          background:rgba(244,63,94,0.1);border:1px solid rgba(244,63,94,0.25);
          border-radius:8px;margin-top:10px;">
          <span><i class="fa-regular fa-hourglass"></i></span>
          <span style="font-size:.85rem;">${err.message || 'Could not read this file.'}</span>
          <button onclick="clearFile()" style="margin-left:auto;background:none;color:var(--rose);
            font-size:.8rem;border:none;cursor:pointer;">✕ Dismiss</button>
        </div>`;
      showToast('Could not extract text from that file.', 'error');
    } finally {
      State.extracting = false;
    }
  }
}

window.clearFile = function () {
  State.uploadedFile = null;
  State.extractedFileText = '';
  document.getElementById('file-info').innerHTML = '';
  document.getElementById('file-input').value = '';
  const ta = document.getElementById('resume-text');
  ta.value = '';
  ta.placeholder = 'Paste your full resume content here…';
};


// ============================================================
//  MAIN ANALYSIS
// ============================================================

async function analyzeResume() {
  if (State.extracting) {
    showToast('Still reading your file — one moment…', 'info');
    return;
  }

  const text = document.getElementById('resume-text').value.trim();
  const name = document.getElementById('candidate-name').value.trim() || 'Anonymous';
  const role = document.getElementById('target-role').value.trim() || 'Software Engineer';
  const industry = document.getElementById('target-industry').value || 'Technology';
  const experience = document.getElementById('experience-level').value || 'Mid-level';

  if (!text && !State.uploadedFile) {
    showToast('Please paste your resume text or upload a file.', 'error'); return;
  }
  if (!text) {
    showToast('No resume text was extracted from the file. Please paste it manually.', 'error');
    return;
  }

  const overlay = document.getElementById('loading-overlay');
  overlay.classList.add('active');
  const stepTimer = animateLoadingSteps();
  State.analyzing = true;

  // ── ML Career Prediction ──
  let mlCareer = null;
  try {
    const mlRes = await fetch('http://127.0.0.1:5000/predict', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        age: parseInt(document.getElementById('age').value) || 22,
        education: document.getElementById('education').value || 'Bachelor',
        skills: document.getElementById('skills').value || '',
        interests: document.getElementById('interests').value || ''
      })
    });
    const mlData = await mlRes.json();
    if (mlData.status === 'success') {
      mlCareer = mlData.recommended_career;
      showToast(`<i class="fa-solid fa-square-poll-vertical"></i> ML Model: ${mlCareer}`, 'success');
    }
  } catch (e) {
    console.warn('ML backend offline:', e);
  }

  // resumeContent now always contains the real extracted/pasted text
  const resumeContent = text;

  const mlNote = mlCareer
    ? `\nML Model has predicted the best career path for this candidate: "${mlCareer}". Factor this into your job recommendations.\n`
    : '';

  const prompt = `You are an expert ATS resume analyzer and career coach. Analyze the following resume and return a detailed JSON analysis.

Candidate: ${name}
Target Role: ${role}
Industry: ${industry}
Experience Level: ${experience}
${mlNote}
Resume Content:
"""
${resumeContent}
"""

Return ONLY a valid JSON object (no markdown, no explanation) with this exact structure:
{
  "candidate": "${name}",
  "targetRole": "${role}",
  "industry": "${industry}",
  "experienceLevel": "${experience}",
  "overallScore": <0-100>,
  "grade": "<A+/A/A-/B+/B/B-/C+/C/D>",
  "verdict": "<one sentence overall assessment>",
  "subscores": {
    "skills": <0-100>,
    "experience": <0-100>,
    "education": <0-100>,
    "keywords": <0-100>,
    "formatting": <0-100>,
    "impact": <0-100>
  },
  "technicalSkills": [
    {"name": "<skill>", "proficiency": <0-100>, "color": "<#hex>"}
  ],
  "softSkills": ["<skill>"],
  "missingSkills": ["<critical missing skill>"],
  "certifications": ["<cert>"],
  "atsScore": <0-100>,
  "atsChecks": [
    {"label": "<check name>", "passed": <true/false>, "note": "<brief explanation>"}
  ],
  "insights": {
    "strengths": [{"title": "<strength>", "detail": "<1-2 sentence detail>"}],
    "weaknesses": [{"title": "<weakness>", "detail": "<1-2 sentence detail>"}],
    "opportunities": [{"title": "<opportunity>", "detail": "<1-2 sentence detail>"}]
  },
  "improvements": [
    {"priority": "<high/medium/low>", "text": "<specific actionable improvement>"}
  ],
  "jobRecommendations": [
    {
      "title": "<job title>",
      "company": "<realistic company name>",
      "matchScore": <0-100>,
      "salaryRange": "<$X-Y/yr or $X-Y/mo>",
      "type": "<Full-time/Remote/Hybrid>",
      "level": "<Junior/Mid/Senior>",
      "tags": ["<skill>", "<skill>", "<skill>"],
      "icon": "<single relevant emoji>"
    }
  ],
  "keywordsFound": ["<keyword>"],
  "keywordsMissing": ["<keyword>"]
}

Generate 8 job recommendations ranked by match score. Be specific, realistic and professional.`;

  try {
    const response = await fetch('http://127.0.0.1:5000/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: prompt })
    });

    if (!response.ok) {
      const err = await response.text();
      throw new Error(err);
    }
    const responseText = await response.text();
    console.log('Backend response:', responseText);
    if (!responseText) throw new Error('Empty response from backend');
    const data = JSON.parse(responseText);
    clearInterval(stepTimer);

    STEPS.forEach((_, i) => {
      const el = document.getElementById(`step-${i}`);
      if (el) { el.classList.add('done'); el.querySelector('.loading-step-icon').innerHTML = '<i class="fa-solid fa-check-double"></i>'; }
    });

    await new Promise(r => setTimeout(r, 600));
    overlay.classList.remove('active');

    const raw = data.content?.map(c => c.text || '').join('') || '';
    const jsonStr = raw.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();
    const result = JSON.parse(jsonStr);
    State.analysisResult = result;

    if (mlCareer) result._mlCareer = mlCareer;

    const session = authGetSession();
    const histEntry = {
      id: Date.now(),
      candidate: result.candidate,
      targetRole: result.targetRole,
      overallScore: result.overallScore,
      grade: result.grade,
      date: new Date().toLocaleString(),
      result,
      owner: session ? session.email : null, // ties this analysis to the logged-in profile
    };
    State.history.unshift(histEntry);
    if (State.history.length > 100) State.history = State.history.slice(0, 100);
    localStorage.setItem('ra_history', JSON.stringify(State.history));

    if (session) {
      const { totalAnalyses, avgScore } = computeUserStats(session.email);
      const users = authGetUsers();
      if (users[session.email]) {
        users[session.email].totalAnalyses = totalAnalyses;
        users[session.email].avgScore = avgScore;
        authSaveUsers(users);
      }
      session.totalAnalyses = totalAnalyses;
      session.avgScore = avgScore;
      authSaveSession(session);
      renderSidebarProfile();
    }

    renderResults(result);
    navigate('results');
    showToast('Analysis complete! <i class="fa-solid fa-hourglass-end"></i>', 'success');

  } catch (err) {
    clearInterval(stepTimer);
    overlay.classList.remove('active');
    console.error(err);
    showToast('Analysis failed. Check your connection.', 'error');
  }

  State.analyzing = false;
}


// ============================================================
//  RENDER RESULTS
// ============================================================

function renderResults(r) {
  document.getElementById('res-name').textContent = r.candidate;
  document.getElementById('res-role').textContent =
    `Target: ${r.targetRole} · ${r.industry} · ${r.experienceLevel}`;
  document.getElementById('res-date').textContent = new Date().toLocaleString();

  const existingBadge = document.getElementById('ml-career-badge');
  if (existingBadge) existingBadge.remove();
  if (r._mlCareer) {
    const mlBadge = document.createElement('div');
    mlBadge.id = 'ml-career-badge';
    mlBadge.innerHTML = `<span style="
      display:inline-block;margin-top:8px;padding:5px 14px;
      background:linear-gradient(135deg,#4F46E5,#06B6D4);
      color:#fff;border-radius:20px;font-size:.78rem;font-weight:700;
      letter-spacing:.03em;
    "><i class="fa-solid fa-square-poll-vertical"></i> ML Recommended Career: ${r._mlCareer}</span>`;
    document.getElementById('res-role').after(mlBadge);
  }

  renderScoreRing('main-ring', r.overallScore);
  document.getElementById('score-num').textContent = r.overallScore;
  document.getElementById('score-grade').textContent = r.grade;
  document.getElementById('score-grade').style.color = scoreColor(r.overallScore);
  document.getElementById('score-verdict').textContent = r.verdict;

  const ss = r.subscores;
  renderSubScore('ss-skills', ss.skills, '#4F46E5');
  renderSubScore('ss-experience', ss.experience, '#06B6D4');
  renderSubScore('ss-education', ss.education, '#10B981');
  renderSubScore('ss-keywords', ss.keywords, '#F59E0B');
  renderSubScore('ss-formatting', ss.formatting, '#8B5CF6');
  renderSubScore('ss-impact', ss.impact, '#F43F5E');

  renderSkillsTab(r);
  renderInsightsTab(r);
  renderJobsTab(r);
  renderATSTab(r);
  switchTab('skills');
}

function scoreColor(score) {
  if (score >= 85) return '#10B981';
  if (score >= 70) return '#06B6D4';
  if (score >= 55) return '#F59E0B';
  return '#F43F5E';
}

function renderScoreRing(svgId, score, size = 150, stroke = 10) {
  const svg = document.getElementById(svgId);
  if (!svg) return;
  const r = (size / 2) - stroke;
  const circ = 2 * Math.PI * r;
  const offset = circ - (score / 100) * circ;
  const color = scoreColor(score);
  svg.setAttribute('viewBox', `0 0 ${size} ${size}`);
  svg.innerHTML = `
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none"
      stroke="rgba(255,255,255,0.05)" stroke-width="${stroke}"/>
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${color}"
      stroke-width="${stroke}" stroke-dasharray="${circ}" stroke-dashoffset="${circ}"
      stroke-linecap="round"
      style="transition:stroke-dashoffset 1.2s cubic-bezier(.4,0,.2,1);"
      id="${svgId}-fill"/>`;
  requestAnimationFrame(() => {
    setTimeout(() => {
      const fill = document.getElementById(`${svgId}-fill`);
      if (fill) fill.style.strokeDashoffset = offset;
    }, 200);
  });
}

function renderSubScore(id, val, color) {
  const card = document.getElementById(id);
  if (!card) return;
  card.querySelector('.ssc-value').textContent = val;
  card.querySelector('.ssc-value').style.color = color;
  const fill = card.querySelector('.ssc-fill');
  fill.style.background = color;
  setTimeout(() => { fill.style.width = val + '%'; }, 300);
}

function renderSkillsTab(r) {
  const techEl = document.getElementById('tech-skills-list');
  if (techEl) {
    techEl.innerHTML = (r.technicalSkills || []).map(s => `
      <div class="skill-item">
        <div class="skill-item-header">
          <span class="skill-name">${s.name}</span>
          <span class="skill-pct">${s.proficiency}%</span>
        </div>
        <div class="skill-bar">
          <div class="skill-fill" style="width:0%;background:${s.color || '#4F46E5'}"
               data-target="${s.proficiency}"></div>
        </div>
      </div>`).join('');
    setTimeout(() => {
      techEl.querySelectorAll('.skill-fill').forEach(el => {
        el.style.width = el.dataset.target + '%';
      });
    }, 400);
  }

  const softEl = document.getElementById('soft-skills-tags');
  if (softEl) {
    const colors = ['tag-indigo', 'tag-cyan', 'tag-green', 'tag-amber'];
    softEl.innerHTML = (r.softSkills || []).map((s, i) =>
      `<span class="skill-tag ${colors[i % colors.length]}"
        style="border-radius:20px;padding:6px 14px;font-size:.8rem;font-weight:600;">${s}</span>`
    ).join('');
  }

  const missEl = document.getElementById('missing-skills-tags');
  if (missEl) {
    missEl.innerHTML = (r.missingSkills || []).map(s =>
      `<span class="skill-tag tag-rose"
        style="border-radius:20px;padding:6px 14px;font-size:.8rem;font-weight:600;">⚠ ${s}</span>`
    ).join('');
  }

  const kwFoundEl = document.getElementById('kw-found');
  if (kwFoundEl) {
    kwFoundEl.innerHTML = (r.keywordsFound || []).map(k =>
      `<span class="tag tag-green" style="margin:2px;">${k}</span>`).join('');
  }
  const kwMissEl = document.getElementById('kw-missing');
  if (kwMissEl) {
    kwMissEl.innerHTML = (r.keywordsMissing || []).map(k =>
      `<span class="tag tag-rose" style="margin:2px;">${k}</span>`).join('');
  }
}

function renderInsightsTab(r) {
  const strEl = document.getElementById('strengths-list');
  if (strEl && r.insights?.strengths) {
    strEl.innerHTML = r.insights.strengths.map(s => `
      <div class="insight-card">
        <div class="insight-card-icon">💪</div>
        <div class="insight-card-title">${s.title}</div>
        <div class="insight-card-text">${s.detail}</div>
      </div>`).join('');
  }
  const weakEl = document.getElementById('weaknesses-list');
  if (weakEl && r.insights?.weaknesses) {
    weakEl.innerHTML = r.insights.weaknesses.map(s => `
      <div class="insight-card" style="border-color:rgba(244,63,94,0.15);">
        <div class="insight-card-icon">🔻</div>
        <div class="insight-card-title">${s.title}</div>
        <div class="insight-card-text">${s.detail}</div>
      </div>`).join('');
  }
  const impEl = document.getElementById('improvements-list');
  if (impEl && r.improvements) {
    const priorityIcon = { high: '🔴', medium: '🟡', low: '🟢' };
    impEl.innerHTML = r.improvements.map(imp => `
      <li class="suggestion-item">
        <span class="suggestion-icon">${priorityIcon[imp.priority] || '💡'}</span>
        <span class="suggestion-text">
          <strong>${imp.priority?.toUpperCase()} PRIORITY:</strong> ${imp.text}
        </span>
      </li>`).join('');
  }
}

function renderJobsTab(r) {
  const el = document.getElementById('jobs-list');
  if (!el) return;
  el.innerHTML = (r.jobRecommendations || []).map((j, i) => `
    <div class="job-card">
      <div class="job-rank">#${i + 1}</div>
      <div class="job-logo">${j.icon || '<i class="fa-solid fa-briefcase"></i>'}</div>
      <div class="job-info">
        <div class="job-title">${j.title}</div>
        <div class="job-company-row">
          <span class="job-company">🏢 ${j.company}</span>
          <span class="tag tag-indigo">${j.type || 'Full-time'}</span>
          <span class="tag tag-cyan">${j.level || 'Mid'}</span>
        </div>
        <div class="job-tags">
          ${(j.tags || []).map(t => `<span class="tag tag-green">${t}</span>`).join('')}
        </div>
      </div>
      <div class="job-match-col">
        <div class="job-match-pct" style="color:${scoreColor(j.matchScore)}">${j.matchScore}%</div>
        <div class="job-match-label">Match</div>
        <div class="job-salary">${j.salaryRange || ''}</div>
      </div>
    </div>`).join('');
}

function renderATSTab(r) {
  const scoreEl = document.getElementById('ats-score-val');
  if (scoreEl) scoreEl.textContent = r.atsScore;
  const checksEl = document.getElementById('ats-checks');
  if (checksEl && r.atsChecks) {
    checksEl.innerHTML = r.atsChecks.map(c => `
      <div class="ats-check">
        <span class="ats-check-icon">${c.passed ? '✅' : '❌'}</span>
        <div class="ats-check-text">
          <strong>${c.label}</strong>
          <span>${c.note}</span>
        </div>
      </div>`).join('');
  }
}


// ============================================================
//  TABS
// ============================================================

function switchTab(tab) {
  document.querySelectorAll('.tab-btn').forEach(b =>
    b.classList.toggle('active', b.dataset.tab === tab));
  document.querySelectorAll('.tab-panel').forEach(p =>
    p.classList.toggle('active', p.id === `panel-${tab}`));
}


// ============================================================
//  HISTORY
// ============================================================

function renderHistory() {
  const container = document.getElementById('history-list');
  if (!container) return;
  const session = authGetSession();
  const entries = session ? getUserHistory(session.email) : [];
  if (entries.length === 0) {
    container.innerHTML = `
      <div class="history-empty">
        <div class="history-empty-icon"><i class="fa-solid fa-clipboard-list"></i></div>
        <div style="font-size:1.1rem;font-weight:600;margin-bottom:8px;">No analyses yet</div>
        <div style="color:var(--text-muted);font-size:.875rem;">Your resume analyses will appear here.</div>
      </div>`;
    return;
  }
  container.innerHTML = entries.map(h => {
    const color = scoreColor(h.overallScore);
    return `
      <div class="history-item" onclick="loadHistoryResult('${h.id}')">
        <div class="history-score-badge" style="border-color:${color};color:${color};">
          ${h.overallScore}
        </div>
        <div class="history-info">
          <div class="history-name">${h.candidate}</div>
          <div class="history-meta">
            <span><i class="fa-solid fa-map"></i> ${h.targetRole}</span>
            <span><i class="fa-solid fa-trophy"></i> ${h.grade}</span>
            <span><i class="fa-regular fa-calendar-days"></i> ${h.date}</span>
          </div>
        </div>
        <div class="history-actions-col">
          <button class="icon-btn"
            onclick="event.stopPropagation();loadHistoryResult('${h.id}')" title="View">👁</button>
          <button class="icon-btn danger"
            onclick="event.stopPropagation();deleteHistory('${h.id}')" title="Delete">🗑</button>
        </div>
      </div>`;
  }).join('');
}

window.loadHistoryResult = function (id) {
  const entry = State.history.find(h => h.id == id);
  if (!entry) return;
  State.analysisResult = entry.result;
  renderResults(entry.result);
  navigate('results');
};

window.deleteHistory = function (id) {
  State.history = State.history.filter(h => h.id != id);
  localStorage.setItem('ra_history', JSON.stringify(State.history));
  renderHistory();
  showToast('Entry removed.', 'info');
};


// ============================================================
//  EXPORT
// ============================================================

function exportReport() {
  if (!State.analysisResult) { showToast('No result to export.', 'error'); return; }
  const r = State.analysisResult;
  const lines = [
    `AI RESUME ANALYSIS REPORT`,
    `Generated: ${new Date().toLocaleString()}`,
    `${'='.repeat(50)}`,
    `Candidate: ${r.candidate}`,
    `Target Role: ${r.targetRole}`,
    `Industry: ${r.industry}`,
    r._mlCareer ? `ML Recommended Career: ${r._mlCareer}` : '',
    ``,
    `OVERALL SCORE: ${r.overallScore}/100 (${r.grade})`,
    `${r.verdict}`,
    ``,
    `SUB-SCORES`,
    `Skills: ${r.subscores.skills}`,
    `Experience: ${r.subscores.experience}`,
    `Education: ${r.subscores.education}`,
    `Keywords: ${r.subscores.keywords}`,
    `Formatting: ${r.subscores.formatting}`,
    `Impact: ${r.subscores.impact}`,
    ``,
    `ATS SCORE: ${r.atsScore}/100`,
    ``,
    `TECHNICAL SKILLS`,
    (r.technicalSkills || []).map(s => `  • ${s.name} (${s.proficiency}%)`).join('\n'),
    ``,
    `MISSING SKILLS`,
    (r.missingSkills || []).map(s => `  ⚠ ${s}`).join('\n'),
    ``,
    `IMPROVEMENTS`,
    (r.improvements || []).map((imp, i) =>
      `  ${i + 1}. [${imp.priority?.toUpperCase()}] ${imp.text}`).join('\n'),
    ``,
    `TOP JOB MATCHES`,
    (r.jobRecommendations || []).slice(0, 5).map(j =>
      `  • ${j.title} @ ${j.company} — ${j.matchScore}% match — ${j.salaryRange}`
    ).join('\n'),
  ];
  const blob = new Blob([lines.join('\n')], { type: 'text/plain' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `resume-analysis-${r.candidate.replace(/\s+/g, '-')}.txt`;
  a.click();
  showToast('Report exported!', 'success');
}


// ============================================================
//  DEMO
// ============================================================

function loadDemo() {
  navigate('analyzer');
  document.getElementById('candidate-name').value = 'Sarah Chen';
  document.getElementById('target-role').value = 'Senior Frontend Developer';
  document.getElementById('target-industry').value = 'Technology';
  document.getElementById('experience-level').value = 'Senior';
  document.getElementById('age').value = '28';
  document.getElementById('education').value = 'Bachelor';
  document.getElementById('skills').value = 'React;TypeScript;Next.js;GraphQL;Jest';
  document.getElementById('interests').value = 'Frontend;UI/UX;Performance';
  document.getElementById('resume-text').value = `Sarah Chen | Frontend Engineer
Email: sarah@example.com | GitHub: github.com/sarahchen

SUMMARY
Results-driven frontend engineer with 6 years building scalable React applications. Led UI redesign increasing user retention 40%. Strong focus on performance optimization and accessible design.

EXPERIENCE
Senior Frontend Engineer — TechCorp, Inc. (2021–Present)
• Architected component library used across 12 product teams
• Reduced bundle size by 58% using code splitting & tree shaking
• Mentored 4 junior engineers; drove adoption of TypeScript
• Led migration from Redux to React Query, cutting boilerplate 60%

Frontend Engineer — StartupXYZ (2019–2021)
• Built real-time dashboard with WebSocket & D3.js
• Improved Lighthouse performance score from 62 to 94
• Collaborated with design team to create accessible UI components

SKILLS
React, TypeScript, JavaScript, Next.js, GraphQL, REST APIs, CSS/SCSS, Tailwind CSS, Jest, Cypress, Webpack, Git, Figma, Node.js

EDUCATION
B.Sc. Computer Science — State University (2019)

CERTIFICATIONS
AWS Certified Developer, Google Analytics Certified`;
  showToast('Demo resume loaded! Click Analyze.', 'info');
}


// ============================================================
//  HERO RING ANIMATION
// ============================================================

function renderHeroPreviewRing() {
  const svg = document.getElementById('hero-ring-svg');
  if (!svg) return;
  const score = 87, size = 120, stroke = 8;
  const r = (size / 2) - stroke;
  const circ = 2 * Math.PI * r;
  const offset = circ - (score / 100) * circ;
  svg.innerHTML = `
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none"
      stroke="rgba(255,255,255,0.06)" stroke-width="${stroke}"/>
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="url(#heroGrad)"
      stroke-width="${stroke}" stroke-dasharray="${circ}" stroke-dashoffset="${circ}"
      stroke-linecap="round"
      style="transition:stroke-dashoffset 1.4s cubic-bezier(.4,0,.2,1);"
      id="hero-ring-fill"/>
    <defs>
      <linearGradient id="heroGrad" x1="0%" y1="0%" x2="100%" y2="0%">
        <stop offset="0%" stop-color="#4F46E5"/>
        <stop offset="100%" stop-color="#06B6D4"/>
      </linearGradient>
    </defs>`;
  setTimeout(() => {
    const fill = document.getElementById('hero-ring-fill');
    if (fill) fill.style.strokeDashoffset = offset;
  }, 300);
}


// ============================================================
//  INIT
// ============================================================

document.addEventListener('DOMContentLoaded', () => {
  authInit();

  document.getElementById('cta-analyze')?.addEventListener('click', () => navigate('analyzer'));
  document.getElementById('cta-demo')?.addEventListener('click', loadDemo);
  document.getElementById('analyze-btn')?.addEventListener('click', analyzeResume);

  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  document.getElementById('export-btn')?.addEventListener('click', exportReport);
  document.getElementById('new-analysis-btn')?.addEventListener('click', () => navigate('analyzer'));

  initUploadZone();
  navigate('home');
  setTimeout(() => renderHeroPreviewRing(), 500);
});