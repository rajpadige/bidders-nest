require('dotenv').config();
const express = require('express');
const bodyParser = require('body-parser');
const ejs = require('ejs');
const mongoose = require('mongoose');
const session = require('express-session');
const MongoStore = require('connect-mongo')(session);
var cookieParser = require('cookie-parser');
const passport = require('passport');
const passportLocalMongo = require('passport-local-mongoose');
const flash = require('connect-flash');
const moment = require("moment");
const socket = require("socket.io");
const passportSocketIo = require("passport.socketio");
const multer = require('multer');
const GridFsStorage = require('multer-gridfs-storage');
const Grid = require("gridfs-stream");
const path = require("path");
const crypto = require("crypto");

const app = express();
app.set('view engine', 'ejs');

// ============================================================
//  DATABASE
// ============================================================
const DB_URI = process.env.MONGO_URI || "mongodb://localhost:27017/auctionDB";
mongoose.connect(DB_URI, { useNewUrlParser: true, useUnifiedTopology: true });
const conn = mongoose.createConnection(DB_URI, { useNewUrlParser: true, useUnifiedTopology: true });
mongoose.set("useCreateIndex", true);

// ============================================================
//  MIDDLEWARE
// ============================================================
app.use(bodyParser.urlencoded({ extended: true }));
app.use(bodyParser.json());
app.use(express.static("public"));
app.use(cookieParser('secret'));

const sessionMiddleware = session({
  key: 'express.sid',
  secret: process.env.SECRET,
  store: new MongoStore({ mongooseConnection: mongoose.connection }),
  resave: false,
  saveUninitialized: false,
});
app.use(sessionMiddleware);
app.use(flash());
app.use(passport.initialize());
app.use(passport.session());

// ============================================================
//  SCHEMAS & MODELS
// ============================================================

const bidHistorySchema = new mongoose.Schema({
  bidder: String,
  bidderId: mongoose.Schema.Types.ObjectId,
  amount: Number,
  time: { type: Date, default: Date.now }
});

const auctionSchema = new mongoose.Schema({
  startedBy: String,
  name: String,
  category: String,
  basePrice: Number,
  duration: Number,
  description: String,
  startedOn: Date,
  endOn: Date,
  currentBid: Number,
  currentBidder: { name: String, contact: String, id: String },
  status: { type: String, default: "Ongoing" },
  participants: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User', sparse: true }],
  image: String,
  // New advanced fields
  bidHistory: [bidHistorySchema],
  watcherCount: { type: Number, default: 0 },
  viewCount: { type: Number, default: 0 },
  buyNowPrice: { type: Number, default: null },
  tags: [String]
});
auctionSchema.plugin(passportLocalMongo, { usernameUnique: false });

const userSchema = new mongoose.Schema({
  username: String,
  email: String,
  password: String,
  role: { type: String, default: "user" },
  flag: { type: Boolean, default: true },
  // New advanced fields
  watchlist: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Auction' }],
  notifications: [{
    message: String,
    type: String, // 'outbid' | 'won' | 'info' | 'ending_soon'
    auctionId: mongoose.Schema.Types.ObjectId,
    read: { type: Boolean, default: false },
    time: { type: Date, default: Date.now }
  }],
  badges: [String],
  reputation: { type: Number, default: 0 },
  totalBids: { type: Number, default: 0 },
  totalWins: { type: Number, default: 0 },
  totalSpent: { type: Number, default: 0 }
});
userSchema.plugin(passportLocalMongo, {
  usernameUnique: true,
  usernameField: "email",
  passwordField: "password",
  findByUsername: function(model, queryParameters) {
    queryParameters.flag = true;
    return model.findOne(queryParameters);
  }
});

const messageSchema = new mongoose.Schema({
  username: String,
  message: String,
  time: { type: Date, default: Date.now }
});
messageSchema.plugin(passportLocalMongo, { usernameUnique: false });

const autoBidSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  auctionId: { type: mongoose.Schema.Types.ObjectId, ref: 'Auction' },
  maxBid: Number,
  increment: { type: Number, default: 1 },
  active: { type: Boolean, default: true },
  createdAt: { type: Date, default: Date.now }
});

