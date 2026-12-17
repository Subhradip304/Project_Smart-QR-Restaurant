type KotItem = {
  name?: string;
  quantity?: number;
  specialNote?: string;
};

type KotOrder = {
  orderNumber?: string;
  tableNumber?: string;
  createdAt?: string | number | Date;
  items?: KotItem[];
};

export default function KotPrintReceipt({ order }: { order: KotOrder }) {
  const timestamp = order.createdAt ? new Date(order.createdAt).toLocaleString('en-IN') : '—';

  return <>
    <style>{`
      @media screen {
        .kot-print-root { display: none !important; }
      }
      @media print {
        @page { size: 80mm auto; margin: 0; }
        html, body { width: 80mm !important; min-width: 0 !important; margin: 0 !important; padding: 0 !important; background: #fff !important; }
        body * { visibility: hidden !important; }
        .kot-print-root, .kot-print-root * { visibility: visible !important; }
        .kot-print-root {
          display: block !important;
          position: absolute !important;
          inset: 0 auto auto 0 !important;
          width: 80mm !important;
          margin: 0 !important;
          padding: 4mm !important;
          color: #000 !important;
          background: #fff !important;
          font-family: "Courier New", Courier, monospace !important;
          font-size: 12px !important;
          line-height: 1.4 !important;
          box-sizing: border-box !important;
        }
        .kot-print-root * { color: #000 !important; }
      }
    `}</style>
    <article className="kot-print-root" aria-hidden="true">
      <header style={{ textAlign: 'center', fontWeight: 700, fontSize: 16, marginBottom: 10 }}>
        SMART DINE — KOT
      </header>
      <div style={{ borderTop: '1px dashed #000', margin: '6px 0' }} />
      <div><b>Order:</b> {order.orderNumber || '—'}</div>
      <div><b>Table:</b> {order.tableNumber || '—'}</div>
      <div><b>Time:</b> {timestamp}</div>
      <div style={{ borderTop: '1px dashed #000', margin: '8px 0' }} />
      <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, marginBottom: 4 }}>
        <span>QTY</span><span style={{ flex: 1, paddingLeft: 8 }}>ITEM</span>
      </div>
      {(order.items || []).map((item, index) => (
        <section key={`${item.name || 'item'}-${index}`} style={{ marginBottom: 8, breakInside: 'avoid' }}>
          <div style={{ display: 'flex', alignItems: 'flex-start' }}>
            <b style={{ minWidth: 30 }}>{item.quantity || 0}×</b>
            <span style={{ flex: 1, overflowWrap: 'anywhere' }}>{item.name || 'Menu item'}</span>
          </div>
          {item.specialNote?.trim() && (
            <p style={{ margin: '3px 0 0 30px', fontWeight: 700, overflowWrap: 'anywhere' }}>
              NOTE / ALLERGY: {item.specialNote.trim()}
            </p>
          )}
        </section>
      ))}
      <div style={{ borderTop: '1px dashed #000', marginTop: 10, paddingTop: 8, textAlign: 'center' }}>
        - - - - - - - - - - - - - - - - - -
      </div>
    </article>
  </>;
}
