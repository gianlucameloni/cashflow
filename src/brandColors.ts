// Local RGB swatches sampled from public logos, favicons and site styles.
// Primary first, then optional alternatives. These are suggestions, not certified specifications.
export const brandGroups = ['Banche', 'Carte e pagamenti', 'Broker'] as const
export type BrandGroup = (typeof brandGroups)[number]

type Brand = {
  name: string
  colors: string[]
  aliases?: string
}

export const brands: Record<BrandGroup, Brand[]> = {
  Banche: [
    { name: 'Banca AideXa', colors: ['#b9ff36', '#00405c'] },
    { name: 'Banca del Fucino', colors: ['#005092'] },
    { name: 'Banca Etica', colors: ['#003087', '#ffcc00'] },
    { name: 'Banca Mediolanum', colors: ['#192d6e', '#1e96d7'], aliases: 'mediolanum' },
    { name: 'Banca Sella', colors: ['#0033cc'], aliases: 'sella' },
    { name: 'Banca Sistema', colors: ['#b91f27'] },
    { name: 'Banca Widiba', colors: ['#d03f65', '#2c2e39'], aliases: 'widiba' },
    { name: 'Banco BPM', colors: ['#042f5f', '#008066'], aliases: 'bpm' },
    { name: 'BancoPosta', colors: ['#0050b9', '#f3d829'], aliases: 'poste italiane' },
    { name: 'BBVA', colors: ['#001391'] },
    { name: 'BCC Iccrea', colors: ['#00853e'], aliases: 'bcc|iccrea|credito cooperativo' },
    { name: 'BNL', colors: ['#00915a'], aliases: 'bnp paribas' },
    { name: 'BPER Banca', colors: ['#005157', '#00875d'], aliases: 'bper' },
    { name: 'CA Auto Bank', colors: ['#006a4e', '#009597', '#ed1b2f'], aliases: 'caab|fca bank' },
    { name: 'Credem', colors: ['#20623b', '#fff454'], aliases: 'credito emiliano' },
    { name: 'Crédit Agricole', colors: ['#00664b', '#008b92', '#e30613'], aliases: 'cariparma' },
    { name: 'Deutsche Bank', colors: ['#0018a8'] },
    { name: 'Fideuram', colors: ['#166936', '#e24307'] },
    { name: 'Findomestic', colors: ['#3a8e2c', '#154734'] },
    { name: 'Fineco', colors: ['#00549f', '#fdc82f'], aliases: 'finecobank' },
    { name: 'Finom', colors: ['#fe42b4'] },
    { name: 'ING', colors: ['#ff6200', '#525199'], aliases: 'conto arancio|ing direct' },
    { name: 'Intesa Sanpaolo', colors: ['#258900', '#ed732a'], aliases: 'intesa|isp' },
    { name: 'isybank', colors: ['#1b99fb', '#26e5ae', '#ff6200'] },
    { name: 'Mediobanca Premier', colors: ['#202742', '#bd9554'], aliases: 'mediobanca|chebanca' },
    { name: 'Monte dei Paschi di Siena', colors: ['#99042f'], aliases: 'mps' },
    { name: 'N26', colors: ['#48ac98', '#088177'] },
    { name: 'Qonto', colors: ['#050505', '#bfa6ea'] },
    { name: 'Revolut', colors: ['#191c1f'] },
    { name: 'Sparkasse', colors: ['#df0025'], aliases: 'cassa di risparmio di bolzano' },
    { name: 'UniCredit', colors: ['#e2001a'] },
    { name: 'Wise', colors: ['#9fe870', '#163300'], aliases: 'transferwise' },
  ],
  'Carte e pagamenti': [
    { name: 'Advanzia', colors: ['#00174a'], aliases: 'carta you' },
    { name: 'American Express', colors: ['#006fcf'], aliases: 'amex' },
    { name: 'Apple Pay', colors: ['#000000'] },
    { name: 'BANCOMAT', colors: ['#4a25aa', '#41b6e6'], aliases: 'pagobancomat' },
    { name: 'Cofidis', colors: ['#df0140'] },
    { name: 'Compass', colors: ['#e20613'] },
    { name: 'Diners Club', colors: ['#084d94'] },
    { name: 'Google Pay', colors: ['#4285f4'], aliases: 'gpay' },
    { name: 'HYPE', colors: ['#163cff', '#3ccdff'] },
    { name: 'Klarna', colors: ['#ffb3c7'] },
    { name: 'Mastercard', colors: ['#eb001b', '#f79e1b', '#ff5f00'] },
    { name: 'Nexi', colors: ['#2d32aa'], aliases: 'cartasi' },
    { name: 'PayPal', colors: ['#002991'] },
    { name: 'Postepay', colors: ['#eedc00', '#0050b9'], aliases: 'poste italiane' },
    { name: 'Satispay', colors: ['#ff3d00'] },
    { name: 'Scalapay', colors: ['#f7cace', '#5666f0'] },
    { name: 'Stripe', colors: ['#635bff'] },
    { name: 'SumUp', colors: ['#1e1c1c', '#b459ff'] },
    { name: 'Tinaba', colors: ['#ff5e00', '#11466d'] },
    { name: 'UnionPay', colors: ['#004889', '#007f89'] },
    { name: 'Visa', colors: ['#1434cb', '#fcc015'] },
  ],
  Broker: [
    { name: 'BG SAXO', colors: ['#051478'], aliases: 'saxo' },
    { name: 'DEGIRO', colors: ['#009fdf'] },
    { name: 'Directa', colors: ['#111625', '#46dbf5'] },
    { name: 'eToro', colors: ['#6dff8a', '#10110e'] },
    { name: 'Interactive Brokers', colors: ['#cc2936'], aliases: 'ibkr' },
    { name: 'Moneyfarm', colors: ['#320327', '#fc2c5c'] },
    { name: 'Scalable Capital', colors: ['#28ebcf', '#101112'], aliases: 'scalable' },
    { name: 'Trade Republic', colors: ['#000000', '#ff4034'] },
    { name: 'Trading 212', colors: ['#00a7e1'] },
    { name: 'XTB', colors: ['#fe0103'] },
  ],
}

const words = (s: string) =>
  s
    .normalize('NFD')
    .toLowerCase()
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
const compact = (s: string) => s.replaceAll(' ', '')
const names = (b: Brand) => [b.name, ...(b.aliases?.split('|') ?? [])]
const index = brandGroups.flatMap((group) =>
  brands[group].map((brand) => ({
    group,
    brand,
    keys: names(brand).map(words),
  })),
)

export function searchBrands(group: BrandGroup, query: string) {
  const key = compact(words(query))
  return index
    .filter((b) => b.group === group && b.keys.some((n) => compact(n).includes(key)))
    .map((b) => b.brand)
}

// Match complete names in a hint. In particular, "trading" must not suggest ING.
export function suggestBrands(hints: string[]) {
  const inputs = hints.map(words).filter(Boolean)
  return index
    .filter(({ keys }) =>
      inputs.some((hint) =>
        keys.some((n) => (' ' + hint + ' ').includes(' ' + n + ' ') || compact(hint) === compact(n)),
      ),
    )
    .map((b) => b.brand)
}

const channels = (color: string) => [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16))
export const rgb = (color: string) => 'RGB ' + channels(color).join(', ')

// Choose the higher contrast foreground for an sRGB background, including manual colors.
export function foreground(color: string) {
  const [r, g, b] = channels(color).map((n) => {
    const c = n / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.179 ? '#000' : '#fff'
}
