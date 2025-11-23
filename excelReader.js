const XLSX = require("xlsx");
const fs = require("fs");

class ExcelReader {
  constructor(filePath) {
    this.filePath = filePath;
  }

  readContacts() {
    try {
      // Cek apakah file ada
      if (!fs.existsSync(this.filePath)) {
        console.error(`❌ File ${this.filePath} tidak ditemukan!`);
        return [];
      }

      // Baca file Excel
      const workbook = XLSX.readFile(this.filePath);
      const sheetName = workbook.SheetNames[0];
      const worksheet = workbook.Sheets[sheetName];

      // Konversi ke JSON
      const data = XLSX.utils.sheet_to_json(worksheet, { header: 1 });

      // Ambil nomor dari kolom pertama (skip header)
      const contacts = data
        .slice(1) // Skip baris pertama (header)
        .map((row) => String(row[0]).trim()) // Ambil kolom pertama
        .filter((nomor) => nomor && nomor.length > 0); // Filter yang kosong

      console.log(`✅ Berhasil membaca ${contacts.length} kontak dari Excel`);
      return contacts;
    } catch (error) {
      console.error("❌ Error membaca file Excel:", error.message);
      return [];
    }
  }
}

module.exports = ExcelReader;