const Auction = mongoose.model("Auction", auctionSchema);
const User = mongoose.model("User", userSchema);
const Message = mongoose.model("Message", messageSchema);
const AutoBid = mongoose.model("AutoBid", autoBidSchema);

// ============================================================
//  PASSPORT
// ============================================================
passport.use(User.createStrategy());
passport.serializeUser(User.serializeUser());
passport.deserializeUser(User.deserializeUser());

// ============================================================
//  ROUTE GUARDS
// ============================================================
const isAdmin = (req, res, next) => {
  if (req.user && req.user.role === "Admin") return next();
  res.redirect("/error404");
};
const isAuth = (req, res, next) => {
  if (req.isAuthenticated()) return next();
  res.redirect("/login");
};

// ============================================================
//  GRIDFS / FILE UPLOADS
// ============================================================
let gfs;
conn.once("open", function() {
  gfs = Grid(conn.db, mongoose.mongo);
  gfs.collection("uploads");
});

const storage = new GridFsStorage({
  url: DB_URI,
  file: (req, file) => new Promise((resolve, reject) => {
    crypto.randomBytes(16, (err, buf) => {
      if (err) return reject(err);
      const fileName = buf.toString('hex') + path.extname(file.originalname);
      resolve({ filename: fileName, bucketName: 'uploads' });
    });
  })
});
const upload = multer({ storage });

// ============================================================
//  SERVER START + SOCKET.IO (must come before routes that use io)
// ============================================================
var server = app.listen(process.env.PORT || 3000, function() {
  console.log("Bidders Nest running on port " + (process.env.PORT || 3000));
});

const io = socket(server);
io.use(passportSocketIo.authorize({
  key: 'express.sid',
  secret: process.env.SECRET,
  store: new MongoStore({ mongooseConnection: mongoose.connection }),
  fail: (data, message, error, accept) => accept(null, false),
}));

io.on('connection', (clientSocket) => {
  const userId = clientSocket.request.user && clientSocket.request.user._id;

  // Personal notification room
  if (userId) clientSocket.join(`user:${userId}`);

  // Auction rooms
  clientSocket.on('join:auction', (auctionId) => clientSocket.join(`auction:${auctionId}`));
  clientSocket.on('leave:auction', (auctionId) => clientSocket.leave(`auction:${auctionId}`));

  // Chat
  clientSocket.on('chat', function(data) {
    const newMessage = new Message({ username: data.handle, message: data.message, time: new Date() });
    newMessage.save(err => { if (err) console.log(err); });
    io.sockets.emit('chat', { ...data, time: new Date().toISOString() });
  });
  clientSocket.on('typing', (data) => clientSocket.broadcast.emit('typing', data));
});

// ============================================================
//  HELPERS
// ============================================================
async function sendNotification(userId, message, type, auctionId) {
  try {
    const notif = { message, type, auctionId, time: new Date(), read: false };
    await User.updateOne({ _id: userId }, { $push: { notifications: notif } });
    io.to(`user:${userId}`).emit('notification:new', notif);
  } catch (err) {
    console.log("Notification error:", err);
  }
}

async function processAutoBids(auctionId, currentBid, lastBidderId) {
  try {
    const autoBids = await AutoBid.find({
      auctionId,
      active: true,
      userId: { $ne: lastBidderId },
      maxBid: { $gt: currentBid }
    }).sort({ maxBid: -1 }).limit(1);

    if (!autoBids.length) return;

    const topAutoBid = autoBids[0];
    const newAmount = Math.min(currentBid + topAutoBid.increment, topAutoBid.maxBid);
    if (newAmount <= currentBid) return;

    const bidder = await User.findById(topAutoBid.userId);
    if (!bidder) return;

    await Auction.updateOne({ _id: auctionId }, {
      $set: {
        currentBid: newAmount,
        "currentBidder.name": bidder.username,
        "currentBidder.contact": bidder.email,
        "currentBidder.id": bidder._id.toString()
      },
      $push: { bidHistory: { bidder: bidder.username, bidderId: bidder._id, amount: newAmount, time: new Date() } }
    });
    await Auction.updateOne({ _id: auctionId, participants: { $ne: topAutoBid.userId } }, { $push: { participants: topAutoBid.userId } });
    await User.updateOne({ _id: topAutoBid.userId }, { $inc: { totalBids: 1 } });

    io.to(`auction:${auctionId}`).emit('bid:update', {
      currentBid: newAmount,
      currentBidder: bidder.username,
      isAutoBid: true
    });

    if (lastBidderId) {
      const auc = await Auction.findById(auctionId, 'name');
      await sendNotification(lastBidderId,
        `You've been outbid on "${auc ? auc.name : 'an auction'}" — current bid: Rs.${newAmount}`,
        'outbid', auctionId);
    }
  } catch (err) {
    console.log("Auto-bid error:", err);
  }
}

