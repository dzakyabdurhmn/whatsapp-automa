const {
  default: makeWASocket,
  useMultiFileAuthState,
  DisconnectReason,
  delay,
  fetchLatestBaileysVersion,
} = require("@whiskeysockets/baileys");
const qrcode = require("qrcode-terminal");
const pino = require("pino");
const ExcelReader = require("./excelReader");
const ResponseManager = require("./responseManager");

class WhatsAppBot {
  constructor() {
    this.sock = null;
    this.responseManager = new ResponseManager();
    this.isReady = false;
  }

  async connect() {
    const { state, saveCreds } = await useMultiFileAuthState(
      "auth_info_baileys"
    );
    const { version } = await fetchLatestBaileysVersion();

    this.sock = makeWASocket({
      version,
      auth: state,
      printQRInTerminal: false,
      logger: pino({ level: "silent" }),
      browser: ["Research Bot", "Chrome", "1.0.0"],
      markOnlineOnConnect: true,
      generateHighQualityLinkPreview: true,
      syncFullHistory: false,
      defaultQueryTimeoutMs: undefined,
    });

    this.sock.ev.on("creds.update", saveCreds);

    this.sock.ev.on("connection.update", async (update) => {
      const { connection, lastDisconnect, qr } = update;

      if (qr) {
        console.log("\n📱 Scan QR Code ini dengan WhatsApp:");
        qrcode.generate(qr, { small: true });
        console.log("\n⏳ Menunggu QR code di-scan...\n");
      }

      if (connection === "close") {
        const statusCode = lastDisconnect?.error?.output?.statusCode;
        const shouldReconnect = statusCode !== DisconnectReason.loggedOut;

        console.log("❌ Koneksi terputus!");
        console.log("   Status Code:", statusCode);
        console.log(
          "   Reason:",
          lastDisconnect?.error?.output?.payload?.message || "Unknown"
        );
        console.log("   Reconnecting:", shouldReconnect);

        if (shouldReconnect) {
          console.log("⏳ Mencoba reconnect dalam 3 detik...");
          await delay(3000);
          await this.connect();
        } else {
          console.log(
            "❌ Logged out. Silakan hapus folder auth_info_baileys dan scan ulang."
          );
        }
      } else if (connection === "open") {
        console.log("✅ WhatsApp bot terhubung!");
        console.log("✅ Nomor:", this.sock.user.id.split(":")[0]);
        this.isReady = true;
      }
    });

    // Event listener untuk menerima pesan masuk
    this.sock.ev.on("messages.upsert", async ({ messages, type }) => {
      if (type !== "notify") return;

      for (const msg of messages) {
        if (!msg.message) continue;

        const fromNumber = msg.key.remoteJid;
        const messageText =
          msg.message?.conversation ||
          msg.message?.extendedTextMessage?.text ||
          "";

        // Abaikan pesan dari diri sendiri
        if (msg.key.fromMe) continue;

        // Hanya proses pesan dari personal chat (bukan grup)
        if (!fromNumber.endsWith("@s.whatsapp.net")) continue;

        const cleanNumber = fromNumber.replace("@s.whatsapp.net", "");

        console.log("\n📩 PESAN MASUK:");
        console.log(`   Dari: ${cleanNumber}`);
        console.log(`   Pesan: ${messageText}`);
        console.log(`   Waktu: ${new Date().toLocaleString("id-ID")}`);

        // Simpan ke Excel
        try {
          this.responseManager.saveResponse(cleanNumber, messageText);
          console.log("✅ Balasan disimpan ke Excel (responses.xlsx)");
        } catch (error) {
          console.error("❌ Gagal menyimpan ke Excel:", error);
        }
      }
    });
  }

  async sendMessage(number, text) {
    const jid = `${number}@s.whatsapp.net`;
    await this.sock.sendMessage(jid, { text });
  }

  async sendMessagesToContacts(contacts) {
    if (!this.isReady) {
      console.log("⏳ Menunggu bot siap...");
      await this.waitUntilReady();
    }

    console.log(
      `\n🚀 Memulai pengiriman pesan ke ${contacts.length} kontak...\n`
    );

    for (let i = 0; i < contacts.length; i++) {
      const contact = contacts[i];

      try {
        console.log(`[${i + 1}/${contacts.length}] Mengirim ke ${contact}...`);

        // Pesan 1
        await this.sendMessage(
          contact,
          "ehh maaf, mau nanya sebenere pas dosen jelasin materi paham ga e"
        );
        console.log("   ✅ Pesan 1 terkirim");

        // Tunggu 1-3 detik
        const delay1 = Math.random() * 2000 + 1000; // 1000-3000ms
        await delay(delay1);

        // Pesan 2
        await this.sendMessage(
          contact,
          "kalau ada aplikasi yang ngeringkasin materi kuliah tapi bayar 1-2 ribu per 3 jam gitu kemahalan gaa?"
        );
        console.log("   ✅ Pesan 2 terkirim");

        await delay(delay1);

        // Pesan 3
        await this.sendMessage(
          contact,
          "tapi ngeringkasinnya dalam bentuk catatan aestetik gituu plus sesuai sama kesukaan masing-masing misal kamu suka basket nahh dia bakal ngerangkum materi kuliah sambil nyelipin info-info tentang basket gituu"
        );
        console.log("   ✅ Pesan 3 terkirim");

        // Jeda antar kontak 2-8 detik
        if (i < contacts.length - 1) {
          const delayNext = Math.random() * 6000 + 2000; // 2000-8000ms
          console.log(
            `   ⏳ Menunggu ${(delayNext / 1000).toFixed(1)} detik...\n`
          );
          await delay(delayNext);
        }
      } catch (error) {
        console.error(`   ❌ Gagal mengirim ke ${contact}:`, error.message);
      }
    }

    console.log("\n✅ Semua pesan berhasil dikirim!");
    console.log("🎧 Bot akan terus berjalan untuk mendengarkan balasan...");
  }

  async waitUntilReady() {
    while (!this.isReady) {
      await delay(1000);
    }
  }

  showResponses() {
    const responses = this.responseManager.getAllResponses();
    console.log("\n📊 SEMUA BALASAN YANG TERSIMPAN:");
    console.log("================================");
    responses.forEach((r, idx) => {
      console.log(`${idx + 1}. Nomor: ${r.nomor}`);
      console.log(`   Pesan: ${r.isi_pesan}`);
      console.log(`   Waktu: ${r.timestamp}\n`);
    });
  }
}

// ===== MAIN PROGRAM =====
async function main() {
  console.log("🤖 WhatsApp Research Bot Starting...\n");

  const bot = new WhatsAppBot();
  await bot.connect();

  // Tunggu sampai koneksi stabil
  await bot.waitUntilReady();

  // Baca kontak dari Excel
  const excelPath = "./contacts.xlsx";
  const reader = new ExcelReader(excelPath);
  const contacts = reader.readContacts();

  if (contacts.length === 0) {
    console.log("❌ Tidak ada kontak yang ditemukan di file Excel");
    return;
  }

  // Kirim pesan ke semua kontak
  await bot.sendMessagesToContacts(contacts);

  // Bot akan terus berjalan untuk mendengarkan balasan
  console.log("\n✨ Bot aktif dan mendengarkan balasan...");
  console.log("   Tekan Ctrl+C untuk menghentikan bot\n");
}

// Jalankan bot
main().catch((error) => {
  console.error("❌ Fatal error:", error);
  process.exit(1);
});

// Handle graceful shutdown
process.on("SIGINT", () => {
  console.log("\n\n👋 Bot dihentikan oleh user");
  process.exit(0);
});
