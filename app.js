const STORAGE_KEY = 'health_tracker_v2';
const SETTINGS_KEY = 'health_tracker_settings_v2';

// Daily Targets tailored for Weight Loss, Lower BP, and Lower Cholesterol
const TARGETS = {
  calories: 1800,   // Max kcal for weight reduction (adjust to your body size)
  sodium: 1500,     // Max mg/day (strict DASH target for BP reduction)
  satFat: 13,       // Max g/day (AHA target to lower LDL cholesterol)
  fiber: 28,        // Min g/day (binds cholesterol in gut)
  potassium: 3500   // Min mg/day (helps flush excess sodium for BP)
};

document.getElementById('log-date').valueAsDate = new Date();

function loadSettings() {
  const s = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}');
  if (s.apiKey) document.getElementById('api-key').value = s.apiKey;
  if (s.model) document.getElementById('model-name').value = s.model;
  if (!s.apiKey) document.getElementById('api-setup').open = true;
}

function saveSettings() {
  const apiKey = document.getElementById('api-key').value.trim();
  const model = document.getElementById('model-name').value.trim() || 'gemini-3.8-flash';
  localStorage.setItem(SETTINGS_KEY, JSON.stringify({ apiKey, model }));
  alert('API settings saved locally in your browser.');
}

function getAllDays() {
  return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
}

function saveAllDays(daysObj) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(daysObj));
  render();
}

function getTodayStr() {
  return document.getElementById('log-date').value || new Date().toISOString().split('T')[0];
}

function ensureDay(daysObj, dateStr) {
  if (!daysObj[dateStr]) {
    daysObj[dateStr] = {
      date: dateStr,
      weight: null,
      sys: null,
      dia: null,
      steps: 0,
      water: 0,
      meals: []
    };
  }
  return daysObj[dateStr];
}

// Preview selected photo
function previewImage(event) {
  const file = event.target.files[0];
  if (!file) return;
  const img = document.getElementById('photo-preview');
  img.src = URL.createObjectURL(file);
  img.style.display = 'block';
}

// Compress image locally before sending to AI
function resizeImageToBase64(file, maxDim = 800) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        let w = img.width, h = img.height;
        if (w > h && w > maxDim) { h *= maxDim / w; w = maxDim; }
        else if (h > maxDim) { w *= maxDim / h; h = maxDim; }
        canvas.width = w;
        canvas.height = h;
        canvas.getContext('2d').drawImage(img, 0, 0, w, h);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
        resolve(dataUrl.split(',')[1]);
      };
      img.onerror = reject;
      img.src = e.target.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