// ============================================================
//  ROUTES — IMAGE
// ============================================================
app.get("/image/:filename", function(req, res) {
  gfs.files.findOne({ filename: req.params.filename }, function(err, file) {
    if (!file || file.length === 0) return res.status(404).json({ err: "No file" });
    if (file.contentType === "image/jpeg" || file.contentType === "image/png") {
      gfs.createReadStream(file.filename).pipe(res);
    } else {
      res.status(404).json({ err: 'Not an image' });
    }
  });
});

// ============================================================
//  ROUTES — AUTH
// ============================================================
app.get('/', (req, res) => req.isAuthenticated() ? res.redirect("/home") : res.render('starting'));

app.get('/login', (req, res) =>
  req.isAuthenticated() ? res.redirect("/home") : res.render('login', { loginError: req.flash("userNotFound") }));

app.post('/login', passport.authenticate('local', {
  successRedirect: '/home',
  failureRedirect: '/login',
  failureFlash: { userNotFound: "Invalid email or password" }
}));

app.get('/signup', (req, res) =>
  req.isAuthenticated() ? res.redirect("/home") : res.render('signup', { errorM: req.flash("userExists") }));

app.post('/signup', function(req, res) {
  User.register({ email: req.body.email, username: req.body.username }, req.body.password, function(err, user) {
    if (err) {
      req.flash("userExists", "A user already exists with this email.");
      res.redirect('/signup');
    } else {
      passport.authenticate("local")(req, res, function() {
        req.flash("successSignUp", "Welcome to Bidders Nest!");
        res.redirect('/home');
      });
    }
  });
});

app.get('/logout', (req, res) => { req.logout(); res.redirect("/"); });

// ============================================================
//  ROUTES — HOME
// ============================================================
app.get('/home', isAuth, async function(req, res) {
  const category = req.query.category || 'all';
  const sort = req.query.sort || 'newest';
  const search = req.query.search || '';

  let query = { status: { $ne: "FINISHED" } };
  if (category !== 'all') query.category = category;
  if (search) query.name = { $regex: search, $options: 'i' };

  let sortObj = { startedOn: -1 };
  if (sort === 'ending') sortObj = { endOn: 1 };
  else if (sort === 'price_asc') sortObj = { currentBid: 1 };
  else if (sort === 'price_desc') sortObj = { currentBid: -1 };

  try {
    const [items, user, totalAuctions] = await Promise.all([
      Auction.find(query).sort(sortObj),
      User.findById(req.user._id),
      Auction.countDocuments({ status: { $ne: "FINISHED" } })
    ]);
    const unreadCount = user.notifications.filter(n => !n.read).length;
    const watchlist = user.watchlist.map(id => id.toString());

    res.render("home", {
      post: items,
      welcomeMessage: req.flash("Welcome"),
      startedAuction: req.flash("auctionStarted"),
      signedUp: req.flash("successSignUp"),
      currentUser: req.user,
      unreadCount,
      watchlist,
      category,
      sort,
      search,
      totalAuctions
    });
  } catch (err) {
    console.log(err);
    res.redirect('/login');
  }
});

// ============================================================
//  ROUTES — START AUCTION
// ============================================================
app.get('/startauction', isAuth, async function(req, res) {
  const user = await User.findById(req.user._id);
  const unreadCount = user.notifications.filter(n => !n.read).length;
  res.render('auction_items', { currentUser: req.user, unreadCount });
});

