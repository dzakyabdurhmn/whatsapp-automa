// ===== STRUKTUR FOLDER BARU =====
// whatsapp-group-exporter/
// ├── package.json
// ├── exportContacts.js (script utama)
// ├── groups.xlsx (input: daftar nama grup)
// └── auth_info_baileys/ (session folder)

// ===== package.json untuk exporter =====
// (sama seperti sebelumnya, tidak perlu package.json baru)

// ===== exportContacts.js =====
const {
  default: makeWASocket,
  useMultiFileAuthState,
  DisconnectReason,
  delay,
  fetchLatestBaileysVersion,
} = require("@whiskeysockets/baileys");
const qrcode = require("qrcode-terminal");
const pino = require("pino");
const XLSX = require("xlsx");
const fs = require("fs");

class GroupContactExporter {
  constructor() {
    this.sock = null;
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
      browser: ["Contact Exporter", "Chrome", "1.0.0"],
      markOnlineOnConnect: true,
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

        if (shouldReconnect) {
          console.log("⏳ Mencoba reconnect dalam 3 detik...");
          await delay(3000);
          await this.connect();
        }
      } else if (connection === "open") {
        console.log("✅ WhatsApp bot terhubung!");
        console.log("✅ Nomor:", this.sock.user.id.split(":")[0]);
        this.isReady = true;
      }
    });
  }

  async waitUntilReady() {
    while (!this.isReady) {
      await delay(1000);
    }
  }

  // Membaca daftar nama grup dari Excel
  readGroupNamesFromExcel(filePath) {
    try {
      const workbook = XLSX.readFile(filePath);
      const sheetName = workbook.SheetNames[0];
      const worksheet = workbook.Sheets[sheetName];
      const data = XLSX.utils.sheet_to_json(worksheet, { header: 1 });

      const groupNames = [];
      for (let i = 1; i < data.length; i++) {
        const groupName = data[i][0];
        if (groupName) {
          groupNames.push(String(groupName).trim());
        }
      }

      console.log(
        `✅ Berhasil membaca ${groupNames.length} nama grup dari Excel`
      );
      return groupNames;
    } catch (error) {
      console.error("❌ Error reading Excel file:", error);
      throw error;
    }
  }

  // Mengambil semua grup yang user ikuti
  async getAllGroups() {
    try {
      const groups = await this.sock.groupFetchAllParticipating();
      const groupList = Object.values(groups);

      console.log(`\n📋 Total grup yang kamu ikuti: ${groupList.length}`);
      return groupList;
    } catch (error) {
      console.error("❌ Error fetching groups:", error);
      throw error;
    }
  }

  // Mencari grup berdasarkan nama
  findGroupByName(allGroups, groupName) {
    const normalizedSearchName = groupName.toLowerCase().trim();

    // Cari exact match dulu
    let found = allGroups.find(
      (g) => g.subject.toLowerCase().trim() === normalizedSearchName
    );

    // Kalau tidak ada, cari yang mengandung nama
    if (!found) {
      found = allGroups.find((g) =>
        g.subject.toLowerCase().includes(normalizedSearchName)
      );
    }

    return found;
  }

  // Format nomor ke +62 xxx xxx xxx
  formatPhoneNumber(number) {
    // Pastikan nomor dimulai dengan 62
    let cleanNumber = number.replace(/\D/g, "");
    if (!cleanNumber.startsWith("62")) {
      if (cleanNumber.startsWith("0")) {
        cleanNumber = "62" + cleanNumber.substring(1);
      } else {
        cleanNumber = "62" + cleanNumber;
      }
    }

    // Format: +62 xxx xxx xxx
    const formatted =
      "+" +
      cleanNumber.substring(0, 2) +
      " " +
      cleanNumber.substring(2, 5) +
      " " +
      cleanNumber.substring(5, 9) +
      " " +
      cleanNumber.substring(9);

    return formatted.trim();
  }

  // Export kontak dari grup tertentu
  async exportContactsFromGroup(groupId, groupName) {
    try {
      console.log(`\n🔍 Mengambil kontak dari grup: ${groupName}`);

      const groupMetadata = await this.sock.groupMetadata(groupId);
      const participants = groupMetadata.participants;

      const contacts = [];

      for (const participant of participants) {
        const rawNumber = participant.id.split("@")[0];
        const formattedNumber = this.formatPhoneNumber(rawNumber);
        const isAdmin = participant.admin ? "Admin" : "Member";

        // Coba ambil nama dari contact
        let name = rawNumber;
        try {
          const contactInfo = await this.sock.onWhatsApp(participant.id);
          if (contactInfo && contactInfo[0] && contactInfo[0].notify) {
            name = contactInfo[0].notify;
          }
        } catch (e) {
          // Ignore error, gunakan nomor sebagai nama
        }

        contacts.push({
          nama: name,
          nomor: formattedNumber, // Gunakan format yang rapi
          nomor_raw: rawNumber, // Simpan juga nomor asli untuk keperluan bot
          role: isAdmin,
          grup: groupName,
        });
      }

      console.log(
        `✅ Berhasil export ${contacts.length} kontak dari grup "${groupName}"`
      );
      return contacts;
    } catch (error) {
      console.error(
        `❌ Error exporting contacts from ${groupName}:`,
        error.message
      );
      return [];
    }
  }

  // Export semua kontak dari daftar grup
  async exportAllContacts(groupNames) {
    await this.waitUntilReady();

    console.log("\n🚀 Memulai export kontak dari grup...\n");

    const allGroups = await this.getAllGroups();
    const allContacts = [];
    const notFoundGroups = [];

    for (let i = 0; i < groupNames.length; i++) {
      const groupName = groupNames[i];
      console.log(
        `\n[${i + 1}/${groupNames.length}] Mencari grup: "${groupName}"`
      );

      const group = this.findGroupByName(allGroups, groupName);

      if (group) {
        console.log(
          `✅ Grup ditemukan: ${group.subject} (${group.participants.length} members)`
        );

        const contacts = await this.exportContactsFromGroup(
          group.id,
          group.subject
        );
        allContacts.push(...contacts);

        // Delay untuk menghindari rate limit
        if (i < groupNames.length - 1) {
          await delay(2000);
        }
      } else {
        console.log(`❌ Grup tidak ditemukan: "${groupName}"`);
        notFoundGroups.push(groupName);
      }
    }

    return { allContacts, notFoundGroups };
  }

  // Simpan hasil export ke Excel
  saveToExcel(contacts, fileName = "exported_contacts.xlsx") {
    try {
      // Format data untuk Excel dengan nomor sebagai text
      const formattedData = contacts.map((c) => ({
        Nama: c.nama,
        "Nomor WA": c.nomor, // Format rapi: +62 xxx xxx xxx
        "Nomor Raw": c.nomor_raw, // Format untuk bot: 62xxxxxxxxx
        Role: c.role,
        Grup: c.grup,
      }));

      // Buat worksheet dari data
      const ws = XLSX.utils.json_to_sheet(formattedData);

      // Force nomor sebagai text agar tidak jadi scientific notation
      const range = XLSX.utils.decode_range(ws["!ref"]);
      for (let R = range.s.r + 1; R <= range.e.r; ++R) {
        const cellAddressB = XLSX.utils.encode_cell({ r: R, c: 1 }); // Kolom B (Nomor WA)
        const cellAddressC = XLSX.utils.encode_cell({ r: R, c: 2 }); // Kolom C (Nomor Raw)

        if (ws[cellAddressB]) {
          ws[cellAddressB].t = "s"; // Set sebagai string
          ws[cellAddressB].z = "@"; // Format text
        }
        if (ws[cellAddressC]) {
          ws[cellAddressC].t = "s"; // Set sebagai string
          ws[cellAddressC].z = "@"; // Format text
        }
      }

      // Buat workbook
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Contacts");

      // Set column widths
      ws["!cols"] = [
        { wch: 25 }, // Nama
        { wch: 18 }, // Nomor WA
        { wch: 15 }, // Nomor Raw
        { wch: 10 }, // Role
        { wch: 30 }, // Grup
      ];

      // Save file
      XLSX.writeFile(wb, fileName);
      console.log(`\n✅ File berhasil disimpan: ${fileName}`);
      console.log("📋 Format kolom:");
      console.log("   - Nama: nama kontak");
      console.log("   - Nomor WA: format rapi (+62 xxx xxx xxx)");
      console.log("   - Nomor Raw: format untuk bot (62xxxxxxxxx)");
      console.log("   - Role: Admin/Member");
      console.log("   - Grup: nama grup asal");
    } catch (error) {
      console.error("❌ Error saving Excel file:", error);
      throw error;
    }
  }

  // Tampilkan statistik
  showStatistics(contacts, notFoundGroups) {
    console.log("\n📊 STATISTIK EXPORT:");
    console.log("=".repeat(50));
    console.log(`✅ Total kontak berhasil di-export: ${contacts.length}`);

    // Hitung per grup
    const groupStats = {};
    contacts.forEach((c) => {
      if (!groupStats[c.grup]) {
        groupStats[c.grup] = 0;
      }
      groupStats[c.grup]++;
    });

    console.log("\n📋 Kontak per grup:");
    Object.entries(groupStats).forEach(([grup, count]) => {
      console.log(`   - ${grup}: ${count} kontak`);
    });

    if (notFoundGroups.length > 0) {
      console.log("\n⚠️  Grup tidak ditemukan:");
      notFoundGroups.forEach((g) => console.log(`   - ${g}`));
    }

    console.log("=".repeat(50));
  }

  // List semua grup (helper function)
  async listAllGroups() {
    await this.waitUntilReady();
    const allGroups = await this.getAllGroups();

    console.log("\n📱 DAFTAR SEMUA GRUP:");
    console.log("=".repeat(60));
    allGroups.forEach((group, idx) => {
      console.log(`${idx + 1}. ${group.subject}`);
      console.log(`   ID: ${group.id}`);
      console.log(`   Members: ${group.participants.length}`);
      console.log("");
    });
    console.log("=".repeat(60));
  }
}

