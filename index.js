/**
 * ============================================================
 *  COA BOT - بوت بيع الأعضاء
 *  Prefix: &
 *  العملة: ProBot Credits (300,000 credits = 1 coin)
 *  سعر العضو الواحد: 1 coin = 300,000 ProBot Credits
 * ============================================================
 */

const { Client, GatewayIntentBits, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, PermissionFlagsBits } = require("discord.js");
const express = require("express");
const { Probot } = require("discord-probot-transfer");
const fs = require("fs");

// ========================
//  ⚙️ الإعدادات - عدلها
// ========================
const config = {
  TOKEN: "MTQ5Nzk5NzQ2MDI0Mzc0MjgwMw.GpnIxc.8ZEce7pB1wS6J_9P5-v3taeRDQrml1HVhjUs4w",           // توكن البوت
  PREFIX: "&",                              // prefix البوت
  OWNER_ID: "1464058168496881724",       // Discord ID حسابك الشخصي
  PROBOT_ID: "567703512763334685",          // ID بوت ProBot (ثابت)
  PROBOT_RECEIVE_ID: "1464058168496881724", // ID حسابك على Discord عشان تستقبل الكريدت
  OAUTH_PORT: 3000,                         // بورت OAuth server
  OAUTH_REDIRECT: "http://localhost:3000/callback", // رابط الـ redirect
  DISCORD_CLIENT_ID: "1497997460243742803",  // Client ID من Discord Developer Portal
  DISCORD_CLIENT_SECRET: "vaRe48d45jVA4IFoCdtEF1VmLRUWCB3f", // Client Secret من Discord Developer Portal

  // السعر
  CREDITS_PER_COIN: 300000,               // 300,000 credits = كوين واحد
  CREDITS_PER_MEMBER: 300000,             // سعر العضو الواحد = 1 كوين = 300k credits
};

// ========================
//  💾 قاعدة بيانات بسيطة
// ========================
const DB_FILE = "./database.json";

function loadDB() {
  if (!fs.existsSync(DB_FILE)) {
    fs.writeFileSync(DB_FILE, JSON.stringify({
      users: {},       // { userId: { coins: 0, totalBought: 0 } }
      orders: {},      // { orderId: { userId, serverID, amount, status, timestamp } }
      pendingPayments: {}, // { userId: { coins, timestamp, channel } }
      stock: 0,        // الستوك الحالي
      totalSold: 0,    // مجموع ما بيع
    }, null, 2));
  }
  return JSON.parse(fs.readFileSync(DB_FILE, "utf8"));
}

function saveDB(data) {
  fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2));
}

// ========================
//  🤖 بوت Discord
// ========================
const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.DirectMessages,
  ],
});

// ========================
//  🔗 ProBot Transfer
// ========================
client.probot = Probot(client, {
  fetchGuilds: true,
  data: [
    {
      fetchMembers: true,
      guildId: "YOUR_GUILD_ID", // ID السيرفر الرئيسي للبوت
      probotId: config.PROBOT_ID,
      owners: [config.PROBOT_RECEIVE_ID],
    },
  ],
});

// استقبال الكريدت من ProBot
client.probot.on("transfered", async (guild, data, err) => {
  if (err) return console.error("ProBot error:", err);

  const { member, price } = data;
  const db = loadDB();

  // تحويل الكريدت لكوينات
  const coinsReceived = Math.floor(price / config.CREDITS_PER_COIN);
  if (coinsReceived < 1) {
    member.send(`❌ **المبلغ أقل من اللازم!**\nأرسلت: **${price.toLocaleString()}** credits\nالحد الأدنى: **${config.CREDITS_PER_COIN.toLocaleString()}** credits (1 كوين)`).catch(() => {});
    return;
  }

  // إضافة الكوينات للمستخدم
  if (!db.users[member.id]) {
    db.users[member.id] = { coins: 0, totalBought: 0 };
  }
  db.users[member.id].coins += coinsReceived;
  saveDB(db);

  // رسالة تأكيد
  const embed = new EmbedBuilder()
    .setColor(0x00ff88)
    .setTitle("✅ تم استقبال الكوينات!")
    .setDescription(`تم إضافة **${coinsReceived} كوين** لحسابك`)
    .addFields(
      { name: "💰 Credits المستلمة", value: `${price.toLocaleString()}`, inline: true },
      { name: "🪙 كوينات مضافة", value: `${coinsReceived}`, inline: true },
      { name: "💼 رصيدك الحالي", value: `${db.users[member.id].coins} كوين`, inline: true }
    )
    .setFooter({ text: "COA Bot | استخدم &buy لشراء الأعضاء" })
    .setTimestamp();

  member.send({ embeds: [embed] }).catch(() => {});
  console.log(`✅ ${member.user?.tag} شحن ${coinsReceived} كوين (${price.toLocaleString()} credits)`);
});

