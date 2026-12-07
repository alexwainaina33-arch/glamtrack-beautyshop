import { useRef } from 'react'
import { useReactToPrint } from 'react-to-print'
import pb from '../lib/pb'
import { fmtKES, fmtDateTime, paymentName } from '../lib/utils'
import { X, Printer, Send } from 'lucide-react'

export default function ReceiptModal({ sale, shop, onClose }) {
  const receiptRef = useRef()
  const handlePrint = useReactToPrint({ content: () => receiptRef.current })

  const items = (sale.items || []).map(i => ({
    ...i,
    name: i.name || i.product_name || '—',
    qty: i.qty || 1,
    unit_price: i.unit_price ?? i.unit_price_kes ?? 0,
  }))
  const subtotal = items.reduce((s, i) => s + i.unit_price * i.qty, 0)

  // FIN1d-2a: one VAT row per rate. Older sales have no line rate and keep one plain VAT row.
  const vatByRate = {}
  items.forEach(i => {
    if (i.vat_rate !== undefined && i.vat_rate !== null && Number(i.vat_amount_kes) > 0) vatByRate[Number(i.vat_rate)] = (vatByRate[Number(i.vat_rate)] || 0) + Number(i.vat_amount_kes)
  })
  const vatRows = Object.keys(vatByRate).map(k => ({ rate: Number(k), vat: vatByRate[k] })).sort((a, b) => a.rate - b.rate)
  const taxAmt = Number(sale.tax_amount_kes) || 0
  const vatIncluded = taxAmt > 0 && Math.abs((Number(sale.total_kes) || 0) - (subtotal - (Number(sale.discount_kes) || 0))) < 0.02

  // Logo: shown when the shop has one and has not switched it off (receipt_show_logo === false hides it)
  let logoUrl = null
  try {
    if (shop?.logo && shop?.receipt_show_logo !== false) logoUrl = pb.files.getUrl(shop, shop.logo)
  } catch { /* no logo on the receipt */ }

  // Footer: the message saved in the shop's settings, with the old wording as fallback
  const footerText = (shop?.receipt_footer || '').trim() || `Thank you for shopping at ${shop?.name}!`

  return (
    <div className="modal-overlay" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="modal" style={{ maxWidth: 480 }}>
        <div className="modal-header">
          <span className="modal-title">Receipt ✅</span>
          <button onClick={onClose} className="btn-ghost" style={{ padding: 8 }} aria-label="Close receipt"><X size={18} /></button>
        </div>
        <div className="modal-body">
          <div style={{ display: 'flex', gap: 10, marginBottom: 12 }}>
            <button className="btn-primary" onClick={handlePrint} style={{ flex: 1, justifyContent: 'center' }}>
              <Printer size={16} /> Print Receipt
            </button>
            <button className="btn-secondary" onClick={() => { onClose(); window.location.href = '/app/pos'; }} style={{ flex: 1, justifyContent: 'center' }}>
              New Sale
            </button>
          </div>

          {/* Digital receipt link — share via WhatsApp */}
          {sale.share_token && (
            <button
              onClick={() => {
                const receiptUrl = `${window.location.origin}/receipt/${sale.share_token}?token=${sale.share_token}`
                const custName = sale.customer?.name ? sale.customer.name.split(' ')[0] : 'there'
                const msg = [
                  `Hi ${custName}! 👋`,
                  ``,
                  `Thank you for shopping with *${shop?.name}*.`,
                  ``,
                  `🧾 Your digital receipt:`,
                  receiptUrl,
                  ``,
                  `_${shop?.name} · Powered by SalesTrack_`,
                ].join('\n')
                const phone = sale.customer?.phone?.replace(/[^0-9]/g, '')
                const waUrl = phone
                  ? `https://wa.me/${phone}?text=${encodeURIComponent(msg)}`
                  : `https://wa.me/?text=${encodeURIComponent(msg)}`
                window.open(waUrl, '_blank')
              }}
              style={{
                width: '100%', marginBottom: 20, padding: '11px',
                borderRadius: 12, border: 'none', background: '#25D366',
                color: '#fff', fontWeight: 700, fontSize: 13, cursor: 'pointer',
                fontFamily: 'Nunito,sans-serif', display: 'flex', alignItems: 'center',
                justifyContent: 'center', gap: 8,
              }}>
              <Send size={14} /> Send Digital Receipt via WhatsApp
            </button>
          )}

          {/* Digital receipt status. KRA/eTIMS is shown only after a real verified integration exists. */}
          <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 10, padding: '10px 14px', marginBottom: 16, fontSize: 13 }}>
            <span style={{ color: '#475569', fontWeight: 700 }}>🧾 SalesTrack Digital Receipt</span>
          </div>

          {/* Print area */}
          <div ref={receiptRef} id="receipt-print" style={{ fontFamily: 'monospace', fontSize: 13, lineHeight: 1.6, background: '#fff', padding: 20, borderRadius: 10, border: '1px dashed #f0e4e8' }}>
            {/* Header */}
            <div style={{ textAlign: 'center', marginBottom: 12 }}>
              {logoUrl && (
                <img
                  src={logoUrl} alt=""
                  onError={e => { e.currentTarget.style.display = 'none' }}
                  style={{ display: 'block', margin: '0 auto 8px', maxHeight: 56, maxWidth: 140, objectFit: 'contain' }}
                />
              )}
              <div style={{ fontFamily: 'Playfair Display,serif', fontSize: 20, fontWeight: 700, color: '#3d1020' }}>{shop?.name}</div>
              {shop?.address && <div style={{ fontSize: 11, color: '#6b4050' }}>{shop.address}</div>}
              {shop?.phone && <div style={{ fontSize: 11, color: '#6b4050' }}>Tel: {shop.phone}</div>}
              <div style={{ marginTop: 8, borderTop: '1px dashed #ccc', paddingTop: 8, fontSize: 11 }}>
                <div style={{ fontWeight: 700 }}>DIGITAL SALES RECEIPT</div>
                <div>Receipt #: {sale.receipt_no}</div>
                <div>{fmtDateTime(sale.created || new Date())}</div>
                {sale.customer && <div>Customer: {sale.customer.name}</div>}
              </div>
            </div>

            {/* Items */}
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12, marginBottom: 12 }}>
              <thead>
                <tr style={{ borderBottom: '1px dashed #ccc' }}>
                  <th style={{ textAlign: 'left', paddingBottom: 4 }}>ITEM</th>
                  <th style={{ textAlign: 'center' }}>QTY</th>
                  <th style={{ textAlign: 'right' }}>PRICE</th>
                  <th style={{ textAlign: 'right' }}>TOTAL</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item, i) => (
                  <tr key={i}>
                    <td style={{ paddingTop: 4 }}>{item.name}</td>
                    <td style={{ textAlign: 'center' }}>{item.qty}</td>
                    <td style={{ textAlign: 'right' }}>{(item.unit_price || 0).toLocaleString()}</td>
                    <td style={{ textAlign: 'right' }}>{((item.unit_price || 0) * item.qty).toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            {/* Totals */}
            <div style={{ borderTop: '1px dashed #ccc', paddingTop: 8, fontSize: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>Subtotal</span><span>KES {subtotal.toLocaleString()}</span>
              </div>
              {sale.discount_kes > 0 && (
                <div style={{ display: 'flex', justifyContent: 'space-between', color: '#dc2626' }}>
                  <span>Discount</span><span>- KES {sale.discount_kes.toLocaleString()}</span>
                </div>
              )}
              {vatRows.length > 0 ? vatRows.map(r => (
                <div key={r.rate} style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>{vatIncluded ? 'Includes VAT ' : 'VAT '}{r.rate}%</span><span>KES {r.vat.toLocaleString()}</span>
                </div>
              )) : (taxAmt > 0 && (
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>{vatIncluded ? 'Includes VAT' : 'VAT'}</span><span>KES {taxAmt.toLocaleString()}</span>
                </div>
              ))}
              <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, fontSize: 15, borderTop: '1px dashed #ccc', paddingTop: 6, marginTop: 4 }}>
                <span>TOTAL</span><span>KES {sale.total_kes?.toLocaleString()}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 4 }}>
                <span>Payment</span><span style={{ textTransform: 'uppercase' }}>{paymentName(sale.payment_method)}</span>
              </div>
              {sale.change > 0 && (
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>Change</span><span>KES {sale.change.toLocaleString()}</span>
                </div>
              )}
            </div>

            {/* Digital receipt footer */}
            <div style={{ textAlign: 'center', marginTop: 16, paddingTop: 10, borderTop: '1px dashed #ccc', fontSize: 10, color: '#6b7280' }}>
              <div>This receipt was electronically generated by SalesTrack.</div>
              <div style={{ marginTop: 6, fontFamily: 'Playfair Display,serif', fontStyle: 'italic' }}>
                {footerText}
              </div>
              <div style={{ marginTop: 8 }}>★★★★★</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
