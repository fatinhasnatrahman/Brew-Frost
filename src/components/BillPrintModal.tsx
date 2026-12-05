import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  CheckCircle2,
  Copy,
  Printer,
  X,
} from 'lucide-react';
import { formatMoney } from '../lib/utils';
import { CafeSettings, Invoice } from '../types/pos';

interface Props {
  invoice: Invoice;
  settings: CafeSettings | null;
  autoPrint?: boolean;
  isReprint?: boolean;
  onClose: () => void;
}

function formatTenderLabel(method: string): string {
  switch (method) {
    case 'cash':
      return 'Cash';
    case 'bkash':
      return 'bKash';
    case 'nagad':
      return 'Nagad';
    case 'card':
      return 'Card';
    case 'qr':
      return 'bKash / QR';
    case 'credit':
      return 'Due';
    case 'split':
      return 'Split';
    default:
      return method;
  }
}

export function BillPrintModal({
  invoice,
  settings,
  autoPrint = false,
  isReprint = false,
  onClose,
}: Props) {
  const [copied, setCopied] = useState(false);
  const hasAutoPrintedRef = useRef(false);

  const currency = settings?.currency || '৳';
  const cafeName = settings?.cafeName || 'Brew & Frost';
  const tagline = settings?.tagline || 'Coffee & Ice Cream';
  const address = settings?.address || 'Dhaka, Bangladesh';
  const phone = settings?.phone || '';
  const logoUrl = settings?.logoUrl || '';
  const logoSize = settings?.receiptLogoSize || 'md';
  const taxRegNo = settings?.taxRegistrationNo || '';
  const receiptHeader = settings?.receiptHeader ?? '';
  const receiptFooter =
    settings?.receiptFooter ?? 'Thanks for stopping by!';
  const fontSize = settings?.receiptFontSize || 'standard';
  const paperWidth = settings?.receiptPaperWidth === '58mm' ? '58mm' : '80mm';
  const is58mm = paperWidth === '58mm';

  const showLogo = settings?.showLogo !== false;
  const showAddress = settings?.showAddress !== false;
  const showCashier = settings?.showCashier !== false;
  const showCustomer = settings?.showCustomer !== false;
  const showModifiers = settings?.showModifiers !== false;
  const showLoyalty = settings?.showLoyalty !== false;
  const showFooter = settings?.showFooter !== false;

  const taxLabel = invoice.taxLabel || settings?.taxLabel || 'VAT';
  const serviceChargeLabel =
    invoice.serviceChargeLabel || settings?.serviceChargeLabel || 'Service Charge';
  const serviceChargeTotal = invoice.serviceChargeTotal || 0;

  const tokenDisplay =
    typeof invoice.tokenNumber === 'number' && invoice.tokenNumber > 0
      ? `#${String(invoice.tokenNumber).padStart(2, '0')}`
      : null;

  const fontSizeClass =
    fontSize === 'compact'
      ? 'text-[10px]'
      : fontSize === 'large'
        ? 'text-[13px]'
        : 'text-[11px]';

  const logoHeightClass =
    logoSize === 'sm' ? 'h-12' : logoSize === 'lg' ? 'h-24' : 'h-16';

  const handlePrint = () => {
    window.print();
  };

  useEffect(() => {
    if (!autoPrint || hasAutoPrintedRef.current) return;
    hasAutoPrintedRef.current = true;
    const timer = window.setTimeout(() => {
      window.print();
    }, 350);
    return () => window.clearTimeout(timer);
  }, [autoPrint, invoice.id]);

  useEffect(() => {
    document.body.classList.add('printing-thermal');
    return () => {
      document.body.classList.remove('printing-thermal');
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const handleCopyText = async () => {
    const lines = [
      invoice.isProvisional ? '*** PROVISIONAL — OFFLINE ORDER ***' : null,
      `${cafeName.toUpperCase()} — ${invoice.invoiceNumber}`,
      tokenDisplay ? `ORDER TOKEN: ${tokenDisplay}` : null,
      receiptHeader || tagline,
      taxRegNo ? `BIN/VAT: ${taxRegNo}` : null,
      `Date: ${invoice.dateKey} ${invoice.timeText} | ${invoice.serviceType === 'dine-in' ? 'Dine In' : 'Take Away'}`,
      showCustomer
        ? invoice.customerSerial
          ? `Member: ${invoice.customerName} (${invoice.customerSerial})`
          : `Guest: ${invoice.customerName}`
        : null,
      '--------------------------------',
      ...invoice.items.map(
        (it) =>
          `${it.qty}x ${it.name}${showModifiers && it.modifiersSummary ? ` (${it.modifiersSummary})` : ''} - ${formatMoney(it.unitPrice * it.qty, currency)}`,
      ),
      '--------------------------------',
      `Subtotal: ${formatMoney(invoice.subtotal, currency)}`,
      invoice.discountTotal > 0
        ? `Discount: -${formatMoney(invoice.discountTotal, currency)}`
        : null,
      serviceChargeTotal > 0
        ? `${serviceChargeLabel}: ${formatMoney(serviceChargeTotal, currency)}`
        : null,
      invoice.taxTotal > 0
        ? `${taxLabel}${invoice.taxInclusive ? ' (Incl.)' : ''}: ${formatMoney(invoice.taxTotal, currency)}`
        : null,
      invoice.tipTotal > 0 ? `Tip: ${formatMoney(invoice.tipTotal, currency)}` : null,
      `TOTAL: ${formatMoney(invoice.grandTotal, currency)}`,
      ...(invoice.payments.length > 0
        ? invoice.payments.map(
            (p) => `${formatTenderLabel(p.method)}: ${formatMoney(p.amount, currency)}`,
          )
        : [`Paid (${formatTenderLabel(invoice.paymentMethod)}): ${formatMoney(invoice.paidAmount, currency)}`]),
      invoice.changeDue > 0 ? `Change: ${formatMoney(invoice.changeDue, currency)}` : null,
      invoice.dueAmount > 0 ? `Balance Due: ${formatMoney(invoice.dueAmount, currency)}` : null,
      isReprint ? '*** DUPLICATE / REPRINT COPY ***' : null,
      showLoyalty && invoice.loyaltyPointsEarned > 0
        ? `Loyalty Earned: +${invoice.loyaltyPointsEarned} pts`
        : null,
      showFooter ? receiptFooter : null,
    ].filter(Boolean);

    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard restriction
    }
  };

  return createPortal(
    <div className="thermal-print-portal fixed inset-0 z-50 bg-[#14221B]/45 flex items-center justify-center p-4 overflow-y-auto">
      <div className="thermal-modal-card bg-white border border-[#DCEAE0] rounded-2xl w-full max-w-md overflow-hidden my-auto shadow-lg">
        {/* Modal controls (hidden during print) */}
        <div className="no-print flex items-center justify-between gap-3 px-5 py-3.5 border-b border-[#DCEAE0] bg-[#F6FAF7]">
          <div className="flex items-center gap-2.5 min-w-0">
            <CheckCircle2 className="w-5 h-5 text-[#16A34A] shrink-0" />
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-[#14221B] truncate">
                {invoice.status === 'voided'
                  ? 'Voided Receipt'
                  : invoice.isProvisional
                    ? `Provisional Offline Bill — ${paperWidth}`
                    : isReprint
                      ? `Duplicate Bill — ${paperWidth}`
                      : `Order Completed — ${paperWidth} Bill`}
              </h2>
              <p className="text-[11px] text-[#5C7266] tabular-nums">
                {invoice.invoiceNumber} · {invoice.dateKey} · {invoice.timeText}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg border border-[#DCEAE0] bg-white hover:bg-[#ECFDF5] flex items-center justify-center text-[#475A50] cursor-pointer shrink-0"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* High-Visibility Token & Change Summary Bar for Cashier (no-print) */}
        {invoice.status !== 'voided' && (tokenDisplay || invoice.changeDue > 0) && (
          <div className="no-print px-5 py-3 bg-[#ECFDF5] border-b border-[#BBF7D0] flex items-center justify-between gap-3">
            {tokenDisplay && (
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#15803D]">
                  Order Token
                </p>
                <p className="text-2xl font-display font-extrabold tabular-nums text-[#14221B] leading-none mt-0.5">
                  {tokenDisplay}
                </p>
              </div>
            )}
            <div className="text-right ml-auto">
              {invoice.changeDue > 0 ? (
                <>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[#15803D]">
                    Give Change to Guest
                  </p>
                  <p className="text-2xl font-extrabold tabular-nums text-[#15803D] leading-none mt-0.5">
                    {formatMoney(invoice.changeDue, currency)}
                  </p>
                </>
              ) : (
                <>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[#15803D]">
                    Paid ({formatTenderLabel(invoice.paymentMethod)})
                  </p>
                  <p className="text-xl font-extrabold tabular-nums text-[#14221B] leading-none mt-0.5">
                    {formatMoney(invoice.grandTotal, currency)}
                  </p>
                </>
              )}
            </div>
          </div>
        )}

        {/* Thermal Printable Document Area — 80mm or 58mm */}
        <div className="thermal-scroll-body p-5 bg-[#EEF5F0] max-h-[60vh] overflow-y-auto print:p-0 print:bg-white print:max-h-none print:overflow-visible">
          <div
            className={`${is58mm ? 'print-thermal-58 w-[224px] px-3 py-4' : 'print-thermal w-[302px] px-5 py-5'} font-receipt mx-auto bg-white border border-[#DCEAE0] rounded-lg ${fontSizeClass} text-black space-y-2.5 leading-snug`}
          >
            {invoice.isProvisional && invoice.status !== 'voided' && (
              <div className="py-1.5 px-2 text-center border-2 border-black font-bold text-[10px] uppercase tracking-wider">
                *** PROVISIONAL — OFFLINE ORDER ***
                <p className="text-[9px] font-normal normal-case mt-0.5">
                  Pending sync — official invoice # assigned on reconnect
                </p>
              </div>
            )}
            {isReprint && invoice.status !== 'voided' && (
              <div className="py-1 px-2 text-center border border-dashed border-black font-bold text-[10px] uppercase tracking-wider">
                *** DUPLICATE / REPRINT ***
              </div>
            )}
            {/* Top Centered Logo + Brand + Store Info */}
            <div className="text-center space-y-1 pb-2.5 border-b border-dashed border-zinc-500">
              {showLogo && logoUrl && (
                <div className="flex justify-center pb-1">
                  <img
                    src={logoUrl}
                    alt={cafeName}
                    className={`${logoHeightClass} max-w-[190px] object-contain grayscale contrast-125`}
                  />
                </div>
              )}
              {showLogo && (
                <p className="text-base font-extrabold tracking-[0.14em] font-display uppercase text-black">
                  {cafeName}
                </p>
              )}
              {receiptHeader && (
                <p className="text-[10px] font-semibold text-zinc-800">{receiptHeader}</p>
              )}
              {showAddress && address && (
                <p className="text-[10px] text-zinc-700">{address}</p>
              )}
              {showAddress && phone && (
                <p className="text-[10px] text-zinc-700">{phone}</p>
              )}
              {taxRegNo && (
                <p className="text-[10px] text-zinc-700">VAT / BIN: {taxRegNo}</p>
              )}
            </div>

            {/* Bold Daily Order Token Box */}
            {tokenDisplay && invoice.status !== 'voided' && (
              <div className="py-1.5 px-2 text-center border-2 border-black">
                <p className="text-[9px] font-bold uppercase tracking-[0.18em]">ORDER TOKEN</p>
                <p className="text-2xl font-extrabold tabular-nums leading-tight mt-0.5">
                  {tokenDisplay}
                </p>
              </div>
            )}

            {/* Voided Stamp */}
            {invoice.status === 'voided' && (
              <div className="py-1.5 px-2 text-center border-2 border-black font-bold text-[11px] uppercase tracking-wider">
                *** VOIDED ORDER ***
                {invoice.voidReason && (
                  <p className="text-[9px] font-normal normal-case mt-0.5">
                    Reason: {invoice.voidReason}
                  </p>
                )}
                {invoice.voidAuthorizedBy && (
                  <p className="text-[9px] font-normal normal-case">
                    Auth: {invoice.voidAuthorizedBy}
                  </p>
                )}
              </div>
            )}

            {/* Compact Two-Row Check & Meta Header */}
            <div className="space-y-0.5 pb-2.5 border-b border-dashed border-zinc-500">
              <div className="flex justify-between gap-2">
                <span className="font-bold tabular-nums">{invoice.invoiceNumber}</span>
                <span className="tabular-nums text-right">
                  {invoice.dateKey} {invoice.timeText}
                </span>
              </div>
              <div className="flex justify-between gap-2 text-[10px] text-zinc-800">
                <span>
                  {showCashier ? `Cashier: ${invoice.cashierName}` : ''}
                </span>
                <span>
                  {invoice.serviceType === 'dine-in' ? 'Dine In' : 'Take Away'}
                </span>
              </div>
              {showCustomer && invoice.customerName && (
                <div className="flex justify-between gap-2 text-[10px] text-zinc-800 pt-0.5">
                  <span>Guest: {invoice.customerName}</span>
                  {invoice.customerSerial && (
                    <span className="font-bold">{invoice.customerSerial}</span>
                  )}
                </div>
              )}
            </div>

            {/* Itemized Order Lines */}
            <div className="space-y-1.5 pb-2.5 border-b border-dashed border-zinc-500">
              {invoice.items.map((item) => (
                <div key={item.lineId} className="space-y-0.5">
                  <div className="flex justify-between gap-2">
                    <span className="min-w-0 break-words">
                      {item.qty > 1 ? `${item.qty}x ` : ''}
                      {item.name}
                    </span>
                    <span className="tabular-nums shrink-0">
                      {formatMoney(item.unitPrice * item.qty, currency)}
                    </span>
                  </div>
                  {showModifiers && item.modifiersSummary && (
                    <p className="text-[10px] text-zinc-600 pl-3 break-words">
                      {item.modifiersSummary}
                    </p>
                  )}
                </div>
              ))}
            </div>

            {/* Subtotal, Discount, Service Charge, VAT/Tax & Total */}
            <div className="space-y-1 pb-2.5 border-b border-dashed border-zinc-500">
              <div className="flex justify-between">
                <span>Subtotal</span>
                <span className="tabular-nums">{formatMoney(invoice.subtotal, currency)}</span>
              </div>
              {invoice.discountTotal > 0 && (
                <div className="flex justify-between">
                  <span>
                    Discount
                    {invoice.couponCode
                      ? ` (${invoice.couponCode})`
                      : invoice.offerName
                        ? ` (${invoice.offerName})`
                        : ''}
                  </span>
                  <span className="tabular-nums">
                    -{formatMoney(invoice.discountTotal, currency)}
                  </span>
                </div>
              )}
              {serviceChargeTotal > 0 && (
                <div className="flex justify-between">
                  <span>{serviceChargeLabel}</span>
                  <span className="tabular-nums">
                    {formatMoney(serviceChargeTotal, currency)}
                  </span>
                </div>
              )}
              {invoice.taxTotal > 0 && (
                <div className="flex justify-between">
                  <span>
                    {taxLabel}
                    {invoice.taxInclusive ? ' (Incl.)' : ''}
                  </span>
                  <span className="tabular-nums">{formatMoney(invoice.taxTotal, currency)}</span>
                </div>
              )}
              {invoice.tipTotal > 0 && (
                <div className="flex justify-between">
                  <span>Tip</span>
                  <span className="tabular-nums">{formatMoney(invoice.tipTotal, currency)}</span>
                </div>
              )}
              <div className="flex justify-between text-sm font-extrabold pt-1">
                <span>Total</span>
                <span className="tabular-nums">{formatMoney(invoice.grandTotal, currency)}</span>
              </div>
            </div>

            {/* Payment Details */}
            <div className="space-y-0.5">
              {invoice.payments.map((p, i) => (
                <div key={i} className="flex justify-between">
                  <span>{formatTenderLabel(p.method)}</span>
                  <span className="tabular-nums">{formatMoney(p.amount, currency)}</span>
                </div>
              ))}
              {invoice.changeDue > 0 && (
                <div className="flex justify-between font-bold">
                  <span>Change</span>
                  <span className="tabular-nums">{formatMoney(invoice.changeDue, currency)}</span>
                </div>
              )}
              {invoice.dueAmount > 0 && (
                <div className="flex justify-between font-bold">
                  <span>Balance Due</span>
                  <span className="tabular-nums">{formatMoney(invoice.dueAmount, currency)}</span>
                </div>
              )}
            </div>

            {/* Loyalty Points */}
            {showLoyalty &&
              (invoice.loyaltyPointsEarned > 0 || invoice.loyaltyPointsRedeemed > 0) && (
                <div className="pt-2 border-t border-dashed border-zinc-400 text-center space-y-0.5 text-[10px]">
                  {invoice.loyaltyPointsEarned > 0 && (
                    <p>Loyalty Earned: +{invoice.loyaltyPointsEarned} pts</p>
                  )}
                  {invoice.loyaltyPointsRedeemed > 0 && (
                    <p>Points Redeemed: -{invoice.loyaltyPointsRedeemed} pts</p>
                  )}
                </div>
              )}

            {/* Centered Thank-You Footer */}
            {showFooter && (
              <div className="text-center text-[10px] text-zinc-800 pt-2.5 space-y-0.5">
                {receiptFooter && <p>{receiptFooter}</p>}
                <p className="font-semibold">{cafeName}</p>
              </div>
            )}
          </div>
        </div>

        {/* Footer Actions (hidden during print) */}
        <div className="no-print flex items-center justify-between gap-2.5 px-5 py-3.5 border-t border-[#DCEAE0] bg-white">
          <button
            type="button"
            onClick={handleCopyText}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#2E4237] bg-white border border-[#DCEAE0] hover:bg-[#F6FAF7] rounded-lg transition-colors cursor-pointer"
          >
            {copied ? (
              <Check className="w-3.5 h-3.5 text-[#16A34A]" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
            {copied ? 'Copied' : 'Copy'}
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold text-[#14532D] bg-[#ECFDF5] border border-[#86EFAC] hover:bg-[#DCFCE7] rounded-lg transition-colors cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              Print Bill
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 text-xs font-bold text-[#0B2215] bg-[#4ADE80] hover:bg-[#22C55E] rounded-lg transition-colors cursor-pointer"
            >
              Next Order
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