app.post("/startauction", isAuth, upload.single("uploadedImage"), function(req, res) {
  const buyNowPrice = req.body.buyNowPrice ? parseFloat(req.body.buyNowPrice) : null;
  const tags = req.body.tags ? req.body.tags.split(',').map(t => t.trim()).filter(Boolean) : [];

  const newItem = new Auction({
    startedBy: req.user.id,
    name: req.body.itemName,
    category: req.body.itemCategory,
    basePrice: parseFloat(req.body.basePrice),
    currentBid: parseFloat(req.body.basePrice),
    duration: parseInt(req.body.itemDuration),
    description: req.body.itemDescription,
    startedOn: moment().toDate(),
    endOn: moment().add(parseInt(req.body.itemDuration), "hours").toDate(),
    image: req.file.filename,
    buyNowPrice,
    tags
  });

  newItem.save(function(err) {
    if (!err) {
      req.flash("auctionStarted", "Auction launched successfully!");
      res.redirect("/home");
    } else {
      console.log(err);
      res.redirect("/startauction");
    }
  });
});

// ============================================================
//  ROUTES — AUCTION DETAIL
// ============================================================
app.get("/items/:itemId", isAuth, async function(req, res) {
  try {
    const item = await Auction.findByIdAndUpdate(req.params.itemId, { $inc: { viewCount: 1 } }, { new: true });
    if (!item) return res.redirect('/home');

    const [foundUser, user, autoBid] = await Promise.all([
      User.findById(item.startedBy),
      User.findById(req.user._id),
      AutoBid.findOne({ userId: req.user._id, auctionId: req.params.itemId, active: true })
    ]);

    const unreadCount = user.notifications.filter(n => !n.read).length;
    const isWatched = user.watchlist.map(id => id.toString()).includes(item._id.toString());

    res.render("bids", {
      items: item,
      SName: foundUser ? foundUser.username : 'Unknown',
      CDetails: foundUser ? foundUser.email : '',
      unableBid: req.flash("errorBid"),
      placedBid: req.flash("successBid"),
      tryAgain: req.flash("insufficient"),
      currentUser: req.user,
      unreadCount,
      isWatched,
      autoBid: autoBid || null
    });
  } catch (err) {
    console.log(err);
    res.redirect('/home');
  }
});

// ============================================================
//  ROUTES — BIDDING
// ============================================================
app.post("/placeBid/:itemId", isAuth, async function(req, res) {
  const productId = req.params.itemId;
  try {
    const auction = await Auction.findById(productId);
    if (!auction) return res.redirect("/home");

    const bidAmount = parseFloat(req.body.updatedValue);

    if (auction.status === "FINISHED") {
      req.flash("errorBid", "This auction has ended");
      return res.redirect("/items/" + productId);
    }
    if (auction.startedBy === req.user.id) {
      req.flash("errorBid", "Cannot bid on your own auction");
      return res.redirect("/items/" + productId);
    }
    if (bidAmount <= auction.currentBid) {
      req.flash("insufficient", "Bid must be higher than current bid");
      return res.redirect("/items/" + productId);
    }

    const prevBidderId = auction.currentBidder && auction.currentBidder.id;

    await Auction.updateOne({ _id: productId }, {
      $set: {
        currentBid: bidAmount,
        "currentBidder.name": req.user.username,
        "currentBidder.contact": req.user.email,
        "currentBidder.id": req.user._id.toString()
      },
      $push: { bidHistory: { bidder: req.user.username, bidderId: req.user._id, amount: bidAmount, time: new Date() } }
    });
    await Auction.updateOne({ _id: productId, participants: { $ne: req.user._id } }, { $push: { participants: req.user._id } });
    await User.updateOne({ _id: req.user._id }, { $inc: { totalBids: 1 } });

    // Notify previous high bidder
    if (prevBidderId && prevBidderId !== req.user._id.toString()) {
      await sendNotification(prevBidderId,
        `You've been outbid on "${auction.name}" — current bid: Rs.${bidAmount}`,
        'outbid', productId);
    }

    // Emit real-time update
    const updated = await Auction.findById(productId, 'participants');
    io.to(`auction:${productId}`).emit('bid:update', {
      currentBid: bidAmount,
      currentBidder: req.user.username,
      participantCount: updated.participants.length,
      bidTime: new Date().toISOString()
    });

    // Process auto-bids from other users
    await processAutoBids(productId, bidAmount, req.user._id);

    req.flash("successBid", `Bid of Rs.${bidAmount} placed!`);
    res.redirect("/items/" + productId);
  } catch (err) {
    console.log(err);
    req.flash("errorBid", "Something went wrong");
    res.redirect("/items/" + productId);
  }
});

