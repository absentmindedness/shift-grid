const STRIPE_REPEATS = 1 // Set to 1 for a single split, 2-3 for repeating stripes

const COLOR_HEX: Record<string, string> = {
  red: '#fca5a5',
  blue: '#93c5fd',
  green: '#86efac',
  orange: '#fb923c',
  amber: '#fcd34d',
  purple: '#d8b4fe',
}

const PALE_COLOR_HEX: Record<string, string> = {
  red: '#fee2e2',
  blue: '#dbeafe',
  green: '#dcfce7',
  orange: '#ffedd5',
  amber: '#fef3c7',
  purple: '#f3e8ff',
}

function getColorName(colorClass: string): string | undefined {
  return /^bg-([a-z]+)-\d+$/.exec(colorClass)?.[1]
}

export function getOminoColor(colorClass: string): string {
  const name = getColorName(colorClass)
  return (name && COLOR_HEX[name]) || '#cbd5e1'
}

export function getButtonColor(colorClass: string): string | undefined {
  const name = /^bg-([a-z]+)-400$/.exec(colorClass)?.[1]
  return name ? COLOR_HEX[name] : undefined
}

export function getPaleColor(colorClass: string): string {
  const name = getColorName(colorClass)
  return (name && PALE_COLOR_HEX[name]) || '#f1f5f9'
}

export function getCellBackground(colors: string[]): string | undefined {
  if (colors.length === 0) return undefined
  if (colors.length === 1) return colors[0]
  const step = 100 / (colors.length * STRIPE_REPEATS)
  const stops = colors
    .map((color, index) => `${color} ${index * step}% ${(index + 1) * step}%`)
    .join(', ')
  return `repeating-linear-gradient(115deg, ${stops})`
}
