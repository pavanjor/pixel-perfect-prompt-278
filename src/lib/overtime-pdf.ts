import { PDFDocument, StandardFonts } from "pdf-lib";
import { calculateDay, currency, formatMinutes, hourlyRates, SALARY, monthLabel, periodLabel, closingDayOf, type Closing, type DayRecord, type SaturdayMode, type ShiftSettings } from "./overtime";

export async function createOvertimePdf(month: string, days: DayRecord[], saturdayMode: SaturdayMode, closingDay: Closing = 10, salary = SALARY, shift?: ShiftSettings, divisor = 200) {
  const rates = hourlyRates(salary, divisor);
  const document = await PDFDocument.create();
  document.setTitle(`Minhas Horas Extras · ${monthLabel(month)}`);
  document.setLanguage("pt-BR");
  const regular = await document.embedFont(StandardFonts.Helvetica);
  const bold = await document.embedFont(StandardFonts.HelveticaBold);
  let page = document.addPage([595.28, 841.89]);
  let y = 790;
  const text = (value: string, x: number, size = 10, strong = false) => page.drawText(value, { x, y, size, font: strong ? bold : regular });
  const header = () => {
    text("Minhas Horas Extras", 42, 20, true); y -= 27;
    text(`Histórico · ${monthLabel(month)}`, 42, 13, true); y -= 23;
    text(`Período: ${periodLabel(month, closingDay)} · Fechamento dia ${closingDayOf(month, closingDay)}`, 42); y -= 18;
    text(`${shift?.workDays ? `Dias de trabalho: ${shift.workDays.map((d) => ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"][d]).join(", ") || "nenhum"}` : `Sábado trabalhado: ${saturdayMode === "none" ? "não contabilizado" : `${saturdayMode}%`}`} · Divisor ${divisor}h`, 42); y -= 32;
    ["Data", "Chegada", "Saída", "Adicional", "Horas extras", "Valor"].forEach((value, index) => {
      const x = [42, 119, 177, 235, 358, 461][index];
      if (x !== undefined) text(value, x, 9, true);
    });
    y -= 12;
    page.drawLine({ start: { x: 42, y }, end: { x: 553, y }, thickness: 0.5 });
    y -= 20;
  };
  const newPage = () => { page = document.addPage([595.28, 841.89]); y = 790; header(); };
  header();
  let total50 = 0;
  let total100 = 0;
  for (const day of [...days].sort((a, b) => a.date.localeCompare(b.date))) {
    if (y < 90) newPage();
    const result = calculateDay(day, { saturdayMode, salary, shift, divisor });
    if (result.rate === 50) total50 += result.minutes;
    if (result.rate === 100) total100 += result.minutes;
    text(`${day.date.slice(8, 10)}/${day.date.slice(5, 7)}/${day.date.slice(0, 4)}`, 42, 9);
    text(day.type === "folga" ? "—" : day.arrival, 119, 9);
    text(day.type === "folga" ? "—" : day.departure, 177, 9);
    text(day.type === "folga" ? "Folga" : result.rate === 0 ? "Não contabilizado" : `${result.rate}%`, 235, 9);
    text(formatMinutes(result.minutes), 358, 9);
    const amount = currency(result.value);
    text(amount, 553 - regular.widthOfTextAtSize(amount, 9), 9);
    y -= 24;
  }
  if (days.length === 0) { text("Nenhum dia lançado neste período.", 42); y -= 24; }
  if (y < 150) newPage();
  y -= 14;
  page.drawLine({ start: { x: 42, y }, end: { x: 553, y }, thickness: 1 });
  y -= 24;
  text(`Adicional 50%: ${formatMinutes(total50)} · ${currency(total50 / 60 * rates.h50)}`, 42, 11); y -= 23;
  text(`Adicional 100%: ${formatMinutes(total100)} · ${currency(total100 / 60 * rates.h100)}`, 42, 11); y -= 26;
  text(`Total estimado a receber: ${currency(total50 / 60 * rates.h50 + total100 / 60 * rates.h100)}`, 42, 12, true);
  const pages = document.getPages();
  pages.forEach((sheet, index) => sheet.drawText(`Página ${index + 1} de ${pages.length}`, { x: 42, y: 35, size: 9, font: regular }));
  const bytes = await document.save();
  return new Blob([new Uint8Array(bytes)], { type: "application/pdf" });
}