import { useEffect, useState } from 'react'
import { format } from 'date-fns'
import pb, { C } from '../lib/pb'
import { fmtKES, r2 } from '../lib/utils'

export default function MoneyPositionCard({ shop }) {
  const [data, setData] = useState(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (!shop?.id) return
    let cancelled = false
    setData(null)
    setFailed(false)
    const byShop = `shop_id="${shop.id}"`
    const get = (name, filter) => pb.collection(name).getFullList({ filter, requestKey: null })
    Promise.all([
      get(C.SALES, byShop + ' && (payment_status="pending" || payment_status="partial") && status!="voided"'),
      get('bs_payments', byShop),
      get(C.INV_MOVEMENTS, byShop + ' && funding_source="payable"'),
      get('bs_supplier_payments', byShop),
      get(C.EXPENSE_CATS, byShop),
      get(C.EXPENSES, byShop),
    ]).then(([sales, payments, moves, supplierPays, cats, expenses]) => {
      if (cancelled) return
      const paid = {}
      payments.forEach(p => { paid[p.sale_id] = r2((paid[p.sale_id] || 0) + (Number(p.amount_kes) || 0)) })
      let receivable = 0
      const debtors = new Set()
      sales.forEach(s => {
        if (!s.customer_id) return
        const balance = r2((Number(s.total_kes) || 0) - (paid[s.id] || 0))
        if (balance <= 0.005) return
        receivable = r2(receivable + balance)
        debtors.add(s.customer_id)
      })
      const bought = moves.reduce((a, m) => a + Math.abs(m.qty || 0) * (m.cost_per_unit || 0), 0)
      const settled = supplierPays.reduce((a, p) => a + (Number(p.amount_kes) || 0), 0)
      const month = format(new Date(), 'yyyy-MM')
      const budgeted = cats.filter(c => Number(c.monthly_budget_kes) > 0)
      const alerts = budgeted.map(c => {
        const spent = expenses
          .filter(e => e.category_id === c.id && String(e.expense_date || '').slice(0, 7) === month)
          .reduce((a, e) => a + (Number(e.amount_kes) || 0), 0)
        return { id: c.id, name: c.name, pct: Math.round(spent * 100 / Number(c.monthly_budget_kes)) }
      }).filter(x => x.pct >= 80).sort((a, b) => b.pct - a.pct)
      setData({ receivable, debtors: debtors.size, payable: r2(bought - settled), alerts, budgetCount: budgeted.length })
    }).catch(err => {
      console.warn('money position load failed', err)
      if (!cancelled) setFailed(true)
    })
    return () => { cancelled = true }
  }, [shop?.id])

  const tile = { background: '#faf7f5', borderRadius: 12, padding: '12px 14px' }
  const label = { fontSize: 12, color: '#6b4050' }
  const big = color => ({ fontFamily: 'Playfair Display,serif', fontSize: 20, fontWeight: 700, color })
  const net = data ? r2(data.receivable - data.payable) : 0

  return (
    <div className="card" style={{ marginBottom: 20 }}>
      <h3 style={{ fontFamily: 'Playfair Display,serif', fontSize: 18, color: '#3d1020', margin: '0 0 12px' }}>Money position today</h3>
      {failed && <div style={label}>Could not load. Refresh the page to try again.</div>}
      {!failed && !data && <div style={label}>Loading...</div>}
      {!failed && data && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(190px,1fr))', gap: 12 }}>
          <div style={tile}>
            <div style={label}>Customers owe you</div>
            <div style={big('#059669')}>{fmtKES(data.receivable)}</div>
            <div style={label}>{data.debtors} customer{data.debtors === 1 ? '' : 's'}</div>
          </div>
          <div style={tile}>
            <div style={label}>You owe suppliers</div>
            <div style={big('#d97706')}>{fmtKES(data.payable)}</div>
            <div style={label}>Stock taken on credit, less payments</div>
          </div>
          <div style={tile}>
            <div style={label}>Difference</div>
            <div style={big(net < 0 ? '#dc2626' : '#059669')}>{fmtKES(Math.abs(net))}</div>
            <div style={label}>{net < 0 ? 'You owe more than you are owed' : 'In your favour'}</div>
          </div>
          <div style={tile}>
            <div style={label}>Budgets this month</div>
            {data.alerts.length === 0
              ? <div style={big('#059669')}>{data.budgetCount ? 'On track' : 'None set'}</div>
              : data.alerts.slice(0, 3).map(a => <div key={a.id} style={{ fontWeight: 700, color: a.pct >= 100 ? '#dc2626' : '#d97706' }}>{a.name}: {a.pct}% used</div>)}
          </div>
        </div>
      )}
    </div>
  )
}