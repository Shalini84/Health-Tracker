const STORAGE_KEY = 'health_tracker_logs_v1';
const LABS_KEY = 'health_tracker_labs_v1';

// Set today's date by default
document.getElementById('log-date').valueAsDate = new Date();

function getLogs() {
  return JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
}

function saveLogs(logs) {
  logs.sort((a, b) => new Date(b.date) - new Date(a.date));
  localStorage.setItem(STORAGE_KEY, JSON.stringify(logs));
  render();
}

document.getElementById('log-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const entry = {
    id: Date.now(),
    date: document.getElementById('log-date').value,
    weight: parseFloat(document.getElementById('weight').value),
    steps: parseInt(document.getElementById('steps').value) || 0,
    sys: parseInt(document.getElementById('sys-bp').value) || null,
    dia: parseInt(document.getElementById('dia-bp').value) || null,
    calories: parseInt(document.getElementById('calories').value) || 0,
    sodium: parseInt(document.getElementById('sodium').value) || 0,
    fiber: parseInt(document.getElementById('fiber').value) || 0,
    notes: document.getElementById('notes').value.trim()
  };

  const logs = getLogs().filter(item => item.date !== entry.date);
  logs.push(entry);
  saveLogs(logs);
  e.target.reset();
  document.getElementById('log-date').valueAsDate = new Date();
});

function deleteLog(id) {
  const logs = getLogs().filter(item => item.id !== id);
  saveLogs(logs);
}

function saveLabs() {
  const labs = JSON.parse(localStorage.getItem(LABS_KEY) || '[]');
  labs.push({
    date: new Date().toISOString().split('T')[0],
    total: document.getElementById('total-chol').value,
    ldl: document.getElementById('ldl-chol').value,
    hdl: document.getElementById('hdl-chol').value
  });
  localStorage.setItem(LABS_KEY, JSON.stringify(labs));
  renderLabs();
}

function renderLabs() {
  const labs = JSON.parse(localStorage.getItem(LABS_KEY) || '[]');
  document.getElementById('lab-history').innerHTML = labs.map(l => 
    `<p style="font-size:0.85rem; margin:4px 0;"><strong>${l.date}:</strong> Total: ${l.total} | LDL: ${l.ldl} | HDL: ${l.hdl}</p>`
  ).join('');
}

function render() {
  const logs = getLogs();
  const tbody = document.querySelector('#history-table tbody');
  tbody.innerHTML = logs.map(log => `
    <tr>
      <td>${log.date}</td>
      <td>${log.weight} kg</td>
      <td>${log.sys && log.dia ? `${log.sys}/${log.dia}` : '-'}</td>
      <td>${log.steps}</td>
      <td>${log.sodium}mg / ${log.fiber}g</td>
      <td><button style="background:#c0392b;padding:4px 8px;width:auto;" onclick="deleteLog(${log.id})">X</button></td>
    </tr>
  `).join('');

  if (logs.length > 0) {
    const latest = logs[0];
    const oldest = logs[logs.length - 1];
    const diff = (latest.weight - oldest.weight).toFixed(1);
    document.getElementById('day-counter').textContent = `Logged Days: ${logs.length} / 30`;
    document.getElementById('stats-summary').innerHTML = `
      <strong>Start Weight:</strong> ${oldest.weight} kg → 
      <strong>Current:</strong> ${latest.weight} kg 
      (<strong>Change:</strong> ${diff > 0 ? '+' + diff : diff} kg)
    `;
  }
}

function exportData() {
  const data = {
    logs: getLogs(),
    labs: JSON.parse(localStorage.getItem(LABS_KEY) || '[]')
  };
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `health-backup-${new Date().toISOString().split('T')[0]}.json`;
  a.click();
}

function importData(event) {
  const file = event.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (e) => {
    const data = JSON.parse(e.target.result);
    if (data.logs) localStorage.setItem(STORAGE_KEY, JSON.stringify(data.logs));
    if (data.labs) localStorage.setItem(LABS_KEY, JSON.stringify(data.labs));
    render();
    renderLabs();
  };
  reader.readAsText(file);
}

render();
renderLabs();