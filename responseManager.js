const XLSX = require("xlsx");
const fs = require("fs");
const path = require("path");

class ResponseManager {
  constructor(filePath = "./responses.xlsx") {
    this.filePath = filePath;
    this.initializeFile();
  }

  initializeFile() {
    // Jika file belum ada, buat file baru dengan header
    if (!fs.existsSync(this.filePath)) {
      const workbook = XLSX.utils.book_new();
      const worksheet = XLSX.utils.aoa_to_sheet([
        ["No", "Nomor WhatsApp", "Isi Pesan", "Timestamp"],
      ]);
      XLSX.utils.book_append_sheet(workbook, worksheet, "Responses");
      XLSX.writeFile(workbook, this.filePath);
      console.log(`✅ File ${this.filePath} berhasil dibuat`);
    }
  }

  saveResponse(nomor, isiPesan) {
    try {
      // Baca file Excel yang sudah ada
      const workbook = XLSX.readFile(this.filePath);
      const worksheet = workbook.Sheets["Responses"];

      // Konversi worksheet ke array
      const data = XLSX.utils.sheet_to_json(worksheet, { header: 1 });

      // Hitung nomor urut berikutnya
      const nextNo = data.length; // Header ada di index 0, jadi length = jumlah row + header

      // Buat timestamp
      const timestamp = new Date().toLocaleString("id-ID", {
        timeZone: "Asia/Jakarta",
      });

      // Tambahkan data baru
      data.push([nextNo, nomor, isiPesan, timestamp]);

      // Konversi kembali ke worksheet
      const newWorksheet = XLSX.utils.aoa_to_sheet(data);

      // Update workbook
      workbook.Sheets["Responses"] = newWorksheet;

      // Simpan file
      XLSX.writeFile(workbook, this.filePath);

      return true;
    } catch (error) {
      console.error("Error saving response:", error);
      throw error;
    }
  }

  getAllResponses() {
    try {
      // Baca file Excel
      const workbook = XLSX.readFile(this.filePath);
      const worksheet = workbook.Sheets["Responses"];

      // Konversi ke JSON (skip header)
      const data = XLSX.utils.sheet_to_json(worksheet, { header: 1 });

      // Format data (skip header di index 0)
      const responses = data.slice(1).map((row) => ({
        no: row[0],
        nomor: row[1],
        isi_pesan: row[2],
        timestamp: row[3],
      }));

      return responses;
    } catch (error) {
      console.error("Error reading responses:", error);
      return [];
    }
  }

  getResponseCount() {
    try {
      const workbook = XLSX.readFile(this.filePath);
      const worksheet = workbook.Sheets["Responses"];
      const data = XLSX.utils.sheet_to_json(worksheet, { header: 1 });
      // -1 karena ada header
      return data.length - 1;
    } catch (error) {
      return 0;
    }
  }

  clearAllResponses() {
    try {
      // Reset file dengan hanya header
      const workbook = XLSX.utils.book_new();
      const worksheet = XLSX.utils.aoa_to_sheet([
        ["No", "Nomor WhatsApp", "Isi Pesan", "Timestamp"],
      ]);
      XLSX.utils.book_append_sheet(workbook, worksheet, "Responses");
      XLSX.writeFile(workbook, this.filePath);
      console.log("✅ Semua responses berhasil dihapus");
      return true;
    } catch (error) {
      console.error("Error clearing responses:", error);
      return false;
    }
  }
}

module.exports = ResponseManager;
