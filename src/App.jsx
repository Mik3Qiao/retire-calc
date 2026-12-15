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
import { earliestRetirement, requiredSavings, rrspRoomInYear, shortfall, simulateLife, tfsaLimitInYear } from './calc.js'
import { PROVINCES, RRSP_LIMIT, START_YEAR, TAX_YEAR, TFSA_LIMIT, taxInYear } from './tax.js'
import NumberInput from './NumberInput.jsx'
import Nav from './Nav.jsx'
import Help from './Help.jsx'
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

const ACCOUNTS = [
  { key: 'tfsa', label: 'TFSA', color: 'var(--good)' },
  { key: 'rrsp', label: 'RRSP', color: 'var(--accent)' },
  { key: 'nonreg', label: '普通账户', color: 'var(--have)' },
]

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
  if (!active || !payload?.length) return null
  const r = payload[0].payload
  return (
    <div className="tip">
      <div className="tip-title">
        {r.age} 岁 · {r.year}
        <span className={`tag ${r.working ? 'work' : 'rest'}`}>{r.working ? '工作中' : '退休'}</span>
      </div>
      {ACCOUNTS.map((a) => (
        <div className="tip-row" key={a.key}>
          <i className="dot" style={{ background: a.color }} /> {a.label} <b>{money(r.raw[a.key])}</b>
        </div>
      ))}
      <div className="tip-row tip-total">
        合计 <b>{money(r.raw.total)}</b>
      </div>
      {r.raw.infl > 1.001 && <div className="tip-row muted">≈ 今天的 {money(r.raw.total / r.raw.infl)}</div>}
      {r.working && r.raw.rrspC !== undefined && (
        <div className="tip-row muted">
          存入 RRSP {short(r.raw.rrspC)} · TFSA {short(r.raw.tfsaC)} · 普通 {short(r.raw.toNonreg)}
        </div>
      )}
      {!r.working && r.raw.spendMonthly > 0 && (
        <div className="tip-row muted">
          每月花 {money(r.raw.spendMonthly)}
          {r.raw.infl > 1.001 && `（≈ 今天的 ${money(r.raw.spendMonthly / r.raw.infl)}）`}
          {r.raw.rrspTax > 0 && ` · RRSP 交税 ${short(r.raw.rrspTax)}`}
        </div>
      )}
    </div>
  )
}

function TaxCard({ salary, province, rrspC, tfsaC, spendWorking }) {
  const tax = taxInYear(salary, province, 1, { deduction: rrspC })
  const noRrsp = taxInYear(salary, province, 1)
  const saved = tax.net - noRrsp.net
  const parts = [
    { key: 'net', label: '到手', value: tax.net, cls: 'c-net' },
    { key: 'federal', label: '联邦税', value: tax.federal, cls: 'c-fed' },
    { key: 'provincial', label: '省税', value: tax.provincial, cls: 'c-prov' },
    { key: 'pension', label: province === 'QC' ? 'QPP' : 'CPP', value: tax.pension, cls: 'c-cpp' },
    { key: 'ei', label: province === 'QC' ? 'EI + QPIP' : 'EI', value: tax.ei, cls: 'c-ei' },
  ]
  const free = tax.net - spendWorking * 12
  const toNonreg = free - rrspC - tfsaC
  return (
    <section className="panel">
      <div className="chart-head">
        <h2>所得税计算（{TAX_YEAR} 税表，{PROVINCES[province].name}）</h2>
        <span className="muted">平均税率 {pct(tax.avgRate)}</span>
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
          <span className="muted">应税收入（减掉 RRSP 后）</span>
          <b>{money(tax.taxable)}</b>
        </div>
        <div>
          <span className="muted">RRSP 帮你省税</span>
          <b className="good-t">{money(saved)}</b>
        </div>
        <div>
          <span className="muted">每月到手</span>
          <b>{money(tax.net / 12)}</b>
        </div>
      </div>
      <div className="taxsum">
        <div>
          <span className="muted">每年存进 RRSP</span>
          <b>{money(rrspC)}</b>
        </div>
        <div>
          <span className="muted">每年存进 TFSA</span>
          <b>{money(tfsaC)}</b>
        </div>
        <div>
          <span className="muted">剩下进普通账户</span>
          <b className={toNonreg >= 0 ? 'good-t' : 'bad-t'}>{money(toNonreg)}</b>
        </div>
      </div>
    </section>
  )
}

