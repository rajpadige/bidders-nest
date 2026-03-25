/* ============================================================
   BIDDERS NEST — REAL-TIME SOCKET.IO CLIENT
   ============================================================ */
(function() {
  var socket = io({ transports: ['websocket', 'polling'] });

  // ── Join auction room if on auction page ──
  var auctionEl = document.getElementById('auctionData');
  var auctionId = auctionEl ? auctionEl.dataset.auctionId : null;
  var currentUser = auctionEl ? auctionEl.dataset.username : null;

  if (auctionId) {
    socket.emit('join:auction', auctionId);

    // Bid update handler
    socket.on('bid:update', function(data) {
      // Update bid value
      var bidEl = document.getElementById('currentBidDisplay');
      if (bidEl) {
        var newVal = 'Rs.' + parseFloat(data.currentBid).toLocaleString('en-IN');
        if (bidEl.textContent !== newVal) {
          bidEl.textContent = newVal;
          bidEl.classList.add('number-pop');
          setTimeout(function() { bidEl.classList.remove('number-pop'); }, 600);
        }
      }

      // Update bidder name
      var nameEl = document.getElementById('currentBidderName');
      if (nameEl) nameEl.textContent = data.currentBidder || 'No bids yet';

      // Update participant count
      var partEl = document.getElementById('participantCount');
      if (partEl && data.participantCount) partEl.textContent = data.participantCount;

      // Update modal min bid
      var minBidEl = document.getElementById('minBidValue');
      if (minBidEl) {
        var next = parseFloat(data.currentBid) + 1;
        minBidEl.value = next;
        minBidEl.min = next;
      }

      // Flash bid area
      var bidArea = document.getElementById('bidDisplayArea');
      if (bidArea) {
        bidArea.classList.add('bid-flash');
        setTimeout(function() { bidArea.classList.remove('bid-flash'); }, 1000);
      }

      // Add to live feed
      addLiveFeedEntry(data);

      // Show toast (only if not current user's bid)
      if (data.currentBidder !== currentUser) {
        window.showToast && showToast(
          'New bid: Rs.' + parseFloat(data.currentBid).toLocaleString('en-IN') + ' by ' + data.currentBidder + (data.isAutoBid ? ' (auto)' : ''),
          'info'
        );
      }
    });

    // Auction ended
    socket.on('auction:ended', function(data) {
      window.showToast && showToast(
        'Auction ended! Winner: ' + (data.winner || 'N/A') + ' at Rs.' + parseFloat(data.finalPrice || 0).toLocaleString('en-IN'),
        'won',
        6000
      );
      // Update status display
      var statusEl = document.getElementById('auctionStatusBadge');
      if (statusEl) { statusEl.textContent = 'FINISHED'; statusEl.className = 'badge badge-danger'; }
      var bidBtn = document.getElementById('bidButton');
      if (bidBtn) { bidBtn.disabled = true; bidBtn.textContent = 'Auction Ended'; }
      setTimeout(function() { location.reload(); }, 4000);
    });

    window.addEventListener('beforeunload', function() {
      socket.emit('leave:auction', auctionId);
    });
  }

  // ── Notification handler (all pages) ──
  socket.on('notification:new', function(notif) {
    // Update badge count
    var badge = document.getElementById('notifBadge');
    if (badge) {
      var current = parseInt(badge.textContent) || 0;
      var newCount = current + 1;
      badge.textContent = newCount;
      badge.style.display = 'flex';
    }

    // Show toast
    var typeMap = { outbid: 'outbid', won: 'won', info: 'info', ending_soon: 'warning' };
    window.showToast && showToast(notif.message, typeMap[notif.type] || 'info', 5000);
  });

  // ── Live Bid Feed ──
  function addLiveFeedEntry(data) {
    var feed = document.getElementById('liveBidFeed');
    if (!feed) return;
    var entry = document.createElement('div');
    entry.className = 'live-feed-item';
    entry.innerHTML =
      '<span style="font-size:1rem;">⚡</span>' +
      '<div style="flex:1;">' +
        '<span style="font-weight:700;color:var(--text-1);">Rs.' + parseFloat(data.currentBid).toLocaleString('en-IN') + '</span>' +
        '<span style="color:var(--text-2);font-size:0.82rem;margin-left:8px;">by ' + escapeHtml(data.currentBidder) + (data.isAutoBid ? ' <span style="color:var(--accent-light);font-size:0.73rem;">(auto)</span>' : '') + '</span>' +
      '</div>' +
      '<span style="font-size:0.72rem;color:var(--text-3);">just now</span>';
    feed.insertBefore(entry, feed.firstChild);
    while (feed.children.length > 8) feed.removeChild(feed.lastChild);
  }

  function escapeHtml(str) {
    var d = document.createElement('div');
    d.appendChild(document.createTextNode(str));
    return d.innerHTML;
  }
})();
