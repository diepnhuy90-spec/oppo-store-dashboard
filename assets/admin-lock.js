/**
 * Bảo vệ thao tác quản trị (Upload, Target, Rule, Reset, Cấu hình) bằng mã PIN tùy chọn.
 * Khi bật yêu cầu PIN, người xem vẫn xem được toàn bộ báo cáo và đối soát, nhưng muốn sửa phải nhập PIN.
 */
(function () {
  let unlockedInSession = false;

  function isPinRequired() {
    const cfg = window.AppStore.getConfig();
    return Boolean(cfg.requirePinForAdmin);
  }

  function isUnlocked() {
    if (!isPinRequired()) return true;
    if (unlockedInSession) return true;
    try {
      return sessionStorage.getItem(window.AppStore.KEYS.PIN_UNLOCKED) === '1';
    } catch (e) {
      return false;
    }
  }

  function getCurrentPin() {
    const cfg = window.AppStore.getConfig();
    return String(cfg.adminPin || cfg.defaultAdminPin || '1234');
  }

  function lockNow() {
    unlockedInSession = false;
    try {
      sessionStorage.removeItem(window.AppStore.KEYS.PIN_UNLOCKED);
    } catch (e) { /* ignore */ }
    updateBadgeUI();
  }

  function unlockWithPin(pin) {
    if (String(pin || '').trim() === getCurrentPin()) {
      unlockedInSession = true;
      try {
        sessionStorage.setItem(window.AppStore.KEYS.PIN_UNLOCKED, '1');
      } catch (e) { /* ignore */ }
      updateBadgeUI();
      return true;
    }
    return false;
  }

  function ensureUnlocked(actionLabel = 'thao tác quản trị') {
    if (isUnlocked()) return true;
    const entered = window.prompt(`Chế độ bảo vệ đang bật.\nNhập mã PIN quản lý để thực hiện: ${actionLabel}`);
    if (entered === null) return false;
    if (unlockWithPin(entered)) {
      if (typeof window.showToast === 'function') {
        window.showToast('Đã mở khóa quyền quản trị trong phiên làm việc.');
      }
      return true;
    }
    if (typeof window.showToast === 'function') {
      window.showToast('Mã PIN không chính xác.', 'error');
    } else {
      window.alert('Mã PIN không chính xác.');
    }
    return false;
  }

  function updateBadgeUI() {
    const btn = document.getElementById('adminLockToggleBtn');
    if (!btn) return;
    if (!isPinRequired()) {
      btn.className = 'inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white text-slate-600 border border-slate-200 text-xs font-semibold hover:bg-slate-50 transition';
      btn.innerHTML = '<i data-lucide="unlock" class="w-3.5 h-3.5 text-slate-400"></i><span class="hidden sm:inline">Mở tự do</span>';
      btn.title = 'Chưa bật khóa PIN (bật trong Quản Lý Dữ Liệu)';
    } else if (isUnlocked()) {
      btn.className = 'inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-semibold hover:bg-emerald-100 transition';
      btn.innerHTML = '<i data-lucide="shield-check" class="w-3.5 h-3.5"></i><span class="hidden sm:inline">Đã mở khóa (Bấm để khóa)</span>';
      btn.title = 'Bấm để khóa lại quyền quản trị';
    } else {
      btn.className = 'inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-50 text-amber-800 border border-amber-200 text-xs font-semibold hover:bg-amber-100 transition';
      btn.innerHTML = '<i data-lucide="lock" class="w-3.5 h-3.5"></i><span class="hidden sm:inline">Đang khóa PIN</span>';
      btn.title = 'Bấm để nhập PIN mở khóa';
    }
    if (window.lucide) window.lucide.createIcons();
  }

  window.AdminLock = {
    isPinRequired,
    isUnlocked,
    unlockWithPin,
    lockNow,
    ensureUnlocked,
    updateBadgeUI
  };
})();