async function analyzeMealPhoto() {
  const settings = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}');
  if (!settings.apiKey) {
    alert('Please enter your Gemini API Key in AI Scanner Settings first.');
    document.getElementById('api-setup').open = true;
    return;
  }

  const fileInput = document.getElementById('meal-photo');
  if (!fileInput.files[0]) {
    alert('Please select or take a photo of your food first.');
    return;
  }

  const btn = document.getElementById('scan-btn');
  const status = document.getElementById('scan-status');
  btn.disabled = true;
  status.textContent = 'Analyzing food portion and calculating nutrients...';

  try {
    const base64Img = await resizeImageToBase64(fileInput.files[0]);
    const hint = document.getElementById('meal-hint').value.trim();
    const model = settings.model || 'gemini-3.8-flash';

    const prompt = `Analyze this food photo and estimate total nutritional values for the whole meal shown.
    ${hint ? `User note about the meal: "${hint}".` : ''}
    Return ONLY valid JSON with no markdown formatting, matching this exact structure:
    {
      "mealName": "short descriptive name",
      "calories": number,
      "sodium_mg": number,
      "sat_fat_g": number,
      "fiber_g": number,
      "potassium_mg": number,
      "quick_note": "1-sentence assessment of salt/saturated fat level in this meal"
    }`;

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${settings.apiKey}`;
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{
          parts: [
            { text: prompt },
            { inline_data: { mime_type: 'image/jpeg', data: base64Img } }
          ]
        }],
        generationConfig: { responseMimeType: 'application/json' }
      })
    });

    const data = await response.json();
    if (!response.ok) throw new Error(data.error?.message || 'API request failed');

    const rawText = data.candidates[0].content.parts[0].text;
    const nutrition = JSON.parse(rawText);

    // Save meal to selected date
    const dateStr = getTodayStr();
    const allDays = getAllDays();
    const day = ensureDay(allDays, dateStr);
    day.meals.push({
      id: Date.now(),
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      ...nutrition
    });

    saveAllDays(allDays);
    status.textContent = `Added: ${nutrition.mealName} (${nutrition.calories} kcal, ${nutrition.sodium_mg}mg sodium, ${nutrition.sat_fat_g}g sat fat).`;
    fileInput.value = '';
    document.getElementById('meal-hint').value = '';
    document.getElementById('photo-preview').style.display = 'none';
  } catch (err) {
    status.textContent = `Error: ${err.message}`;
  } finally {
    btn.disabled = false;
  }
}

function deleteMeal(dateStr, mealId) {
  const allDays = getAllDays();
  if (allDays[dateStr]) {
    allDays[dateStr].meals = allDays[dateStr].meals.filter(m => m.id !== mealId);
    saveAllDays(allDays);
  }
}

document.getElementById('vitals-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const dateStr = getTodayStr();
  const allDays = getAllDays();
  const day = ensureDay(allDays, dateStr);

  const wt = parseFloat(document.getElementById('weight').value);
  const sys = parseInt(document.getElementById('sys-bp').value);
  const dia = parseInt(document.getElementById('dia-bp').value);
  const steps = parseInt(document.getElementById('steps').value);
  const water = parseFloat(document.getElementById('water').value);

  if (!isNaN(wt)) day.weight = wt;
  if (!isNaN(sys)) day.sys = sys;
  if (!isNaN(dia)) day.dia = dia;
  if (!isNaN(steps)) day.steps = steps;
  if (!isNaN(water)) day.water = water;

  saveAllDays(allDays);
  alert(`Vitals updated for ${dateStr}`);
});

function sumDayMeals(meals) {
  return meals.reduce((acc, m) => ({
    calories: acc.calories + (m.calories || 0),
    sodium: acc.sodium + (m.sodium_mg || 0),
    satFat: acc.satFat + (m.sat_fat_g || 0),
    fiber: acc.fiber + (m.fiber_g || 0),
    potassium: acc.potassium + (m.potassium_mg || 0)
  }), { calories: 0, sodium: 0, satFat: 0, fiber: 0, potassium: 0 });
}

function generateGuidance(totals, mealCount) {
  if (mealCount === 0) {
    return {
      css: 'guidance-neutral',
      html: 'No meals logged for this date yet. Scan a meal photo above to track your intake.'
    };
  }

  const warnings = [];
  const nextMealTips = [];

  // 1. Sodium Check (Blood Pressure)
  if (totals.sodium > TARGETS.sodium) {
    const over = Math.round(totals.sodium - TARGETS.sodium);
    warnings.push(`<strong>Excess Sodium (+${over} mg over limit):</strong> High sodium causes fluid retention and raises blood pressure.`);
    nextMealTips.push('Make your next meal <strong>zero-added-salt</strong>: skip sauces, bread, cheese, and processed foods. Eat potassium-rich foods (spinach, banana, avocado, baked sweet potato) and drink 500 ml of water to help flush excess sodium.');
  } else if (totals.sodium > TARGETS.sodium * 0.75) {
    const left = Math.round(TARGETS.sodium - totals.sodium);
    warnings.push(`<strong>Sodium Nearing Limit (${left} mg remaining):</strong>`);
    nextMealTips.push(`Keep your next meal under <strong>${left} mg sodium</strong> by seasoning with lemon, garlic, herbs, or black pepper instead of salt.`);
  }

  // 2. Saturated Fat Check (Cholesterol)
  if (totals.satFat > TARGETS.satFat) {
    const over = (totals.satFat - TARGETS.satFat).toFixed(1);
    warnings.push(`<strong>Excess Saturated Fat (+${over} g over limit):</strong> Raises LDL ("bad") cholesterol.`);
    nextMealTips.push('Avoid red meat, butter, cream, fried foods, and coconut/palm oils for the rest of the day. Choose steamed vegetables, beans/lentils, oats, or skinless fish/chicken.');
  }

  // 3. Calorie Check (Weight Loss)
  if (totals.calories > TARGETS.calories) {
    const over = Math.round(totals.calories - TARGETS.calories);
    warnings.push(`<strong>Calorie Target Exceeded (+${over} kcal):</strong>`);
    nextMealTips.push('Keep your next intake light (e.g., vegetable broth soup or leafy greens with vinegar) and add a 20-minute brisk walk after eating.');
  }

  // 4. Fiber Check (Cholesterol Clearance)
  if (totals.fiber < TARGETS.fiber * 0.5 && mealCount >= 2) {
    nextMealTips.push('<strong>Boost Soluble Fiber:</strong> Add 1 tbsp of chia seeds, ground flaxseed, oats, or a bowl of lentils/beans in your next meal to help bind and remove cholesterol.');
  }

  if (warnings.length === 0) {
    const remKcal = Math.max(0, TARGETS.calories - totals.calories);
    const remNa = Math.max(0, TARGETS.sodium - totals.sodium);
    return {
      css: 'guidance-ok',
      html: `<strong>On Track!</strong> You have <strong>${remKcal} kcal</strong> and <strong>${remNa} mg sodium</strong> remaining today. ${nextMealTips.join(' ')}`
    };
  }

  return {
    css: totals.sodium > TARGETS.sodium || totals.satFat > TARGETS.satFat ? 'guidance-danger' : 'guidance-warn',
    html: `${warnings.join('<br>')}<br><br><strong>Action Plan for Next Meal:</strong><ul>${nextMealTips.map(t => `<li>${t}</li>`).join('')}</ul>`
  };
}

function renderBar(label, current, target, unit, isMaxLimit) {
  const pct = Math.min(100, Math.round((current / target) * 100));
  let color = '#2e7d32'; // green
  if (isMaxLimit) {
    if (current > target) color = '#c62828'; // red
    else if (current > target * 0.75) color = '#ef6c00'; // orange
  } else {
    if (current < target * 0.5) color = '#ef6c00';
  }
  return `
    <div class="bar-row">
      <div class="bar-label">
        <span>${label}</span>
        <span>${Math.round(current * 10) / 10} / ${target} ${unit}</span>
      </div>
      <div class="bar-bg"><div class="bar-fill" style="width:${pct}%; background:${color};"></div></div>
    </div>
  `;
}

function render() {
  const allDays = getAllDays();
  const dateStr = getTodayStr();
  const today = allDays[dateStr] || { meals: [] };
  const totals = sumDayMeals(today.meals);

  // Render Guidance
  const g = generateGuidance(totals, today.meals.length);
  const gBox = document.getElementById('guidance-box');
  gBox.className = g.css;
  gBox.innerHTML = g.html;

  // Render Progress Bars
  document.getElementById('nutrient-bars').innerHTML =
    renderBar('Calories (Weight Target)', totals.calories, TARGETS.calories, 'kcal', true) +
    renderBar('Sodium Limit (BP Target)', totals.sodium, TARGETS.sodium, 'mg', true) +
    renderBar('Saturated Fat Limit (Cholesterol Target)', totals.satFat, TARGETS.satFat, 'g', true) +
    renderBar('Fiber Goal (Cholesterol Clearance)', totals.fiber, TARGETS.fiber, 'g', false);

  // Render Today's Scanned Meals
  document.getElementById('today-meals-list').innerHTML = today.meals.length
    ? '<h3>Meals Logged Today</h3>' + today.meals.map(m => `
        <div class="meal-item">
          <div>
            <strong>${m.time} - ${m.mealName}</strong><br>
            <small>${m.calories} kcal | Na: ${m.sodium_mg}mg | SatFat: ${m.sat_fat_g}g | Fiber: ${m.fiber_g}g</small>
          </div>
          <button style="background:#c62828; width:auto; padding:4px 8px;" onclick="deleteMeal('${dateStr}', ${m.id})">X</button>
        </div>
      `).join('')
    : '';

  // Render 30-Day History Table
  const sortedDates = Object.keys(allDays).sort((a, b) => new Date(b) - new Date(a));
  const tbody = document.querySelector('#history-table tbody');
  tbody.innerHTML = sortedDates.map(d => {
    const row = allDays[d];
    const t = sumDayMeals(row.meals);
    return `
      <tr>
        <td>${d}</td>
        <td>${row.weight ? row.weight + ' kg' : '-'}</td>
        <td>${row.sys && row.dia ? `${row.sys}/${row.dia}` : '-'}</td>
        <td>${Math.round(t.calories)}</td>
        <td style="color:${t.sodium > TARGETS.sodium ? '#c62828' : 'inherit'}; font-weight:${t.sodium > TARGETS.sodium ? '700' : '400'};">${Math.round(t.sodium)}mg</td>
        <td style="color:${t.satFat > TARGETS.satFat ? '#c62828' : 'inherit'};">${t.satFat.toFixed(1)}g</td>
        <td>${t.fiber.toFixed(1)}g</td>
      </tr>
    `;
  }).join('');

  document.getElementById('day-counter').textContent = `Logged Days: ${sortedDates.length} / 30`;
}

function exportData() {
  const blob = new Blob([localStorage.getItem(STORAGE_KEY) || '{}'], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `health-ai-backup-${new Date().toISOString().split('T')[0]}.json`;
  a.click();
}

function importData(event) {
  const file = event.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (e) => {
    localStorage.setItem(STORAGE_KEY, e.target.result);
    render();
  };
  reader.readAsText(file);
}

loadSettings();
render();