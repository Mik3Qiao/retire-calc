import { useMemo, useState } from 'react'
import {
  Area,
  ComposedChart,
  CartesianGrid,
  Legend,
  Line,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { earliestRetirement, requiredSavings, simulateLife } from './calc.js'
import { PROVINCES, TAX_YEAR, incomeTax } from './tax.js'
import './App.css'

const money = (n) =>
  n.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 })

const short = (n) => {
  const a = Math.abs(n)
  if (a >= 1e6) return `$${(n / 1e6).toFixed(a >= 1e7 ? 0 : 1)}M`
  if (a >= 1e3) return `$${Math.round(n / 1e3)}K`
  return `$${Math.round(n)}`
}

const pct = (n) => `${(n * 100).toFixed(1)}%`

function Slider({ label, value, onChange, min, max, step, format, unit }) {
  const p = ((value - min) / (max - min)) * 100
  return (
    <div className="slider">
      <div className="slider-head">
        <span>{label}</span>
        <div className="slider-value">
          <input
            type="number"
            value={value}
            step={step}
            onChange={(e) => onChange(e.target.value === '' ? 0 : Number(e.target.value))}
          />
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
        {r.age} 岁 <span className={`tag ${r.working ? 'work' : 'rest'}`}>{r.working ? '工作中' : '退休'}</span>
      </div>
      <div className="tip-row">
        <i className="dot have" /> 你的本金 <b>{money(r.balance)}</b>
      </div>
      {r.required > 0 && (
        <div className="tip-row">
          <i className="dot need" /> 退休需要 <b>{money(r.required)}</b>
        </div>
      )}
      {r.working && <div className="tip-row muted">税后收入 {money(r.net)} / 年</div>}
      {r.spendMonthly > 0 && <div className="tip-row muted">每月花费 {money(r.spendMonthly)}</div>}
    </div>
  )
}

