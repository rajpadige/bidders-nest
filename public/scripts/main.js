/* ============================================================
   BIDDERS NEST — MAIN FRONTEND JS
   ============================================================ */

// ── Countdown Timer ──
function startCountdown(containerId, deadline, auctionId) {
  var el = document.getElementById(containerId);
  if (!el) return;
  var endTime = new Date(deadline).getTime();
  var finished = false;

  function tick() {
    var now = Date.now();
    var diff = endTime - now;

    if (diff <= 0 && !finished) {
      finished = true;
      el.innerHTML = '<span style="color:var(--danger);font-weight:800;font-size:1.1rem;">AUCTION ENDED</span>';
      // Notify server
      if (auctionId) {
        fetch('/statusUpdate/' + auctionId, { method: 'POST', credentials: 'same-origin' });
      }
      return;
    }
    if (finished) return;

    var days  = Math.floor(diff / 86400000);
    var hours = Math.floor((diff % 86400000) / 3600000);
    var mins  = Math.floor((diff % 3600000) / 60000);
    var secs  = Math.floor((diff % 60000) / 1000);
    var urgent = diff < 3600000;
    var cls = urgent ? 'timer-unit timer-urgent' : 'timer-unit';

    var html = '<div class="countdown-timer">';
    if (days > 0) {
      html += '<div class="' + cls + '"><span class="timer-value">' + days + '</span><span class="timer-label">days</span></div>';
    }
    html += '<div class="' + cls + '"><span class="timer-value">' + pad(hours) + '</span><span class="timer-label">hrs</span></div>';
    html += '<div class="' + cls + '"><span class="timer-value">' + pad(mins) + '</span><span class="timer-label">min</span></div>';
    html += '<div class="' + cls + '"><span class="timer-value">' + pad(secs) + '</span><span class="timer-label">sec</span></div>';
    html += '</div>';
    el.innerHTML = html;

    setTimeout(tick, 1000);
  }
  tick();
}

function pad(n) { return n < 10 ? '0' + n : '' + n; }

// ── Toast System ──
window.showToast = function(message, type, duration) {
  type = type || 'info';
  duration = duration || 4000;
  var icons = { info: '💡', success: '✅', error: '❌', warning: '⚠️', won: '🏆', outbid: '💸' };
  var container = document.getElementById('toastContainer');
  if (!container) {
    container = document.createElement('div');
    container.id = 'toastContainer';
    container.className = 'toast-container';
    document.body.appendChild(container);
  }
  var toast = document.createElement('div');
  toast.className = 'toast-notif ' + type;
  toast.innerHTML = '<span class="toast-icon">' + (icons[type] || icons.info) + '</span>' +
                    '<span class="toast-text">' + escapeHtml(message) + '</span>';
  container.appendChild(toast);

  setTimeout(function() {
    toast.style.animation = 'toast-out 0.3s ease-in forwards';
    setTimeout(function() { if (toast.parentNode) toast.parentNode.removeChild(toast); }, 300);
  }, duration);
};

function escapeHtml(str) {
  var div = document.createElement('div');
  div.appendChild(document.createTextNode(str));
  return div.innerHTML;
}

