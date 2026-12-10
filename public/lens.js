(() => {
  const feed = document.getElementById('feed');
  const stats = document.getElementById('stats');
  const updated = document.getElementById('updated');
  const log = document.getElementById('log');
  const sim = document.getElementById('sim');
  const refresh = document.getElementById('refresh');

  const money = (n) => (n >= 1000 ? `$${(n / 1000).toFixed(1)}k` : `$${Number(n).toFixed(2)}`);
  const time = (iso) => (iso ? new Date(iso).toISOString().slice(11, 19) : '—');

  function render(d) {
    stats.innerHTML = [
      ['Settled payments', d.totals.settled],
      ['Gross', money(d.totals.grossUsdc)],
      ['Fees', money(d.totals.feesUsdc)],
      ['Feed lines', d.items.length],
    ].map(([k, v]) => `<div class="stat"><b>${v}</b><small>${k}</small></div>`).join('');

    const rows = d.items.slice(0, 40).map((it) => {
      if (it.kind === 'settlement') {
        return `<div class="row"><div class="t">${time(it.at)}</div>
          <div class="l">${it.label}<small>${it.id} · ${it.chain || ''}</small></div>
          <div class="r">${it.ref ? it.ref.slice(0, 14) + '…' : ''}</div></div>`;
      }
      return `<div class="row ev"><div class="t">${time(it.at)}</div>
        <div class="l">${it.label}</div><div class="r">event</div></div>`;
    }).join('');
    feed.innerHTML = rows || '<div class="row"><div class="t">—</div><div class="l">no lines yet — simulate one</div><div class="r"></div></div>';
    updated.textContent = 'updated ' + new Date(d.generatedAt).toISOString().slice(11, 19) + 'Z';
  }

  async function load() {
    try {
      const r = await fetch('/api/feed');
      const d = await r.json();
      if (!r.ok) throw new Error(d.detail || d.error);
      render(d);
    } catch (e) {
      log.textContent = 'feed failed: ' + e.message;
    }
  }

  sim.addEventListener('click', async () => {
    sim.disabled = true;
    sim.textContent = 'Settling…';
    try {
      const r = await fetch('/api/simulate', { method: 'POST' });
      const d = await r.json();
      log.textContent = r.ok ? JSON.stringify(d.settlement, null, 2) : 'simulate failed: ' + (d.detail || d.error);
      await load();
    } finally {
      sim.disabled = false;
      sim.textContent = 'Simulate a 1.00 USDC payment';
    }
  });
  refresh.addEventListener('click', load);
  load();
  setInterval(load, 15000);
})();
