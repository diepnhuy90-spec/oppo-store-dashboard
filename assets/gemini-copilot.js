/**
 * Trợ lý AI Vận Hành Cửa Hàng (Gemini Interactions API — gemini-4-hydrogen).
 * - Sử dụng SDK hiện hành @google/genai (>= 3.5.0) qua ESM hoặc endpoint proxy Interactions API (/v1/interactions).
 * - Hỗ trợ streaming (step.delta), hội thoại nhiều lượt (previous_interaction_id) và tự động nạp ngữ cảnh KPI,
 *   nhân sự, tồn kho theo model và khuyến mãi theo bộ lọc hiện tại.
 * - API Key lưu cục bộ trên trình duyệt (LocalStorage/SessionStorage), KHÔNG đồng bộ lên Supabase và KHÔNG xuất trong bản sao lưu JSON.
 */
(function () {
  const ALLOWED_MODELS = [
    { id: 'gemini-4-hydrogen', label: 'Gemini 4 Hydrogen (Cân bằng, khuyến nghị)' },
    { id: 'gemini-4-argon', label: 'Gemini 4 Argon (Suy luận nhanh)' },
    { id: 'gemini-4-neon', label: 'Gemini 4 Neon (Phân tích sâu)' },
    { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash-Lite (Siêu nhanh, tiết kiệm)' }
  ];

  const QUICK_PROMPTS = [
    {
      id: 'kpi-gap',
      label: 'Phân tích hụt Target',
      icon: 'target',
      prompt:
        'Dựa trên dữ liệu thực tế hiện tại, hãy phân tích ngắn gọn: (1) Tổng quan tiến độ Target, (2) Top 3 nhóm hàng đang chậm nhất và thiếu bao nhiêu điểm, (3) 3 hành động ưu tiên trong hôm nay và tuần này để kéo lại Target.'
    },
    {
      id: 'stock-models',
      label: 'Chiến lược đẩy bán tồn kho',
      icon: 'package-check',
      prompt:
        'Dựa trên dữ liệu tồn kho hiện tại theo từng nhóm hàng và từng Model kết hợp với doanh số bán & khuyến mãi hiện có, hãy lập kế hoạch đẩy bán tồn kho ưu tiên và cách giao chỉ tiêu cho nhân viên.'
    },
    {
      id: 'staff-coach',
      label: 'Coaching nhân sự',
      icon: 'users',
      prompt:
        'Đánh giá hiệu suất từng nhân viên theo Center SO và GCSM SO từ dữ liệu đang lọc: ai đang dẫn đầu, ai cần hỗ trợ thêm, và gợi ý mục tiêu coaching cụ thể cho từng nhóm nhân viên trong ca làm việc tới.'
    },
    {
      id: 'zalo-brief',
      label: 'Viết báo cáo Zalo',
      icon: 'message-square-text',
      prompt:
        'Soạn 1 tin nhắn báo cáo cuối ngày thật gọn gàng, chuyên nghiệp và tạo động lực bằng tiếng Việt để dán trực tiếp vào nhóm Zalo cửa hàng (có emoji vừa đủ, số liệu tổng điểm, doanh thu, hạng mục tốt, hạng mục cần đẩy và mục tiêu ca sau).'
    }
  ];

  const esc = (v) =>
    String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  let sdkModulePromise = null;
  let previousInteractionId = null;
  let activeAbortController = null;
  let isStreaming = false;
  let messages = []; // { role: 'user'|'assistant'|'error', text, model?, tokens? }

  function renderMarkdownSafe(rawText) {
    const escaped = esc(rawText || '');
    const lines = escaped.split('\n');
    const html = [];
    let inList = false;

    const inlineFormat = (s) =>
      s
        .replace(/`([^`]+)`/g, '<code class="px-1 py-0.5 rounded bg-slate-100 text-slate-800 text-[11px] font-mono">$1</code>')
        .replace(/\*\*([^*]+)\*\*/g, '<strong class="font-bold text-slate-900">$1</strong>')
        .replace(/\*([^*]+)\*/g, '<em>$1</em>');

    lines.forEach((line) => {
      const trimmed = line.trim();
      if (/^#{1,3}\s+/.test(trimmed)) {
        if (inList) {
          html.push('</ul>');
          inList = false;
        }
        const heading = trimmed.replace(/^#{1,3}\s+/, '');
        html.push(`<div class="font-bold text-slate-900 mt-2.5 mb-1">${inlineFormat(heading)}</div>`);
      } else if (/^[-*•]\s+/.test(trimmed) || /^\d+\.\s+/.test(trimmed)) {
        if (!inList) {
          html.push('<ul class="list-disc pl-4 space-y-1 my-1">');
          inList = true;
        }
        const item = trimmed.replace(/^([-*•]|\d+\.)\s+/, '');
        html.push(`<li>${inlineFormat(item)}</li>`);
      } else if (!trimmed) {
        if (inList) {
          html.push('</ul>');
          inList = false;
        }
        html.push('<div class="h-1.5"></div>');
      } else {
        if (inList) {
          html.push('</ul>');
          inList = false;
        }
        html.push(`<p class="leading-relaxed">${inlineFormat(trimmed)}</p>`);
      }
    });
    if (inList) html.push('</ul>');
    return html.join('');
  }

  function getSelectedModel() {
    const cfg = window.AppStore ? window.AppStore.getConfig() : {};
    const m = String(cfg.geminiModel || 'gemini-4-hydrogen').trim();
    return ALLOWED_MODELS.some((x) => x.id === m) ? m : 'gemini-4-hydrogen';
  }

  function buildSystemInstruction() {
    const branding = window.AppStore?.getActiveBranding ? window.AppStore.getActiveBranding() : null;
    const cfg = window.AppStore ? window.AppStore.getConfig() : {};
    const snapshot = typeof window.getDashboardContextSnapshot === 'function' ? window.getDashboardContextSnapshot() : null;

    const lines = [
      `Bạn là Trợ lý AI Vận Hành Cửa Hàng chuyên nghiệp của "${branding?.shopName || cfg.shopName || 'OPPO Experience & Service Store Bạc Liêu'}".`,
      'Trả lời bằng tiếng Việt súc tích, thực tế, bám sát số liệu cửa hàng dưới đây. Không bịa đặt số liệu nếu dữ liệu trống; nếu dữ liệu trống hãy nhắc người dùng tải file Center SO / GCSM SO hoặc bấm Demo.',
      'Khi đưa ra đề xuất, ưu tiên hành động cụ thể theo nhóm hàng, model, nhân viên và khuyến mãi hiện có.',
      ''
    ];

    if (!snapshot) {
      lines.push('Dữ liệu hiện tại: chưa có ngữ cảnh tổng hợp.');
      return lines.join('\n');
    }

    lines.push('=== NGỮ CẢNH DỮ LIỆU HIỆN TẠI ===');
    lines.push(`Bộ lọc: Từ ngày=${snapshot.filters.from || 'Tất cả'}, Đến ngày=${snapshot.filters.to || 'Tất cả'}, Nhân viên=${snapshot.filters.staff || 'ALL'}, Nguồn dữ liệu=${snapshot.storageSource}`);
    lines.push(`Doanh thu bán lẻ: Tổng=${snapshot.revenue.totalFormatted} (Center SO: ${snapshot.revenue.centerFormatted} | GCSM SO: ${snapshot.revenue.gcsmFormatted})`);
    lines.push(`Giao dịch hợp lệ: Center SO=${snapshot.counts.center}, GCSM SO=${snapshot.counts.gcsm}`);

    if (snapshot.categories.length) {
      lines.push('\nTiến độ Target theo nhóm hàng:');
      snapshot.categories.forEach((c) => {
        lines.push(`- ${c.name}: Thực đạt ${c.actual} / Target ${c.target} điểm (${c.pctText})`);
      });
    }

    if (snapshot.commissionPolicy) {
      const cp = snapshot.commissionPolicy;
      lines.push(
        `\nChính sách hoa hồng điểm (30K ≤100% / 40K >100%, PH 60/40): ${cp.storeHasCx ? 'Cửa hàng CÓ CX (CHT cố định 30K)' : 'Không CX (CHT tính theo Target CH)'} | Target CH: ${cp.storeCumPoints}/${cp.storeTarget}đ | Tổng hoa hồng kỳ lọc: ${cp.totalCommissionFormatted}.`
      );
    }

    if (snapshot.staff.length) {
      lines.push('\nĐóng góp & Hoa hồng nhân viên (theo chính sách 30K/40K):');
      snapshot.staff.slice(0, 12).forEach((st, i) => {
        lines.push(
          `${i + 1}. ${st.name} [${st.role || 'CX'}]: ${st.points} điểm (30K: ${st.inTargetPts ?? st.points}đ, 40K: ${st.overTargetPts ?? 0}đ${st.completionPct ? `, HT Target: ${st.completionPct}` : ''}) | ĐL: ${st.soloOrders ?? 0}, PH: ${st.coSellOrders ?? 0} | HH: ${st.commissionFormatted} | DT: ${st.revenueFormatted}`
        );
      });
    }

    if (snapshot.topProducts.length) {
      lines.push('\nTop sản phẩm bán chạy:');
      snapshot.topProducts.slice(0, 10).forEach((p) => {
        lines.push(`- ${p.name} [${p.type}]: SL ${p.qty}, ${p.points} điểm, DT ${p.revenueFormatted}`);
      });
    }

    if (snapshot.inventory) {
      lines.push(`\nTồn kho hiện tại: Tổng=${snapshot.inventory.total} SP (Retailer=${snapshot.inventory.retail}, Demo=${snapshot.inventory.demo} | Phone=${snapshot.inventory.phone}, IoT=${snapshot.inventory.iot}, Phụ kiện=${snapshot.inventory.access} | ${snapshot.inventory.modelCount || 0} model).`);
      if (snapshot.inventory.topModels?.length) {
        lines.push('Các model tồn kho nhiều nhất:');
        snapshot.inventory.topModels.forEach((item) => {
          lines.push(`- ${item.name} [${item.category}]: Tồn ${item.total} SP (Retailer ${item.retail}, Demo ${item.demo})`);
        });
      }
    } else {
      lines.push('\nTồn kho: Chưa nạp file tồn kho.');
    }

    if (snapshot.mom) {
      lines.push(`\nSo sánh cùng thời điểm tháng trước (${snapshot.mom.periodLabel}):`);
      lines.push(
        `- Số lượng: Tháng này ${snapshot.mom.curQty} SP vs T-1 ${snapshot.mom.prevQty} SP (Chênh lệch ${snapshot.mom.diffQty}, ${snapshot.mom.pctQtyText})`
      );
      lines.push(
        `- Doanh thu: Tháng này ${snapshot.mom.curRevFormatted} vs T-1 ${snapshot.mom.prevRevFormatted} (Chênh lệch ${snapshot.mom.diffRevFormatted}, ${snapshot.mom.pctRevText})`
      );
      if (snapshot.mom.byCategory?.length) {
        snapshot.mom.byCategory.forEach((c) => {
          lines.push(`  * ${c.name}: SL ${c.curQty} vs ${c.prevQty} | DT ${c.curRevFormatted} vs ${c.prevRevFormatted}`);
        });
      }
    }

    if (snapshot.promoHighlights.length) {
      lines.push('\nMột số khuyến mãi điện thoại / IoT nổi bật đang nạp:');
      snapshot.promoHighlights.forEach((line) => lines.push(`- ${line}`));
    }

    if (snapshot.techKpi) {
      const tk = snapshot.techKpi;
      lines.push(`\nKPI Kỹ thuật & TAT (${tk.scCode} ${tk.scName}, kỳ ${tk.month}):`);
      lines.push(`- Volume tổng=${tk.volTotal}, Quy đổi NM=${tk.realVol}, Năng suất mới/SC=${tk.prodNew?.toFixed?.(2) ?? tk.prodNew} (Hr=${tk.hrScUsed})`);
      lines.push(`- Squid Game Final=${tk.squidFinal}, TAT-GCSM=${tk.tatGcsm}, TAT-KS=${tk.tatKs}, NPS=${tk.nps}`);
      lines.push(`- TCNLKT=${tk.tcnlkt}, TLCĐ Trước/Sau=${tk.tlcdPre}/${tk.tlcdPost}, Số ca AS nghi quên tag CLK/KKC=${tk.missingTagCount}`);
    }

    return lines.join('\n');
  }

  async function loadGenAISdk() {
    if (!sdkModulePromise) {
      sdkModulePromise = import('https://esm.sh/@google/genai@^3.5.0').catch((err) => {
        sdkModulePromise = null;
        throw err;
      });
    }
    return sdkModulePromise;
  }

  async function streamViaRestInteractions({ endpoint, apiKey, model, input, systemInstruction, previousId, signal, onDelta }) {
    const headers = {
      'Content-Type': 'application/json',
      Accept: 'text/event-stream'
    };
    if (apiKey) {
      headers['x-goog-api-key'] = apiKey;
    }

    const body = {
      model,
      input,
      system_instruction: systemInstruction,
      stream: true
    };
    if (previousId) {
      body.previous_interaction_id = previousId;
    }

    const res = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal
    });

    if (!res.ok) {
      let errMsg = `HTTP ${res.status}`;
      try {
        const errJson = await res.json();
        errMsg = errJson?.error?.message || errJson?.message || errMsg;
      } catch (e) { /* ignore */ }
      throw new Error(errMsg);
    }

    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('text/event-stream')) {
      const json = await res.json();
      let text = json.output_text || '';
      if (!text && Array.isArray(json.steps)) {
        text = json.steps
          .filter((s) => s.type === 'model_output' && Array.isArray(s.content))
          .flatMap((s) => s.content)
          .filter((c) => c.type === 'text' && c.text)
          .map((c) => c.text)
          .join('');
      }
      if (text) onDelta(text);
      return { interactionId: json.id || previousId, totalTokens: json.usage?.total_tokens || null };
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';
    let interactionId = previousId;
    let totalTokens = null;

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const blocks = buffer.split(/\r?\n\r?\n/);
      buffer = blocks.pop() || '';

      for (const block of blocks) {
        const dataLines = block
          .split(/\r?\n/)
          .filter((l) => l.startsWith('data:'))
          .map((l) => l.slice(5).trim());
        if (!dataLines.length) continue;
        const payloadStr = dataLines.join('\n');
        if (!payloadStr || payloadStr === '[DONE]') continue;

        let ev;
        try {
          ev = JSON.parse(payloadStr);
        } catch (e) {
          continue;
        }

        if (ev.event_type === 'interaction.created' && ev.interaction?.id) {
          interactionId = ev.interaction.id;
        } else if (ev.event_type === 'step.delta' && ev.delta?.type === 'text' && ev.delta.text) {
          onDelta(ev.delta.text);
        } else if (ev.event_type === 'interaction.completed') {
          if (ev.interaction?.id) interactionId = ev.interaction.id;
          if (ev.interaction?.usage?.total_tokens) totalTokens = ev.interaction.usage.total_tokens;
        } else if (ev.event_type === 'error') {
          throw new Error(ev.error?.message || 'Gemini API trả về lỗi trong luồng phản hồi.');
        }
      }
    }

    return { interactionId, totalTokens };
  }

  async function runGeminiTurn(userPrompt, onDelta) {
    const cfg = window.AppStore ? window.AppStore.getConfig() : {};
    const apiKey = window.AppStore ? window.AppStore.getGeminiApiKey() : '';
    const proxyUrl = String(cfg.geminiProxyUrl || '').trim();
    const model = getSelectedModel();
    const systemInstruction = buildSystemInstruction();

    if (!apiKey && !proxyUrl) {
      throw new Error('Chưa nhập Gemini API Key. Hãy nhập API Key trong tab Quản lý dữ liệu hoặc khung cài đặt nhanh bên trên.');
    }

    activeAbortController = new AbortController();
    const signal = activeAbortController.signal;

    // Nếu cấu hình custom proxy endpoint -> gửi chuẩn Interactions API tới proxy
    if (proxyUrl) {
      return streamViaRestInteractions({
        endpoint: proxyUrl,
        apiKey,
        model,
        input: userPrompt,
        systemInstruction,
        previousId: previousInteractionId,
        signal,
        onDelta
      });
    }

    // Mặc định dùng SDK chính thức @google/genai (>=3.5.0) Interactions API; nếu CDN bị chặn sẽ tự chuyển sang REST v1/interactions
    try {
      const mod = await loadGenAISdk();
      const GoogleGenAI = mod.GoogleGenAI || mod.default?.GoogleGenAI;
      if (!GoogleGenAI) throw new Error('SDK GoogleGenAI không khả dụng.');

      const client = new GoogleGenAI({ apiKey });
      const params = {
        model,
        input: userPrompt,
        system_instruction: systemInstruction,
        stream: true
      };
      if (previousInteractionId) {
        params.previous_interaction_id = previousInteractionId;
      }

      const stream = await client.interactions.create(params);
      let interactionId = previousInteractionId;
      let totalTokens = null;

      for await (const event of stream) {
        if (signal.aborted) break;
        if (event.event_type === 'interaction.created' && event.interaction?.id) {
          interactionId = event.interaction.id;
        } else if (event.event_type === 'step.delta' && event.delta?.type === 'text' && event.delta.text) {
          onDelta(event.delta.text);
        } else if (event.event_type === 'interaction.completed') {
          if (event.interaction?.id) interactionId = event.interaction.id;
          if (event.interaction?.usage?.total_tokens) totalTokens = event.interaction.usage.total_tokens;
        } else if (event.event_type === 'error') {
          throw new Error(event.error?.message || 'Gemini Interactions API trả về lỗi.');
        }
      }
      return { interactionId, totalTokens };
    } catch (sdkErr) {
      if (signal.aborted) throw sdkErr;
      // Chỉ fallback REST khi lỗi tải module CDN; nếu là lỗi API key/quota thì báo thẳng
      const isImportErr = /Failed to fetch|import|dynamically|SDK GoogleGenAI/i.test(String(sdkErr?.message || ''));
      if (!isImportErr) throw sdkErr;

      return streamViaRestInteractions({
        endpoint: 'https://generativelanguage.googleapis.com/v1/interactions',
        apiKey,
        model,
        input: userPrompt,
        systemInstruction,
        previousId: previousInteractionId,
        signal,
        onDelta
      });
    }
  }

  function updateContextBadge() {
    const el = document.getElementById('aiContextMeta');
    if (!el) return;
    const snap = typeof window.getDashboardContextSnapshot === 'function' ? window.getDashboardContextSnapshot() : null;
    if (!snap) {
      el.textContent = 'Đang kết nối dữ liệu Dashboard…';
      return;
    }
    const model = getSelectedModel();
    const orders = snap.counts.center + snap.counts.gcsm;
    const invTotal = snap.inventory ? snap.inventory.total : 0;
    el.textContent = `${model} • ${orders} đơn hợp lệ • ${invTotal} SP tồn`;
  }

  function renderMessages() {
    const listEl = document.getElementById('aiMessagesList');
    if (!listEl) return;

    if (!messages.length) {
      const hasKey = Boolean(window.AppStore?.getGeminiApiKey() || window.AppStore?.getConfig()?.geminiProxyUrl);
      listEl.innerHTML = `
        <div class="rounded-2xl border border-emerald-100 bg-emerald-50/50 p-4 space-y-2.5 text-xs text-slate-700">
          <div class="font-bold text-emerald-900 flex items-center gap-1.5">
            <i data-lucide="sparkles" class="w-4 h-4 text-emerald-600"></i>
            Xin chào! Mình là Trợ lý AI Cửa Hàng (Gemini Interactions API)
          </div>
          <p class="leading-relaxed">Mình tự động đọc số liệu KPI, Target, nhân sự, danh sách model tồn kho và khuyến mãi đang lọc trên Dashboard để tư vấn trực tiếp.</p>
          ${
            !hasKey
              ? `<div class="rounded-xl bg-white border border-amber-200 p-3 text-[11px] text-amber-900 space-y-1.5">
                  <div class="font-bold">Chưa nhập Gemini API Key</div>
                  <p>Lấy key miễn phí tại <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener noreferrer" class="underline font-semibold text-emerald-700">Google AI Studio</a> và dán vào ô cài đặt nhanh bên dưới (chỉ lưu trên trình duyệt của bạn, không gửi lên GitHub/Supabase).</p>
                </div>`
              : `<p class="text-[11px] text-emerald-800 font-medium">Chọn nhanh 1 tác vụ gợi ý phía trên hoặc đặt câu hỏi bất kỳ ở ô chat bên dưới.</p>`
          }
        </div>`;
      if (window.lucide) window.lucide.createIcons();
      return;
    }

    listEl.innerHTML = messages
      .map((m, idx) => {
        if (m.role === 'user') {
          return `
            <div class="flex justify-end">
              <div class="max-w-[85%] rounded-2xl rounded-tr-sm bg-emerald-600 text-white px-3.5 py-2.5 text-xs leading-relaxed shadow-sm whitespace-pre-wrap">${esc(m.text)}</div>
            </div>`;
        }
        if (m.role === 'error') {
          return `
            <div class="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
              <div class="font-bold mb-0.5">Không thể gọi Gemini API</div>
              <div>${esc(m.text)}</div>
            </div>`;
        }
        return `
          <div class="flex justify-start">
            <div class="w-full rounded-2xl rounded-tl-sm bg-white border border-slate-200 px-3.5 py-3 text-xs text-slate-700 shadow-sm space-y-2">
              <div class="ai-md-body">${m.text ? renderMarkdownSafe(m.text) : '<span class="text-slate-400 italic">Đang phân tích dữ liệu cửa hàng…</span>'}</div>
              ${
                m.text
                  ? `<div class="flex items-center justify-between pt-1.5 border-t border-slate-100 text-[10px] text-slate-400">
                      <span>${esc(m.model || getSelectedModel())}${m.tokens ? ` • ${m.tokens} tokens` : ''}</span>
                      <button type="button" data-ai-copy="${idx}" class="inline-flex items-center gap-1 text-emerald-700 hover:underline font-semibold">
                        <i data-lucide="copy" class="w-3 h-3"></i> Sao chép
                      </button>
                    </div>`
                  : ''
              }
            </div>
          </div>`;
      })
      .join('');

    listEl.querySelectorAll('[data-ai-copy]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const msg = messages[Number(btn.getAttribute('data-ai-copy'))];
        if (!msg?.text) return;
        navigator.clipboard?.writeText(msg.text)
          .then(() => window.showToast?.('Đã sao chép nội dung AI vào Clipboard!'))
          .catch(() => window.prompt('Nhấn Ctrl+C để sao chép:', msg.text));
      });
    });

    listEl.scrollTop = listEl.scrollHeight;
    if (window.lucide) window.lucide.createIcons();
  }

  async function sendPrompt(text) {
    const clean = String(text || '').trim();
    if (!clean || isStreaming) return;

    messages.push({ role: 'user', text: clean });
    const assistantMsg = { role: 'assistant', text: '', model: getSelectedModel(), tokens: null };
    messages.push(assistantMsg);

    isStreaming = true;
    updateStreamButtons();
    renderMessages();

    try {
      const result = await runGeminiTurn(clean, (deltaText) => {
        assistantMsg.text += deltaText;
        renderMessages();
      });
      if (result?.interactionId) previousInteractionId = result.interactionId;
      if (result?.totalTokens) assistantMsg.tokens = result.totalTokens;
    } catch (err) {
      if (err?.name === 'AbortError') {
        if (!assistantMsg.text) assistantMsg.text = '_Đã dừng tạo phản hồi._';
      } else {
        messages.pop();
        messages.push({ role: 'error', text: err?.message || 'Lỗi không xác định khi gọi Gemini API.' });
      }
    } finally {
      isStreaming = false;
      activeAbortController = null;
      updateStreamButtons();
      renderMessages();
    }
  }

  function updateStreamButtons() {
    const sendBtn = document.getElementById('aiSendBtn');
    const stopBtn = document.getElementById('aiStopBtn');
    if (sendBtn) sendBtn.classList.toggle('hidden', isStreaming);
    if (stopBtn) stopBtn.classList.toggle('hidden', !isStreaming);
  }

  function openDrawer(initialPrompt) {
    const backdrop = document.getElementById('aiCopilotBackdrop');
    const drawer = document.getElementById('aiCopilotDrawer');
    if (!backdrop || !drawer) return;
    backdrop.classList.remove('hidden');
    drawer.classList.remove('translate-x-full');
    updateContextBadge();
    syncQuickKeyBar();
    renderMessages();
    if (initialPrompt) {
      sendPrompt(initialPrompt);
    } else {
      document.getElementById('aiPromptInput')?.focus();
    }
  }

  function closeDrawer() {
    document.getElementById('aiCopilotBackdrop')?.classList.add('hidden');
    document.getElementById('aiCopilotDrawer')?.classList.add('translate-x-full');
  }

  function resetConversation() {
    if (activeAbortController) activeAbortController.abort();
    previousInteractionId = null;
    messages = [];
    renderMessages();
    window.showToast?.('Đã tạo cuộc trò chuyện AI mới.', 'info');
  }

  function syncQuickKeyBar() {
    const bar = document.getElementById('aiQuickKeyBar');
    if (!bar) return;
    const hasKey = Boolean(window.AppStore?.getGeminiApiKey() || window.AppStore?.getConfig()?.geminiProxyUrl);
    bar.classList.toggle('hidden', hasKey);
  }

  function mountUI() {
    if (document.getElementById('aiCopilotFab')) return;

    const wrapper = document.createElement('div');
    wrapper.innerHTML = `
      <!-- Floating AI Copilot Trigger -->
      <button id="aiCopilotFab" type="button" title="Mở Trợ lý AI Gemini (Interactions API)"
        class="fixed bottom-5 right-5 z-40 inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-emerald-600 to-teal-700 hover:from-emerald-700 hover:to-teal-800 text-white px-4 py-3 text-xs sm:text-sm font-bold shadow-lg shadow-emerald-900/25 transition">
        <i data-lucide="sparkles" class="w-4 h-4"></i>
        <span>Trợ lý AI</span>
      </button>

      <!-- Backdrop -->
      <div id="aiCopilotBackdrop" class="hidden fixed inset-0 z-40 bg-slate-900/35 backdrop-blur-[1px]"></div>

      <!-- Slide-over Drawer -->
      <aside id="aiCopilotDrawer" aria-label="Trợ lý AI Gemini"
        class="fixed top-0 right-0 z-50 h-full w-full max-w-md bg-slate-50 shadow-2xl border-l border-slate-200 flex flex-col transform translate-x-full transition-transform duration-200 ease-out">
        <div class="bg-gradient-to-r from-emerald-700 to-teal-800 text-white px-4 py-3.5 flex items-center justify-between gap-2">
          <div class="min-w-0">
            <div class="flex items-center gap-1.5 font-extrabold text-sm">
              <i data-lucide="sparkles" class="w-4 h-4 text-emerald-200"></i>
              <span>Trợ Lý AI Cửa Hàng</span>
            </div>
            <div id="aiContextMeta" class="text-[11px] text-emerald-100 truncate mt-0.5">gemini-4-hydrogen • Dữ liệu trực tiếp</div>
          </div>
          <div class="flex items-center gap-1">
            <button id="aiNewChatBtn" type="button" title="Cuộc trò chuyện mới" class="p-1.5 rounded-lg hover:bg-white/15 transition">
              <i data-lucide="refresh-cw" class="w-4 h-4"></i>
            </button>
            <button id="aiCloseDrawerBtn" type="button" title="Đóng" class="p-1.5 rounded-lg hover:bg-white/15 transition">
              <i data-lucide="x" class="w-4 h-4"></i>
            </button>
          </div>
        </div>

        <!-- Quick Prompts -->
        <div class="px-3 py-2.5 bg-white border-b border-slate-200 flex flex-wrap gap-1.5">
          ${QUICK_PROMPTS.map(
            (q) =>
              `<button type="button" data-ai-quick="${q.id}" class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-emerald-50 hover:text-emerald-800 text-slate-700 text-[11px] font-semibold transition">
                <i data-lucide="${q.icon}" class="w-3 h-3 text-emerald-600"></i>
                <span>${esc(q.label)}</span>
              </button>`
          ).join('')}
        </div>

        <!-- Quick API Key Bar (shown only if no key yet) -->
        <div id="aiQuickKeyBar" class="hidden px-3 py-2 bg-amber-50 border-b border-amber-200 flex items-center gap-2">
          <input id="aiQuickKeyInput" type="password" placeholder="Dán Gemini API Key (AIza...) vào đây..." class="flex-1 bg-white border border-amber-300 rounded-lg px-2.5 py-1.5 text-xs" />
          <button id="aiQuickKeySaveBtn" type="button" class="rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 text-xs font-semibold">Lưu Key</button>
        </div>

        <!-- Messages -->
        <div id="aiMessagesList" class="flex-1 overflow-y-auto p-3.5 space-y-3"></div>

        <!-- Input Form -->
        <form id="aiChatForm" class="p-3 bg-white border-t border-slate-200 space-y-2">
          <div class="flex items-end gap-2">
            <textarea id="aiPromptInput" rows="2" placeholder="Hỏi về KPI, nhân sự, model tồn kho, khuyến mãi..."
              class="flex-1 resize-none border border-slate-300 rounded-xl px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-600"></textarea>
            <button id="aiSendBtn" type="submit" class="shrink-0 h-10 px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1 transition">
              <i data-lucide="send" class="w-3.5 h-3.5"></i>
              <span>Gửi</span>
            </button>
            <button id="aiStopBtn" type="button" class="hidden shrink-0 h-10 px-3.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center gap-1 transition">
              <i data-lucide="square" class="w-3.5 h-3.5"></i>
              <span>Dừng</span>
            </button>
          </div>
          <div class="text-[10px] text-slate-400 flex items-center justify-between">
            <span>API Key chỉ lưu cục bộ trình duyệt (không đồng bộ Cloud).</span>
            <span>Enter để gửi • Shift+Enter xuống dòng</span>
          </div>
        </form>
      </aside>
    `;
    document.body.appendChild(wrapper);

    // Move toast container slightly higher so it never overlaps the floating AI button
    const toastContainer = document.getElementById('toastContainer');
    if (toastContainer) {
      toastContainer.classList.remove('bottom-5');
      toastContainer.classList.add('bottom-20');
    }

    document.getElementById('aiCopilotFab')?.addEventListener('click', () => openDrawer());
    document.getElementById('aiCopilotBackdrop')?.addEventListener('click', closeDrawer);
    document.getElementById('aiCloseDrawerBtn')?.addEventListener('click', closeDrawer);
    document.getElementById('aiNewChatBtn')?.addEventListener('click', resetConversation);
    document.getElementById('aiStopBtn')?.addEventListener('click', () => {
      if (activeAbortController) activeAbortController.abort();
    });

    document.getElementById('aiQuickKeySaveBtn')?.addEventListener('click', () => {
      const val = document.getElementById('aiQuickKeyInput')?.value.trim() || '';
      if (!val) {
        window.showToast?.('Vui lòng nhập Gemini API Key.', 'error');
        return;
      }
      window.AppStore.saveGeminiApiKey(val, true);
      document.getElementById('aiQuickKeyInput').value = '';
      syncQuickKeyBar();
      renderMessages();
      const settingsInput = document.getElementById('cfgGeminiApiKey');
      if (settingsInput) settingsInput.value = val;
      window.showToast?.('Đã lưu Gemini API Key cục bộ trên trình duyệt này.');
    });

    wrapper.querySelectorAll('[data-ai-quick]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const q = QUICK_PROMPTS.find((x) => x.id === btn.getAttribute('data-ai-quick'));
        if (q) sendPrompt(q.prompt);
      });
    });

    const inputEl = document.getElementById('aiPromptInput');
    inputEl?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        document.getElementById('aiChatForm')?.requestSubmit();
      }
    });

    document.getElementById('aiChatForm')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const val = inputEl?.value || '';
      if (!val.trim()) return;
      inputEl.value = '';
      sendPrompt(val);
    });

    if (window.lucide) window.lucide.createIcons();
  }

  window.GeminiCopilot = {
    ALLOWED_MODELS,
    mountUI,
    openDrawer,
    closeDrawer,
    sendPrompt,
    resetConversation,
    updateContextBadge,
    syncQuickKeyBar
  };
})();
