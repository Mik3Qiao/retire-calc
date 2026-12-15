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
import { earliestRetirement, requiredSavings, rrspRoomInYear, simulateLife, tfsaLimitInYear } from './calc.js'
import { PROVINCES, RRSP_LIMIT, START_YEAR, TAX_YEAR, TFSA_LIMIT, taxInYear } from './tax.js'
import { compact, parseAmount } from './format.js'
import './App.css'

const money = (n) =>
  n.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 })

const short = (n) => {
  const a = Math.abs(n)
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

function NumberInput({ value, onChange, money }) {
  const [text, setText] = useState(null) // null = 没在编辑，显示格式化后的值
  const shown = text ?? (money ? compact(value) : String(value))
  return (
    <input
      type="text"
      inputMode="decimal"
      value={shown}
      onFocus={(e) => {
        setText(String(value))
        requestAnimationFrame(() => e.target.select())
      }}
      onChange={(e) => {
        setText(e.target.value)
        const n = parseAmount(e.target.value)
        if (n !== null) onChange(n)
      }}
      onBlur={() => setText(null)}
      onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
    />
  )
}

function Slider({ label, value, onChange, min, max, step, format, unit, hint, money = false }) {
  const p = ((value - min) / (max - min)) * 100
  return (
    <div className="slider">
      <div className="slider-head">
        <span>{label}</span>
        <div className="slider-value">
          <NumberInput value={value} onChange={onChange} money={money} />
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
      {r.working && r.raw.rrspC !== undefined && (
        <div className="tip-row muted">
          存入 RRSP {short(r.raw.rrspC)} · TFSA {short(r.raw.tfsaC)} · 普通 {short(r.raw.toNonreg)}
        </div>
      )}
      {!r.working && r.raw.spendMonthly > 0 && (
        <div className="tip-row muted">
          每月花 {money(r.raw.spendMonthly)}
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
      inflation: inflation / 100,
      annualReturn: annualReturn / 100,
    }),
    [age, lifeExpectancy, tfsa, rrsp, nonreg, salary, salaryGrowth, province, spendWorking, spendRetired, rrspContrib, tfsaContrib, inflation, annualReturn],
  )

  // 第一年（2027）实际能存多少：RRSP 不超过工资 18% 和上限，TFSA 不超过 $7,500
  const rrspRoom = rrspRoomInYear(salary, 0, 0)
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
    return { savings, needNow, earliest, retireAge, sim, atRetire, chart }
  }, [valid, base, planAge, lifeExpectancy, age, spendRetired])

  const yearOf = (a) => START_YEAR + (a - age)
  const todayDollars = (amount, a) => amount / Math.pow(1 + inflation / 100, a - age)

  return (
    <div className="page">
      <header className="hero">
        <div className="eyebrow">Retirement Calculator · Canada</div>
        <h1>When can I retire?</h1>
        <p>填上本金、工资、省份和 RRSP / TFSA，自动算税，看你最早几岁可以不用工作。</p>
      </header>

      <div className="layout">
        <aside className="panel inputs">
          <h2>你的情况</h2>
          <Slider label="现在年龄" value={age} onChange={setAge} min={18} max={80} step={1} format={(v) => `${v}`} unit="岁" />
          <Slider label="税前年薪" value={salary} onChange={setSalary} min={0} max={400000} step={1000} format={short} money unit="$/年" />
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
          <Slider label="退休前每月花" value={spendWorking} onChange={setSpendWorking} min={0} max={20000} step={100} format={short} money unit="$/月" />
          <Slider label="退休后每月花" value={spendRetired} onChange={setSpendRetired} min={500} max={20000} step={100} format={short} money unit="$/月" />
          <p className="muted hint">都按今天的钱填，以后会随通胀自动上涨。</p>

          <h2 className="sub">现在的钱</h2>
          <Slider label="TFSA" value={tfsa} onChange={setTfsa} min={0} max={1000000} step={5000} format={short} money unit="$" />
          <Slider label="RRSP" value={rrsp} onChange={setRrsp} min={0} max={2000000} step={5000} format={short} money unit="$" />
          <Slider label="普通账户" value={nonreg} onChange={setNonreg} min={0} max={3000000} step={10000} format={short} money unit="$" />

          <h2 className="sub">每年存入</h2>
          <Slider
            label="RRSP"
            value={rrspContrib}
            onChange={setRrspContrib}
            min={0}
            max={RRSP_LIMIT}
            step={500}
            format={short} money
            unit="$/年"
            hint={`你的上限 ${short(rrspRoom)}`}
          />
          <Slider
            label="TFSA"
            value={tfsaContrib}
            onChange={setTfsaContrib}
            min={0}
            max={TFSA_LIMIT}
            step={500}
            format={short} money
            unit="$/年"
            hint={`${START_YEAR} 上限 ${short(TFSA_LIMIT)}`}
          />
          {(rrspContrib > rrspRoom || tfsaContrib > TFSA_LIMIT) && (
            <p className="hint warn">超过上限的部分不算，只按上限存。</p>
          )}
          <p className="muted hint">RRSP 存的钱会从应税收入里减掉。剩下的钱自动进普通账户。</p>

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

              <TaxCard salary={salary} province={province} rrspC={rrspC} tfsaC={tfsaC} spendWorking={spendWorking} />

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
                            <td>{money(r.spendMonthly)}</td>
                            <td className={r.working ? 'good-t' : ''}>
                              {r.working ? `+${money(r.rrspC)}` : r.rrspGross > 0 ? `−${money(r.rrspGross)}` : '—'}
                            </td>
                            <td className={r.working ? 'good-t' : 'bad-t'}>
                              {r.working ? money(r.taxSaved) : r.rrspTax > 0 ? money(r.rrspTax) : '—'}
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