// ============================================================
//  ROUTES — AUTO-BID
// ============================================================
app.post("/autobid/:itemId", isAuth, async function(req, res) {
  const auctionId = req.params.itemId;
  const maxBid = parseFloat(req.body.maxBid);
  const increment = parseFloat(req.body.increment) || 1;
  try {
    const auction = await Auction.findById(auctionId);
    if (!auction || auction.status === "FINISHED") {
      req.flash("errorBid", "Auction not available");
      return res.redirect("/items/" + auctionId);
    }
    if (auction.startedBy === req.user.id) {
      req.flash("errorBid", "Cannot auto-bid on your own auction");
      return res.redirect("/items/" + auctionId);
    }
    if (maxBid <= auction.currentBid) {
      req.flash("insufficient", "Max bid must exceed current bid");
      return res.redirect("/items/" + auctionId);
    }
    await AutoBid.findOneAndUpdate(
      { userId: req.user._id, auctionId },
      { maxBid, increment, active: true, createdAt: new Date() },
      { upsert: true, new: true }
    );
    req.flash("successBid", `Auto-bid active! Bidding up to Rs.${maxBid}`);
    res.redirect("/items/" + auctionId);
  } catch (err) {
    console.log(err);
    res.redirect("/items/" + auctionId);
  }
});

app.post("/autobid/:itemId/cancel", isAuth, async function(req, res) {
  await AutoBid.updateOne({ userId: req.user._id, auctionId: req.params.itemId }, { active: false });
  req.flash("successBid", "Auto-bid cancelled");
  res.redirect("/items/" + req.params.itemId);
});

// ============================================================
//  ROUTES — WATCHLIST
// ============================================================
app.post("/watchlist/:itemId", isAuth, async function(req, res) {
  const itemId = req.params.itemId;
  const user = await User.findById(req.user._id, 'watchlist');
  const isWatched = user.watchlist.map(id => id.toString()).includes(itemId);
  if (isWatched) {
    await User.updateOne({ _id: req.user._id }, { $pull: { watchlist: itemId } });
    await Auction.updateOne({ _id: itemId }, { $inc: { watcherCount: -1 } });
    res.json({ watching: false });
  } else {
    await User.updateOne({ _id: req.user._id }, { $push: { watchlist: itemId } });
    await Auction.updateOne({ _id: itemId }, { $inc: { watcherCount: 1 } });
    res.json({ watching: true });
  }
});

app.get("/watchlist", isAuth, async function(req, res) {
  const [user, auctions] = await Promise.all([
    User.findById(req.user._id),
    User.findById(req.user._id).then(u => Auction.find({ _id: { $in: u.watchlist } }))
  ]);
  const unreadCount = user.notifications.filter(n => !n.read).length;
  res.render("watchlist", { items: auctions, currentUser: req.user, unreadCount });
});

// ============================================================
//  ROUTES — BUY NOW
// ============================================================
app.post("/buynow/:itemId", isAuth, async function(req, res) {
  const productId = req.params.itemId;
  try {
    const auction = await Auction.findById(productId);
    if (!auction || !auction.buyNowPrice || auction.status === "FINISHED") {
      return res.redirect("/items/" + productId);
    }
    if (auction.startedBy === req.user.id) {
      req.flash("errorBid", "Cannot buy your own auction item");
      return res.redirect("/items/" + productId);
    }
    const prevBidderId = auction.currentBidder && auction.currentBidder.id;
    await Auction.updateOne({ _id: productId }, {
      $set: {
        currentBid: auction.buyNowPrice,
        "currentBidder.name": req.user.username,
        "currentBidder.contact": req.user.email,
        "currentBidder.id": req.user._id.toString(),
        status: "FINISHED"
      },
      $push: { bidHistory: { bidder: req.user.username, bidderId: req.user._id, amount: auction.buyNowPrice, time: new Date() } }
    });
    await User.updateOne({ _id: req.user._id }, { $inc: { totalWins: 1, totalSpent: auction.buyNowPrice, totalBids: 1 } });
    if (prevBidderId && prevBidderId !== req.user._id.toString()) {
      await sendNotification(prevBidderId, `"${auction.name}" was purchased via Buy Now by ${req.user.username}`, 'info', productId);
    }
    io.to(`auction:${productId}`).emit('auction:ended', {
      winner: req.user.username,
      finalPrice: auction.buyNowPrice,
      reason: 'buy_now'
    });
    req.flash("successBid", `You purchased "${auction.name}" for Rs.${auction.buyNowPrice}!`);
    res.redirect("/items/" + productId);
  } catch (err) {
    console.log(err);
    res.redirect("/items/" + productId);
  }
});

