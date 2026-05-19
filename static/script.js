/* ═══════════════════════════════════════════════
   PLog · script.js
   Lógica original preservada + melhorias visuais:
   - Contador live em tempo real
   - Exportação CSV dos resultados
   - Estado vazio visual
   - Animação de shimmer durante carregamento
═══════════════════════════════════════════════ */

const API_PREFIX = "/api";
let currentPage       = 1;
let currentTotalPages = 1;
let currentController = null;
let collectedRows     = []; // usado para exportação CSV

/* ── Init ───────────────────────────────────── */
document.addEventListener("DOMContentLoaded", async function () {
  await carregarRotas();

  const btn = document.getElementById("btnBuscar");
  if (btn) btn.addEventListener("click", () => buscarLogs(1));

  const btnExport = document.getElementById("btnExport");
  if (btnExport) btnExport.addEventListener("click", exportarCSV);
});

/* ── URL builder ────────────────────────────── */
function buildUrl(page = 1) {
  const pageSize = document.getElementById("pageSize")?.value || "100";
  const keyword  = document.getElementById("keyword")?.value.trim() || "";
  const ip       = document.getElementById("ip")?.value.trim() || "";
  const porta    = document.getElementById("porta")?.value.trim() || "";
  const day      = document.getElementById("day")?.value || "";
  const hourFrom = document.getElementById("hour_from")?.value || "";
  const hourTo   = document.getElementById("hour_to")?.value || "";
  const ipRota   = document.getElementById("ip_rota")?.value.trim() || "";

  if (!ipRota) throw new Error("Seleciona uma origem.");

  const params = new URLSearchParams();
  params.set("ip_rota", ipRota);
  params.set("pagina", String(page));
  params.set("tamanho_pagina", String(pageSize));

  if (keyword) params.set("palavra_chave", keyword);
  if (ip)      params.set("ip_nat", ip);
  if (porta)   params.set("porta_nat", porta);

  if (day) {
    const [year, month, dayPart] = day.split("-");
    if (year)    params.set("ano", year);
    if (month)   params.set("mes", month.padStart(2, "0"));
    if (dayPart) params.set("dia", dayPart.padStart(2, "0"));
  }

  if (hourFrom) params.set("hora_de", hourFrom);
  if (hourTo)   params.set("hora_ate", hourTo);

  return `${API_PREFIX}/logs/filter?${params.toString()}`;
}

/* ── Table helpers ──────────────────────────── */
function clearTable() {
  const tbody = document.querySelector("#tabelaLogs tbody");
  if (tbody) tbody.innerHTML = "";
  collectedRows = [];
  updateLiveCount(0);
}

function showEmptyState() {
  const tbody = document.querySelector("#tabelaLogs tbody");
  if (!tbody) return;
  tbody.innerHTML = `
    <tr>
      <td colspan="6">
        <div class="empty-state">
          <div class="empty-icon">⬡</div>
          <div>Nenhum registro encontrado para os filtros aplicados.</div>
        </div>
      </td>
    </tr>`;
}

function showShimmer() {
  const tbody = document.querySelector("#tabelaLogs tbody");
  if (!tbody) return;
  const rows = Array.from({ length: 6 }, (_, i) => {
    const widths = [120, 60, 130, 130, 100, 110];
    const cells = widths.map(w =>
      `<td style="padding:9px 14px"><div class="shimmer-bar" style="width:${w}px"></div></td>`
    ).join('');
    return `<tr class="shimmer-row" style="animation-delay:${i * 0.06}s">${cells}</tr>`;
  }).join('');
  tbody.innerHTML = rows;
}

function appendRow(obj) {
  const tbody = document.querySelector("#tabelaLogs tbody");
  if (!tbody) return;

  // Remove shimmer rows on first real data
  if (tbody.querySelector('.shimmer-row')) tbody.innerHTML = '';

  const data          = obj.data          || "-";
  const protocolo     = obj.protocolo     || "-";
  const origem        = obj.origem        || "-";
  const nat           = obj.nat           || "-";
  const destino       = obj.destino       || "-";
  const destino_final = obj.destino_final || "-";

  // Store for CSV export
  collectedRows.push({ data, protocolo, origem, nat, destino, destino_final });

  const tr = document.createElement("tr");
  tr.innerHTML = `
    <td>${escapeHtml(data)}</td>
    <td>${escapeHtml(protocolo)}</td>
    <td>${escapeHtml(origem)}</td>
    <td>${escapeHtml(nat)}</td>
    <td>${escapeHtml(destino)}</td>
    <td>${escapeHtml(destino_final)}</td>
  `;
  tbody.appendChild(tr);
}