// ========================
//  🌐 OAuth Server (Express)
// ========================
const app = express();
const oauthSessions = new Map(); // { state: { userId, serverId, amount } }

app.get("/authorize", async (req, res) => {
  const { state } = req.query;
  if (!state || !oauthSessions.has(state)) {
    return res.send("<h2>❌ رابط غير صالح أو منتهي الصلاحية</h2>");
  }

  const session = oauthSessions.get(state);

  // توجيه للـ Discord OAuth
  const oauthUrl = `https://discord.com/api/oauth2/authorize?client_id=${config.DISCORD_CLIENT_ID}&redirect_uri=${encodeURIComponent(config.OAUTH_REDIRECT)}&response_type=code&scope=guilds.join+identify&state=${state}`;

  res.redirect(oauthUrl);
});

app.get("/callback", async (req, res) => {
  const { code, state } = req.query;

  if (!code || !state || !oauthSessions.has(state)) {
    return res.send(`
      <html><body style="background:#1a1a2e;color:white;font-family:Arial;text-align:center;padding:50px">
        <h2>❌ خطأ في عملية التفويض</h2>
        <p>الرابط غير صالح أو منتهي الصلاحية. ارجع للـ Discord وحاول مجدداً.</p>
      </body></html>
    `);
  }

  const session = oauthSessions.get(state);
  const { userId, serverId, amount, orderId } = session;

  try {
    // تبديل الكود بـ token
    const tokenResponse = await fetch("https://discord.com/api/oauth2/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: config.DISCORD_CLIENT_ID,
        client_secret: config.DISCORD_CLIENT_SECRET,
        grant_type: "authorization_code",
        code,
        redirect_uri: config.OAUTH_REDIRECT,
      }),
    });

    const tokenData = await tokenResponse.json();

    if (!tokenData.access_token) {
      throw new Error("فشل الحصول على access token");
    }

    // الحصول على بيانات المستخدم
    const userResponse = await fetch("https://discord.com/api/users/@me", {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });
    const userData = await userResponse.json();

    // إضافة المستخدم للسيرفر
    const joinResponse = await fetch(`https://discord.com/api/guilds/${serverId}/members/${userData.id}`, {
      method: "PUT",
      headers: {
        Authorization: `Bot ${config.TOKEN}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ access_token: tokenData.access_token }),
    });

    const db = loadDB();

    if (joinResponse.status === 201 || joinResponse.status === 204) {
      // تحديث الطلب
      if (db.orders[orderId]) {
        db.orders[orderId].delivered = (db.orders[orderId].delivered || 0) + 1;
        if (db.orders[orderId].delivered >= db.orders[orderId].amount) {
          db.orders[orderId].status = "completed";
        }
      }
      db.totalSold = (db.totalSold || 0) + 1;
      saveDB(db);

      // إشعار للمشتري
      const buyer = await client.users.fetch(userId).catch(() => null);
      if (buyer) {
        const embed = new EmbedBuilder()
          .setColor(0x00ff88)
          .setTitle("✅ تم إضافة عضو!")
          .setDescription(`تم إضافة عضو جديد لسيرفرك بنجاح`)
          .addFields(
            { name: "👤 العضو", value: `${userData.username}`, inline: true },
            { name: "🏠 السيرفر", value: `${serverId}`, inline: true }
          )
          .setTimestamp();
        buyer.send({ embeds: [embed] }).catch(() => {});
      }

      oauthSessions.delete(state);

      return res.send(`
        <html><body style="background:#1a1a2e;color:white;font-family:Arial;text-align:center;padding:50px">
          <div style="background:#00ff8822;border:1px solid #00ff88;border-radius:10px;padding:30px;max-width:400px;margin:auto">
            <h2 style="color:#00ff88">✅ تم بنجاح!</h2>
            <p>تمت إضافتك للسيرفر المطلوب</p>
            <p style="color:#aaa;font-size:12px">يمكنك إغلاق هذه الصفحة</p>
          </div>
        </body></html>
      `);
    } else if (joinResponse.status === 403) {
      return res.send(`
        <html><body style="background:#1a1a2e;color:white;font-family:Arial;text-align:center;padding:50px">
          <h2 style="color:orange">⚠️ لم تتم الإضافة</h2>
          <p>أنت موجود بالفعل في السيرفر أو البوت ليس لديه صلاحية.</p>
        </body></html>
      `);
    } else {
      throw new Error(`HTTP ${joinResponse.status}`);
    }
  } catch (error) {
    console.error("OAuth Error:", error);
    return res.send(`
      <html><body style="background:#1a1a2e;color:white;font-family:Arial;text-align:center;padding:50px">
        <h2 style="color:red">❌ حدث خطأ</h2>
        <p>${error.message}</p>
      </body></html>
    `);
  }
});

app.listen(config.OAUTH_PORT, () => {
  console.log(`🌐 OAuth server running on port ${config.OAUTH_PORT}`);
});

// ========================
//  📨 معالجة الأوامر
// ========================
client.on("messageCreate", async (message) => {
  if (message.author.bot) return;
  if (!message.content.startsWith(config.PREFIX)) return;

  const args = message.content.slice(config.PREFIX.length).trim().split(/ +/);
  const command = args.shift().toLowerCase();

  // ============ &help ============
  if (command === "help") {
    const embed = new EmbedBuilder()
      .setColor(0x5865f2)
      .setTitle("🤖 COA Bot | قائمة الأوامر")
      .setDescription("بوت بيع الأعضاء عبر OAuth")
      .addFields(
        { name: "💰 الشحن", value: "`&charge <كمية الكوينات>`\nتحول ProBot credits لكوينات\n`300,000 credit = 1 كوين`", inline: false },
        { name: "🛒 الشراء", value: "`&buy <كمية الأعضاء> <Server ID>`\nتشتري أعضاء لسيرفرك\n`1 عضو = 1 كوين`", inline: false },
        { name: "👛 الرصيد", value: "`&balance` أو `&bal`\nعرض رصيدك من الكوينات", inline: false },
        { name: "📦 الستوك", value: "`&stock`\nعرض الأعضاء المتوفرة", inline: false },
        { name: "📋 طلباتك", value: "`&orders`\nعرض طلباتك السابقة", inline: false },
      )
      .addFields(
        { name: "⚙️ أوامر الأدمن", value: 
          "`&setstock <رقم>` - تعيين الستوك\n`&addcoins <@user> <رقم>` - إضافة كوينات\n`&removecoins <@user> <رقم>` - إزالة كوينات",
          inline: false }
      )
      .setFooter({ text: "COA Bot | الدعم عبر فتح تذكرة" })
      .setTimestamp();
    return message.reply({ embeds: [embed] });
  }

  // ============ &balance / &bal ============
  if (command === "balance" || command === "bal") {
    const db = loadDB();
    const user = db.users[message.author.id];
    const coins = user?.coins || 0;

    const embed = new EmbedBuilder()
      .setColor(0xffd700)
      .setTitle("💼 رصيدك")
      .setDescription(`<@${message.author.id}>`)
      .addFields(
        { name: "🪙 الكوينات", value: `**${coins}** كوين`, inline: true },
        { name: "💰 بالكريدت", value: `${(coins * config.CREDITS_PER_COIN).toLocaleString()} credits`, inline: true },
        { name: "👥 إجمالي المشتريات", value: `${user?.totalBought || 0} عضو`, inline: true }
      )
      .setTimestamp();
    return message.reply({ embeds: [embed] });
  }

  // ============ &stock ============
  if (command === "stock") {
    const db = loadDB();
    const embed = new EmbedBuilder()
      .setColor(0x00b0f4)
      .setTitle("📦 الستوك الحالي")
      .addFields(
        { name: "👥 الأعضاء المتوفرة", value: `**${db.stock || 0}** عضو`, inline: true },
        { name: "📊 إجمالي المباع", value: `**${db.totalSold || 0}** عضو`, inline: true },
        { name: "💰 سعر العضو", value: `**1 كوين** (300,000 credits)`, inline: true }
      )
      .setTimestamp();
    return message.reply({ embeds: [embed] });
  }

  // ============ &charge ============
  if (command === "charge") {
    const amount = parseInt(args[0]);
    if (!amount || amount < 1) {
      return message.reply("❌ الاستخدام: `&charge <كمية الكوينات>`\nمثال: `&charge 5` يعني تحول 1,500,000 credits");
    }

    const creditsNeeded = amount * config.CREDITS_PER_COIN;
    const embed = new EmbedBuilder()
      .setColor(0x5865f2)
      .setTitle("💳 تعليمات الشحن")
      .setDescription(`لشحن **${amount} كوين**، اتبع الخطوات التالية:`)
      .addFields(
        { name: "1️⃣ المبلغ المطلوب", value: `**${creditsNeeded.toLocaleString()}** ProBot credits`, inline: false },
        { name: "2️⃣ الأمر للتحويل", value: `في أي سيرفر فيه ProBot:\n\`\`\`\n$transfer ${config.PROBOT_RECEIVE_ID} ${creditsNeeded}\n\`\`\``, inline: false },
        { name: "3️⃣ بعد التحويل", value: "ستصلك رسالة خاصة تأكيد الكوينات تلقائياً ✅", inline: false },
        { name: "⚠️ ملاحظة", value: `تأكد أن ID المستقبل صحيح:\n\`${config.PROBOT_RECEIVE_ID}\``, inline: false }
      )
      .setFooter({ text: "الكوينات تُضاف تلقائياً بعد التحويل" })
      .setTimestamp();
    return message.reply({ embeds: [embed] });
  }

  // ============ &buy ============
  if (command === "buy") {
    const amount = parseInt(args[0]);
    const serverId = args[1];

    if (!amount || amount < 1) {
      return message.reply("❌ الاستخدام: `&buy <كمية الأعضاء> <Server ID>`\nمثال: `&buy 50 123456789012345678`");
    }
    if (!serverId || !/^\d{17,19}$/.test(serverId)) {
      return message.reply("❌ يرجى تقديم Server ID صحيح.\nللحصول عليه: السيرفر ← كليك يمين ← Copy Server ID");
    }

    const db = loadDB();
    const userCoins = db.users[message.author.id]?.coins || 0;

    if (userCoins < amount) {
      return message.reply(`❌ رصيدك غير كافٍ!\n💼 رصيدك: **${userCoins} كوين**\n🛒 تحتاج: **${amount} كوين**\n\nاستخدم \`&charge\` لشحن الكوينات.`);
    }

    // التحقق من الستوك
    if ((db.stock || 0) < amount) {
      return message.reply(`❌ الستوك غير كافٍ!\n📦 الستوك الحالي: **${db.stock || 0} عضو**\n🛒 طلبت: **${amount} عضو**`);
    }

    // التحقق أن البوت موجود في السيرفر
    const guild = client.guilds.cache.get(serverId);
    if (!guild) {
      return message.reply(`❌ البوت غير موجود في هذا السيرفر!\nتأكد أن البوت مضاف للسيرفر أولاً:\nhttps://discord.com/api/oauth2/authorize?client_id=${config.DISCORD_CLIENT_ID}&permissions=268435456&scope=bot`);
    }

    // إنشاء الطلب
    const orderId = `ORDER-${Date.now()}-${message.author.id}`;
    db.orders[orderId] = {
      userId: message.author.id,
      serverId,
      amount,
      delivered: 0,
      status: "processing",
      timestamp: Date.now(),
    };

    // خصم الكوينات
    db.users[message.author.id].coins -= amount;
    db.users[message.author.id].totalBought = (db.users[message.author.id].totalBought || 0) + amount;
    db.stock -= amount;
    saveDB(db);

    const embed = new EmbedBuilder()
      .setColor(0x00ff88)
      .setTitle("✅ تم إنشاء الطلب!")
      .addFields(
        { name: "📋 رقم الطلب", value: orderId, inline: false },
        { name: "👥 الكمية", value: `${amount} عضو`, inline: true },
        { name: "🏠 السيرفر", value: guild.name, inline: true },
        { name: "💰 الكوينات المخصومة", value: `${amount} كوين`, inline: true },
        { name: "💼 رصيدك المتبقي", value: `${db.users[message.author.id].coins} كوين`, inline: true }
      )
      .setDescription("⏳ جارٍ معالجة الطلب... سيتم إرسال روابط OAuth تباعاً")
      .setTimestamp();
    const orderMsg = await message.reply({ embeds: [embed] });

    // إرسال روابط OAuth بشكل تدريجي
    let successCount = 0;
    let failCount = 0;
    const batchSize = 10; // عدد الروابط في كل دفعة

    const sendBatch = async (start, end) => {
      const links = [];
      for (let i = start; i < end && i < amount; i++) {
        const state = `${orderId}-${i}-${Math.random().toString(36).substr(2, 9)}`;
        oauthSessions.set(state, { userId: message.author.id, serverId, amount, orderId });

        // رابط OAuth
        const oauthUrl = `${config.OAUTH_REDIRECT.replace("/callback", "")}/authorize?state=${state}`;
        links.push(`[🔗 رابط ${i + 1}](${oauthUrl})`);

        // حذف الجلسة بعد 24 ساعة
        setTimeout(() => oauthSessions.delete(state), 24 * 60 * 60 * 1000);
      }

      const batchEmbed = new EmbedBuilder()
        .setColor(0x5865f2)
        .setTitle(`📤 روابط OAuth | دفعة ${Math.floor(start / batchSize) + 1}`)
        .setDescription(links.join("\n"))
        .setFooter({ text: `طلب: ${orderId} | انتهاء الصلاحية: 24 ساعة` });

      // إرسال للـ DM أو القناة
      try {
        await message.author.send({ embeds: [batchEmbed] });
      } catch {
        await message.channel.send({ embeds: [batchEmbed] });
      }
    };

    // إرسال الروابط على دفعات
    for (let i = 0; i < amount; i += batchSize) {
      await sendBatch(i, Math.min(i + batchSize, amount));
      if (i + batchSize < amount) {
        await new Promise(r => setTimeout(r, 1000)); // انتظر ثانية بين كل دفعة
      }
    }

    // تحديث رسالة الطلب
    const updatedEmbed = new EmbedBuilder()
      .setColor(0x00ff88)
      .setTitle("✅ تم إرسال الروابط!")
      .addFields(
        { name: "📋 رقم الطلب", value: orderId, inline: false },
        { name: "👥 الكمية", value: `${amount} عضو`, inline: true },
        { name: "📤 الروابط المرسلة", value: `${amount} رابط`, inline: true },
      )
      .setDescription("تم إرسال روابط OAuth لـ DM. كل شخص يفتح رابطه سيُضاف للسيرفر تلقائياً.")
      .setTimestamp();
    orderMsg.edit({ embeds: [updatedEmbed] }).catch(() => {});
  }

  // ============ &orders ============
  if (command === "orders") {
    const db = loadDB();
    const userOrders = Object.entries(db.orders)
      .filter(([, order]) => order.userId === message.author.id)
      .slice(-5); // آخر 5 طلبات

    if (userOrders.length === 0) {
      return message.reply("📭 ليس لديك أي طلبات سابقة.");
    }

    const embed = new EmbedBuilder()
      .setColor(0x5865f2)
      .setTitle("📋 آخر طلباتك")
      .setDescription(
        userOrders.map(([id, order]) => {
          const status = order.status === "completed" ? "✅" : "⏳";
          const date = new Date(order.timestamp).toLocaleDateString("ar");
          return `${status} \`${id.slice(0, 15)}...\`\n> ${order.amount} عضو | ${order.delivered || 0} تم | ${date}`;
        }).join("\n\n")
      )
      .setTimestamp();
    return message.reply({ embeds: [embed] });
  }

  // ========================
  //  ⚙️ أوامر الأدمن
  // ========================

  // ============ &setstock ============
  if (command === "setstock") {
    if (message.author.id !== config.OWNER_ID) return message.reply("❌ هذا الأمر للأدمن فقط.");
    const amount = parseInt(args[0]);
    if (!amount && amount !== 0) return message.reply("❌ الاستخدام: `&setstock <رقم>`");
    const db = loadDB();
    db.stock = amount;
    saveDB(db);
    return message.reply(`✅ تم تعيين الستوك إلى **${amount}** عضو`);
  }

  // ============ &addcoins ============
  if (command === "addcoins") {
    if (message.author.id !== config.OWNER_ID) return message.reply("❌ هذا الأمر للأدمن فقط.");
    const target = message.mentions.users.first();
    const amount = parseInt(args[1]);
    if (!target || !amount) return message.reply("❌ الاستخدام: `&addcoins <@user> <رقم>`");
    const db = loadDB();
    if (!db.users[target.id]) db.users[target.id] = { coins: 0, totalBought: 0 };
    db.users[target.id].coins += amount;
    saveDB(db);
    return message.reply(`✅ تم إضافة **${amount} كوين** لـ <@${target.id}>\n💼 رصيده الجديد: **${db.users[target.id].coins} كوين**`);
  }

  // ============ &removecoins ============
  if (command === "removecoins") {
    if (message.author.id !== config.OWNER_ID) return message.reply("❌ هذا الأمر للأدمن فقط.");
    const target = message.mentions.users.first();
    const amount = parseInt(args[1]);
    if (!target || !amount) return message.reply("❌ الاستخدام: `&removecoins <@user> <رقم>`");
    const db = loadDB();
    if (!db.users[target.id]) db.users[target.id] = { coins: 0, totalBought: 0 };
    db.users[target.id].coins = Math.max(0, db.users[target.id].coins - amount);
    saveDB(db);
    return message.reply(`✅ تم إزالة **${amount} كوين** من <@${target.id}>\n💼 رصيده الجديد: **${db.users[target.id].coins} كوين**`);
  }

  // ============ &stats (أدمن) ============
  if (command === "stats") {
    if (message.author.id !== config.OWNER_ID) return message.reply("❌ هذا الأمر للأدمن فقط.");
    const db = loadDB();
    const totalUsers = Object.keys(db.users).length;
    const totalOrders = Object.keys(db.orders).length;
    const pendingOrders = Object.values(db.orders).filter(o => o.status !== "completed").length;

    const embed = new EmbedBuilder()
      .setColor(0xff6b35)
      .setTitle("📊 إحصائيات COA Bot")
      .addFields(
        { name: "👥 المستخدمون", value: `${totalUsers}`, inline: true },
        { name: "📦 الستوك", value: `${db.stock || 0}`, inline: true },
        { name: "📊 إجمالي المباع", value: `${db.totalSold || 0}`, inline: true },
        { name: "📋 الطلبات الكلية", value: `${totalOrders}`, inline: true },
        { name: "⏳ الطلبات المعلقة", value: `${pendingOrders}`, inline: true },
      )
      .setTimestamp();
    return message.reply({ embeds: [embed] });
  }
});

// ========================
//  🚀 تشغيل البوت
// ========================
client.once("ready", () => {
  console.log(`✅ COA Bot شغال! تسجيل الدخول كـ: ${client.user.tag}`);
  client.user.setActivity("&help | بيع الأعضاء", { type: 3 }); // Watching
});

client.login(config.TOKEN);
