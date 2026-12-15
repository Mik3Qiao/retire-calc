import { useMemo, useState } from 'react'
import {
  Area,
  ComposedChart,
  CartesianGrid,
  Legend,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { breakevenSpend, earliestRetirement, requiredSavings, rrspRoomInYear, shortfall, simulateLife, tfsaLimitInYear } from './calc.js'
import { PROVINCES, RRSP_LIMIT, START_YEAR, TAX_YEAR, TFSA_LIMIT, taxInYear } from './tax.js'
import NumberInput from './NumberInput.jsx'
import Nav from './Nav.jsx'
import Help from './Help.jsx'
import { useLang } from './i18n.jsx'
import './App.css'

const money = (n) =>
  n.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 })

const short = (n) => {
  const a = Math.abs(n)
  if (a >= 1e9) return `$${parseFloat((n / 1e9).toFixed(a >= 1e10 ? 0 : 1)).toLocaleString('en-US')}B`
  if (a >= 1e6) return `$${(n / 1e6).toFixed(a >= 1e7 ? 0 : 1)}M`
  if (a >= 1e4) return `$${Math.round(n / 1e3)}K`
  if (a >= 1e3) return `$${parseFloat((n / 1e3).toFixed(1))}K`
  return `$${Math.round(n)}`
}

const pct = (n) => `${(n * 100).toFixed(1)}%`

// 三个账户：名字随语言变
function useAccounts() {
  const { t } = useLang()
  return [
    { key: 'tfsa', label: 'TFSA', color: 'var(--good)' },
    { key: 'rrsp', label: 'RRSP', color: 'var(--accent)' },
    { key: 'nonreg', label: t('普通账户', 'Non-registered'), color: 'var(--have)' },
  ]
}

// max：滑块最右边；inputMax：手动输入最多能填多少（不填就不限）
function Slider({ label, value, onChange, min, max, step, format, unit, hint, help, money = false, inputMax }) {
  const p = ((value - min) / (max - min)) * 100
  return (
    <div className="slider">
      <div className="slider-head">
        <span>
          {label}
          {help && <Help text={help} />}
        </span>
        <div className="slider-value">
          <NumberInput value={value} onChange={(v) => onChange(inputMax != null ? Math.min(inputMax, v) : v)} money={money} />
          <em>{unit}</em>
        </div>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={Math.min(max, Math.max(min, value))}
        onChange={(e) => onChange(Number(e.target.value))}
        style={{ '--pct': `${Math.min(100, Math.max(0, p))}%` }}
        aria-label={typeof label === 'string' ? label : undefined}
      />
      <div className="slider-scale">
        <span>{format(min)}</span>
        {hint && <span className="slider-hint">{hint}</span>}
        <span>{format(max)}</span>
      </div>
    </div>
  )
}

function ChartTooltip({ active, payload }) {
  const { t } = useLang()
  const accounts = useAccounts()
  if (!active || !payload?.length) return null
  const r = payload[0].payload
  return (
    <div className="tip">
      <div className="tip-title">
        {t(`${r.age} 岁`, `Age ${r.age}`)} · {r.year}
        <span className={`tag ${r.working ? 'work' : 'rest'}`}>{r.working ? t('工作中', 'Working') : t('退休', 'Retired')}</span>
      </div>
      {accounts.map((a) => (
        <div className="tip-row" key={a.key}>
          <i className="dot" style={{ background: a.color }} /> {a.label} <b>{money(r.raw[a.key])}</b>
        </div>
      ))}
      <div className="tip-row tip-total">
        {t('合计', 'Total')} <b>{money(r.raw.total)}</b>
      </div>
      {r.raw.infl > 1.001 && <div className="tip-row muted">{t(`≈ 今天的 ${money(r.raw.total / r.raw.infl)}`, `≈ ${money(r.raw.total / r.raw.infl)} in today's dollars`)}</div>}
      {r.working && r.raw.rrspC !== undefined && (
        <div className="tip-row muted">
          {t('存入', 'Deposits:')} RRSP {short(r.raw.rrspC)} · TFSA {short(r.raw.tfsaC)} · {t('普通', 'Non-reg')} {short(r.raw.toNonreg)}
        </div>
      )}
      {!r.working && r.raw.spendMonthly > 0 && (
        <div className="tip-row muted">
          {t('每月花', 'Spending')} {money(r.raw.spendMonthly)}
          {t('', '/mo')}
          {r.raw.infl > 1.001 && t(`（≈ 今天的 ${money(r.raw.spendMonthly / r.raw.infl)}）`, ` (≈ ${money(r.raw.spendMonthly / r.raw.infl)} today)`)}
          {r.raw.rrspTax > 0 && t(` · RRSP 交税 ${short(r.raw.rrspTax)}`, ` · RRSP tax ${short(r.raw.rrspTax)}`)}
        </div>
      )}
    </div>
  )
}