// ============================================================
//  ROUTES — STATUS UPDATE (end auction)
// ============================================================
app.post("/statusUpdate/:itemId", isAuth, async function(req, res) {
  const itemId = req.params.itemId;
  try {
    const auction = await Auction.findByIdAndUpdate(itemId, { $set: { status: "FINISHED" } }, { new: true });
    if (auction && auction.currentBidder && auction.currentBidder.id) {
      await User.updateOne({ _id: auction.currentBidder.id }, { $inc: { totalWins: 1, totalSpent: auction.currentBid } });
      await sendNotification(auction.currentBidder.id,
        `You won "${auction.name}" with a bid of Rs.${auction.currentBid}!`,
        'won', itemId);
    }
    io.to(`auction:${itemId}`).emit('auction:ended', {
      winner: auction ? auction.currentBidder.name : null,
      finalPrice: auction ? auction.currentBid : null
    });
    res.redirect("/items/" + itemId);
  } catch (err) {
    console.log(err);
    res.redirect("/items/" + itemId);
  }
});

// ============================================================
//  ROUTES — NOTIFICATIONS
// ============================================================
app.get("/notifications", isAuth, async function(req, res) {
  const user = await User.findById(req.user._id);
  await User.updateOne({ _id: req.user._id }, { $set: { "notifications.$[].read": true } });
  res.render("notifications", {
    notifications: user.notifications.slice().reverse(),
    currentUser: req.user,
    unreadCount: 0
  });
});

app.get("/api/notifications/unread", isAuth, async function(req, res) {
  const user = await User.findById(req.user._id, 'notifications');
  const unread = user.notifications.filter(n => !n.read);
  res.json({ count: unread.length, notifications: unread.slice(-5).reverse() });
});

// ============================================================
//  ROUTES — LEADERBOARD
// ============================================================
app.get("/leaderboard", isAuth, async function(req, res) {
  const [topBidders, user] = await Promise.all([
    User.find({}, 'username totalBids totalWins reputation').sort({ totalBids: -1 }).limit(20),
    User.findById(req.user._id)
  ]);
  const unreadCount = user.notifications.filter(n => !n.read).length;
  res.render("leaderboard", { topBidders, currentUser: req.user, unreadCount });
});

// ============================================================
//  ROUTES — PROFILE
// ============================================================
app.get("/profile", isAuth, async function(req, res) {
  const [user, myAuctions, myBids] = await Promise.all([
    User.findById(req.user._id),
    Auction.find({ startedBy: req.user._id }),
    Auction.find({ participants: req.user._id })
  ]);
  const unreadCount = user.notifications.filter(n => !n.read).length;

  const badges = [
    { id: 'first_bid', name: 'First Bid', icon: 'crosshairs', desc: 'Place your first bid', condition: user.totalBids >= 1 },
    { id: 'active_bidder', name: 'Active Bidder', icon: 'fire', desc: '10 total bids', condition: user.totalBids >= 10 },
    { id: 'bid_master', name: 'Bid Master', icon: 'bolt', desc: '50 total bids', condition: user.totalBids >= 50 },
    { id: 'first_win', name: 'First Win', icon: 'trophy', desc: 'Win your first auction', condition: user.totalWins >= 1 },
    { id: 'champion', name: 'Champion', icon: 'crown', desc: 'Win 5 auctions', condition: user.totalWins >= 5 },
    { id: 'auctioneer', name: 'Auctioneer', icon: 'gavel', desc: 'Start an auction', condition: myAuctions.length >= 1 },
    { id: 'big_spender', name: 'Big Spender', icon: 'money-bill-wave', desc: 'Spend over Rs.10000', condition: user.totalSpent >= 10000 },
  ];

  res.render("profile", { profileUser: user, myAuctions, myBids, badges, currentUser: req.user, unreadCount });
});

