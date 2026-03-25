# Bidders Nest — Online Auctioning Platform

A full-stack real-time auction web application built for the MEC college community. Users can list items for auction, place competitive bids, set automated proxy bids, and interact via a live chatroom — all in a modern dark-themed interface.

---

## Features

### Core Auction System
- **Live Bidding** — Real-time bid updates via Socket.io (no page refresh)
- **Auto-Bidding (Proxy)** — Set a max bid and let the system compete automatically
- **Buy-it-Now** — Instant purchase option to end an auction immediately
- **Bid History** — Full timeline of every bid placed on an item
- **Auction Timer** — Live countdown with urgent animation in the final minutes

### User Features
- **Watchlist** — Save auctions to follow without bidding
- **Notifications** — Real-time alerts for outbids, wins, and auction endings
- **Profile & Stats** — Total bids, wins, spend, and earned badges
- **Leaderboard** — Community ranking by bidding activity
- **Gamification** — 7 badge types unlocked through milestones

### Community
- **Live Chatroom** — Socket.io group chat with XSS-safe rendering
- **Search & Filter** — Browse by category, sort by price/time, full-text search

### Admin
- **Admin Dashboard** — Manage all auctions and users with block/unblock controls
- **Auction Editor** — Update auction details inline

### Tech Highlights
- Dark glassmorphism UI (Bootstrap 5, Font Awesome 6, CSS variables)
- GridFS image uploads via Multer
- Session auth with Passport.js + passport-local-mongoose
- MEC institutional email enforcement on signup

---

## Tech Stack

| Layer      | Technology                          |
|------------|-------------------------------------|
| Runtime    | Node.js                             |
| Framework  | Express.js                          |
| Database   | MongoDB + Mongoose                  |
| Realtime   | Socket.io                           |
| Auth       | Passport.js (Local Strategy)        |
| Templating | EJS                                 |
| Uploads    | Multer + GridFS                     |
| Frontend   | Bootstrap 5.3, Font Awesome 6.5     |
| Hosting    | Heroku (Procfile included)          |

---

## Getting Started

### Prerequisites
- [Node.js](https://nodejs.org/) v16+
- [MongoDB](https://www.mongodb.com/try/download/community) running locally **or** a MongoDB Atlas URI

### Installation

```bash
# Clone the repository
git clone https://github.com/rajpadige/bidders-nest.git
cd bidders-nest

# Install dependencies
npm install

# Set up environment variables
cp .env.example .env
# Edit .env with your MongoDB URI and session secret
```

### Environment Variables

| Variable    | Description                              | Default                              |
|-------------|------------------------------------------|--------------------------------------|
| `MONGO_URI` | MongoDB connection string                | `mongodb://localhost:27017/auctionDB`|
| `SECRET`    | Express session secret                   | *(required)*                         |
| `PORT`      | Server port                              | `3000`                               |

### Run

```bash
# Start the server
node app.js

# Visit
http://localhost:3000
```

---

## Project Structure

```
├── app.js                  # Main server — routes, models, Socket.io
├── Procfile                # Heroku process declaration
├── package.json
├── .env.example            # Environment variable template
│
├── public/
│   ├── styles/
│   │   └── theme.css       # Dark glassmorphism design system
│   └── scripts/
│       ├── main.js         # Countdown timers, toasts, watchlist AJAX
│       └── realtime.js     # Socket.io client — live bids & notifications
│
└── views/
    ├── partials/
    │   ├── head.ejs        # Bootstrap 5 + Font Awesome + theme
    │   ├── navbar.ejs      # Search, notifications bell, nav links
    │   └── footer.ejs
    ├── starting.ejs        # Landing page
    ├── home.ejs            # Auction listings with filter/sort
    ├── bids.ejs            # Live auction detail + bidding panel
    ├── auction_items.ejs   # Create auction form
    ├── leaderboard.ejs     # Community rankings
    ├── profile.ejs         # User stats & badges
    ├── notifications.ejs   # Notification history
    ├── watchlist.ejs       # Saved auctions
    ├── chatroom.ejs        # Live group chat
    ├── manage_auction.ejs  # Seller dashboard
    ├── view_bids.ejs       # Bidder activity
    ├── adminView.ejs       # Admin panel
    └── ...
```

---

## Key Routes

| Method | Route                        | Description                    |
|--------|------------------------------|--------------------------------|
| GET    | `/`                          | Landing page                   |
| GET    | `/home`                      | Auction listings               |
| GET    | `/bids/:itemId`              | Auction detail + live bidding  |
| POST   | `/bids/:itemId`              | Place a bid                    |
| POST   | `/autobid/:itemId`           | Set auto-bid                   |
| POST   | `/buynow/:itemId`            | Buy-it-Now                     |
| POST   | `/watchlist/:itemId`         | Toggle watchlist               |
| GET    | `/leaderboard`               | Community leaderboard          |
| GET    | `/profile`                   | User profile & badges          |
| GET    | `/notifications`             | Notification history           |
| GET    | `/chatroom`                  | Live chatroom                  |
| GET    | `/admin`                     | Admin dashboard                |

---

## Socket.io Events

| Event              | Direction       | Description                        |
|--------------------|-----------------|------------------------------------|
| `join:auction`     | Client → Server | Join an auction room               |
| `bid:update`       | Server → Client | New bid placed on auction          |
| `auction:ended`    | Server → Client | Auction has a winner               |
| `notification:new` | Server → Client | Personal notification for user     |
| `message`          | Bidirectional   | Chatroom message                   |

---

## License

ISC
