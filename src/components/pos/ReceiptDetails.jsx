import { useEffect, useState } from "react";
import { receiptContacts, receiptDetails } from "../../../shared/receipt";
import { fetchBusinessSettingsAPI } from "../../services/api";
import { getCompanyInfo } from "../../utils/companyInfo";

export function useReceiptBusiness() {
  const [business, setBusiness] = useState(null);
  useEffect(() => {
    let active = true;
    fetchBusinessSettingsAPI().then(data => {
      if (active) setBusiness(data);
    });
    return () => { active = false; };
  }, []);
  return { business: business || getCompanyInfo(), loadingBusiness: !business };
}

export function ReceiptContacts({ business, bill, addressClassName = "" }) {
  const { address, lines } = receiptContacts(business, bill);
  return (
    <>
      {address && <p className={`font-[Arial,sans-serif] text-balance leading-tight [overflow-wrap:anywhere] ${addressClassName}`}>{address}</p>}
      {lines.map(line => <p key={line} className="[overflow-wrap:anywhere]">{line}</p>)}
    </>
  );
}

export function ReceiptDetails({ bill, compact = false }) {
  const { number, time, date, outlet, servedBy } = receiptDetails(bill);
  return (
    <div className="space-y-1 [overflow-wrap:anywhere]">
      <div className="flex justify-between gap-1">
        <strong>{compact ? "Bill#:" : "Bill No:"} {number}</strong>
        {time && <span className="whitespace-nowrap">{!compact && "Time: "}{time}</span>}
      </div>
      <div className="flex justify-between gap-1">
        <span className="whitespace-nowrap">Date: {date}</span>
        <span className="text-right">{!compact && "Outlet: "}{outlet}</span>
      </div>
      {servedBy && (
        <div className="flex justify-between gap-1">
          <span className="whitespace-nowrap">Served by:</span>
          <strong className="text-right">{servedBy}</strong>
        </div>
      )}
    </div>
  );
}