// ============================================================
//  ROUTES — VIEW BIDS & MANAGE
// ============================================================
app.get('/viewbids', isAuth, async function(req, res) {
  const [items, user] = await Promise.all([
    Auction.find({ participants: req.user.id }),
    User.findById(req.user._id)
  ]);
  const unreadCount = user.notifications.filter(n => !n.read).length;
  res.render('view_bids', { items, currentUser: req.user, unreadCount });
});

app.get('/manageauctions', isAuth, async function(req, res) {
  const [items, user] = await Promise.all([
    Auction.find({ startedBy: req.user.id }),
    User.findById(req.user._id)
  ]);
  const unreadCount = user.notifications.filter(n => !n.read).length;
  res.render('manage_auction', { items, AName: req.user.username, currentUser: req.user, unreadCount });
});

// ============================================================
//  ROUTES — CHATROOM
// ============================================================
app.get("/chatroom", isAuth, async function(req, res) {
  const [messages, user] = await Promise.all([
    Message.find({}).sort({ _id: -1 }).limit(100),
    User.findById(req.user._id)
  ]);
  const unreadCount = user.notifications.filter(n => !n.read).length;
  res.render("chatroom", { messages: messages.reverse(), handle: req.user.username, currentUser: req.user, unreadCount });
});

// ============================================================
//  ROUTES — ADMIN
// ============================================================
app.get("/admin", isAuth, isAdmin, async function(req, res) {
  const [auctions, users] = await Promise.all([Auction.find({}), User.find({})]);
  res.render("adminView", { auctions, AName: '', Users: users, currentUser: req.user, unreadCount: 0 });
});

app.get("/adminupdate/:itemId", isAuth, isAdmin, async function(req, res) {
  const foundItem = await Auction.findById(req.params.itemId);
  if (!foundItem) return res.redirect("/admin");
  res.render("adminUpdate", { Item: foundItem, currentUser: req.user, unreadCount: 0 });
});

app.post("/adminupdate/:itemId", isAuth, isAdmin, function(req, res) {
  Auction.updateOne(
    { $and: [{ _id: req.params.itemId }, { status: { $ne: "FINISHED" } }] },
    {
      $set: {
        name: req.body.itemName,
        category: req.body.itemCategory,
        duration: req.body.itemDuration,
        description: req.body.itemDescription,
        endOn: moment().add(req.body.itemDuration, "hours").toDate()
      }
    },
    function(err) {
      if (err) console.log(err);
      res.redirect("/admin");
    }
  );
});

app.post("/users/:userId/:Uflag", isAuth, isAdmin, function(req, res) {
  const UFlag = req.params.Uflag === "true";
  User.updateOne({ _id: req.params.userId }, { $set: { flag: !UFlag } }, function(err) {
    if (err) console.log(err);
    res.redirect("/admin");
  });
});

// ============================================================
//  ROUTES — API
// ============================================================
app.get("/getCurrentBidder/:itemId", isAuth, function(req, res) {
  Auction.findOne({ _id: req.params.itemId }, function(err, result) {
    if (err || !result) return res.json({ name: '', bid: 0, participants: 0 });
    res.json({ name: result.currentBidder.name || '', bid: result.currentBid, participants: result.participants.length });
  });
});

app.get("/getCurrentBidValue/:itemId", isAuth, function(req, res) {
  Auction.findOne({ _id: req.params.itemId }, function(err, result) {
    if (err || !result) return res.send('0');
    res.send(result.currentBid.toString());
  });
});

app.get("/api/auction/:itemId/bids", isAuth, async function(req, res) {
  const auction = await Auction.findById(req.params.itemId, 'bidHistory');
  res.json(auction ? auction.bidHistory.slice(-20).reverse() : []);
});

app.get("/about", isAuth, async function(req, res) {
  const user = await User.findById(req.user._id);
  const unreadCount = user ? user.notifications.filter(n => !n.read).length : 0;
  res.render("about", { currentUser: req.user, unreadCount });
});

// ============================================================
//  404
// ============================================================
app.get('*', (req, res) => res.status(404).render('error404'));