function TaxCard({ tax, spendWorking, province }) {
  const parts = [
    { key: 'net', label: '到手', value: tax.net, cls: 'c-net' },
    { key: 'federal', label: '联邦税', value: tax.federal, cls: 'c-fed' },
    { key: 'provincial', label: '省税', value: tax.provincial, cls: 'c-prov' },
    { key: 'pension', label: province === 'QC' ? 'QPP' : 'CPP', value: tax.pension, cls: 'c-cpp' },
    { key: 'ei', label: province === 'QC' ? 'EI + QPIP' : 'EI', value: tax.ei, cls: 'c-ei' },
  ]
  const yearlySave = tax.net - spendWorking * 12
  return (
    <section className="panel">
      <div className="chart-head">
        <h2>所得税计算（{TAX_YEAR}，{PROVINCES[province].name}）</h2>
        <span className="muted">平均税率 {pct(tax.avgRate)}</span>
      </div>
      {tax.gross > 0 && (
        <div className="taxbar">
          {parts.map((x) => (
            <div key={x.key} className={x.cls} style={{ width: `${(x.value / tax.gross) * 100}%` }} title={`${x.label} ${money(x.value)}`} />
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
          <span className="muted">每月到手</span>
          <b>{money(tax.net / 12)}</b>
        </div>
        <div>
          <span className="muted">每年能存</span>
          <b className={yearlySave >= 0 ? 'good-t' : 'bad-t'}>{money(yearlySave)}</b>
        </div>
      </div>
    </section>
  )
}

export default function App() {
  const [age, setAge] = useState(35)
  const [savings, setSavings] = useState(200000)
  const [salary, setSalary] = useState(120000)
  const [province, setProvince] = useState('BC')
  const [spendWorking, setSpendWorking] = useState(5000)
  const [spendRetired, setSpendRetired] = useState(4000)
  const [lifeExpectancy, setLifeExpectancy] = useState(85)
  const [inflation, setInflation] = useState(2)
  const [annualReturn, setAnnualReturn] = useState(8)
  const [salaryGrowth, setSalaryGrowth] = useState(2)
  const [planAge, setPlanAge] = useState(null) // null = 用最早可退休年龄
  const [showTable, setShowTable] = useState(false)

  const valid = spendWorking >= 0 && spendRetired > 0 && lifeExpectancy > age && age >= 0

  const base = useMemo(
    () => ({
      age,
      lifeExpectancy,
      savings,
      salary,
      salaryGrowth: salaryGrowth / 100,
      province,
      spendWorking,
      spendRetired,
      inflation: inflation / 100,
      annualReturn: annualReturn / 100,
    }),
    [age, lifeExpectancy, savings, salary, salaryGrowth, province, spendWorking, spendRetired, inflation, annualReturn],
  )

  const tax = useMemo(() => incomeTax(salary, province), [salary, province])

  const result = useMemo(() => {
    if (!valid) return null
    const needNow = requiredSavings({ ...base, monthlySpend: spendRetired }).total
    const earliest = earliestRetirement(base)
    const retireAge =
      planAge === null ? earliest?.age ?? lifeExpectancy : Math.max(age, Math.min(lifeExpectancy, planAge))
    const sim = simulateLife({ ...base, retireAge })
    const atRetire = sim.rows.find((r) => r.age === retireAge) ?? sim.rows.at(-1)
    return { needNow, earliest, retireAge, sim, atRetire }
  }, [valid, base, planAge, lifeExpectancy])

  const yearOf = (a) => TAX_YEAR + (a - age)
  const todayDollars = (amount, a) => amount / Math.pow(1 + inflation / 100, a - age)

  return (
    <div className="page">
      <header className="hero">
        <div className="eyebrow">Retirement Calculator · Canada</div>
        <h1>When can I retire?</h1>
        <p>填上本金、工资和省份，自动算税，看你最早几岁可以不用工作。</p>
      </header>

      <div className="layout">
        <aside className="panel inputs">
          <h2>你的情况</h2>
          <Slider label="现在年龄" value={age} onChange={setAge} min={18} max={80} step={1} format={(v) => `${v}`} unit="岁" />
          <Slider label="现在的本金" value={savings} onChange={setSavings} min={0} max={3000000} step={10000} format={short} unit="$" />
          <Slider label="税前年薪" value={salary} onChange={setSalary} min={0} max={400000} step={1000} format={short} unit="$/年" />
          <label className="select">
            <span>省份</span>
            <select value={province} onChange={(e) => setProvince(e.target.value)}>
              {Object.entries(PROVINCES).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.name}
                </option>
              ))}
            </select>
          </label>
          <Slider label="退休前每月花" value={spendWorking} onChange={setSpendWorking} min={0} max={20000} step={100} format={short} unit="$/月" />
          <Slider label="退休后每月花" value={spendRetired} onChange={setSpendRetired} min={500} max={20000} step={100} format={short} unit="$/月" />
          <p className="muted hint">都按今天的钱填，以后会随通胀自动上涨。</p>

          <h2 className="sub">假设</h2>
          <Slider label="活到" value={lifeExpectancy} onChange={setLifeExpectancy} min={60} max={110} step={1} format={(v) => `${v}`} unit="岁" />
          <Slider label="通胀率" value={inflation} onChange={setInflation} min={0} max={8} step={0.1} format={(v) => `${v}%`} unit="%/年" />
          <Slider label="投资年回报率" value={annualReturn} onChange={setAnnualReturn} min={0} max={15} step={0.1} format={(v) => `${v}%`} unit="%/年" />
          <Slider label="工资年涨幅" value={salaryGrowth} onChange={setSalaryGrowth} min={0} max={8} step={0.1} format={(v) => `${v}%`} unit="%/年" />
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
                      <div className="stat-big bad-t">来不及</div>
                      <div className="stat-note">活到 {lifeExpectancy} 岁前都不够</div>
                    </>
                  )}
                </div>
                <div className="stat panel">
                  <div className="stat-label">那时你会有</div>
                  <div className="stat-big accent">{result.earliest ? money(result.earliest.balanceAtRetire) : '—'}</div>
                  <div className="stat-note">
                    {result.earliest && `相当于今天的 ${money(todayDollars(result.earliest.balanceAtRetire, result.earliest.age))}`}
                  </div>
                </div>
                <div className="stat panel">
                  <div className="stat-label">今天就退休需要</div>
                  <div className="stat-big">{money(result.needNow)}</div>
                  <div className="stat-note">
                    现在有 {short(savings)}，{savings >= result.needNow ? '已经够了' : `还差 ${short(result.needNow - savings)}`}
                  </div>
                </div>
              </section>

              <TaxCard tax={tax} spendWorking={spendWorking} province={province} />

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
                    <b>{money(result.atRetire.balance)}</b>
                  </div>
                  <div>
                    <span className="muted">那时需要</span>
                    <b>{money(result.atRetire.required)}</b>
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
              </section>

              <section className="panel">
                <div className="chart-head">
                  <h2>本金随年龄的变化</h2>
                  <span className="muted">鼠标移到图上看每一年</span>
                </div>
                <div className="chart">
                  <ResponsiveContainer width="100%" height={340}>
                    <ComposedChart data={result.sim.rows} margin={{ top: 16, right: 16, left: 0, bottom: 0 }}>
                      <defs>
                        <linearGradient id="gHave" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="var(--accent)" stopOpacity={0.4} />
                          <stop offset="100%" stopColor="var(--accent)" stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <ReferenceArea x1={age} x2={result.retireAge} fill="var(--work)" fillOpacity={0.08} />
                      <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
                      <XAxis dataKey="age" type="number" domain={[age, lifeExpectancy]} stroke="var(--muted)" tickLine={false} axisLine={false} fontSize={12} />
                      <YAxis tickFormatter={short} stroke="var(--muted)" tickLine={false} axisLine={false} fontSize={12} width={60} />
                      <Tooltip content={<ChartTooltip />} />
                      <Legend formatter={(v) => (v === 'balance' ? '你的本金' : '退休需要的本金')} wrapperStyle={{ fontSize: 13 }} />
                      <ReferenceLine x={result.retireAge} stroke="var(--work)" strokeDasharray="4 4"
                        label={{ value: `${result.retireAge} 岁退休`, fill: 'var(--work)', fontSize: 12, position: 'insideTopLeft' }} />
                      {result.sim.runOutAge !== null && (
                        <ReferenceLine x={Math.ceil(result.sim.runOutAge)} stroke="var(--bad)" strokeDasharray="4 4"
                          label={{ value: '钱用完', fill: 'var(--bad)', fontSize: 12, position: 'insideTopRight' }} />
                      )}
                      <Area type="monotone" dataKey="balance" stroke="var(--accent)" strokeWidth={2.5} fill="url(#gHave)" />
                      <Line type="monotone" dataKey="required" stroke="var(--have)" strokeWidth={2} strokeDasharray="6 4" dot={false} />
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
                <p className="muted note">两条线相交的地方，就是最早可以退休的年龄。阴影部分是工作的年份。</p>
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
                          <th>年初本金</th>
                          <th>税后收入</th>
                          <th>每月花费</th>
                          <th>当年存入/取出</th>
                        </tr>
                      </thead>
                      <tbody>
                        {result.sim.rows.slice(0, -1).map((r) => (
                          <tr key={r.age} className={r.age === result.retireAge ? 'mark' : ''}>
                            <td>{r.age}</td>
                            <td>{yearOf(r.age)}</td>
                            <td>{r.working ? '工作' : '退休'}</td>
                            <td className={r.balance === 0 ? 'bad-t' : ''}>{money(r.balance)}</td>
                            <td>{r.working ? money(r.net) : '—'}</td>
                            <td>{money(r.spendMonthly)}</td>
                            <td className={r.saved >= 0 ? 'good-t' : 'bad-t'}>{money(r.saved)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              <p className="muted footnote">
                税按 {TAX_YEAR} 年规则估算（单身、只有工资、不含 RRSP 等抵扣），以后的税档假设随通胀上调。
                退休后取的钱按不用交税算（比如 TFSA）。没算 CPP/OAS 退休金。
              </p>
            </>
          )}
        </main>
      </div>
    </div>
  )
}
