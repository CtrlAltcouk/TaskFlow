const DAY_MS = 86_400_000

export function parseDateOnly(value) {
  return value ? new Date(`${value}T00:00:00Z`) : null
}

export function inclusiveDays(start, end) {
  const left = parseDateOnly(start)
  const right = parseDateOnly(end)
  if (!left || !right || right < left) return null
  return Math.round((right - left) / DAY_MS) + 1
}

export function buildGanttScale(items) {
  const dates = items.flatMap((item) => [item.planStart,item.planEnd,item.actualStart,item.actualEnd].filter(Boolean))
  if (!dates.length) return null
  const values = dates.map(parseDateOnly).filter(Boolean).map((date) => date.getTime())
  const min = new Date(Math.min(...values))
  const max = new Date(Math.max(...values))

  // maxDate is the final visible day heading. Keep three buffer days after the
  // latest dated work, but include the whole final heading cell in totalMs.
  // This keeps percentage-based bars aligned with the number of visible days.
  max.setUTCDate(max.getUTCDate() + 3)
  if (max <= min) max.setUTCDate(min.getUTCDate() + 3)
  return {
    minDate: min,
    maxDate: max,
    totalMs: (max.getTime() - min.getTime()) + DAY_MS,
  }
}

export function dateToPercent(value, scale, includeWholeDay = false) {
  const date = parseDateOnly(value)
  if (!date || !scale) return null
  if (includeWholeDay) date.setUTCDate(date.getUTCDate() + 1)
  return Math.min(100, Math.max(0, ((date.getTime() - scale.minDate.getTime()) / scale.totalMs) * 100))
}

export function ganttBar(start, end, scale, fallbackDays = 1) {
  const left = dateToPercent(start, scale, false)
  if (left === null) return null
  const right = end ? dateToPercent(end, scale, true) : dateToPercent(start, scale, true)
  const oneDayWidth = (DAY_MS / scale.totalMs) * 100
  return { left, width: Math.max(oneDayWidth * fallbackDays, (right ?? left) - left) }
}

export function ganttLabelEvery(totalDays) {
  if (totalDays > 180) return 30
  if (totalDays > 90) return 7
  if (totalDays > 45) return 3
  return 1
}

export function ganttHeaderLabels(scale) {
  if (!scale) return []
  const totalDays = Math.max(1, Math.round(scale.totalMs / DAY_MS))
  const labelEvery = ganttLabelEvery(totalDays)
  const dayWidth = (DAY_MS / scale.totalMs) * 100
  const labels = []
  const cursor = new Date(scale.minDate)

  while (cursor <= scale.maxDate) {
    const value = cursor.toISOString().slice(0, 10)
    const start = dateToPercent(value, scale, false) ?? 0
    labels.push({ date: new Date(cursor), left: Math.min(100, start + dayWidth / 2) })
    cursor.setUTCDate(cursor.getUTCDate() + labelEvery)
  }

  const last = labels.at(-1)?.date
  if (!last || last.getTime() !== scale.maxDate.getTime()) {
    const value = scale.maxDate.toISOString().slice(0, 10)
    const start = dateToPercent(value, scale, false) ?? 0
    labels.push({ date: new Date(scale.maxDate), left: Math.min(100, start + dayWidth / 2) })
  }

  return labels
}
