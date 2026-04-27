import React, { useEffect, useMemo, useRef, useState } from 'react';
import { jsPDF } from 'jspdf';
import html2canvas from 'html2canvas';
import emailjs from '@emailjs/browser';

const LOCAL_STORAGE_KEY = 'cms_invoice_state';

const createEmptyService = () => ({
  id: `${Date.now()}-${Math.random().toString(16).slice(2, 8)}`,
  name: '',
  quantity: 1,
  price: 0,
});

const generateInvoiceNumber = () => {
  const now = new Date();
  const seq = Math.floor(Math.random() * 900 + 100);
  return `NAS-${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(
    now.getDate(),
  ).padStart(2, '0')}-${seq}`;
};

const getInitialState = () => ({
  client: { name: '', email: '', phone: '' },
  invoiceDate: new Date().toISOString().slice(0, 10),
  invoiceNumber: generateInvoiceNumber(),
  services: [createEmptyService()],
  discountMode: 'percent',
  discountValue: 0,
});

export default function App() {
  const initialState = useMemo(() => getInitialState(), []);
  const [client, setClient] = useState(initialState.client);
  const [invoiceDate, setInvoiceDate] = useState(initialState.invoiceDate);
  const [invoiceNumber, setInvoiceNumber] = useState(initialState.invoiceNumber);
  const [services, setServices] = useState(initialState.services);
  const [discountMode, setDiscountMode] = useState(initialState.discountMode);
  const [discountValue, setDiscountValue] = useState(initialState.discountValue);
  const [statusMessage, setStatusMessage] = useState('');
  const [isSendingEmail, setIsSendingEmail] = useState(false);
  const invoiceRef = useRef(null);

  useEffect(() => {
    const payload = {
      client,
      invoiceDate,
      invoiceNumber,
      services,
      discountMode,
      discountValue,
    };
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(payload));
  }, [client, invoiceDate, invoiceNumber, services, discountMode, discountValue]);

  const { subtotal, discountAmount, total } = useMemo(() => {
    const computedSubtotal = services.reduce((sum, item) => {
      const qty = Number(item.quantity) || 0;
      const price = Number(item.price) || 0;
      return sum + qty * price;
    }, 0);

    let computedDiscount = 0;
    const cleanDiscount = Number(discountValue) || 0;
    if (discountMode === 'percent') {
      computedDiscount = Math.min((computedSubtotal * cleanDiscount) / 100, computedSubtotal);
    } else {
      computedDiscount = Math.min(cleanDiscount, computedSubtotal);
    }

    const computedTotal = Math.max(computedSubtotal - computedDiscount, 0);
    return {
      subtotal: computedSubtotal,
      discountAmount: computedDiscount,
      total: computedTotal,
    };
  }, [services, discountMode, discountValue]);

  const updateService = (id, field, value) => {
    setServices((prev) => prev.map((item) => (item.id === id ? { ...item, [field]: value } : item)));
  };

  const addService = () => {
    setServices((prev) => [...prev, createEmptyService()]);
  };

  const removeService = (id) => {
    setServices((prev) => (prev.length === 1 ? prev : prev.filter((item) => item.id !== id)));
  };

  const formatCurrency = (value) => value.toLocaleString('en-IN', { style: 'currency', currency: 'INR' });

  const buildPdf = async () => {
    if (!invoiceRef.current) {
      throw new Error('Invoice preview not ready.');
    }

    const canvas = await html2canvas(invoiceRef.current, {
      scale: 2,
      useCORS: true,
      backgroundColor: '#ffffff',
    });
    const imgData = canvas.toDataURL('image/png');
    const pdf = new jsPDF('p', 'mm', 'a4');
    const pageWidth = pdf.internal.pageSize.getWidth();
    const pageHeight = pdf.internal.pageSize.getHeight();
    const imgProps = pdf.getImageProperties(imgData);
    const imgHeight = (imgProps.height * pageWidth) / imgProps.width;
    let heightLeft = imgHeight;
    let position = 0;

    pdf.addImage(imgData, 'PNG', 0, position, pageWidth, imgHeight);
    heightLeft -= pageHeight;

    while (heightLeft > 0) {
      position = heightLeft - imgHeight;
      pdf.addPage();
      pdf.addImage(imgData, 'PNG', 0, position, pageWidth, imgHeight);
      heightLeft -= pageHeight;
    }

    const filename = `NASCraft_Digitals_Invoice_${invoiceNumber}.pdf`;
    return { pdf, filename };
  };

  const handleDownloadPdf = async () => {
    setStatusMessage('');
    try {
      const { pdf, filename } = await buildPdf();
      pdf.save(filename);
      setStatusMessage('PDF downloaded successfully.');
    } catch (err) {
      console.error(err);
      setStatusMessage('Unable to generate PDF. Please try again.');
    }
  };

  const handleEmailInvoice = async () => {
    setStatusMessage('');
    setIsSendingEmail(true);
    try {
      const { pdf, filename } = await buildPdf();
      const base64 = pdf.output('datauristring').split(',')[1];

      const serviceId = import.meta.env.VITE_EMAILJS_SERVICE_ID;
      const templateId = import.meta.env.VITE_EMAILJS_TEMPLATE_ID;
      const publicKey = import.meta.env.VITE_EMAILJS_PUBLIC_KEY;

      if (!serviceId || !templateId || !publicKey) {
        throw new Error('EmailJS keys are missing. Please configure environment variables.');
      }

      await emailjs.send(
        serviceId,
        templateId,
        {
          client_name: client.name || 'Valued Client',
          client_email: client.email,
          client_phone: client.phone,
          invoice_number: invoiceNumber,
          invoice_date: invoiceDate,
          subtotal: subtotal.toFixed(2),
          discount: discountAmount.toFixed(2),
          total: total.toFixed(2),
          message: 'Thank you for working with NASCraft Digitals.',
          invoice_pdf: `data:application/pdf;base64,${base64}`,
          invoice_filename: filename,
        },
        { publicKey },
      );

      setStatusMessage('Invoice emailed successfully via EmailJS.');
    } catch (err) {
      console.error(err);
      setStatusMessage(err.message || 'Unable to email invoice. Please try again.');
    } finally {
      setIsSendingEmail(false);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  const resetInvoiceNumber = () => {
    setInvoiceNumber(generateInvoiceNumber());
  };

  return (
    <div className="min-vh-100 py-4">
      <div className="container">
        <header className="d-flex flex-column flex-md-row justify-content-between align-items-start align-items-md-center mb-4">
          <div>
            <div className="brand-mark mb-1">NASCraft Digitals</div>
            <p className="text-muted mb-0">Digital Billing & Invoice Suite</p>
          </div>
          <div className="d-flex gap-2 mt-3 mt-md-0">
            <button className="btn btn-outline-secondary" onClick={resetInvoiceNumber}>
              Regenerate Invoice No.
            </button>
            <button className="btn btn-outline-dark" onClick={handlePrint}>
              Print Invoice
            </button>
          </div>
        </header>

        <div className="row g-4">
          <div className="col-lg-5">
            <div className="card shadow-sm h-100">
              <div className="card-body">
                <div className="d-flex justify-content-between align-items-center mb-3">
                  <h5 className="card-title mb-0">Client Details</h5>
                  <span className="badge text-bg-dark">Internal Use</span>
                </div>
                <div className="row g-3">
                  <div className="col-12">
                    <label className="form-label fw-semibold">Client Name</label>
                    <input
                      type="text"
                      className="form-control"
                      placeholder="Jane Doe"
                      value={client.name}
                      onChange={(e) => setClient((prev) => ({ ...prev, name: e.target.value }))}
                    />
                  </div>
                  <div className="col-12">
                    <label className="form-label fw-semibold">Client Email</label>
                    <input
                      type="email"
                      className="form-control"
                      placeholder="client@email.com"
                      value={client.email}
                      onChange={(e) => setClient((prev) => ({ ...prev, email: e.target.value }))}
                    />
                  </div>
                  <div className="col-12">
                    <label className="form-label fw-semibold">Client Phone (optional)</label>
                    <input
                      type="tel"
                      className="form-control"
                      placeholder="+91 90000 00000"
                      value={client.phone}
                      onChange={(e) => setClient((prev) => ({ ...prev, phone: e.target.value }))}
                    />
                  </div>
                  <div className="col-md-6">
                    <label className="form-label fw-semibold">Invoice Date</label>
                    <input
                      type="date"
                      className="form-control"
                      value={invoiceDate}
                      onChange={(e) => setInvoiceDate(e.target.value)}
                    />
                  </div>
                  <div className="col-md-6">
                    <label className="form-label fw-semibold">Invoice Number</label>
                    <input
                      type="text"
                      className="form-control"
                      value={invoiceNumber}
                      onChange={(e) => setInvoiceNumber(e.target.value)}
                    />
                  </div>
                </div>

                <hr className="my-4" />

                <div className="d-flex justify-content-between align-items-center mb-2">
                  <h5 className="card-title mb-0">Services</h5>
                  <button className="btn btn-dark btn-sm" onClick={addService}>
                    ➕ Add service
                  </button>
                </div>

                <div className="service-list">
                  {services.map((item, index) => (
                    <div key={item.id} className="border rounded p-3 mb-3 bg-white position-relative">
                      <div className="d-flex justify-content-between align-items-start mb-2">
                        <span className="text-muted small">Service #{index + 1}</span>
                        <button
                          type="button"
                          className="btn btn-link text-danger text-decoration-none p-0"
                          onClick={() => removeService(item.id)}
                          disabled={services.length === 1}
                        >
                          ❌ Remove
                        </button>
                      </div>
                      <div className="row g-2">
                        <div className="col-12">
                          <label className="form-label">Service Name</label>
                          <input
                            type="text"
                            className="form-control"
                            placeholder="Design, development, etc."
                            value={item.name}
                            onChange={(e) => updateService(item.id, 'name', e.target.value)}
                          />
                        </div>
                        <div className="col-4">
                          <label className="form-label">Quantity</label>
                          <input
                            type="number"
                            min="0"
                            className="form-control"
                            value={item.quantity}
                            onChange={(e) => updateService(item.id, 'quantity', e.target.value)}
                          />
                        </div>
                        <div className="col-4">
                          <label className="form-label">Price / unit</label>
                          <input
                            type="number"
                            min="0"
                            className="form-control"
                            value={item.price}
                            onChange={(e) => updateService(item.id, 'price', e.target.value)}
                          />
                        </div>
                        <div className="col-4">
                          <label className="form-label">Line total</label>
                          <div className="form-control bg-light">
                            {formatCurrency((Number(item.quantity) || 0) * (Number(item.price) || 0))}
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="row g-3">
                  <div className="col-5">
                    <label className="form-label fw-semibold">Discount Type</label>
                    <select
                      className="form-select"
                      value={discountMode}
                      onChange={(e) => setDiscountMode(e.target.value)}
                    >
                      <option value="percent">Percentage (%)</option>
                      <option value="flat">Flat (INR)</option>
                    </select>
                  </div>
                  <div className="col-7">
                    <label className="form-label fw-semibold">Discount Value</label>
                    <input
                      type="number"
                      min="0"
                      className="form-control"
                      value={discountValue}
                      onChange={(e) => setDiscountValue(e.target.value)}
                    />
                  </div>
                </div>

                {statusMessage && (
                  <div className="alert alert-info mt-4 mb-0" role="alert">
                    {statusMessage}
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="col-lg-7">
            <div className="card shadow-sm h-100">
              <div className="card-body">
                <div className="d-flex justify-content-between align-items-center mb-3">
                  <h5 className="card-title mb-0">Invoice Preview</h5>
                  <div className="d-flex gap-2">
                    <button className="btn btn-outline-dark btn-sm" onClick={handleDownloadPdf}>
                      Download PDF
                    </button>
                    <button
                      className="btn btn-dark btn-sm"
                      onClick={handleEmailInvoice}
                      disabled={isSendingEmail}
                    >
                      {isSendingEmail ? 'Sending…' : 'Email Invoice'}
                    </button>
                  </div>
                </div>

                <div className="invoice-surface" ref={invoiceRef}>
                  <div className="d-flex justify-content-between align-items-start mb-4">
                    <div>
                      <div className="brand-mark mb-1" style={{fontSize:'1.3rem', letterSpacing:'0.08em'}}>NASCraft Digitals</div>
                      <div style={{fontSize:'0.72rem', fontWeight:600, letterSpacing:'0.18em', textTransform:'uppercase', color:'#888', marginTop:'2px'}}>Creative Tech & Design Lab</div>
                    </div>
                    <div className="text-end">
                      <div className="fw-bold">Invoice</div>
                      <div className="text-muted small">#{invoiceNumber}</div>
                      <div className="text-muted small">Date: {invoiceDate}</div>
                    </div>
                  </div>

                  <div className="row mb-3">
                    <div className="col-6">
                      <div className="fw-semibold text-uppercase text-muted small mb-1">
                        Bill To
                      </div>
                      <div className="fs-6 fw-bold">{client.name || 'Client Name'}</div>
                      <div className="text-muted small">{client.email || 'client@email.com'}</div>
                      {client.phone && <div className="text-muted small">{client.phone}</div>}
                    </div>
                    <div className="col-6 text-end">
                      <div className="fw-semibold text-uppercase text-muted small mb-1">
                        From
                      </div>
                      <div className="fs-6 fw-bold">NASCraft Digitals</div>
                      <div className="text-muted small">+91 6374316014</div>
                    </div>
                  </div>

                  <div className="table-responsive mb-3">
                    <table className="table align-middle">
                      <thead>
                        <tr>
                          <th scope="col">Service</th>
                          <th scope="col" className="text-end">
                            Qty
                          </th>
                          <th scope="col" className="text-end">
                            Price
                          </th>
                          <th scope="col" className="text-end">
                            Line Total
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {services.map((item) => (
                          <tr key={item.id}>
                            <td>{item.name || '—'}</td>
                            <td className="text-end">{Number(item.quantity) || 0}</td>
                            <td className="text-end">{formatCurrency(Number(item.price) || 0)}</td>
                            <td className="text-end">
                              {formatCurrency((Number(item.quantity) || 0) * (Number(item.price) || 0))}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div className="row">
                    <div className="col-md-6">
                      <div className="border rounded p-3 h-100">
                        <div className="fw-semibold mb-2">Notes</div>
                        <div className="text-muted small">
                          “Thank you for working with NASCraft Digitals.” We appreciate your partnership.
                        </div>
                      </div>
                    </div>
                    <div className="col-md-6">
                      <div className="border rounded p-3">
                        <div className="d-flex justify-content-between mb-2">
                          <span className="text-muted">Subtotal</span>
                          <span className="fw-semibold">{formatCurrency(subtotal)}</span>
                        </div>
                        <div className="d-flex justify-content-between mb-2">
                          <span className="text-muted">
                            Discount ({discountMode === 'percent' ? `${discountValue || 0}%` : 'Flat'})
                          </span>
                          <span className="fw-semibold text-danger">
                            -{formatCurrency(discountAmount)}
                          </span>
                        </div>
                        <div className="d-flex justify-content-between pt-2 border-top">
                          <span className="fw-bold">Total</span>
                          <span className="fw-bold fs-5">{formatCurrency(total)}</span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="small text-muted text-center mt-3">
                  Designed for NASCraft Digitals · Ready for GST & advanced taxes when needed.
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