// ── Watchlist Toggle ──
document.addEventListener('DOMContentLoaded', function() {
  // Watchlist buttons
  document.querySelectorAll('.watchlist-toggle').forEach(function(btn) {
    btn.addEventListener('click', function(e) {
      e.preventDefault();
      e.stopPropagation();
      var auctionId = this.dataset.auctionId;
      var self = this;
      fetch('/watchlist/' + auctionId, { method: 'POST', credentials: 'same-origin' })
        .then(function(r) { return r.json(); })
        .then(function(data) {
          if (data.watching) {
            self.classList.add('watched');
            self.innerHTML = '&#10084;&#65039;';
            showToast('Added to watchlist!', 'success', 2000);
          } else {
            self.classList.remove('watched');
            self.innerHTML = '&#129293;';
            showToast('Removed from watchlist', 'info', 2000);
          }
        })
        .catch(function() { showToast('Something went wrong', 'error', 2000); });
    });
  });

  // Filter chips
  document.querySelectorAll('[data-filter-type]').forEach(function(chip) {
    chip.addEventListener('click', function() {
      var url = new URL(window.location.href);
      url.searchParams.set(this.dataset.filterType, this.dataset.filterValue);
      window.location = url.toString();
    });
  });

  // Sort select
  var sortSel = document.getElementById('sortSelect');
  if (sortSel) {
    sortSel.addEventListener('change', function() {
      var url = new URL(window.location.href);
      url.searchParams.set('sort', this.value);
      window.location = url.toString();
    });
  }

  // Search form submit on enter
  var searchInput = document.querySelector('.search-input');
  if (searchInput) {
    searchInput.addEventListener('keydown', function(e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        var url = new URL(window.location.href);
        url.searchParams.set('search', this.value);
        if (window.location.pathname !== '/home') url.pathname = '/home';
        window.location = url.toString();
      }
    });
  }

  // Notification panel toggle
  var notifBtn = document.getElementById('notifToggle');
  var notifPanel = document.getElementById('notifPanel');
  if (notifBtn && notifPanel) {
    notifBtn.addEventListener('click', function(e) {
      e.stopPropagation();
      notifPanel.classList.toggle('show');
    });
    document.addEventListener('click', function(e) {
      if (notifPanel && !notifPanel.contains(e.target) && e.target !== notifBtn) {
        notifPanel.classList.remove('show');
      }
    });
  }

  // Animate numbers
  document.querySelectorAll('[data-count-to]').forEach(function(el) {
    var target = parseInt(el.dataset.countTo) || 0;
    var current = 0;
    var step = Math.max(1, Math.floor(target / 40));
    var timer = setInterval(function() {
      current = Math.min(current + step, target);
      el.textContent = current.toLocaleString();
      if (current >= target) clearInterval(timer);
    }, 30);
  });

  // Navbar scroll effect
  var navbar = document.querySelector('.navbar');
  if (navbar) {
    window.addEventListener('scroll', function() {
      navbar.classList.toggle('scrolled', window.scrollY > 20);
    });
  }

  // Flash auto-dismiss
  setTimeout(function() {
    document.querySelectorAll('.auto-dismiss').forEach(function(el) {
      el.style.transition = 'opacity 0.5s';
      el.style.opacity = '0';
      setTimeout(function() { if (el.parentNode) el.parentNode.removeChild(el); }, 500);
    });
  }, 4000);
});

// ── Bid Page Auto-refresh via polling (fallback if no Socket.io) ──
window.startBidPolling = function(itemId) {
  setInterval(function() {
    fetch('/getCurrentBidder/' + itemId, { credentials: 'same-origin' })
      .then(function(r) { return r.json(); })
      .then(function(data) {
        var bidEl = document.getElementById('currentBidDisplay');
        if (bidEl && data.bid) {
          var newVal = 'Rs.' + parseFloat(data.bid).toLocaleString();
          if (bidEl.textContent !== newVal) {
            bidEl.textContent = newVal;
            bidEl.classList.add('number-pop');
            setTimeout(function() { bidEl.classList.remove('number-pop'); }, 500);
          }
        }
        var nameEl = document.getElementById('currentBidderName');
        if (nameEl && data.name !== undefined) nameEl.textContent = data.name || 'No bids yet';
        var partEl = document.getElementById('participantCount');
        if (partEl && data.participants !== undefined) partEl.textContent = data.participants;
      })
      .catch(function() {});
  }, 5000);
};

// ── Image Preview ──
window.previewImage = function(input) {
  if (input.files && input.files[0]) {
    var reader = new FileReader();
    reader.onload = function(e) {
      var preview = document.getElementById('imagePreview');
      if (preview) { preview.src = e.target.result; preview.style.display = 'block'; }
    };
    reader.readAsDataURL(input.files[0]);
  }
};