function TaxCard({ salary, province, rrspC, tfsaC, spendWorking }) {
  const { t } = useLang()
  const tax = taxInYear(salary, province, 1, { deduction: rrspC })
  const noRrsp = taxInYear(salary, province, 1)
  const saved = tax.net - noRrsp.net
  const parts = [
    { key: 'net', label: t('到手', 'Take-home'), value: tax.net, cls: 'c-net' },
    { key: 'federal', label: t('联邦税', 'Federal tax'), value: tax.federal, cls: 'c-fed' },
    { key: 'provincial', label: t('省税', 'Provincial tax'), value: tax.provincial, cls: 'c-prov' },
    { key: 'pension', label: province === 'QC' ? 'QPP' : 'CPP', value: tax.pension, cls: 'c-cpp' },
    { key: 'ei', label: province === 'QC' ? 'EI + QPIP' : 'EI', value: tax.ei, cls: 'c-ei' },
  ]
  const free = tax.net - spendWorking * 12
  const toNonreg = free - rrspC - tfsaC
  return (
    <section className="panel">
      <div className="chart-head">
        <h2>{t(`所得税计算（${TAX_YEAR} 税表，${PROVINCES[province].name}）`, `Income tax (${TAX_YEAR} tables, ${PROVINCES[province].name})`)}</h2>
        <span className="muted">{t('平均税率', 'Average rate')} {pct(tax.avgRate)}</span>
      </div>
      {salary > 0 && (
        <div className="taxbar">
          {parts.map((x) => (
            <div key={x.key} className={x.cls} style={{ width: `${(x.value / salary) * 100}%` }} title={`${x.label} ${money(x.value)}`} />
          ))}
        </div>
      )}
      <div className="taxgrid">
        {parts.map((x) => (
          <div key={x.key} className="taxitem">
            <i className={`sw ${x.cls}`} />
            <span>{x.label}</span>
            <b>{money(x.value)}</b>
          </div>
        ))}
      </div>
      <div className="taxsum">
        <div>
          <span className="muted">{t('应税收入（减掉 RRSP 后）', 'Taxable income (after RRSP)')}</span>
          <b>{money(tax.taxable)}</b>
        </div>
        <div>
          <span className="muted">{t('RRSP 帮你省税', 'Tax saved by RRSP')}</span>
          <b className="good-t">{money(saved)}</b>
        </div>
        <div>
          <span className="muted">{t('每月到手', 'Take-home per month')}</span>
          <b>{money(tax.net / 12)}</b>
        </div>
      </div>
      <div className="taxsum">
        <div>
          <span className="muted">{t('每年存进 RRSP', 'Into RRSP each year')}</span>
          <b>{money(rrspC)}</b>
        </div>
        <div>
          <span className="muted">{t('每年存进 TFSA', 'Into TFSA each year')}</span>
          <b>{money(tfsaC)}</b>
        </div>
        <div>
          <span className="muted">{t('剩下进普通账户', 'Rest into non-registered')}</span>
          <b className={toNonreg >= 0 ? 'good-t' : 'bad-t'}>{money(toNonreg)}</b>
        </div>
      </div>
    </section>
  )
}

function AccountSplit({ row }) {
  const accounts = useAccounts()
  return (
    <div className="split">
      {accounts.map((a) => (
        <div key={a.key}>
          <i className="dot" style={{ background: a.color }} />
          <span className="muted">{a.label}</span>
          <b>{money(row[a.key])}</b>
        </div>
      ))}
    </div>
  )
}

