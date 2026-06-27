/*  ================================================================
    REAL ESTATE AI COMMAND CENTER v2.0 — Backend Automation Engine
    ================================================================
    Express server handling 3 webhooks + 3 cron triggers,
    powered by Ollama AI with deterministic fallback handlers.
    ================================================================ */

require('dotenv').config();
const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');
const { v4: uuidv4 } = require('uuid');

const app = express();
const PORT = process.env.PORT || 3000;
const OLLAMA_URL = process.env.OLLAMA_URL || 'http://localhost:11434';
const OLLAMA_MODEL = process.env.OLLAMA_MODEL || 'llama3';

// ── Middleware ──────────────────────────────────────────────────
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// ── Database Helpers ───────────────────────────────────────────
const DB_DIR = path.join(__dirname, 'database');

function readDB(filename) {
  const filepath = path.join(DB_DIR, filename);
  try {
    const raw = fs.readFileSync(filepath, 'utf-8');
    return JSON.parse(raw);
  } catch {
    return [];
  }
}

function writeDB(filename, data) {
  const filepath = path.join(DB_DIR, filename);
  fs.writeFileSync(filepath, JSON.stringify(data, null, 2), 'utf-8');
}

function appendDB(filename, record) {
  const data = readDB(filename);
  data.push(record);
  writeDB(filename, data);
  return data;
}

// ── Ollama AI Integration ──────────────────────────────────────
async function callOllama(systemPrompt, userPrompt) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30000);

  try {
    const response = await fetch(`${OLLAMA_URL}/v1/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        model: OLLAMA_MODEL,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt }
        ],
        temperature: 0.7,
        stream: false
      })
    });

    clearTimeout(timeout);

    if (!response.ok) {
      throw new Error(`Ollama returned ${response.status}`);
    }

    const result = await response.json();
    const content = result.choices?.[0]?.message?.content || '';

    // Extract JSON from response (handle markdown code blocks)
    const jsonMatch = content.match(/```(?:json)?\s*([\s\S]*?)```/) || [null, content];
    const cleaned = jsonMatch[1].trim();
    return { data: JSON.parse(cleaned), provider: 'ollama' };
  } catch (err) {
    clearTimeout(timeout);
    console.log(`⚠️  Ollama unavailable (${err.message}). Using fallback generator.`);
    return null; // Signal to use fallback
  }
}

// ── Fallback Data Generators ───────────────────────────────────

function fallbackLeadScore(lead) {
  const midBudget = ((lead.budget_min || 200000) + (lead.budget_max || 500000)) / 2;
  const budgetFactor = Math.min(midBudget / 1500000, 1) * 40;
  const hasPhone = lead.phone ? 15 : 0;
  const hasEmail = lead.email ? 10 : 0;
  const typeFactor = ['luxury', 'commercial'].includes((lead.property_type || '').toLowerCase()) ? 20 : 10;
  const rawScore = Math.round(budgetFactor + hasPhone + hasEmail + typeFactor + Math.random() * 15);
  const score = Math.min(Math.max(rawScore, 12), 98);

  let grade, priority;
  if (score >= 75) { grade = 'A'; priority = 'hot'; }
  else if (score >= 55) { grade = 'B'; priority = 'warm'; }
  else if (score >= 35) { grade = 'C'; priority = 'warm'; }
  else { grade = 'D'; priority = 'cold'; }

  const commission = Math.round(midBudget * 0.03);

  return {
    lead_score: score,
    lead_grade: grade,
    priority: priority,
    estimated_commission: commission,
    qualification_notes: `${lead.name || 'Prospect'} is evaluating ${lead.property_type || 'residential'} properties in ${lead.location || 'the metro area'} with a budget midpoint of $${midBudget.toLocaleString()}. The lead demonstrates ${score >= 60 ? 'strong' : 'moderate'} purchasing intent based on provided parameters. Recommended ${priority === 'hot' ? 'immediate outreach within 24 hours' : 'scheduled follow-up within the week'}.`,
    buying_signals: [
      'Defined budget range provided',
      `Active interest in ${lead.property_type || 'residential'} segment`,
      lead.location ? `Specific location preference: ${lead.location}` : 'Exploring multiple areas'
    ],
    risk_factors: [
      score < 50 ? 'Below-average engagement score' : 'None identified',
      !lead.phone ? 'No phone contact provided' : 'Direct phone line available',
      midBudget < 300000 ? 'Budget below median market entry point' : 'Budget within competitive range'
    ],
    personalized_message: `Hi ${lead.name || 'there'}! I noticed you're exploring ${lead.property_type || 'residential'} opportunities in ${lead.location || 'the area'}. I've been working with buyers in that exact market segment and have some off-market listings that might be a perfect fit for your $${(lead.budget_min || 200000).toLocaleString()}–$${(lead.budget_max || 500000).toLocaleString()} range. Would you be open to a quick 10-minute call this week?`
  };
}

function fallbackListingCopy(spec) {
  const price = spec.price || 750000;
  const beds = spec.bedrooms || 3;
  const baths = spec.bathrooms || 2;
  const sqft = spec.sqft || 2200;
  const features = spec.special_features || ['Modern kitchen', 'Hardwood floors'];

  return {
    headline: `Stunning ${beds}-Bed Masterpiece — Redefine Your Living Standard`,
    tagline: `Where Luxury Meets Effortless Living`,
    full_description: `Welcome to ${spec.address || 'this extraordinary residence'}, a breathtaking ${sqft.toLocaleString()} sq ft home that seamlessly blends modern sophistication with timeless elegance. Priced at $${price.toLocaleString()}, this ${beds}-bedroom, ${baths}-bathroom property represents an exceptional opportunity for discerning buyers seeking the perfect balance of luxury and livability.\n\nStep inside to discover an open-concept floor plan flooded with natural light, featuring premium finishes at every turn. The gourmet kitchen is a chef's dream, equipped with top-tier appliances, quartz countertops, and a sprawling island perfect for entertaining. The primary suite offers a spa-inspired ensuite with dual vanities and a walk-in closet that rivals boutique dressing rooms.\n\nOutdoor living is equally impressive, with a professionally landscaped yard that creates a private oasis for relaxation and entertaining. ${features.join(', ')} are just a few of the exceptional amenities that elevate this home above the competition.\n\nLocated in one of the area's most sought-after neighborhoods, residents enjoy proximity to top-rated schools, premier dining, and convenient commuter access. This is more than a home — it's a lifestyle upgrade. Schedule your private showing today before this opportunity passes.`,
    social_media_caption: `🏡 JUST LISTED ✨\n\n${spec.address || 'Premium Location'}\n💰 $${price.toLocaleString()}\n🛏️ ${beds} Beds · 🛁 ${baths} Baths · 📐 ${sqft.toLocaleString()} sqft\n\n${features.slice(0, 3).map(f => `✅ ${f}`).join('\n')}\n\nThis won't last long — DM for details! 📩\n\n#RealEstate #DreamHome #LuxuryLiving #JustListed #HomeForSale #PropertyGoals #OpenHouse #RealEstateAgent #NewListing #${(spec.location || 'Metro').replace(/\s+/g, '')}Homes`,
    key_selling_points: [
      `${beds} spacious bedrooms with premium finishes`,
      `${sqft.toLocaleString()} sq ft of meticulously designed living space`,
      `Gourmet kitchen with top-tier appliances`,
      `Spa-inspired primary bathroom suite`,
      `Professionally landscaped private outdoor retreat`,
      `Prime location with top-rated school access`
    ]
  };
}

