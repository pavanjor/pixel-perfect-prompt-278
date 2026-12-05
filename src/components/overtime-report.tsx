import { calculateDay, currency, formatMinutes, hourlyRates, monthLabel, periodLabel, closingDayOf, type Closing, type DayRecord, type SaturdayMode, type ShiftSettings } from "@/lib/overtime";

export function OvertimeReport({ month, days, saturdayMode, closingDay, salary, shift, divisor = 200 }: { month: string; days: DayRecord[]; saturdayMode: SaturdayMode; closingDay: Closing; salary: number; shift?: ShiftSettings | undefined; divisor?: number }) {
  const rates = hourlyRates(salary, divisor);
  if (!month) return null;
  const rows = [...days].sort((a, b) => a.date.localeCompare(b.date)).map((day) => ({ ...day, result: calculateDay(day, { saturdayMode, salary, shift, divisor }) }));
  const total50 = rows.filter((day) => day.result.rate === 50).reduce((sum, day) => sum + day.result.minutes, 0);
  const total100 = rows.filter((day) => day.result.rate === 100).reduce((sum, day) => sum + day.result.minutes, 0);
  return <section className="print-report" aria-label="Histórico para impressão">
    <h1>Minhas Horas Extras</h1>
    <h2>Histórico · {monthLabel(month)}</h2>
    <p>Período: {periodLabel(month, closingDay)} · Fechamento dia {closingDayOf(month, closingDay)}</p>
    <p>{shift?.workDays ? `Dias de trabalho: ${shift.workDays.map((d) => ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"][d]).join(", ") || "nenhum"}` : `Sábado trabalhado: ${saturdayMode === "none" ? "não contabilizado" : `${saturdayMode}%`}`} · Divisor {divisor}h</p>
    <table><thead><tr><th>Data</th><th>Chegada</th><th>Saída</th><th>Adicional</th><th>Horas extras</th><th>Valor</th></tr></thead>
      <tbody>{rows.map((day) => <tr key={day.id}>
        <td>{new Date(`${day.date}T12:00:00`).toLocaleDateString("pt-BR")}</td>
        <td>{day.type === "folga" ? "—" : day.arrival}</td><td>{day.type === "folga" ? "—" : day.departure}</td>
        <td>{day.type === "folga" ? "Folga" : day.result.rate === 0 ? "Não contabilizado" : `${day.result.rate}%`}</td>
        <td>{formatMinutes(day.result.minutes)}</td><td>{currency(day.result.value)}</td>
      </tr>)}</tbody>
    </table>
    {rows.length === 0 && <p>Nenhum dia lançado neste período.</p>}
    <div className="print-totals"><p>Adicional 50%: <strong>{formatMinutes(total50)} · {currency(total50 / 60 * rates.h50)}</strong></p><p>Adicional 100%: <strong>{formatMinutes(total100)} · {currency(total100 / 60 * rates.h100)}</strong></p><p>Total estimado a receber: <strong>{currency(total50 / 60 * rates.h50 + total100 / 60 * rates.h100)}</strong></p></div>
  </section>;
}