function escapeHtml(value) {
  if (value === null || value === undefined) return "";
  return String(value)
    .replace(/&/g,  "&amp;")
    .replace(/</g,  "&lt;")
    .replace(/>/g,  "&gt;")
    .replace(/"/g,  "&quot;")
    .replace(/'/g,  "&#039;");
}

/* ── Live counter ───────────────────────────── */
function updateLiveCount(n) {
  const el = document.getElementById("live-count");
  if (!el) return;
  el.textContent = `${n.toLocaleString("pt-BR")} registro${n !== 1 ? "s" : ""}`;
  el.className   = n > 0 ? "has-data" : "";
}

/* ── Pagination ─────────────────────────────── */
function renderPagination(page, totalPages) {
  currentPage       = page;
  currentTotalPages = totalPages || 1;

  const pagination = document.getElementById("pagination");
  if (!pagination) return;

  const prevDisabled = page <= 1         ? "disabled" : "";
  const nextDisabled = page >= totalPages ? "disabled" : "";

  pagination.innerHTML = `
    <button id="btnPrev" ${prevDisabled}>← anterior</button>
    <span style="font-family:var(--font-mono);font-size:11px;color:var(--text-secondary)">
      página ${page} / ${totalPages || 1}
    </span>
    <button id="btnNext" ${nextDisabled}>próxima →</button>
  `;

  const btnPrev = document.getElementById("btnPrev");
  const btnNext = document.getElementById("btnNext");

  if (btnPrev) btnPrev.addEventListener("click", () => { if (page > 1) buscarLogs(page - 1); });
  if (btnNext) btnNext.addEventListener("click", () => { if (page < totalPages) buscarLogs(page + 1); });
}

/* ── Main fetch ─────────────────────────────── */
async function buscarLogs(page = 1) {
  if (currentController) {
    currentController.abort();
    currentController = null;
  }

  clearTable();
  showShimmer();

  const statusEl = document.getElementById("status");
  if (statusEl) statusEl.textContent = "conectando...";

  let url;
  try {
    url = buildUrl(page);
  } catch (err) {
    if (statusEl) statusEl.textContent = err.message;
    const tbody = document.querySelector("#tabelaLogs tbody");
    if (tbody) tbody.innerHTML = '';
    alert(err.message);
    return;
  }

  console.log("URL chamada:", url);

  currentController = new AbortController();
  const signal = currentController.signal;

  try {
    const resp = await fetch(url, {
      signal,
      headers: { "Accept": "application/x-ndjson" }
    });

    if (!resp.ok) {
      const text = await resp.text();
      console.error("Resposta não OK:", resp.status, text);
      if (statusEl) statusEl.textContent = `erro ${resp.status}`;
      try {
        const json = JSON.parse(text);
        if (json.erro) { alert(json.erro); if (statusEl) statusEl.textContent = json.erro; }
      } catch { /* ignore */ }
      showEmptyState();
      return;
    }

    if (!resp.body) {
      if (statusEl) statusEl.textContent = "resposta sem corpo.";
      showEmptyState();
      return;
    }

    if (statusEl) statusEl.textContent = "recebendo stream...";

    const reader       = resp.body.getReader();
    const decoder      = new TextDecoder("utf-8");
    let buffer         = "";
    let receivedCount  = 0;
    const pageSize     = parseInt(document.getElementById("pageSize")?.value || "100", 10);
    let totalPagesGuess = page;

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() || "";

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        try {
          const obj = JSON.parse(trimmed);
          appendRow(obj);
          receivedCount++;
          updateLiveCount(receivedCount);
          // Update status every 50 rows
          if (receivedCount % 50 === 0 && statusEl) {
            statusEl.textContent = `recebendo... ${receivedCount.toLocaleString("pt-BR")} linhas`;
          }
        } catch (e) {
          console.warn("Erro ao parsear linha NDJSON:", e, trimmed);
        }
      }
    }

    // Flush buffer remainder
    if (buffer.trim()) {
      try {
        const obj = JSON.parse(buffer.trim());
        appendRow(obj);
        receivedCount++;
        updateLiveCount(receivedCount);
      } catch (e) {
        console.warn("Erro ao parsear buffer final:", e, buffer);
      }
    }

    if (receivedCount === 0) {
      showEmptyState();
    }

    totalPagesGuess = receivedCount < pageSize ? page : page + 1;
    renderPagination(page, totalPagesGuess);

    if (statusEl) {
      statusEl.textContent = `✓ ${receivedCount.toLocaleString("pt-BR")} registros recebidos`;
    }

  } catch (err) {
    if (err.name === "AbortError") {
      if (statusEl) statusEl.textContent = "busca cancelada.";
      console.log("Fetch abortado.");
    } else {
      if (statusEl) statusEl.textContent = "erro ao buscar logs.";
      console.error("Erro no fetch:", err);
      showEmptyState();
    }
  } finally {
    currentController = null;
  }
}

/* ── Load routes ────────────────────────────── */
async function carregarRotas() {
  const select = document.getElementById("ip_rota");
  if (!select) return;

  select.innerHTML = `<option value="">Carregando origens...</option>`;

  try {
    const resp = await fetch(`${API_PREFIX}/rotas`);
    if (!resp.ok) {
      const text = await resp.text();
      throw new Error(`Erro HTTP ${resp.status}: ${text}`);
    }

    const data  = await resp.json();
    const rotas = Array.isArray(data.rotas) ? data.rotas : [];

    select.innerHTML = `<option value="">Selecione uma origem</option>`;

    if (rotas.length === 0) {
      select.innerHTML = `<option value="">Nenhuma origem encontrada</option>`;
      return;
    }

    for (const rota of rotas) {
      const option = document.createElement("option");
      option.value       = rota;
      option.textContent = rota;
      select.appendChild(option);
    }
  } catch (err) {
    console.error("Erro ao carregar rotas:", err);
    select.innerHTML = `<option value="">Erro ao carregar rotas</option>`;
  }
}

/* ── Export CSV ─────────────────────────────── */
function exportarCSV() {
  if (collectedRows.length === 0) {
    alert("Nenhum dado para exportar. Execute uma busca primeiro.");
    return;
  }

  const headers = ["data", "protocolo", "origem", "nat", "destino", "destino_final"];
  const csvLines = [
    headers.join(";"),
    ...collectedRows.map(r =>
      headers.map(h => `"${String(r[h] || "").replace(/"/g, '""')}"`).join(";")
    )
  ];

  const blob = new Blob(["\uFEFF" + csvLines.join("\r\n")], {
    type: "text/csv;charset=utf-8;"
  });

  const url  = URL.createObjectURL(blob);
  const link = document.createElement("a");
  const ts   = new Date().toISOString().slice(0, 19).replace(/[T:]/g, "-");
  link.href     = url;
  link.download = `plog_export_${ts}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}