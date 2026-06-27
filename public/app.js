/* ================================================================
   REAL ESTATE AI COMMAND CENTER v2.0 — Frontend Logic
   ================================================================
   AJAX simulation engine, live pipeline views, Chart.js analytics,
   notification system, and theme management.
   ================================================================ */

const API_BASE = '';

// ── State ──────────────────────────────────────────────────────
let notifications = [];
let gradeChart = null;
let scoreChart = null;
let budgetChart = null;

// ── Initialization ─────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  lucide.createIcons();
  initTheme();
  checkHealth();
  loadPipeline();
  initCharts();

  // Auto-refresh health every 30s
  setInterval(checkHealth, 30000);
});

// ── Health Check ───────────────────────────────────────────────
async function checkHealth() {
  try {
    const res = await fetch(`${API_BASE}/api/health`);
    const data = await res.json();

    // Server status
    document.getElementById('serverStatus').textContent = 'Online';
    document.getElementById('serverPort').textContent = data.port || '3000';

    // Ollama status
    const dot = document.getElementById('ollamaStatusDot');
    const text = document.getElementById('ollamaStatusText');
    const modelName = document.getElementById('aiModelName');
    const providerEl = document.getElementById('aiProvider');

    if (data.ollama?.status === 'online') {
      dot.className = 'status-dot status-online';
      text.textContent = 'Ollama Online';
      modelName.textContent = data.ollama.model || 'llama3';
      providerEl.textContent = 'Ollama Local';
    } else {
      dot.className = 'status-dot status-offline';
      text.textContent = 'Fallback Mode';
      modelName.textContent = data.ollama?.model || 'llama3';
      providerEl.textContent = 'Fallback Engine';
    }

    // Database status
    const dbStatus = document.getElementById('dbStatus');
    const dbCount = document.getElementById('dbRecordCount');
    const dbs = data.databases || {};
    const totalRecords = Object.values(dbs).reduce((acc, db) => acc + (db.records || 0), 0);
    const allOk = Object.values(dbs).every(db => db.status === 'ok');
    dbStatus.textContent = allOk ? 'All Systems OK' : 'Partial';
    dbCount.textContent = `${totalRecords} total records`;

  } catch {
    document.getElementById('serverStatus').textContent = 'Offline';
    document.getElementById('ollamaStatusDot').className = 'status-dot status-offline';
    document.getElementById('ollamaStatusText').textContent = 'Disconnected';
  }
}

// ── Simulation Tab Switching ───────────────────────────────────
function switchSimTab(tab) {
  document.querySelectorAll('.tab-content').forEach(el => el.classList.add('hidden'));
  document.querySelectorAll('.tab-btn').forEach(el => el.classList.remove('active'));

  document.getElementById(`tab-${tab}`).classList.remove('hidden');
  document.querySelector(`[data-tab="${tab}"]`).classList.add('active');
  lucide.createIcons();
}

// ── Console Logging ────────────────────────────────────────────
function logToConsole(label, data, type = 'info') {
  const console_ = document.getElementById('jsonConsole');
  const timestamp = new Date().toLocaleTimeString();

  const colors = {
    info: 'text-cyan-400',
    success: 'text-emerald-400',
    error: 'text-red-400',
    warning: 'text-amber-400'
  };

  const entry = document.createElement('div');
  entry.className = 'mb-3 animate-fade-in';
  entry.innerHTML = `
    <div class="flex items-center gap-2 mb-1">
      <span class="text-slate-600 text-[10px]">${timestamp}</span>
      <span class="${colors[type] || colors.info} text-[10px] font-semibold uppercase">${label}</span>
    </div>
    <pre class="text-xs leading-relaxed whitespace-pre-wrap break-all">${syntaxHighlight(data)}</pre>
  `;

  console_.appendChild(entry);
  console_.scrollTop = console_.scrollHeight;
}