function AccountSplit({ row }) {
  return (
    <div className="split">
      {ACCOUNTS.map((a) => (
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
    return { savings, needNow, earliest, retireAge, sim, atRetire, chart, gap }
  }, [valid, base, planAge, lifeExpectancy, age, spendRetired])

  const yearOf = (a) => START_YEAR + (a - age)
  const todayDollars = (amount, a) => amount / Math.pow(1 + inflation / 100, a - age)
  // 今天的钱到某个年龄变成多少（用在提示里）
  const grown = (amount, a) => amount * Math.pow(1 + inflation / 100, Math.max(0, a - age))
  const retireAt = result?.retireAge ?? 65
  const tips = {
    spendWorking:
      `按今天的钱填，每年随通胀（${inflation}%）上涨。\n` +
      `明年：${money(grown(spendWorking, age + 1))}/月\n` +
      `${retireAt} 岁退休前一年：${money(grown(spendWorking, retireAt - 1))}/月\n` +
      `用来算工作时每年能存多少。`,
    spendRetired:
      `按今天的钱填，每年随通胀（${inflation}%）上涨，所以明年不是还花 ${money(spendRetired)}。\n` +
      `明年：${money(grown(spendRetired, age + 1))}/月\n` +
      `${retireAt} 岁退休时：${money(grown(spendRetired, retireAt))}/月\n` +
      `${lifeExpectancy} 岁时：${money(grown(spendRetired, lifeExpectancy))}/月\n` +
      `这是到手要花的钱。从 RRSP 取钱要交的税另外算。`,
    salary: `今年的税前年薪。每年按"工资年涨幅"上涨。税按 ${TAX_YEAR} 年税表算，以后的税档随通胀上调。`,
    inflation: `每年东西贵多少。花费、TFSA / RRSP 上限、税档都按这个涨。加拿大央行的目标是 2%。`,
    annualReturn: `三个账户每年平均涨多少（扣掉费用后）。股票为主的长期平均大约 6–8%，这里每年都按同一个数算，没有大跌大涨。`,
    salaryGrowth: `每年加薪多少。和通胀一样（2%）表示实际购买力不变。`,
    lifeExpectancy: `钱要撑到几岁。活得比这个久，钱就不够，所以宁可填大一点。`,
    province: simple
      ? `退休后从 RRSP 取钱算收入，要按省份交税，所以要多取一些才够花。RRSP 是 0 的话，省份没有影响。`
      : `用来算工资的省税，和退休后从 RRSP 取钱要交的税。`,
    rrspContrib: simple
      ? `每年存进 RRSP 多少（今天的钱，随通胀涨）。不超过当年上限（${START_YEAR} 年 ${money(RRSP_LIMIT)}）。简单模式不算工资，所以不算 RRSP 省的税；退休后取出来仍然要交税。`
      : `每年存进 RRSP 多少（今天的钱，随通胀涨）。最多存上一年工资的 18%，${START_YEAR} 年不超过 ${money(RRSP_LIMIT)}。存的钱从应税收入里减掉，所以能省税。`,
    tfsaContrib: `每年存进 TFSA 多少。${START_YEAR} 年上限 ${money(TFSA_LIMIT)}，以后随通胀涨，取整到 $500。里面赚的钱和取出来都不交税。`,
    nonregContrib: `每年存进普通（非注册）账户多少（今天的钱，随通胀涨）。滑块到 $150K，手动输入最多 $1M。这里按投资收益不交税简化。`,
  }

  return (
    <div className="page">
      <Nav active="retire" />
      <header className="hero">
        <div className="eyebrow">Retirement Calculator · Canada</div>
        <h1>When can I retire?</h1>
        <p>填上本金、工资、省份和 RRSP / TFSA，自动算税，看你最早几岁可以不用工作。</p>
      </header>

      <div className="layout">
        <aside className="panel inputs">
          <div className="mode-switch" role="tablist" aria-label="计算模式">
            <button role="tab" aria-selected={!simple} className={!simple ? 'on' : ''} onClick={() => setMode('detailed')}>
              详细模式
            </button>
            <button role="tab" aria-selected={simple} className={simple ? 'on' : ''} onClick={() => setMode('simple')}>
              简单模式
            </button>
          </div>
          <p className="muted hint mode-desc">
            {simple ? '不算工资和税，直接填每年往每个账户存多少。' : '按工资和省份算税，剩下的钱自动存。'}
          </p>

          <h2>你的情况</h2>
          <Slider label="现在年龄" value={age} onChange={setAge} min={18} max={80} step={1} format={(v) => `${v}`} unit="岁" />
          {!simple && (
            <Slider label="税前年薪" help={tips.salary} value={salary} onChange={setSalary} min={0} max={400000} step={1000} format={short} money unit="$/年" />
          )}
          <label className="select">
            <span>
              省份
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
            <Slider label="退休前每月花" help={tips.spendWorking} value={spendWorking} onChange={setSpendWorking} min={0} max={20000} step={100} format={short} money unit="$/月" />
          )}
          <Slider label="退休后每月花" help={tips.spendRetired} value={spendRetired} onChange={setSpendRetired} min={500} max={20000} step={100} format={short} money unit="$/月" />
          <p className="muted hint">按今天的钱填，以后每年随通胀上涨。点 ? 看具体数字。</p>

          <h2 className="sub">现在的钱</h2>
          <Slider label="TFSA" value={tfsa} onChange={setTfsa} min={0} max={1000000} step={5000} format={short} money unit="$" />
          <Slider label="RRSP" value={rrsp} onChange={setRrsp} min={0} max={2000000} step={5000} format={short} money unit="$" />
          <Slider label="普通账户" value={nonreg} onChange={setNonreg} min={0} max={3000000} step={10000} format={short} money unit="$" />
          <div className="total-row">
            <span>现在总资产</span>
            <b>{money(tfsa + rrsp + nonreg)}</b>
          </div>

          <h2 className="sub">每年存入</h2>
          <Slider
            label="RRSP"
            help={tips.rrspContrib}
            value={rrspContrib}
            onChange={setRrspContrib}
            min={0}
            max={RRSP_LIMIT}
            step={500}
            format={short} money
            unit="$/年"
            hint={simple ? `${START_YEAR} 上限 ${short(RRSP_LIMIT)}` : `你的上限 ${short(rrspRoom)}`}
          />
          <Slider
            label="TFSA"
            help={tips.tfsaContrib}
            value={tfsaContrib}
            onChange={setTfsaContrib}
            min={0}
            max={TFSA_LIMIT}
            step={500}
            format={short} money
            unit="$/年"
            hint={`${START_YEAR} 上限 ${short(TFSA_LIMIT)}`}
          />
          {simple && (
            <Slider
              label="普通账户"
              help={tips.nonregContrib}
              value={nonregContrib}
              onChange={setNonregContrib}
              min={0}
              max={150000}
              inputMax={1000000}
              step={500}
              format={short}
              money
              unit="$/年"
            />
          )}
          {(rrspContrib > rrspRoom || tfsaContrib > TFSA_LIMIT) && (
            <p className="hint warn">超过上限的部分不算，只按上限存。</p>
          )}
          <p className="muted hint">
            {simple
              ? `一年一共存 ${money(Math.min(rrspContrib, rrspRoom) + Math.min(tfsaContrib, TFSA_LIMIT) + nonregContrib)}，以后每年随通胀涨。`
              : 'RRSP 存的钱会从应税收入里减掉。剩下的钱自动进普通账户。'}
          </p>

          <h2 className="sub">假设</h2>
          <Slider label="活到" help={tips.lifeExpectancy} value={lifeExpectancy} onChange={setLifeExpectancy} min={60} max={110} step={1} format={(v) => `${v}`} unit="岁" />
          <Slider label="通胀率" help={tips.inflation} value={inflation} onChange={setInflation} min={0} max={8} step={0.1} format={(v) => `${v}%`} unit="%/年" />
          <Slider label="投资年回报率" help={tips.annualReturn} value={annualReturn} onChange={setAnnualReturn} min={0} max={40} step={0.1} format={(v) => `${v}%`} unit="%/年" />
          {annualReturn > 15 && (
            <p className="hint warn">每年 {annualReturn}% 连续几十年非常少见，算出来的退休年龄会偏乐观。</p>
          )}
          {!simple && (
            <Slider label="工资年涨幅" help={tips.salaryGrowth} value={salaryGrowth} onChange={setSalaryGrowth} min={0} max={8} step={0.1} format={(v) => `${v}%`} unit="%/年" />
          )}
        </aside>

        <main className="content">
          {!result ? (
            <div className="panel empty">活到的年龄要大于现在年龄。</div>
          ) : (
            <>
              <section className="stats three">
                <div className="stat panel highlight">
                  <div className="stat-label">最早可以退休</div>
                  {result.earliest ? (
                    <>
                      <div className="stat-big">{result.earliest.age} 岁</div>
                      <div className="stat-note">
                        {result.earliest.age === age
                          ? '现在就可以 🎉'
                          : `再工作 ${result.earliest.age - age} 年 · ${yearOf(result.earliest.age)} 年`}
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="stat-big">来不及</div>
                      <div className="stat-note">活到 {lifeExpectancy} 岁前都不够</div>
                    </>
                  )}
                </div>
                <div className="stat panel">
                  <div className="stat-label">那时你会有</div>
                  <div className="stat-big accent">{result.earliest ? money(result.earliest.row.total) : '—'}</div>
                  <div className="stat-note">
                    {result.earliest && `相当于今天的 ${money(todayDollars(result.earliest.row.total, result.earliest.age))}`}
                  </div>
                </div>
                <div className="stat panel">
                  <div className="stat-label">今天就退休需要</div>
                  <div className="stat-big">{money(result.needNow)}</div>
                  <div className="stat-note">
                    按全在 TFSA 算 · 现在有 {short(result.savings)}
                  </div>
                </div>
              </section>

              {!simple && <TaxCard salary={salary} province={province} rrspC={rrspC} tfsaC={tfsaC} spendWorking={spendWorking} />}

              <section className="panel">
                <div className="plan-head">
                  <h2>我打算几岁退休</h2>
                  <button className={`chip ${planAge === null ? 'on' : ''}`} onClick={() => setPlanAge(null)}>
                    用最早年龄
                  </button>
                </div>
                <Slider
                  label="退休年龄"
                  value={result.retireAge}
                  onChange={(v) => setPlanAge(Math.max(age, Math.min(lifeExpectancy, v)))}
                  min={age}
                  max={lifeExpectancy}
                  step={1}
                  format={(v) => `${v}`}
                  unit="岁"
                />
                <div className="plan-stats">
                  <div>
                    <span className="muted">{result.retireAge} 岁退休时有</span>
                    <b>{money(result.atRetire.total)}</b>
                  </div>
                  <div>
                    <span className="muted">相当于今天的</span>
                    <b>{money(todayDollars(result.atRetire.total, result.retireAge))}</b>
                  </div>
                  <div>
                    <span className="muted">结果</span>
                    {result.sim.runOutAge === null ? (
                      <b className="good-t">够用到 {lifeExpectancy} 岁</b>
                    ) : (
                      <b className="bad-t">{Math.floor(result.sim.runOutAge)} 岁钱用完</b>
                    )}
                  </div>
                </div>
                <AccountSplit row={result.atRetire} />
                {result.gap && (
                  <div className="gap-box">
                    <div className="gap-title">
                      想在 <b>{result.retireAge} 岁</b>退休，还差：
                      <Help
                        text={`两种补法，选一种就够：\n· 今天一次性多存这么多，之后照常存，就能撑到 ${lifeExpectancy} 岁。\n· 或者到 ${result.retireAge} 岁那年，账户里要比现在的计划多这么多。\n越早补越少，因为钱有时间涨。`}
                      />
                    </div>
                    <div className="gap-grid">
                      <div>
                        <span className="muted">现在一次性多存</span>
                        <b className="bad-t">{result.gap.now == null ? '—' : money(result.gap.now)}</b>
                        <span className="muted small">
                          总资产要从 {short(result.savings)} 变成 {result.gap.now == null ? '—' : short(result.savings + result.gap.now)}
                        </span>
                      </div>
                      <div>
                        <span className="muted">或者到 {result.retireAge} 岁时还差</span>
                        <b className="bad-t">{result.gap.atRetire == null ? '—' : money(result.gap.atRetire)}</b>
                        <span className="muted small">
                          {result.gap.atRetire != null && `≈ 今天的 ${money(todayDollars(result.gap.atRetire, result.retireAge))} · `}
                          那时一共要有 {result.gap.atRetire == null ? '—' : short(result.atRetire.total + result.gap.atRetire)}
                        </span>
                      </div>
                    </div>
                  </div>
                )}
              </section>

              <section className="panel">
                <div className="chart-head">
                  <h2>三个账户随年龄的变化</h2>
                  <span className="muted">鼠标移到图上看每一年</span>
                </div>
                <div className="chart">
                  <ResponsiveContainer width="100%" height={340}>
                    <ComposedChart data={result.chart} margin={{ top: 16, right: 16, left: 0, bottom: 0 }}>
                      <ReferenceArea x1={age} x2={result.retireAge} fill="var(--work)" fillOpacity={0.08} />
                      <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
                      <XAxis dataKey="age" type="number" domain={[age, lifeExpectancy]} stroke="var(--muted)" tickLine={false} axisLine={false} fontSize={12} />
                      <YAxis tickFormatter={short} stroke="var(--muted)" tickLine={false} axisLine={false} fontSize={12} width={60} />
                      <Tooltip content={<ChartTooltip />} />
                      <Legend formatter={(v) => ACCOUNTS.find((a) => a.key === v)?.label ?? v} wrapperStyle={{ fontSize: 13 }} />
                      <ReferenceLine x={result.retireAge} stroke="var(--work)" strokeDasharray="4 4"
                        label={{ value: `${result.retireAge} 岁退休`, fill: 'var(--work)', fontSize: 12, position: 'insideTopLeft' }} />
                      {result.sim.runOutAge !== null && (
                        <ReferenceLine x={Math.ceil(result.sim.runOutAge)} stroke="var(--bad)" strokeDasharray="4 4"
                          label={{ value: '钱用完', fill: 'var(--bad)', fontSize: 12, position: 'insideTopRight' }} />
                      )}
                      {ACCOUNTS.map((a) => (
                        <Area key={a.key} type="monotone" dataKey={a.key} stackId="1" stroke={a.color} strokeWidth={1.5} fill={a.color} fillOpacity={0.35} />
                      ))}
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
                <p className="muted note">阴影部分是工作的年份。退休后先花普通账户，再取 RRSP（要交税），最后用 TFSA。</p>
              </section>

              <section className="panel">
                <button className="toggle" onClick={() => setShowTable((s) => !s)}>
                  {showTable ? '▾ 收起逐年明细' : '▸ 查看逐年明细'}
                </button>
                {showTable && (
                  <div className="table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>年龄</th>
                          <th>年份</th>
                          <th>状态</th>
                          <th>TFSA</th>
                          <th>RRSP</th>
                          <th>普通账户</th>
                          <th>合计</th>
                          <th>每月花费</th>
                          <th>RRSP 存入 / 取出</th>
                          <th>省税 / 交税</th>
                        </tr>
                      </thead>
                      <tbody>
                        {result.sim.rows.slice(0, -1).map((r) => (
                          <tr key={r.age} className={r.age === result.retireAge ? 'mark' : ''}>
                            <td>{r.age}</td>
                            <td>{yearOf(r.age)}</td>
                            <td>{r.working ? '工作' : '退休'}</td>
                            <td>{money(r.tfsa)}</td>
                            <td>{money(r.rrsp)}</td>
                            <td className={r.nonreg < 0 ? 'bad-t' : ''}>{money(r.nonreg)}</td>
                            <td><b>{money(r.total)}</b></td>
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
                <h2>说明（Disclaimer）</h2>
                <ul>
                  <li>只是估算，不是理财或税务建议。重要决定请找持牌顾问。</li>
                  <li>
                    从 {START_YEAR} 年开始算。TFSA 每年上限 {money(TFSA_LIMIT)}（CRA 公布的 {START_YEAR} 年额度），以后按通胀上调，取整到 $500。
                    没算以前没用完的 TFSA 额度。
                  </li>
                  <li>
                    RRSP 每年最多存上一年工资的 18%，{START_YEAR} 年不超过 {money(RRSP_LIMIT)}，以后按通胀上调。
                    没算以前没用完的额度和公司退休金（Pension Adjustment）。你的真实额度在 CRA 的 Notice of Assessment 上。
                  </li>
                  <li>RRSP 存的钱从应税收入里减掉；退休后取出来要按收入交税。没算 RRIF 每年最少取款和 RRSP 取款时先扣的税。</li>
                  <li>税用 {TAX_YEAR} 年税表估算（单身、只有工资），以后的税档假设随通胀上调。</li>
                  <li>普通账户的利息、股息和资本利得按不交税算，真实情况会少一些。</li>
                  <li>没算 CPP、OAS 退休金，也没算 OAS 回收。</li>
                </ul>
              </section>
            </>
          )}
        </main>
      </div>
    </div>
  )
}