// ===== MAIN PROGRAM =====
async function main() {
  console.log("🤖 WhatsApp Group Contact Exporter Starting...\n");

  const exporter = new GroupContactExporter();
  await exporter.connect();
  await exporter.waitUntilReady();

  // Uncomment baris ini jika ingin melihat daftar semua grup terlebih dahulu
  // await exporter.listAllGroups();
  // return;

  // Baca nama grup dari Excel
  const groupNamesFile = "./groups.xlsx";

  if (!fs.existsSync(groupNamesFile)) {
    console.log("❌ File groups.xlsx tidak ditemukan!");
    console.log("📝 Buat file groups.xlsx dengan format:");
    console.log("   | Nama Grup         |");
    console.log("   |-------------------|");
    console.log("   | Keluarga Besar    |");
    console.log("   | Tim Project       |");
    console.log("   | ...               |");
    return;
  }

  const groupNames = exporter.readGroupNamesFromExcel(groupNamesFile);

  if (groupNames.length === 0) {
    console.log("❌ Tidak ada nama grup yang ditemukan di file Excel");
    return;
  }

  // Export kontak dari semua grup
  const { allContacts, notFoundGroups } = await exporter.exportAllContacts(
    groupNames
  );

  if (allContacts.length > 0) {
    // Simpan ke Excel
    const outputFile = `exported_contacts_${Date.now()}.xlsx`;
    exporter.saveToExcel(allContacts, outputFile);

    // Tampilkan statistik
    exporter.showStatistics(allContacts, notFoundGroups);
  } else {
    console.log("\n❌ Tidak ada kontak yang berhasil di-export");
  }

  console.log("\n✨ Export selesai! Tekan Ctrl+C untuk keluar.\n");
}

// Jalankan exporter
main().catch((error) => {
  console.error("❌ Fatal error:", error);
  process.exit(1);
});

// ===== CARA MENGGUNAKAN =====
/*
1. Buat file groups.xlsx dengan format:
   | Nama Grup              |
   |------------------------|
   | Keluarga Besar         |
   | Tim Project A          |
   | Komunitas Developer    |
   | ...                    |

2. Jalankan script:
   node exportContacts.js

3. Scan QR code jika diminta

4. Script akan:
   - Mencari setiap grup berdasarkan nama
   - Mengambil semua kontak dari grup tersebut
   - Export ke file Excel dengan format:
     * Nama
     * Nomor (format 62xxx)
     * Role (Admin/Member)
     * Grup asal

5. Hasil export akan tersimpan di file:
   exported_contacts_[timestamp].xlsx

TIPS:
- Nama grup tidak harus exact match, script akan mencari yang mengandung kata kunci
- Untuk melihat daftar semua grup yang kamu ikuti, uncomment baris:
  await exporter.listAllGroups();
- Kontak yang di-export sudah dalam format 62xxx siap untuk digunakan di bot research
*/