function syntaxHighlight(obj) {
  if (typeof obj === 'string') {
    try { obj = JSON.parse(obj); } catch { return escapeHtml(obj); }
  }
  const json = JSON.stringify(obj, null, 2);
  return json.replace(/("(\\u[\da-fA-F]{4}|\\[^u]|[^\\"])*"(\s*:)?|\b(true|false|null)\b|-?\d+(?:\.\d*)?(?:[eE][+\-]?\d+)?)/g, (match) => {
    let cls = 'json-number';
    if (/^"/.test(match)) {
      cls = /:$/.test(match) ? 'json-key' : 'json-string';
    } else if (/true|false/.test(match)) {
      cls = 'json-boolean';
    } else if (/null/.test(match)) {
      cls = 'json-null';
    }
    return `<span class="${cls}">${escapeHtml(match)}</span>`;
  });
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

function clearConsole() {
  document.getElementById('jsonConsole').innerHTML = '<p class="text-slate-500 text-xs">Console cleared.</p>';
}

// ── Lead Submission ────────────────────────────────────────────
async function submitLead() {
  const btn = document.getElementById('btnSubmitLead');
  const origHTML = btn.innerHTML;
  btn.innerHTML = '<span class="loading-spinner"></span> Processing...';
  btn.disabled = true;

  const payload = {
    name: document.getElementById('leadName').value,
    email: document.getElementById('leadEmail').value,
    phone: document.getElementById('leadPhone').value,
    property_type: document.getElementById('leadPropertyType').value,
    budget_min: parseInt(document.getElementById('leadBudgetMin').value) || 0,
    budget_max: parseInt(document.getElementById('leadBudgetMax').value) || 0,
    location: document.getElementById('leadLocation').value,
    notes: document.getElementById('leadNotes').value
  };

  logToConsole('SENDING', { endpoint: '/api/real-estate-lead', payload }, 'info');

  try {
    const res = await fetch(`${API_BASE}/api/real-estate-lead`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();

    logToConsole('RESPONSE', data, 'success');

    // Hot lead notification
    if (data.lead?.ai_analysis?.priority === 'hot') {
      addNotification({
        type: 'hot-lead',
        title: `🔥 HOT LEAD: ${data.lead.name}`,
        message: `Score ${data.lead.ai_analysis.lead_score} | Grade ${data.lead.ai_analysis.lead_grade} | $${(data.lead.ai_analysis.estimated_commission || 0).toLocaleString()} commission`,
        time: new Date().toLocaleTimeString()
      });
    }

    // Refresh pipeline & analytics
    loadPipeline();

  } catch (err) {
    logToConsole('ERROR', { message: err.message }, 'error');
  } finally {
    btn.innerHTML = origHTML;
    btn.disabled = false;
    lucide.createIcons();
  }
}

// ── Listing Generation ─────────────────────────────────────────
async function generateListing() {
  const btn = document.getElementById('btnGenListing');
  const origHTML = btn.innerHTML;
  btn.innerHTML = '<span class="loading-spinner"></span> Generating...';
  btn.disabled = true;

  const payload = {
    address: document.getElementById('listAddress').value,
    price: parseInt(document.getElementById('listPrice').value) || 0,
    bedrooms: parseInt(document.getElementById('listBeds').value) || 0,
    bathrooms: parseInt(document.getElementById('listBaths').value) || 0,
    sqft: parseInt(document.getElementById('listSqft').value) || 0,
    special_features: document.getElementById('listFeatures').value.split(',').map(s => s.trim()).filter(Boolean)
  };

  logToConsole('SENDING', { endpoint: '/api/generate-listing', payload }, 'info');

  try {
    const res = await fetch(`${API_BASE}/api/generate-listing`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    logToConsole('LISTING GENERATED', data, 'success');
  } catch (err) {
    logToConsole('ERROR', { message: err.message }, 'error');
  } finally {
    btn.innerHTML = origHTML;
    btn.disabled = false;
    lucide.createIcons();
  }
}

// ── Valuation Request ──────────────────────────────────────────
async function requestValuation() {
  const btn = document.getElementById('btnValuation');
  const origHTML = btn.innerHTML;
  btn.innerHTML = '<span class="loading-spinner"></span> Appraising...';
  btn.disabled = true;

  const payload = {
    address: document.getElementById('valAddress').value,
    sqft: parseInt(document.getElementById('valSqft').value) || 0,
    bedrooms: parseInt(document.getElementById('valBeds').value) || 0,
    bathrooms: parseFloat(document.getElementById('valBaths').value) || 0,
    year_built: parseInt(document.getElementById('valYear').value) || 2000,
    condition: document.getElementById('valCondition').value,
    location: document.getElementById('valLocation').value,
    lot_size: document.getElementById('valLot').value
  };

  logToConsole('SENDING', { endpoint: '/api/property-valuation', payload }, 'info');

  try {
    const res = await fetch(`${API_BASE}/api/property-valuation`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    logToConsole('VALUATION COMPLETE', data, 'success');
  } catch (err) {
    logToConsole('ERROR', { message: err.message }, 'error');
  } finally {
    btn.innerHTML = origHTML;
    btn.disabled = false;
    lucide.createIcons();
  }
}

// ── Cron Triggers ──────────────────────────────────────────────
async function triggerCron(type) {
  logToConsole('CRON TRIGGER', { endpoint: `/api/cron/${type}` }, 'warning');

  try {
    const res = await fetch(`${API_BASE}/api/cron/${type}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' }
    });
    const data = await res.json();
    logToConsole(`CRON ${type.toUpperCase()} RESULT`, data, 'success');

    if (type === 'weekly-report' || type === 'market-intel') {
      addNotification({
        type: 'cron',
        title: `📊 ${type === 'weekly-report' ? 'Weekly Report' : 'Market Intel Brief'} Generated`,
        message: `Template saved. Click to preview.`,
        time: new Date().toLocaleTimeString(),
        template: data.template_path
      });
    }

    if (type === 'daily-nurture') {
      addNotification({
        type: 'nurture',
        title: `💌 Nurture Scan Complete`,
        message: `${data.nurtures?.length || 0} drip messages generated for stale leads.`,
        time: new Date().toLocaleTimeString()
      });
      loadPipeline();
    }

  } catch (err) {
    logToConsole('ERROR', { message: err.message }, 'error');
  }
}

// ── Pipeline View ──────────────────────────────────────────────
async function loadPipeline() {
  try {
    const res = await fetch(`${API_BASE}/api/leads`);
    const data = await res.json();
    const leads = data.data || [];

    // Update pipeline value
    const totalCommission = leads.reduce((acc, l) => acc + (l.ai_analysis?.estimated_commission || 0), 0);
    document.getElementById('pipelineValue').textContent = `$${totalCommission.toLocaleString()}`;
    document.getElementById('pipelineLeads').textContent = `${leads.length} active leads`;
    document.getElementById('pipelineCountBadge').textContent = `${leads.length} leads`;

    const container = document.getElementById('pipelineContainer');

    if (leads.length === 0) {
      container.innerHTML = `
        <div class="text-center py-12 text-slate-500">
          <div class="w-12 h-12 mx-auto mb-3 opacity-30 flex items-center justify-center">
            <i data-lucide="inbox" class="w-12 h-12"></i>
          </div>
          <p class="text-sm">No leads in pipeline yet.</p>
          <p class="text-xs mt-1">Use the Lead Injector to add your first lead.</p>
        </div>
      `;
      lucide.createIcons();
      return;
    }

    // Sort: hot first, then warm, then cold
    const priorityOrder = { hot: 0, warm: 1, cold: 2 };
    leads.sort((a, b) => (priorityOrder[a.ai_analysis?.priority] || 2) - (priorityOrder[b.ai_analysis?.priority] || 2));

    container.innerHTML = leads.map(lead => {
      const a = lead.ai_analysis || {};
      const priorityClass = a.priority === 'hot' ? 'badge-hot' : a.priority === 'warm' ? 'badge-warm' : 'badge-cold';
      const providerBadge = lead.ai_provider === 'ollama' ? 'badge-ollama' : 'badge-fallback';
      const borderColor = a.priority === 'hot' ? 'border-l-red-500' : a.priority === 'warm' ? 'border-l-amber-500' : 'border-l-slate-600';

      return `
        <div class="glass rounded-xl p-4 mb-3 card-hover border-l-4 ${borderColor} animate-fade-in">
          <div class="flex items-start justify-between mb-2">
            <div>
              <h3 class="text-sm font-semibold text-white">${escapeHtml(lead.name || 'Unknown')}</h3>
              <p class="text-xs text-slate-500">${escapeHtml(lead.email || '')} · ${escapeHtml(lead.phone || '')}</p>
            </div>
            <div class="flex items-center gap-2">
              <span class="badge ${priorityClass}">${a.priority || 'unknown'}</span>
              <span class="badge ${providerBadge}">${lead.ai_provider || '?'}</span>
            </div>
          </div>
          <div class="grid grid-cols-4 gap-3 mt-3">
            <div class="text-center">
              <p class="text-lg font-bold text-white">${a.lead_score ?? '—'}</p>
              <p class="text-[10px] text-slate-500 uppercase">Score</p>
            </div>
            <div class="text-center">
              <p class="text-lg font-bold text-white">${a.lead_grade ?? '—'}</p>
              <p class="text-[10px] text-slate-500 uppercase">Grade</p>
            </div>
            <div class="text-center">
              <p class="text-lg font-bold text-emerald-400">$${(a.estimated_commission || 0).toLocaleString()}</p>
              <p class="text-[10px] text-slate-500 uppercase">Commission</p>
            </div>
            <div class="text-center">
              <p class="text-lg font-bold text-white">${escapeHtml(lead.property_type || '—')}</p>
              <p class="text-[10px] text-slate-500 uppercase">Type</p>
            </div>
          </div>
          <div class="mt-3 pt-3 border-t border-white/5">
            <p class="text-xs text-slate-400">${escapeHtml(a.qualification_notes || '')}</p>
          </div>
        </div>
      `;
    }).join('');

    lucide.createIcons();

    // Update analytics
    updateCharts(leads);

  } catch (err) {
    console.error('Pipeline load error:', err);
  }
}

// ── Chart.js Analytics ─────────────────────────────────────────
function initCharts() {
  const chartDefaults = {
    color: '#64748b',
    borderColor: 'rgba(255,255,255,0.05)',
    font: { family: 'Inter' }
  };
  Chart.defaults.color = chartDefaults.color;
  Chart.defaults.borderColor = chartDefaults.borderColor;
  Chart.defaults.font.family = chartDefaults.font.family;

  // Grade Distribution (Doughnut)
  gradeChart = new Chart(document.getElementById('chartGrade'), {
    type: 'doughnut',
    data: {
      labels: ['A — Hot', 'B — Warm', 'C — Warm', 'D — Cold'],
      datasets: [{
        data: [0, 0, 0, 0],
        backgroundColor: ['#ef4444', '#f59e0b', '#06b6d4', '#6b7280'],
        borderWidth: 0,
        hoverOffset: 8
      }]
    },
    options: {
      responsive: true,
      cutout: '65%',
      plugins: {
        legend: { position: 'bottom', labels: { padding: 12, usePointStyle: true, pointStyleWidth: 8, font: { size: 10 } } }
      }
    }
  });

  // Score Distribution (Bar)
  scoreChart = new Chart(document.getElementById('chartScore'), {
    type: 'bar',
    data: {
      labels: ['0-20', '21-40', '41-60', '61-80', '81-100'],
      datasets: [{
        label: 'Leads',
        data: [0, 0, 0, 0, 0],
        backgroundColor: ['#6b7280', '#f59e0b', '#06b6d4', '#10b981', '#ef4444'],
        borderRadius: 6,
        borderSkipped: false
      }]
    },
    options: {
      responsive: true,
      plugins: { legend: { display: false } },
      scales: {
        y: { beginAtZero: true, ticks: { stepSize: 1, font: { size: 10 } }, grid: { color: 'rgba(255,255,255,0.03)' } },
        x: { grid: { display: false }, ticks: { font: { size: 10 } } }
      }
    }
  });

  // Budget Spectrum (Bar)
  budgetChart = new Chart(document.getElementById('chartBudget'), {
    type: 'bar',
    data: {
      labels: ['<250K', '250-500K', '500K-750K', '750K-1M', '1M+'],
      datasets: [{
        label: 'Leads',
        data: [0, 0, 0, 0, 0],
        backgroundColor: 'rgba(139,92,246,0.5)',
        borderColor: '#8b5cf6',
        borderWidth: 1,
        borderRadius: 6,
        borderSkipped: false
      }]
    },
    options: {
      responsive: true,
      plugins: { legend: { display: false } },
      scales: {
        y: { beginAtZero: true, ticks: { stepSize: 1, font: { size: 10 } }, grid: { color: 'rgba(255,255,255,0.03)' } },
        x: { grid: { display: false }, ticks: { font: { size: 10 } } }
      }
    }
  });
}

function updateCharts(leads) {
  // Grade distribution
  const grades = { A: 0, B: 0, C: 0, D: 0 };
  leads.forEach(l => {
    const g = l.ai_analysis?.lead_grade;
    if (g && grades.hasOwnProperty(g)) grades[g]++;
  });
  gradeChart.data.datasets[0].data = [grades.A, grades.B, grades.C, grades.D];
  gradeChart.update();

  // Score distribution
  const scoreBuckets = [0, 0, 0, 0, 0];
  leads.forEach(l => {
    const s = l.ai_analysis?.lead_score || 0;
    if (s <= 20) scoreBuckets[0]++;
    else if (s <= 40) scoreBuckets[1]++;
    else if (s <= 60) scoreBuckets[2]++;
    else if (s <= 80) scoreBuckets[3]++;
    else scoreBuckets[4]++;
  });
  scoreChart.data.datasets[0].data = scoreBuckets;
  scoreChart.update();

  // Budget spectrum
  const budgetBuckets = [0, 0, 0, 0, 0];
  leads.forEach(l => {
    const mid = ((l.budget_min || 0) + (l.budget_max || 0)) / 2;
    if (mid < 250000) budgetBuckets[0]++;
    else if (mid < 500000) budgetBuckets[1]++;
    else if (mid < 750000) budgetBuckets[2]++;
    else if (mid < 1000000) budgetBuckets[3]++;
    else budgetBuckets[4]++;
  });
  budgetChart.data.datasets[0].data = budgetBuckets;
  budgetChart.update();
}

// ── Notifications ──────────────────────────────────────────────
function toggleNotifications() {
  const panel = document.getElementById('notifPanel');
  panel.classList.toggle('hidden');
}

function addNotification(notif) {
  notifications.unshift(notif);

  // Update badge
  const badge = document.getElementById('notifBadge');
  badge.textContent = notifications.length;
  badge.classList.remove('hidden');

  // Render list
  const list = document.getElementById('notifList');
  const iconMap = {
    'hot-lead': '🔥',
    'cron': '📊',
    'nurture': '💌'
  };

  list.innerHTML = notifications.map((n, i) => `
    <div class="glass rounded-xl p-4 animate-slide-in-right card-hover" style="animation-delay: ${i * 50}ms">
      <div class="flex items-start gap-3">
        <span class="text-xl">${iconMap[n.type] || '🔔'}</span>
        <div class="flex-1 min-w-0">
          <p class="text-sm font-semibold text-white">${escapeHtml(n.title)}</p>
          <p class="text-xs text-slate-400 mt-1">${escapeHtml(n.message)}</p>
          ${n.template ? `<button onclick="viewTemplate('${n.template.split('/').pop()}')" class="text-xs text-emerald-400 mt-2 hover:underline">View Template →</button>` : ''}
          <p class="text-[10px] text-slate-600 mt-2">${n.time}</p>
        </div>
      </div>
    </div>
  `).join('');

  // Flash the bell
  const bellBtn = document.querySelector('[title="Notifications"]');
  bellBtn.classList.add('animate-bounce');
  setTimeout(() => bellBtn.classList.remove('animate-bounce'), 1000);

  // Auto-open notification panel for hot leads
  if (notif.type === 'hot-lead') {
    const panel = document.getElementById('notifPanel');
    if (panel.classList.contains('hidden')) {
      panel.classList.remove('hidden');
    }
  }
}

// ── Template Viewer ────────────────────────────────────────────
function viewTemplate(filename) {
  const modal = document.getElementById('templateModal');
  const iframe = document.getElementById('templateIframe');
  const title = document.getElementById('templateModalTitle');

  title.textContent = filename;
  iframe.src = `/templates/${filename}`;
  modal.classList.remove('hidden');
  modal.style.display = 'flex';
}

function closeTemplateModal() {
  const modal = document.getElementById('templateModal');
  modal.classList.add('hidden');
  modal.style.display = 'none';
}

// ── Theme Toggle ───────────────────────────────────────────────
function initTheme() {
  const saved = localStorage.getItem('theme') || 'dark';
  document.documentElement.classList.toggle('light', saved === 'light');
  document.documentElement.classList.toggle('dark', saved === 'dark');
  updateThemeIcon(saved);
}

function toggleTheme() {
  const isLight = document.documentElement.classList.contains('light');
  const newTheme = isLight ? 'dark' : 'light';
  document.documentElement.classList.toggle('light', newTheme === 'light');
  document.documentElement.classList.toggle('dark', newTheme === 'dark');

  if (newTheme === 'dark') {
    document.body.classList.add('bg-[#0a0e1a]');
    document.body.classList.remove('bg-slate-100');
  } else {
    document.body.classList.remove('bg-[#0a0e1a]');
    document.body.classList.add('bg-slate-100');
  }

  localStorage.setItem('theme', newTheme);
  updateThemeIcon(newTheme);
}

function updateThemeIcon(theme) {
  const icon = document.getElementById('themeIcon');
  icon.setAttribute('data-lucide', theme === 'dark' ? 'moon' : 'sun');
  lucide.createIcons();
}

// ── Randomize Lead Data ────────────────────────────────────────
function randomizeLead() {
  const names = ['Sarah Chen', 'Marcus Johnson', 'Elena Rodriguez', 'David Kim', 'Aisha Patel', 'James O\'Brien', 'Mei Lin', 'Carlos Santos', 'Emma Thompson', 'Raj Gupta'];
  const types = ['residential', 'luxury', 'commercial', 'condo', 'townhouse'];
  const locations = ['Downtown Core', 'Suburban Greenbelt', 'Lakefront District', 'Tech Corridor', 'Heritage Quarter', 'University Heights', 'Marina Bay', 'Mountain View Estates', 'Oakwood Hills', 'Riverside Commons'];
  const notes = ['Pre-approved buyer', 'Relocating from out of state', 'Investment property interest', 'First-time buyer', 'Downsizing from larger home', 'Looking for school district quality', 'Remote worker seeking home office', 'Cash buyer', 'Needs quick closing', 'Flexible timeline'];

  const name = names[Math.floor(Math.random() * names.length)];
  const firstName = name.split(' ')[0].toLowerCase();
  const budgetMin = [200000, 300000, 400000, 500000, 600000, 750000, 1000000][Math.floor(Math.random() * 7)];
  const budgetMax = budgetMin + [100000, 150000, 200000, 300000, 500000][Math.floor(Math.random() * 5)];

  document.getElementById('leadName').value = name;
  document.getElementById('leadEmail').value = `${firstName}@email.com`;
  document.getElementById('leadPhone').value = `+1 (${500 + Math.floor(Math.random() * 500)}) ${100 + Math.floor(Math.random() * 900)}-${1000 + Math.floor(Math.random() * 9000)}`;
  document.getElementById('leadPropertyType').value = types[Math.floor(Math.random() * types.length)];
  document.getElementById('leadBudgetMin').value = budgetMin;
  document.getElementById('leadBudgetMax').value = budgetMax;
  document.getElementById('leadLocation').value = locations[Math.floor(Math.random() * locations.length)];
  document.getElementById('leadNotes').value = notes[Math.floor(Math.random() * notes.length)];
}