function fallbackValuation(property) {
  const sqft = property.sqft || 2000;
  const beds = property.bedrooms || 3;
  const baths = property.bathrooms || 2;
  const year = property.year_built || 2005;
  const age = 2026 - year;

  // Deterministic valuation algorithm
  const basePricePSF = 185;
  const ageFactor = Math.max(0.7, 1 - (age * 0.008));
  const bedFactor = 1 + (beds - 3) * 0.04;
  const bathFactor = 1 + (baths - 2) * 0.03;
  const conditionMultiplier = property.condition === 'excellent' ? 1.12 : property.condition === 'good' ? 1.05 : 1.0;

  const ppsf = Math.round(basePricePSF * ageFactor * bedFactor * bathFactor * conditionMultiplier);
  const estimated = Math.round(ppsf * sqft);
  const rangeLow = Math.round(estimated * 0.92);
  const rangeHigh = Math.round(estimated * 1.08);

  return {
    estimated_value: estimated,
    value_range_low: rangeLow,
    value_range_high: rangeHigh,
    price_per_sqft: ppsf,
    market_trend: 'stable',
    confidence_score: 78,
    executive_summary: `Based on comparative market analysis, the subject property at ${property.address || 'the specified location'} is valued at approximately $${estimated.toLocaleString()} ($${ppsf}/sqft). The ${sqft.toLocaleString()} sq ft, ${beds}-bed/${baths}-bath residence built in ${year} falls within a value range of $${rangeLow.toLocaleString()} to $${rangeHigh.toLocaleString()}. Current market conditions in the area indicate stable pricing with moderate buyer demand, suggesting favorable conditions for both listing and acquisition strategies.`
  };
}

// ── Welcome Email Template Generator ───────────────────────────