export default function App() {
  const { t } = useLang()
  const accounts = useAccounts()
  const [age, setAge] = useState(35)
  const [tfsa, setTfsa] = useState(50000)
  const [rrsp, setRrsp] = useState(50000)
  const [nonreg, setNonreg] = useState(100000)
  const [salary, setSalary] = useState(120000)
  const [province, setProvince] = useState('BC')
  const [spendWorking, setSpendWorking] = useState(5000)
  const [spendRetired, setSpendRetired] = useState(4000)
  const [rrspContrib, setRrspContrib] = useState(10000)
  const [tfsaContrib, setTfsaContrib] = useState(TFSA_LIMIT)
  const [lifeExpectancy, setLifeExpectancy] = useState(85)
  const [inflation, setInflation] = useState(2)
  const [annualReturn, setAnnualReturn] = useState(8)
  const [salaryGrowth, setSalaryGrowth] = useState(2)
  const [planAge, setPlanAge] = useState(null) // null = 用最早可退休年龄
  const [showTable, setShowTable] = useState(false)
  const [mode, setMode] = useState('simple') // simple（默认）：直接填每年存多少；detailed：按工资算税
  const [nonregContrib, setNonregContrib] = useState(10000) // 简单模式：每年存进普通账户
  const simple = mode === 'simple'

  const valid = spendWorking >= 0 && spendRetired > 0 && lifeExpectancy > age && age >= 0

  const base = useMemo(
    () => ({
      age,
      lifeExpectancy,
      tfsa,
      rrsp,
      nonreg,
      salary,
      salaryGrowth: salaryGrowth / 100,
      province,
      spendWorking,
      spendRetired,
      rrspContrib,
      tfsaContrib,
      nonregContrib,
      mode,
      inflation: inflation / 100,
      annualReturn: annualReturn / 100,
    }),
    [age, lifeExpectancy, tfsa, rrsp, nonreg, salary, salaryGrowth, province, spendWorking, spendRetired, rrspContrib, tfsaContrib, nonregContrib, mode, inflation, annualReturn],
  )

  // 第一年（2027）实际能存多少：RRSP 不超过工资 18% 和上限（简单模式没有工资，只看上限），TFSA 不超过 $7,500
  const rrspRoom = simple ? RRSP_LIMIT : rrspRoomInYear(salary, 0, 0)
  const rrspC = Math.min(rrspContrib, rrspRoom)
  const tfsaC = Math.min(tfsaContrib, tfsaLimitInYear(0, 0))

  const result = useMemo(() => {
    if (!valid) return null
    const savings = base.tfsa + base.rrsp + base.nonreg
    const needNow = requiredSavings({ ...base, monthlySpend: spendRetired }).total
    const earliest = earliestRetirement(base)
    const retireAge =
      planAge === null ? earliest?.age ?? lifeExpectancy : Math.max(age, Math.min(lifeExpectancy, planAge))
    const sim = simulateLife({ ...base, retireAge })
    const atRetire = sim.rows.find((r) => r.age === retireAge) ?? sim.rows.at(-1)
    const chart = sim.rows.map((r) => ({
      age: r.age,
      year: START_YEAR + r.y,
      working: r.working,
      tfsa: Math.max(0, r.tfsa),
      rrsp: Math.max(0, r.rrsp),
      nonreg: Math.max(0, r.nonreg),
      raw: r,
    }))
    // 钱不够时，算出想在这个年龄退休还差多少
    const gap = sim.runOutAge !== null ? shortfall(base, retireAge) : null
    // 保本：退休后每月最多花多少，本金扣掉通胀后不缩水
    const breakeven = breakevenSpend(base, retireAge)
    return { savings, needNow, earliest, retireAge, sim, atRetire, chart, gap, breakeven }
  }, [valid, base, planAge, lifeExpectancy, age, spendRetired])

  const yearOf = (a) => START_YEAR + (a - age)
  const todayDollars = (amount, a) => amount / Math.pow(1 + inflation / 100, a - age)
  // 今天的钱到某个年龄变成多少（用在提示里）
  const grown = (amount, a) => amount * Math.pow(1 + inflation / 100, Math.max(0, a - age))
  const retireAt = result?.retireAge ?? 65
  const ageUnit = t('岁', 'yrs')
  const perYear = t('$/年', '$/yr')
  const perMonth = t('$/月', '$/mo')
  const pctYear = t('%/年', '%/yr')

  const tips = {
    spendWorking: t(
      `按今天的钱填，每年随通胀（${inflation}%）上涨。\n` +
        `明年：${money(grown(spendWorking, age + 1))}/月\n` +
        `${retireAt} 岁退休前一年：${money(grown(spendWorking, retireAt - 1))}/月\n` +
        `用来算工作时每年能存多少。`,
      `In today's dollars. Goes up with inflation (${inflation}%) every year.\n` +
        `Next year: ${money(grown(spendWorking, age + 1))}/mo\n` +
        `Year before retiring at ${retireAt}: ${money(grown(spendWorking, retireAt - 1))}/mo\n` +
        `Used to work out how much you can save while working.`,
    ),
    spendRetired: t(
      `按今天的钱填，每年随通胀（${inflation}%）上涨，所以明年不是还花 ${money(spendRetired)}。\n` +
        `明年：${money(grown(spendRetired, age + 1))}/月\n` +
        `${retireAt} 岁退休时：${money(grown(spendRetired, retireAt))}/月\n` +
        `${lifeExpectancy} 岁时：${money(grown(spendRetired, lifeExpectancy))}/月\n` +
        `这是到手要花的钱。从 RRSP 取钱要交的税另外算。`,
      `In today's dollars. Goes up with inflation (${inflation}%) every year, so next year it is not still ${money(spendRetired)}.\n` +
        `Next year: ${money(grown(spendRetired, age + 1))}/mo\n` +
        `When you retire at ${retireAt}: ${money(grown(spendRetired, retireAt))}/mo\n` +
        `At ${lifeExpectancy}: ${money(grown(spendRetired, lifeExpectancy))}/mo\n` +
        `This is money to spend after tax. Tax on RRSP withdrawals is added on top.`,
    ),
    salary: t(
      `今年的税前年薪。每年按"工资年涨幅"上涨。税按 ${TAX_YEAR} 年税表算，以后的税档随通胀上调。`,
      `This year's salary before tax. Grows each year by "Salary growth". Tax uses the ${TAX_YEAR} tables; brackets rise with inflation later.`,
    ),
    inflation: t(
      `每年东西贵多少。花费、TFSA / RRSP 上限、税档都按这个涨。加拿大央行的目标是 2%。`,
      `How much prices rise each year. Spending, TFSA / RRSP limits and tax brackets all rise by this. The Bank of Canada targets 2%.`,
    ),
    annualReturn: t(
      `三个账户每年平均涨多少（扣掉费用后）。股票为主的长期平均大约 6–8%，这里每年都按同一个数算，没有大跌大涨。`,
      `Average yearly growth of all three accounts, after fees. Long-run stock-heavy portfolios average about 6–8%. Every year uses the same number, with no crashes or booms.`,
    ),
    salaryGrowth: t(`每年加薪多少。和通胀一样（2%）表示实际购买力不变。`, `Yearly raise. Same as inflation (2%) means your buying power stays the same.`),
    lifeExpectancy: t(
      `钱要撑到几岁。活得比这个久，钱就不够，所以宁可填大一点。`,
      `The age your money has to last until. If you live longer, it runs out, so err on the high side.`,
    ),
    province: simple
      ? t(
          `退休后从 RRSP 取钱算收入，要按省份交税，所以要多取一些才够花。RRSP 是 0 的话，省份没有影响。`,
          `RRSP withdrawals in retirement count as income and are taxed by province, so you need to take out more. If RRSP is 0, the province has no effect.`,
        )
      : t(`用来算工资的省税，和退休后从 RRSP 取钱要交的税。`, `Used for provincial tax on your salary and on RRSP withdrawals in retirement.`),
    rrspContrib: simple
      ? t(
          `每年存进 RRSP 多少（今天的钱，随通胀涨）。不超过当年上限（${START_YEAR} 年 ${money(RRSP_LIMIT)}）。简单模式不算工资，所以不算 RRSP 省的税；退休后取出来仍然要交税。`,
          `Yearly RRSP deposit (today's dollars, rises with inflation). Capped at the yearly limit (${money(RRSP_LIMIT)} in ${START_YEAR}). Simple mode has no salary, so the tax saving isn't counted; withdrawals in retirement are still taxed.`,
        )
      : t(
          `每年存进 RRSP 多少（今天的钱，随通胀涨）。最多存上一年工资的 18%，${START_YEAR} 年不超过 ${money(RRSP_LIMIT)}。存的钱从应税收入里减掉，所以能省税。`,
          `Yearly RRSP deposit (today's dollars, rises with inflation). Up to 18% of last year's salary, at most ${money(RRSP_LIMIT)} in ${START_YEAR}. Deposits come off your taxable income, so you pay less tax.`,
        ),
    tfsaContrib: t(
      `每年存进 TFSA 多少。${START_YEAR} 年上限 ${money(TFSA_LIMIT)}，以后随通胀涨，取整到 $500。里面赚的钱和取出来都不交税。`,
      `Yearly TFSA deposit. The ${START_YEAR} limit is ${money(TFSA_LIMIT)}, rising with inflation in $500 steps. Growth and withdrawals are tax-free.`,
    ),
    nonregContrib: t(
      `每年存进普通（非注册）账户多少（今天的钱，随通胀涨）。滑块到 $150K，手动输入最多 $1M。这里按投资收益不交税简化。`,
      `Yearly deposit into a non-registered account (today's dollars, rises with inflation). Slider goes to $150K; type up to $1M. Investment income here is treated as untaxed, to keep it simple.`,
    ),
    breakeven: t(
      `退休后每个月最多花这么多（今天的钱，每年随通胀涨），到 ${lifeExpectancy} 岁时本金扣掉通胀后还和退休时一样多。\n` +
        `花得比这个少，本金会继续增长；花得多，就会慢慢用掉本金。\n` +
        `大约等于：退休时本金 × 真实回报（${annualReturn}% − ${inflation}% 通胀）÷ 12。\n` +
        `已经算上从 RRSP 取钱要交的税，所以 RRSP 越多，这个数越低。`,
      `The most you can spend each month in retirement (today's dollars, rising with inflation) and still have the same savings at ${lifeExpectancy}, after inflation, as when you retired.\n` +
        `Spend less and your savings keep growing; spend more and you slowly use them up.\n` +
        `Roughly: savings at retirement × real return (${annualReturn}% − ${inflation}% inflation) ÷ 12.\n` +
        `Tax on RRSP withdrawals is included, so the more is in your RRSP, the lower this is.`,
    ),
    gap: t(
      `两种补法，选一种就够：\n· 今天一次性多存这么多，之后照常存，就能撑到 ${lifeExpectancy} 岁。\n· 或者到 ${retireAt} 岁那年，账户里要比现在的计划多这么多。\n越早补越少，因为钱有时间涨。`,
      `Either one is enough:\n· Add this much today as a lump sum, keep saving as planned, and it lasts to ${lifeExpectancy}.\n· Or have this much more than planned in the year you turn ${retireAt}.\nThe earlier you add it, the less you need, because it has time to grow.`,
    ),
  }

  return (
    <div className="page">
      <Nav active="retire" />
      <header className="hero">
        <div className="eyebrow">Retirement Calculator · Canada</div>
        <h1>When can I retire?</h1>
        <p>{t('填上本金、工资、省份和 RRSP / TFSA，自动算税，看你最早几岁可以不用工作。', 'Enter your savings, salary, province and RRSP / TFSA. Tax is worked out for you, and you see the earliest age you can stop working.')}</p>
      </header>

      <div className="layout">
        <aside className="panel inputs">
          <div className="mode-switch" role="tablist" aria-label={t('计算模式', 'Mode')}>
            <button role="tab" aria-selected={!simple} className={!simple ? 'on' : ''} onClick={() => setMode('detailed')}>
              {t('详细模式', 'Detailed')}
            </button>
            <button role="tab" aria-selected={simple} className={simple ? 'on' : ''} onClick={() => setMode('simple')}>
              {t('简单模式', 'Simple')}
            </button>
          </div>
          <p className="muted hint mode-desc">
            {simple
              ? t('不算工资和税，直接填每年往每个账户存多少。', 'No salary or tax. Just enter how much goes into each account every year.')
              : t('按工资和省份算税，剩下的钱自动存。', 'Tax is worked out from your salary and province, and the rest is saved for you.')}
          </p>

          <h2>{t('你的情况', 'About you')}</h2>
          <Slider label={t('现在年龄', 'Current age')} value={age} onChange={setAge} min={18} max={80} step={1} format={(v) => `${v}`} unit={ageUnit} />
          {!simple && (
            <Slider label={t('税前年薪', 'Salary before tax')} help={tips.salary} value={salary} onChange={setSalary} min={0} max={400000} step={1000} format={short} money unit={perYear} />
          )}
          <label className="select">
            <span>
              {t('省份', 'Province')}
              <Help text={tips.province} />
            </span>
            <select value={province} onChange={(e) => setProvince(e.target.value)}>
              {Object.entries(PROVINCES).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.name}
                </option>
              ))}
            </select>
          </label>
          {!simple && (
            <Slider label={t('退休前每月花', 'Spending before retiring')} help={tips.spendWorking} value={spendWorking} onChange={setSpendWorking} min={0} max={20000} step={100} format={short} money unit={perMonth} />
          )}
          <Slider label={t('退休后每月花', 'Spending in retirement')} help={tips.spendRetired} value={spendRetired} onChange={setSpendRetired} min={500} max={20000} step={100} format={short} money unit={perMonth} />
          <p className="muted hint">{t('按今天的钱填，以后每年随通胀上涨。点 ? 看具体数字。', "In today's dollars; rises with inflation each year. Tap ? for the numbers.")}</p>

          <h2 className="sub">{t('现在的钱', 'Savings today')}</h2>
          <Slider label="TFSA" value={tfsa} onChange={setTfsa} min={0} max={1000000} step={5000} format={short} money unit="$" />
          <Slider label="RRSP" value={rrsp} onChange={setRrsp} min={0} max={2000000} step={5000} format={short} money unit="$" />
          <Slider label={t('普通账户', 'Non-registered')} value={nonreg} onChange={setNonreg} min={0} max={3000000} step={10000} format={short} money unit="$" />
          <div className="total-row">
            <span>{t('现在总资产', 'Total today')}</span>
            <b>{money(tfsa + rrsp + nonreg)}</b>
          </div>

          <h2 className="sub">{t('每年存入', 'Yearly deposits')}</h2>
          <Slider
            label="RRSP"
            help={tips.rrspContrib}
            value={rrspContrib}
            onChange={setRrspContrib}
            min={0}
            max={RRSP_LIMIT}
            step={500}
            format={short}
            money
            unit={perYear}
            hint={simple ? t(`${START_YEAR} 上限 ${short(RRSP_LIMIT)}`, `${START_YEAR} limit ${short(RRSP_LIMIT)}`) : t(`你的上限 ${short(rrspRoom)}`, `Your limit ${short(rrspRoom)}`)}
          />
          <Slider
            label="TFSA"
            help={tips.tfsaContrib}
            value={tfsaContrib}
            onChange={setTfsaContrib}
            min={0}
            max={TFSA_LIMIT}
            step={500}
            format={short}
            money
            unit={perYear}
            hint={t(`${START_YEAR} 上限 ${short(TFSA_LIMIT)}`, `${START_YEAR} limit ${short(TFSA_LIMIT)}`)}
          />
          {simple && (
            <Slider
              label={t('普通账户', 'Non-registered')}
              help={tips.nonregContrib}
              value={nonregContrib}
              onChange={setNonregContrib}
              min={0}
              max={150000}
              inputMax={1000000}
              step={500}
              format={short}
              money
              unit={perYear}
            />
          )}
          {(rrspContrib > rrspRoom || tfsaContrib > TFSA_LIMIT) && (
            <p className="hint warn">{t('超过上限的部分不算，只按上限存。', 'Anything above the limit is ignored; only the limit is saved.')}</p>
          )}
          <p className="muted hint">
            {simple
              ? t(
                  `一年一共存 ${money(Math.min(rrspContrib, rrspRoom) + Math.min(tfsaContrib, TFSA_LIMIT) + nonregContrib)}，以后每年随通胀涨。`,
                  `${money(Math.min(rrspContrib, rrspRoom) + Math.min(tfsaContrib, TFSA_LIMIT) + nonregContrib)} a year in total, rising with inflation.`,
                )
              : t('RRSP 存的钱会从应税收入里减掉。剩下的钱自动进普通账户。', 'RRSP deposits come off your taxable income. Whatever is left goes into the non-registered account.')}
          </p>

          <h2 className="sub">{t('假设', 'Assumptions')}</h2>
          <Slider label={t('活到', 'Live to')} help={tips.lifeExpectancy} value={lifeExpectancy} onChange={setLifeExpectancy} min={60} max={110} step={1} format={(v) => `${v}`} unit={ageUnit} />
          <Slider label={t('通胀率', 'Inflation')} help={tips.inflation} value={inflation} onChange={setInflation} min={0} max={8} step={0.1} format={(v) => `${v}%`} unit={pctYear} />
          <Slider label={t('投资年回报率', 'Investment return')} help={tips.annualReturn} value={annualReturn} onChange={setAnnualReturn} min={0} max={40} step={0.1} format={(v) => `${v}%`} unit={pctYear} />
          {annualReturn > 15 && (
            <p className="hint warn">
              {t(`每年 ${annualReturn}% 连续几十年非常少见，算出来的退休年龄会偏乐观。`, `${annualReturn}% a year for decades is very rare, so the retirement age shown is optimistic.`)}
            </p>
          )}
          {!simple && (
            <Slider label={t('工资年涨幅', 'Salary growth')} help={tips.salaryGrowth} value={salaryGrowth} onChange={setSalaryGrowth} min={0} max={8} step={0.1} format={(v) => `${v}%`} unit={pctYear} />
          )}
        </aside>

        <main className="content">
          {!result ? (
            <div className="panel empty">{t('活到的年龄要大于现在年龄。', '"Live to" must be greater than your current age.')}</div>
          ) : (
            <>
              <section className="stats three">
                <div className="stat panel highlight">
                  <div className="stat-label">{t('最早可以退休', 'Earliest retirement')}</div>
                  {result.earliest ? (
                    <>
                      <div className="stat-big">{t(`${result.earliest.age} 岁`, `Age ${result.earliest.age}`)}</div>
                      <div className="stat-note">
                        {result.earliest.age === age
                          ? t('现在就可以 🎉', 'You can retire now 🎉')
                          : t(
                              `再工作 ${result.earliest.age - age} 年 · ${yearOf(result.earliest.age)} 年`,
                              `${result.earliest.age - age} more years of work · ${yearOf(result.earliest.age)}`,
                            )}
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="stat-big">{t('来不及', 'Not possible')}</div>
                      <div className="stat-note">{t(`活到 ${lifeExpectancy} 岁前都不够`, `Not enough at any age before ${lifeExpectancy}`)}</div>
                    </>
                  )}
                </div>
                <div className="stat panel">
                  <div className="stat-label">{t('那时你会有', "You'll have")}</div>
                  <div className="stat-big accent">{result.earliest ? money(result.earliest.row.total) : '—'}</div>
                  <div className="stat-note">
                    {result.earliest &&
                      t(
                        `相当于今天的 ${money(todayDollars(result.earliest.row.total, result.earliest.age))}`,
                        `${money(todayDollars(result.earliest.row.total, result.earliest.age))} in today's dollars`,
                      )}
                  </div>
                </div>
                <div className="stat panel">
                  <div className="stat-label">{t('今天就退休需要', 'Needed to retire today')}</div>
                  <div className="stat-big">{money(result.needNow)}</div>
                  <div className="stat-note">{t(`按全在 TFSA 算 · 现在有 ${short(result.savings)}`, `If it were all in a TFSA · you have ${short(result.savings)}`)}</div>
                </div>
              </section>

              {!simple && <TaxCard salary={salary} province={province} rrspC={rrspC} tfsaC={tfsaC} spendWorking={spendWorking} />}

              <section className="panel">
                <div className="plan-head">
                  <h2>{t('我打算几岁退休', 'When I plan to retire')}</h2>
                  <button className={`chip ${planAge === null ? 'on' : ''}`} onClick={() => setPlanAge(null)}>
                    {t('用最早年龄', 'Use earliest')}
                  </button>
                </div>
                <Slider
                  label={t('退休年龄', 'Retirement age')}
                  value={result.retireAge}
                  onChange={(v) => setPlanAge(Math.max(age, Math.min(lifeExpectancy, v)))}
                  min={age}
                  max={lifeExpectancy}
                  step={1}
                  format={(v) => `${v}`}
                  unit={ageUnit}
                />
                <div className="plan-stats">
                  <div>
                    <span className="muted">{t(`${result.retireAge} 岁退休时有`, `At ${result.retireAge} you'll have`)}</span>
                    <b>{money(result.atRetire.total)}</b>
                  </div>
                  <div>
                    <span className="muted">{t('相当于今天的', "In today's dollars")}</span>
                    <b>{money(todayDollars(result.atRetire.total, result.retireAge))}</b>
                  </div>
                  <div>
                    <span className="muted">{t('结果', 'Result')}</span>
                    {result.sim.runOutAge === null ? (
                      <b className="good-t">{t(`够用到 ${lifeExpectancy} 岁`, `Lasts to ${lifeExpectancy}`)}</b>
                    ) : (
                      <b className="bad-t">{t(`${Math.floor(result.sim.runOutAge)} 岁钱用完`, `Runs out at ${Math.floor(result.sim.runOutAge)}`)}</b>
                    )}
                  </div>
                </div>
                <AccountSplit row={result.atRetire} />
                {result.breakeven && (
                  <div className={`be-box ${spendRetired <= result.breakeven.monthly ? 'ok' : 'over'}`}>
                    <div className="be-head">
                      <span>
                        {t('保本的每月花费', 'Break-even monthly spending')}
                        <Help text={tips.breakeven} />
                      </span>
                      <b>
                        {money(result.breakeven.monthly)}
                        <em>{t('/月（今天的钱）', "/mo (today's dollars)")}</em>
                      </b>
                    </div>
                    <div className="be-sub">
                      {t(
                        `${result.retireAge} 岁那年是 ${money(grown(result.breakeven.monthly, result.retireAge))}/月，之后每年随通胀涨。`,
                        `That's ${money(grown(result.breakeven.monthly, result.retireAge))}/mo at age ${result.retireAge}, rising with inflation after that.`,
                      )}
                    </div>
                    <div className="be-compare">
                      {spendRetired <= result.breakeven.monthly
                        ? t(
                            `你填的 ${money(spendRetired)} 比保本少 ${money(result.breakeven.monthly - spendRetired)}：本金扣掉通胀后还会继续增长。`,
                            `Your ${money(spendRetired)} is ${money(result.breakeven.monthly - spendRetired)} below break-even, so your savings keep growing after inflation.`,
                          )
                        : t(
                            `你填的 ${money(spendRetired)} 比保本多 ${money(spendRetired - result.breakeven.monthly)}：会慢慢花掉本金。`,
                            `Your ${money(spendRetired)} is ${money(spendRetired - result.breakeven.monthly)} above break-even, so you'll slowly spend down your savings.`,
                          )}
                    </div>
                  </div>
                )}
                {result.gap && (
                  <div className="gap-box">
                    <div className="gap-title">
                      {t('想在 ', 'To retire at ')}
                      <b>{t(`${result.retireAge} 岁`, `${result.retireAge}`)}</b>
                      {t('退休，还差：', ", you're short:")}
                      <Help text={tips.gap} />
                    </div>
                    <div className="gap-grid">
                      <div>
                        <span className="muted">{t('现在一次性多存', 'Add today, once')}</span>
                        <b className="bad-t">{result.gap.now == null ? '—' : money(result.gap.now)}</b>
                        <span className="muted small">
                          {t(
                            `总资产要从 ${short(result.savings)} 变成 ${result.gap.now == null ? '—' : short(result.savings + result.gap.now)}`,
                            `Total goes from ${short(result.savings)} to ${result.gap.now == null ? '—' : short(result.savings + result.gap.now)}`,
                          )}
                        </span>
                      </div>
                      <div>
                        <span className="muted">{t(`或者到 ${result.retireAge} 岁时还差`, `Or short at age ${result.retireAge}`)}</span>
                        <b className="bad-t">{result.gap.atRetire == null ? '—' : money(result.gap.atRetire)}</b>
                        <span className="muted small">
                          {result.gap.atRetire != null &&
                            t(
                              `≈ 今天的 ${money(todayDollars(result.gap.atRetire, result.retireAge))} · `,
                              `≈ ${money(todayDollars(result.gap.atRetire, result.retireAge))} today · `,
                            )}
                          {t('那时一共要有 ', 'You need ')}
                          {result.gap.atRetire == null ? '—' : short(result.atRetire.total + result.gap.atRetire)}
                          {t('', ' in total then')}
                        </span>
                      </div>
                    </div>
                  </div>
                )}
              </section>

              <section className="panel">
                <div className="chart-head">
                  <h2>{t('三个账户随年龄的变化', 'Your three accounts over time')}</h2>
                  <span className="muted">{t('鼠标移到图上看每一年', 'Hover over the chart to see each year')}</span>
                </div>
                <div className="chart">
                  <ResponsiveContainer width="100%" height={340}>
                    <ComposedChart data={result.chart} margin={{ top: 16, right: 16, left: 0, bottom: 0 }}>
                      <ReferenceArea x1={age} x2={result.retireAge} fill="var(--work)" fillOpacity={0.08} />
                      <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
                      <XAxis dataKey="age" type="number" domain={[age, lifeExpectancy]} stroke="var(--muted)" tickLine={false} axisLine={false} fontSize={12} />
                      <YAxis tickFormatter={short} stroke="var(--muted)" tickLine={false} axisLine={false} fontSize={12} width={60} />
                      <Tooltip content={<ChartTooltip />} />
                      <Legend formatter={(v) => accounts.find((a) => a.key === v)?.label ?? v} wrapperStyle={{ fontSize: 13 }} />
                      <ReferenceLine
                        x={result.retireAge}
                        stroke="var(--work)"
                        strokeDasharray="4 4"
                        label={{ value: t(`${result.retireAge} 岁退休`, `Retire at ${result.retireAge}`), fill: 'var(--work)', fontSize: 12, position: 'insideTopLeft' }}
                      />
                      {result.sim.runOutAge !== null && (
                        <ReferenceLine
                          x={Math.ceil(result.sim.runOutAge)}
                          stroke="var(--bad)"
                          strokeDasharray="4 4"
                          label={{ value: t('钱用完', 'Money runs out'), fill: 'var(--bad)', fontSize: 12, position: 'insideTopRight' }}
                        />
                      )}
                      {accounts.map((a) => (
                        <Area key={a.key} type="monotone" dataKey={a.key} stackId="1" stroke={a.color} strokeWidth={1.5} fill={a.color} fillOpacity={0.35} />
                      ))}
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
                <p className="muted note">
                  {t(
                    '阴影部分是工作的年份。退休后先花普通账户，再取 RRSP（要交税），最后用 TFSA。',
                    'The shaded part is your working years. In retirement, the non-registered account is spent first, then RRSP (taxed), then TFSA.',
                  )}
                </p>
              </section>

              <section className="panel">
                <button className="toggle" onClick={() => setShowTable((s) => !s)}>
                  {showTable ? t('▾ 收起逐年明细', '▾ Hide year-by-year table') : t('▸ 查看逐年明细', '▸ Show year-by-year table')}
                </button>
                {showTable && (
                  <div className="table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>{t('年龄', 'Age')}</th>
                          <th>{t('年份', 'Year')}</th>
                          <th>{t('状态', 'Status')}</th>
                          <th>TFSA</th>
                          <th>RRSP</th>
                          <th>{t('普通账户', 'Non-reg')}</th>
                          <th>{t('合计', 'Total')}</th>
                          <th>{t('每月花费', 'Monthly spending')}</th>
                          <th>{t('RRSP 存入 / 取出', 'RRSP in / out')}</th>
                          <th>{t('省税 / 交税', 'Tax saved / paid')}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {result.sim.rows.slice(0, -1).map((r) => (
                          <tr key={r.age} className={r.age === result.retireAge ? 'mark' : ''}>
                            <td>{r.age}</td>
                            <td>{yearOf(r.age)}</td>
                            <td>{r.working ? t('工作', 'Working') : t('退休', 'Retired')}</td>
                            <td>{money(r.tfsa)}</td>
                            <td>{money(r.rrsp)}</td>
                            <td className={r.nonreg < 0 ? 'bad-t' : ''}>{money(r.nonreg)}</td>
                            <td>
                              <b>{money(r.total)}</b>
                            </td>
                            <td>{r.spendMonthly > 0 ? money(r.spendMonthly) : '—'}</td>
                            <td className={r.working ? 'good-t' : ''}>
                              {r.working ? `+${money(r.rrspC)}` : r.rrspGross > 0 ? `−${money(r.rrspGross)}` : '—'}
                            </td>
                            <td className={r.working ? 'good-t' : 'bad-t'}>
                              {r.working ? (r.taxSaved != null ? money(r.taxSaved) : '—') : r.rrspTax > 0 ? money(r.rrspTax) : '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              <section className="panel disclaimer">
                <h2>{t('说明（Disclaimer）', 'Disclaimer')}</h2>
                <ul>
                  <li>{t('只是估算，不是理财或税务建议。重要决定请找持牌顾问。', 'This is an estimate, not financial or tax advice. For big decisions, talk to a licensed advisor.')}</li>
                  <li>
                    {t(
                      `从 ${START_YEAR} 年开始算。TFSA 每年上限 ${money(TFSA_LIMIT)}（CRA 公布的 ${START_YEAR} 年额度），以后按通胀上调，取整到 $500。没算以前没用完的 TFSA 额度。`,
                      `Starts in ${START_YEAR}. The TFSA limit is ${money(TFSA_LIMIT)} a year (the CRA's ${START_YEAR} amount), rising with inflation in $500 steps. Unused TFSA room from past years is not included.`,
                    )}
                  </li>
                  <li>
                    {t(
                      `RRSP 每年最多存上一年工资的 18%，${START_YEAR} 年不超过 ${money(RRSP_LIMIT)}，以后按通胀上调。没算以前没用完的额度和公司退休金（Pension Adjustment）。你的真实额度在 CRA 的 Notice of Assessment 上。`,
                      `RRSP deposits are capped at 18% of last year's salary, at most ${money(RRSP_LIMIT)} in ${START_YEAR}, rising with inflation. Unused room and pension adjustments are not included. Your real limit is on your CRA Notice of Assessment.`,
                    )}
                  </li>
                  <li>
                    {t(
                      'RRSP 存的钱从应税收入里减掉；退休后取出来要按收入交税。没算 RRIF 每年最少取款和 RRSP 取款时先扣的税。',
                      'RRSP deposits reduce taxable income; withdrawals in retirement are taxed as income. RRIF minimum withdrawals and withholding tax are not included.',
                    )}
                  </li>
                  <li>
                    {t(
                      `税用 ${TAX_YEAR} 年税表估算（单身、只有工资），以后的税档假设随通胀上调。`,
                      `Tax uses the ${TAX_YEAR} tables (single, salary only); brackets are assumed to rise with inflation.`,
                    )}
                  </li>
                  <li>
                    {t(
                      '普通账户的利息、股息和资本利得按不交税算，真实情况会少一些。',
                      'Interest, dividends and capital gains in the non-registered account are treated as untaxed, so real results will be somewhat lower.',
                    )}
                  </li>
                  <li>{t('没算 CPP、OAS 退休金，也没算 OAS 回收。', 'CPP and OAS pensions and the OAS clawback are not included.')}</li>
                </ul>
              </section>
            </>
          )}
        </main>
      </div>
    </div>
  )
}