function generateWelcomeEmail(lead, analysis) {
  const priorityColor = analysis.priority === 'hot' ? '#ef4444' : analysis.priority === 'warm' ? '#f59e0b' : '#6b7280';
  const priorityLabel = analysis.priority.toUpperCase();

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Welcome to Elite Realty — ${lead.name || 'Valued Client'}</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { font-family: 'Segoe UI', system-ui, -apple-system, sans-serif; background: #0f172a; color: #e2e8f0; }
    .container { max-width: 640px; margin: 0 auto; background: linear-gradient(135deg, #1e293b 0%, #0f172a 100%); }
    .header { background: linear-gradient(135deg, #10b981 0%, #059669 100%); padding: 40px 32px; text-align: center; }
    .header h1 { color: white; font-size: 28px; font-weight: 700; letter-spacing: -0.5px; }
    .header p { color: rgba(255,255,255,0.85); font-size: 14px; margin-top: 8px; }
    .priority-badge { display: inline-block; background: ${priorityColor}; color: white; padding: 4px 16px; border-radius: 999px; font-size: 11px; font-weight: 700; letter-spacing: 1px; margin-top: 12px; }
    .body-content { padding: 32px; }
    .greeting { font-size: 20px; font-weight: 600; color: #f1f5f9; margin-bottom: 16px; }
    .message { font-size: 15px; line-height: 1.7; color: #94a3b8; margin-bottom: 24px; }
    .stats-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 24px; }
    .stat-card { background: rgba(255,255,255,0.05); border: 1px solid rgba(255,255,255,0.08); border-radius: 12px; padding: 16px; text-align: center; }
    .stat-value { font-size: 22px; font-weight: 700; color: #10b981; }
    .stat-label { font-size: 11px; color: #64748b; text-transform: uppercase; letter-spacing: 1px; margin-top: 4px; }
    .cta-button { display: block; background: linear-gradient(135deg, #10b981 0%, #059669 100%); color: white; text-align: center; padding: 16px 32px; border-radius: 12px; font-size: 16px; font-weight: 600; text-decoration: none; margin: 24px 0; transition: transform 0.2s; }
    .cta-button:hover { transform: scale(1.02); }
    .signals-section { background: rgba(16,185,129,0.08); border: 1px solid rgba(16,185,129,0.2); border-radius: 12px; padding: 20px; margin-bottom: 24px; }
    .signals-title { font-size: 13px; font-weight: 600; color: #10b981; text-transform: uppercase; letter-spacing: 1px; margin-bottom: 12px; }
    .signal-item { font-size: 14px; color: #94a3b8; padding: 4px 0; }
    .signal-item::before { content: "✦ "; color: #10b981; }
    .footer { background: rgba(0,0,0,0.3); padding: 24px 32px; text-align: center; border-top: 1px solid rgba(255,255,255,0.05); }
    .footer p { font-size: 12px; color: #475569; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <h1>🏠 Elite Realty Group</h1>
      <p>Your Premium Real Estate Intelligence Partner</p>
      <span class="priority-badge">${priorityLabel} PRIORITY LEAD</span>
    </div>
    <div class="body-content">
      <p class="greeting">Welcome, ${lead.name || 'Valued Client'}!</p>
      <p class="message">${analysis.personalized_message || 'Thank you for your interest in our premium real estate services. Our team of expert agents is ready to help you find your perfect property.'}</p>

      <div class="stats-grid">
        <div class="stat-card">
          <div class="stat-value">${analysis.lead_score || 'N/A'}</div>
          <div class="stat-label">Match Score</div>
        </div>
        <div class="stat-card">
          <div class="stat-value">$${(analysis.estimated_commission || 0).toLocaleString()}</div>
          <div class="stat-label">Est. Commission</div>
        </div>
        <div class="stat-card">
          <div class="stat-value">${lead.property_type || 'Residential'}</div>
          <div class="stat-label">Property Type</div>
        </div>
        <div class="stat-card">
          <div class="stat-value">${lead.location || 'Metro Area'}</div>
          <div class="stat-label">Target Area</div>
        </div>
      </div>

      <div class="signals-section">
        <p class="signals-title">Buying Signals Detected</p>
        ${(analysis.buying_signals || ['Active inquiry']).map(s => `<p class="signal-item">${s}</p>`).join('\n        ')}
      </div>

      <a href="#" class="cta-button">Schedule Your Private Consultation →</a>

      <p class="message">Our AI-powered matching engine has analyzed your preferences and is actively scanning ${lead.location || 'the market'} for properties that align with your criteria. Expect a curated selection within 24 hours.</p>
    </div>
    <div class="footer">
      <p>Elite Realty Group — AI Command Center v2.0</p>
      <p style="margin-top:8px;">Generated ${new Date().toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}</p>
    </div>
  </div>
</body>
</html>`;
}

// ── Weekly Report Template Generator ───────────────────────────

function generateWeeklyReportHTML(stats) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Weekly Performance Report — Elite Realty AI</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { font-family: 'Segoe UI', system-ui, sans-serif; background: #0f172a; color: #e2e8f0; padding: 24px; }
    .container { max-width: 800px; margin: 0 auto; }
    .header { text-align: center; padding: 40px 0; border-bottom: 1px solid rgba(255,255,255,0.1); margin-bottom: 32px; }
    .header h1 { font-size: 32px; font-weight: 800; background: linear-gradient(135deg, #10b981, #06b6d4); -webkit-background-clip: text; -webkit-text-fill-color: transparent; }
    .header p { color: #64748b; margin-top: 8px; }
    .metrics-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 16px; margin-bottom: 32px; }
    .metric-card { background: rgba(255,255,255,0.05); border: 1px solid rgba(255,255,255,0.08); border-radius: 16px; padding: 24px; text-align: center; }
    .metric-value { font-size: 28px; font-weight: 800; color: #10b981; }
    .metric-label { font-size: 12px; color: #64748b; text-transform: uppercase; letter-spacing: 1px; margin-top: 6px; }
    .section { background: rgba(255,255,255,0.03); border: 1px solid rgba(255,255,255,0.06); border-radius: 16px; padding: 24px; margin-bottom: 24px; }
    .section h2 { font-size: 18px; font-weight: 700; color: #f1f5f9; margin-bottom: 16px; display: flex; align-items: center; gap: 8px; }
    .table { width: 100%; border-collapse: collapse; }
    .table th { text-align: left; font-size: 11px; color: #64748b; text-transform: uppercase; letter-spacing: 1px; padding: 8px 12px; border-bottom: 1px solid rgba(255,255,255,0.08); }
    .table td { padding: 10px 12px; font-size: 14px; color: #94a3b8; border-bottom: 1px solid rgba(255,255,255,0.04); }
    .badge { display: inline-block; padding: 2px 10px; border-radius: 999px; font-size: 11px; font-weight: 600; }
    .badge-hot { background: rgba(239,68,68,0.15); color: #ef4444; }
    .badge-warm { background: rgba(245,158,11,0.15); color: #f59e0b; }
    .badge-cold { background: rgba(107,114,128,0.15); color: #9ca3af; }
    .brief { font-size: 15px; line-height: 1.8; color: #94a3b8; }
    .footer { text-align: center; padding: 24px 0; color: #475569; font-size: 12px; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <h1>📊 Weekly Performance Report</h1>
      <p>Elite Realty AI Command Center — Generated ${new Date().toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}</p>
    </div>
    <div class="metrics-grid">
      <div class="metric-card"><div class="metric-value">${stats.totalLeads}</div><div class="metric-label">Total Leads</div></div>
      <div class="metric-card"><div class="metric-value">${stats.avgScore}</div><div class="metric-label">Avg AI Score</div></div>
      <div class="metric-card"><div class="metric-value">$${stats.totalPipeline}</div><div class="metric-label">Pipeline Value</div></div>
      <div class="metric-card"><div class="metric-value">${stats.hotLeads}</div><div class="metric-label">Hot Leads</div></div>
    </div>
    <div class="section">
      <h2>📋 Executive Intelligence Brief</h2>
      <p class="brief">${stats.executiveBrief || 'No data available for analysis this period.'}</p>
    </div>
    <div class="section">
      <h2>🏆 Grade Distribution</h2>
      <table class="table">
        <thead><tr><th>Grade</th><th>Count</th><th>Avg Score</th><th>Pipeline Share</th></tr></thead>
        <tbody>
          <tr><td><span class="badge badge-hot">A — Hot</span></td><td>${stats.gradeA}</td><td>${stats.avgScoreA || '—'}</td><td>${stats.pipelineShareA || '—'}</td></tr>
          <tr><td><span class="badge badge-warm">B — Warm</span></td><td>${stats.gradeB}</td><td>${stats.avgScoreB || '—'}</td><td>${stats.pipelineShareB || '—'}</td></tr>
          <tr><td><span class="badge badge-warm">C — Warm</span></td><td>${stats.gradeC}</td><td>${stats.avgScoreC || '—'}</td><td>${stats.pipelineShareC || '—'}</td></tr>
          <tr><td><span class="badge badge-cold">D — Cold</span></td><td>${stats.gradeD}</td><td>${stats.avgScoreD || '—'}</td><td>${stats.pipelineShareD || '—'}</td></tr>
        </tbody>
      </table>
    </div>
    <div class="footer"><p>AI Command Center v2.0 — Automated Weekly Digest</p></div>
  </div>
</body>
</html>`;
}

// ── Market Intel Brief Template Generator ──────────────────────

function generateMarketIntelHTML(intel) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Market Intelligence Brief — Q3 2026</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { font-family: 'Segoe UI', system-ui, sans-serif; background: #0f172a; color: #e2e8f0; padding: 24px; }
    .container { max-width: 800px; margin: 0 auto; }
    .header { text-align: center; padding: 40px 0; border-bottom: 1px solid rgba(255,255,255,0.1); margin-bottom: 32px; }
    .header h1 { font-size: 32px; font-weight: 800; background: linear-gradient(135deg, #8b5cf6, #06b6d4); -webkit-background-clip: text; -webkit-text-fill-color: transparent; }
    .kpi-row { display: grid; grid-template-columns: repeat(3, 1fr); gap: 16px; margin-bottom: 32px; }
    .kpi { background: rgba(139,92,246,0.08); border: 1px solid rgba(139,92,246,0.2); border-radius: 16px; padding: 24px; text-align: center; }
    .kpi-value { font-size: 24px; font-weight: 800; color: #a78bfa; }
    .kpi-label { font-size: 11px; color: #64748b; text-transform: uppercase; letter-spacing: 1px; margin-top: 6px; }
    .section { background: rgba(255,255,255,0.03); border: 1px solid rgba(255,255,255,0.06); border-radius: 16px; padding: 24px; margin-bottom: 24px; }
    .section h2 { font-size: 18px; font-weight: 700; color: #f1f5f9; margin-bottom: 16px; }
    .content { font-size: 15px; line-height: 1.8; color: #94a3b8; }
    .talking-point { background: rgba(16,185,129,0.08); border-left: 3px solid #10b981; padding: 12px 16px; margin: 8px 0; border-radius: 0 8px 8px 0; font-size: 14px; color: #94a3b8; }
    .footer { text-align: center; padding: 24px 0; color: #475569; font-size: 12px; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <h1>🌐 Market Intelligence Brief</h1>
      <p style="color:#64748b; margin-top:8px;">Q3 2026 Bi-Weekly Update — ${new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}</p>
    </div>
    <div class="kpi-row">
      <div class="kpi"><div class="kpi-value">${intel.interest_rate || '6.4%'}</div><div class="kpi-label">Fed Rate (Projected)</div></div>
      <div class="kpi"><div class="kpi-value">${intel.inventory_change || '+3.2%'}</div><div class="kpi-label">Inventory Δ MoM</div></div>
      <div class="kpi"><div class="kpi-value">${intel.median_days || '28'}</div><div class="kpi-label">Median Days on Market</div></div>
    </div>
    <div class="section">
      <h2>📈 Macro Market Overview</h2>
      <p class="content">${intel.macro_overview || 'Market data compilation in progress.'}</p>
    </div>
    <div class="section">
      <h2>💬 Client Talking Points</h2>
      ${(intel.talking_points || ['Market conditions remain favorable for buyers with strong pre-approval.']).map(tp => `<div class="talking-point">${tp}</div>`).join('\n      ')}
    </div>
    <div class="section">
      <h2>🔮 Emerging Opportunities</h2>
      <p class="content">${intel.opportunities || 'Suburban markets continue to show value appreciation potential as remote work policies stabilize.'}</p>
    </div>
    <div class="footer"><p>AI Command Center v2.0 — Market Intelligence Division</p></div>
  </div>
</body>
</html>`;
}


// ================================================================
// WEBHOOK ROUTES
// ================================================================

// ── Webhook 1: Lead Intake & AI Scoring ────────────────────────
app.post('/api/real-estate-lead', async (req, res) => {
  try {
    const lead = {
      id: uuidv4(),
      created_at: new Date().toISOString(),
      ...req.body
    };

    console.log(`\n🔔 New Lead Received: ${lead.name || 'Unknown'} — ${lead.email || 'no email'}`);

    // AI Analysis
    const systemPrompt = `You are an expert real estate lead qualification AI. Analyze the incoming lead and respond with ONLY a valid JSON object (no markdown, no explanation) containing these exact fields:
- "lead_score": number 1-100
- "lead_grade": "A" or "B" or "C" or "D"
- "priority": "hot" or "warm" or "cold"
- "estimated_commission": number (calculate as 3% of midpoint of budget range)
- "qualification_notes": string (2-3 analytical sentences)
- "buying_signals": array of 3 strings
- "risk_factors": array of 3 strings
- "personalized_message": string (a strong introductory icebreaker tailored to the lead)`;

    const userPrompt = `Analyze this real estate lead:\nName: ${lead.name}\nEmail: ${lead.email}\nPhone: ${lead.phone}\nBudget: $${lead.budget_min || 0} — $${lead.budget_max || 0}\nProperty Type: ${lead.property_type}\nLocation: ${lead.location}\nNotes: ${lead.notes || 'None'}`;

    let analysis, provider;
    const aiResult = await callOllama(systemPrompt, userPrompt);

    if (aiResult) {
      analysis = aiResult.data;
      provider = 'ollama';
    } else {
      analysis = fallbackLeadScore(lead);
      provider = 'fallback';
    }

    // Compose full record
    const record = {
      ...lead,
      ai_analysis: analysis,
      ai_provider: provider,
      status: 'new',
      last_contacted: null
    };

    // Save to DB
    appendDB('leads.json', record);

    // Notification routing
    const notifications = [];
    if (analysis.priority === 'hot') {
      console.log(`\n🚨 ═══════════════════════════════════════════════════`);
      console.log(`   📱 TELEGRAM PUSH NOTIFICATION (SIMULATED)`);
      console.log(`   🔥 HOT LEAD ALERT: ${lead.name}`);
      console.log(`   💰 Budget: $${(lead.budget_min || 0).toLocaleString()} – $${(lead.budget_max || 0).toLocaleString()}`);
      console.log(`   📍 Location: ${lead.location || 'N/A'}`);
      console.log(`   🎯 Score: ${analysis.lead_score} (Grade ${analysis.lead_grade})`);
      console.log(`   💵 Est. Commission: $${(analysis.estimated_commission || 0).toLocaleString()}`);
      console.log(`   ═══════════════════════════════════════════════════\n`);
      notifications.push({ type: 'telegram', status: 'sent', message: `🔥 HOT LEAD: ${lead.name} — Score ${analysis.lead_score}` });
    }

    // Generate welcome email
    const emailHTML = generateWelcomeEmail(lead, analysis);
    const emailPath = path.join(__dirname, 'public', 'templates', 'welcome_email.html');
    fs.mkdirSync(path.dirname(emailPath), { recursive: true });
    fs.writeFileSync(emailPath, emailHTML, 'utf-8');
    notifications.push({ type: 'email', status: 'generated', path: '/templates/welcome_email.html' });

    console.log(`✅ Lead ${record.id} saved | Score: ${analysis.lead_score} | Grade: ${analysis.lead_grade} | Priority: ${analysis.priority} | Provider: ${provider}`);

    res.json({
      success: true,
      lead: record,
      notifications,
      ai_provider: provider
    });

  } catch (err) {
    console.error('❌ Lead processing error:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});


// ── Webhook 2: Listing Copywriting Engine ──────────────────────
app.post('/api/generate-listing', async (req, res) => {
  try {
    const spec = req.body;
    console.log(`\n📝 Listing Request: ${spec.address || 'Property'} — $${(spec.price || 0).toLocaleString()}`);

    const systemPrompt = `You are a luxury real estate copywriter. Generate compelling property listing copy. Respond with ONLY a valid JSON object (no markdown, no explanation) containing:
- "headline": string (urgent & emotional, 10 words max)
- "tagline": string (emotional hook, 5-7 words)
- "full_description": string (4 rich descriptive paragraphs for luxury MLS)
- "social_media_caption": string (Instagram-optimized with emoji spacers & hashtags)
- "key_selling_points": array of 6 strings`;

    const userPrompt = `Write listing copy for:\nAddress: ${spec.address}\nPrice: $${spec.price}\nBedrooms: ${spec.bedrooms}\nBathrooms: ${spec.bathrooms}\nSqft: ${spec.sqft}\nSpecial Features: ${(spec.special_features || []).join(', ')}`;

    let copy, provider;
    const aiResult = await callOllama(systemPrompt, userPrompt);

    if (aiResult) {
      copy = aiResult.data;
      provider = 'ollama';
    } else {
      copy = fallbackListingCopy(spec);
      provider = 'fallback';
    }

    const record = {
      id: uuidv4(),
      created_at: new Date().toISOString(),
      property: spec,
      copy,
      ai_provider: provider
    };

    appendDB('listings.json', record);
    console.log(`✅ Listing ${record.id} generated | Provider: ${provider}`);

    res.json({ success: true, listing: record });

  } catch (err) {
    console.error('❌ Listing generation error:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});


// ── Webhook 3: Property Valuation / BPO ────────────────────────
app.post('/api/property-valuation', async (req, res) => {
  try {
    const property = req.body;
    console.log(`\n🏠 Valuation Request: ${property.address || 'Property'}`);

    const systemPrompt = `You are a certified real estate appraiser. Provide an objective property valuation. Respond with ONLY a valid JSON object (no markdown, no explanation) containing:
- "estimated_value": number
- "value_range_low": number
- "value_range_high": number
- "price_per_sqft": number
- "market_trend": "rising" or "stable" or "declining"
- "confidence_score": number 1-100
- "executive_summary": string (3 balanced real estate appraisal sentences)`;

    const userPrompt = `Appraise this property:\nAddress: ${property.address}\nSqft: ${property.sqft}\nBedrooms: ${property.bedrooms}\nBathrooms: ${property.bathrooms}\nYear Built: ${property.year_built}\nCondition: ${property.condition}\nLot Size: ${property.lot_size || 'Standard'}\nLocation: ${property.location || 'N/A'}`;

    let valuation, provider;
    const aiResult = await callOllama(systemPrompt, userPrompt);

    if (aiResult) {
      valuation = aiResult.data;
      provider = 'ollama';
    } else {
      valuation = fallbackValuation(property);
      provider = 'fallback';
    }

    const record = {
      id: uuidv4(),
      created_at: new Date().toISOString(),
      property,
      valuation,
      ai_provider: provider
    };

    appendDB('valuations.json', record);
    console.log(`✅ Valuation ${record.id} completed | Est: $${(valuation.estimated_value || 0).toLocaleString()} | Provider: ${provider}`);

    res.json({ success: true, valuation: record });

  } catch (err) {
    console.error('❌ Valuation error:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});


// ================================================================
// CRON / SCHEDULED OPERATION TRIGGERS
// ================================================================

// ── Weekly Report Generator ────────────────────────────────────
app.post('/api/cron/weekly-report', async (req, res) => {
  try {
    console.log('\n📊 Generating Weekly Performance Report...');
    const leads = readDB('leads.json');

    // Calculate statistics
    const totalLeads = leads.length;
    const scores = leads.map(l => l.ai_analysis?.lead_score || 0);
    const avgScore = totalLeads > 0 ? Math.round(scores.reduce((a, b) => a + b, 0) / totalLeads) : 0;
    const commissions = leads.map(l => l.ai_analysis?.estimated_commission || 0);
    const totalPipeline = commissions.reduce((a, b) => a + b, 0).toLocaleString();
    const hotLeads = leads.filter(l => l.ai_analysis?.priority === 'hot').length;
    const gradeA = leads.filter(l => l.ai_analysis?.lead_grade === 'A').length;
    const gradeB = leads.filter(l => l.ai_analysis?.lead_grade === 'B').length;
    const gradeC = leads.filter(l => l.ai_analysis?.lead_grade === 'C').length;
    const gradeD = leads.filter(l => l.ai_analysis?.lead_grade === 'D').length;

    // Calculate per-grade averages
    const gradeAvg = (grade) => {
      const gradeLeads = leads.filter(l => l.ai_analysis?.lead_grade === grade);
      if (gradeLeads.length === 0) return '—';
      return Math.round(gradeLeads.reduce((a, l) => a + (l.ai_analysis?.lead_score || 0), 0) / gradeLeads.length);
    };

    const gradePipelineShare = (grade) => {
      const total = commissions.reduce((a, b) => a + b, 0);
      if (total === 0) return '—';
      const gradeTotal = leads.filter(l => l.ai_analysis?.lead_grade === grade)
        .reduce((a, l) => a + (l.ai_analysis?.estimated_commission || 0), 0);
      return Math.round((gradeTotal / total) * 100) + '%';
    };

    // Generate executive brief via AI or fallback
    let executiveBrief;
    const aiResult = await callOllama(
      'You are a real estate analytics director. Write a concise executive intelligence brief (3-4 sentences) summarizing lead pipeline performance. Be specific with numbers.',
      `This week's metrics: ${totalLeads} total leads, avg AI score ${avgScore}, ${hotLeads} hot leads, $${totalPipeline} total pipeline value. Grade distribution: A=${gradeA}, B=${gradeB}, C=${gradeC}, D=${gradeD}.`
    );

    if (aiResult) {
      try { executiveBrief = typeof aiResult.data === 'string' ? aiResult.data : aiResult.data.brief || aiResult.data.summary || JSON.stringify(aiResult.data); }
      catch { executiveBrief = null; }
    }

    if (!executiveBrief) {
      executiveBrief = `This period's pipeline encompasses ${totalLeads} active leads with an average AI quality score of ${avgScore}/100 and a total estimated commission pipeline of $${totalPipeline}. ${hotLeads} leads are classified as hot priority (Grade A), representing the highest-value conversion opportunities. The grade distribution shows ${gradeA} A-tier, ${gradeB} B-tier, ${gradeC} C-tier, and ${gradeD} D-tier leads, suggesting ${hotLeads > 0 ? 'a healthy mix of high-intent prospects' : 'an opportunity to improve lead sourcing quality'}. Recommended action: prioritize immediate outreach to all A-grade leads and initiate nurture sequences for B-grade prospects.`;
    }

    const stats = {
      totalLeads, avgScore, totalPipeline, hotLeads,
      gradeA, gradeB, gradeC, gradeD,
      avgScoreA: gradeAvg('A'), avgScoreB: gradeAvg('B'), avgScoreC: gradeAvg('C'), avgScoreD: gradeAvg('D'),
      pipelineShareA: gradePipelineShare('A'), pipelineShareB: gradePipelineShare('B'),
      pipelineShareC: gradePipelineShare('C'), pipelineShareD: gradePipelineShare('D'),
      executiveBrief
    };

    // Generate and save HTML report
    const reportHTML = generateWeeklyReportHTML(stats);
    const reportPath = path.join(__dirname, 'public', 'templates', 'weekly_report.html');
    fs.mkdirSync(path.dirname(reportPath), { recursive: true });
    fs.writeFileSync(reportPath, reportHTML, 'utf-8');

    console.log(`✅ Weekly report generated | ${totalLeads} leads analyzed | Pipeline: $${totalPipeline}`);

    res.json({ success: true, stats, template_path: '/templates/weekly_report.html' });

  } catch (err) {
    console.error('❌ Weekly report error:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});


// ── Daily Nurture / Drip Campaign Scanner ──────────────────────
app.post('/api/cron/daily-nurture', async (req, res) => {
  try {
    console.log('\n💌 Running Daily Nurture Scanner...');
    const leads = readDB('leads.json');
    const now = new Date();
    const threeDaysAgo = new Date(now.getTime() - 3 * 24 * 60 * 60 * 1000);

    // Find warm leads untouched for 3+ days
    const staleLeads = leads.filter(l => {
      const isWarm = l.ai_analysis?.priority === 'warm';
      const lastContact = l.last_contacted ? new Date(l.last_contacted) : new Date(l.created_at);
      return isWarm && lastContact < threeDaysAgo;
    });

    console.log(`📋 Found ${staleLeads.length} stale warm leads requiring nurture outreach`);

    const nurtures = [];
    for (const lead of staleLeads) {
      let message;
      const aiResult = await callOllama(
        'You are a friendly real estate agent writing a casual follow-up email. Respond with ONLY a JSON object containing: "subject": string, "message": string (casual, hyper-personalized, 2-3 paragraphs)',
        `Write a casual drip follow-up for: ${lead.name}, interested in ${lead.property_type} in ${lead.location}, budget $${lead.budget_min}-$${lead.budget_max}. They were last contacted ${lead.last_contacted || lead.created_at}. Their score is ${lead.ai_analysis?.lead_score || 'unknown'}.`
      );

      if (aiResult) {
        message = aiResult.data;
      } else {
        message = {
          subject: `${lead.name}, I found something you'll love in ${lead.location || 'your area'}!`,
          message: `Hey ${lead.name}!\n\nI was just browsing new listings in ${lead.location || 'the area'} and a couple of properties popped up that immediately made me think of you. One in particular fits right in your $${(lead.budget_min || 0).toLocaleString()}–$${(lead.budget_max || 0).toLocaleString()} range and has some features I think you'd really appreciate.\n\nWould you be free for a quick call or coffee this week? I'd love to share what I found and hear if your search criteria have evolved at all. No pressure — just want to make sure you're first in line if something perfect comes along.\n\nLooking forward to catching up!`
        };
      }

      nurtures.push({
        lead_id: lead.id,
        lead_name: lead.name,
        drip_message: message,
        generated_at: new Date().toISOString()
      });
    }

    // Update last_contacted for nurtured leads
    const updatedLeads = leads.map(l => {
      if (nurtures.find(n => n.lead_id === l.id)) {
        return { ...l, last_contacted: new Date().toISOString() };
      }
      return l;
    });
    writeDB('leads.json', updatedLeads);

    console.log(`✅ Nurture scan complete | ${nurtures.length} drip messages generated`);

    res.json({ success: true, stale_leads_found: staleLeads.length, nurtures });

  } catch (err) {
    console.error('❌ Nurture scan error:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});


// ── Market Intelligence Generator ──────────────────────────────
app.post('/api/cron/market-intel', async (req, res) => {
  try {
    console.log('\n🌐 Generating Market Intelligence Brief...');

    const systemPrompt = `You are a senior real estate market analyst. Generate a bi-weekly market intelligence brief for Q3 2026. Respond with ONLY a valid JSON object containing:
- "interest_rate": string (projected fed rate, e.g. "6.4%")
- "inventory_change": string (month-over-month change, e.g. "+3.2%")
- "median_days": string (median days on market)
- "macro_overview": string (3-4 paragraph macro market analysis)
- "talking_points": array of 5 strings (client-ready talking points)
- "opportunities": string (2 paragraphs on emerging opportunities)
- "risk_assessment": string (1 paragraph)`;

    const userPrompt = `Generate a Q3 2026 bi-weekly market intelligence brief. Current date: ${new Date().toLocaleDateString()}. Focus on interest rate impacts, housing inventory trends, buyer sentiment shifts, and emerging suburban/urban opportunities. Include actionable client talking points.`;

    let intel, provider;
    const aiResult = await callOllama(systemPrompt, userPrompt);

    if (aiResult) {
      intel = aiResult.data;
      provider = 'ollama';
    } else {
      intel = {
        interest_rate: '6.35%',
        inventory_change: '+2.8%',
        median_days: '31',
        macro_overview: `The Q3 2026 residential real estate landscape continues to evolve as the Federal Reserve maintains its measured approach to monetary policy. With the federal funds rate holding steady at 5.25-5.50%, mortgage rates have stabilized in the 6.3-6.5% range, providing a degree of predictability that has been absent from the market for over two years.\n\nHousing inventory has seen a modest uptick of 2.8% month-over-month, driven primarily by new construction completions in suburban corridors and a gradual increase in existing home listings as homeowners who locked in sub-3% rates begin to trade up. Despite this increase, inventory remains approximately 18% below pre-pandemic norms.\n\nBuyer sentiment has shifted notably in Q3, with first-time buyers accounting for 34% of transactions — up from 28% in Q1. This demographic shift is being fueled by creative financing solutions and employer housing assistance programs that have gained traction in the tech and healthcare sectors.\n\nThe luxury segment ($1M+) continues to demonstrate resilience, with days on market averaging just 22 days compared to 31 days for the broader market. International buyer activity has increased 12% quarter-over-quarter, particularly from Canadian and European investors seeking U.S. real estate exposure.`,
        talking_points: [
          'Mortgage rates have stabilized in the 6.3-6.5% range — the predictability window is ideal for locking in financing.',
          'Inventory is gradually increasing (+2.8% MoM), giving buyers more negotiating leverage than any time in the past 3 years.',
          'First-time buyer programs and employer housing assistance are making homeownership accessible to a broader demographic.',
          'The luxury segment remains competitive with only 22 average days on market — if you\'re listing above $1M, now is the time.',
          'Suburban markets within 45 minutes of major employment centers are showing the strongest appreciation trends at 4.2% YoY.'
        ],
        opportunities: `Emerging suburban micro-markets within commuter distance of major tech and healthcare employment hubs are presenting exceptional value opportunities. Areas previously considered secondary markets are experiencing 4-6% annual appreciation as remote and hybrid work arrangements become permanent fixtures of the employment landscape.\n\nInvestors should consider the growing build-to-rent segment, which has seen institutional capital inflows increase by 23% in Q3 2026. Single-family rental communities in Sunbelt states continue to offer attractive cap rates of 5.5-7.2%, outperforming traditional multifamily in several key metros.`,
        risk_assessment: `Primary downside risks include potential federal policy shifts that could impact housing tax incentives, and a cooling labor market that may dampen buyer confidence in Q4. Additionally, insurance cost escalation in climate-vulnerable regions continues to affect effective carrying costs, potentially impacting valuations in coastal and wildfire-prone markets by 3-8% in the coming quarters.`
      };
      provider = 'fallback';
    }

    const record = {
      id: uuidv4(),
      created_at: new Date().toISOString(),
      quarter: 'Q3 2026',
      intel,
      ai_provider: provider
    };

    appendDB('market_intel.json', record);

    // Generate and save HTML brief
    const briefHTML = generateMarketIntelHTML(intel);
    const briefPath = path.join(__dirname, 'public', 'templates', 'market_intel_brief.html');
    fs.mkdirSync(path.dirname(briefPath), { recursive: true });
    fs.writeFileSync(briefPath, briefHTML, 'utf-8');

    console.log(`✅ Market intel brief generated | Provider: ${provider}`);

    res.json({ success: true, intel: record, template_path: '/templates/market_intel_brief.html' });

  } catch (err) {
    console.error('❌ Market intel error:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});


// ================================================================
// DATA ENDPOINTS
// ================================================================

app.get('/api/leads', (req, res) => {
  res.json({ success: true, data: readDB('leads.json') });
});

app.get('/api/listings', (req, res) => {
  res.json({ success: true, data: readDB('listings.json') });
});

app.get('/api/valuations', (req, res) => {
  res.json({ success: true, data: readDB('valuations.json') });
});

app.get('/api/market-intel', (req, res) => {
  res.json({ success: true, data: readDB('market_intel.json') });
});


// ── Health Check ───────────────────────────────────────────────
app.get('/api/health', async (req, res) => {
  let ollamaStatus = 'offline';
  let ollamaModels = [];

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    const response = await fetch(`${OLLAMA_URL}/api/tags`, { signal: controller.signal });
    clearTimeout(timeout);
    if (response.ok) {
      ollamaStatus = 'online';
      const data = await response.json();
      ollamaModels = (data.models || []).map(m => m.name);
    }
  } catch {
    ollamaStatus = 'offline';
  }

  const dbFiles = ['leads.json', 'listings.json', 'valuations.json', 'market_intel.json'];
  const dbStatus = {};
  for (const file of dbFiles) {
    try {
      const data = readDB(file);
      dbStatus[file] = { status: 'ok', records: data.length };
    } catch {
      dbStatus[file] = { status: 'error', records: 0 };
    }
  }

  res.json({
    success: true,
    server: 'Real Estate AI Command Center v2.0',
    port: PORT,
    ollama: {
      status: ollamaStatus,
      url: OLLAMA_URL,
      model: OLLAMA_MODEL,
      available_models: ollamaModels
    },
    databases: dbStatus,
    uptime: process.uptime(),
    timestamp: new Date().toISOString()
  });
});


// ── Start Server ───────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`\n${'═'.repeat(60)}`);
  console.log(`  🏠 Real Estate AI Command Center v2.0`);
  console.log(`${'═'.repeat(60)}`);
  console.log(`  🌐 Dashboard:   http://localhost:${PORT}`);
  console.log(`  🤖 Ollama:      ${OLLAMA_URL} (model: ${OLLAMA_MODEL})`);
  console.log(`  📂 Database:    ./database/`);
  console.log(`${'═'.repeat(60)}`);
  console.log(`  📡 Webhooks:`);
  console.log(`     POST /api/real-estate-lead`);
  console.log(`     POST /api/generate-listing`);
  console.log(`     POST /api/property-valuation`);
  console.log(`  ⏰ Cron Triggers:`);
  console.log(`     POST /api/cron/weekly-report`);
  console.log(`     POST /api/cron/daily-nurture`);
  console.log(`     POST /api/cron/market-intel`);
  console.log(`  📊 Data Endpoints:`);
  console.log(`     GET  /api/leads`);
  console.log(`     GET  /api/listings`);
  console.log(`     GET  /api/valuations`);
  console.log(`     GET  /api/market-intel`);
  console.log(`     GET  /api/health`);
  console.log(`${'═'.repeat(60)}\n`);
});
